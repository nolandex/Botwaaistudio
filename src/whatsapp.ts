import { makeWASocket, useMultiFileAuthState, DisconnectReason, downloadMediaMessage, Browsers } from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import QRCode from 'qrcode';
import fs from 'fs';
import pino from 'pino';

let sock: any = null;
let currentQR: string | null = null;
let currentPairingCode: string | null = null;
let isConnected = false;
let groupPrices: Record<string, number> = {};
let groupImages: Record<string, string> = {};
let globalImage: string | null = null;

export const getStatus = () => ({
    isConnected,
    qr: currentQR,
    pairingCode: currentPairingCode,
    activeGroupsCount: Object.keys(groupPrices).length,
    groupPrices,
    globalImage,
    groupImages
});

export const setGlobalImageConfig = (imgUrlOrBase64: string | null) => {
    globalImage = imgUrlOrBase64;
};

export const resetBotSession = async () => {
    try {
        if (sock) {
            sock.ev.removeAllListeners('connection.update');
            try { sock.logout(); } catch (e) {}
            try { sock.end(undefined); } catch (e) {}
            try { sock.ws?.close(); } catch (e) {}
            sock = null;
        }
        if (fs.existsSync('auth_info_baileys')) {
            fs.rmSync('auth_info_baileys', { recursive: true, force: true });
        }
    } catch (e) {
        console.error('Error resetting session:', e);
    }
    isConnected = false;
    currentQR = null;
    currentPairingCode = null;
    await startBot();
    return { success: true };
};

export const requestPairingCode = async (phoneNumber: string) => {
    let cleanNumber = phoneNumber.replace(/[^0-9]/g, '');
    if (cleanNumber.startsWith('0')) {
        cleanNumber = '62' + cleanNumber.substring(1);
    }

    // Always reset unauthenticated session before requesting pairing code to ensure fresh pre-keys
    if (!isConnected) {
        if (sock) {
            sock.ev.removeAllListeners('connection.update');
            try { sock.end(undefined); } catch (e) {}
            try { sock.ws?.close(); } catch (e) {}
            sock = null;
        }
        if (fs.existsSync('auth_info_baileys')) {
            fs.rmSync('auth_info_baileys', { recursive: true, force: true });
        }
        currentQR = null;
        currentPairingCode = null;
        await startBot();
    }

    if (sock && !sock.authState.creds.me) {
        try {
            await new Promise<void>((resolve) => {
                const timer = setTimeout(() => resolve(), 8000);
                const listener = (update: any) => {
                    if (update.qr || update.connection === 'open' || update.connection === 'connecting') {
                        clearTimeout(timer);
                        sock?.ev?.off('connection.update', listener);
                        resolve();
                    }
                };
                sock.ev.on('connection.update', listener);
            });

            await new Promise((r) => setTimeout(r, 2000));

            let code = await sock.requestPairingCode(cleanNumber);
            code = code?.match(/.{1,4}/g)?.join("-") || code;
            
            currentPairingCode = code;
            currentQR = null;
            return { success: true, code };
        } catch (error: any) {
            console.error('Error requesting pairing code:', error);
            return { success: false, error: error?.message || 'Gagal mendapatkan kode pairing. Pastikan nomor benar & aktif di WhatsApp.' };
        }
    }
    return { success: false, error: 'Bot sudah terhubung atau belum siap' };
};

const sendBotMessage = async (groupId: string, text: string) => {
    if (!sock) return;
    const imgData = groupImages[groupId] || globalImage;
    if (imgData) {
        try {
            const matches = imgData.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
            if (matches) {
                const buffer = Buffer.from(matches[2], 'base64');
                await sock.sendMessage(groupId, { image: buffer, caption: text });
                return;
            } else if (imgData.startsWith('http://') || imgData.startsWith('https://')) {
                await sock.sendMessage(groupId, { image: { url: imgData }, caption: text });
                return;
            } else {
                const buffer = Buffer.from(imgData, 'base64');
                await sock.sendMessage(groupId, { image: buffer, caption: text });
                return;
            }
        } catch (err) {
            console.error('Error sending message with image, falling back to text:', err);
        }
    }
    await sock.sendMessage(groupId, { text });
};

const extractContent = (msg: any): any => {
    let content = msg?.message;
    if (!content) return null;
    if (content.ephemeralMessage) content = content.ephemeralMessage.message;
    if (content.viewOnceMessage) content = content.viewOnceMessage.message;
    if (content.viewOnceMessageV2) content = content.viewOnceMessageV2.message;
    return content;
};

const extractImageMessage = (msg: any): any => {
    const content = extractContent(msg);
    if (!content) return null;

    if (content.imageMessage) return content.imageMessage;
    
    const quoted = content.extendedTextMessage?.contextInfo?.quotedMessage;
    if (quoted) {
        let qContent = quoted;
        if (qContent.ephemeralMessage) qContent = qContent.ephemeralMessage.message;
        if (qContent.viewOnceMessage) qContent = qContent.viewOnceMessage.message;
        if (qContent.viewOnceMessageV2) qContent = qContent.viewOnceMessageV2.message;
        if (qContent.imageMessage) return qContent.imageMessage;
    }
    return null;
};

let isStarting = false;

export const startBot = async () => {
    if (isStarting) return;
    isStarting = true;

    try {
        const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
        const logger = pino({ level: 'silent' });

        sock = makeWASocket({
            auth: state,
            logger,
            printQRInTerminal: true,
            browser: Browsers.ubuntu('Chrome'),
        });

        sock.ev.on('connection.update', async (update: any) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                currentQR = await QRCode.toDataURL(qr);
            }

            if (connection === 'close') {
                const shouldReconnect = (lastDisconnect?.error as Boom)?.output?.statusCode !== DisconnectReason.loggedOut;
                isConnected = false;
                
                // Important: wait a bit before reconnecting to prevent crash loops and socket thrashing
                setTimeout(() => {
                    if (shouldReconnect) {
                        startBot();
                    } else {
                        if (fs.existsSync('auth_info_baileys')) {
                            fs.rmSync('auth_info_baileys', { recursive: true, force: true });
                        }
                        startBot();
                    }
                }, 2000);
            } else if (connection === 'open') {
                isConnected = true;
                currentQR = null;
                currentPairingCode = null;
            }
        });

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('messages.upsert', async (m: any) => {
        if (m.type !== 'notify') return;
        const msg = m.messages[0];
        const chatId = msg.key.remoteJid;
        if (!chatId?.endsWith('@g.us')) return;
        
        const content = extractContent(msg);
        if (!content) return;

        const text = (
            content.conversation ||
            content.extendedTextMessage?.text ||
            content.imageMessage?.caption ||
            content.videoMessage?.caption ||
            ''
        ).trim();

        if (!text) return;

        // Command: !setharga [nominal]
        if (text.startsWith('!setharga')) {
            const args = text.split(/\s+/);
            const price = parseInt(args[1]?.replace(/[^0-9]/g, ''), 10);
            if (!isNaN(price) && price > 0) {
                groupPrices[chatId] = price;
                await sendBotMessage(chatId, `✅ *Target harga patungan grup ini diatur menjadi Rp${price.toLocaleString('id-ID')}*`);
                await updatePatungan(chatId);
            } else {
                await sendBotMessage(chatId, '❌ *Format salah.*\nGunakan perintah: `!setharga [nominal]`\nContoh: `!setharga 300000`');
            }
            return;
        }

        // Command: !status
        if (text === '!status' || text.startsWith('!status ')) {
            const price = groupPrices[chatId];
            if (!price) {
                await sendBotMessage(chatId, '⚠️ *Target patungan belum diatur.*\n\nSilakan atur terlebih dahulu dengan perintah:\n`!setharga [nominal]`\nContoh: `!setharga 300000`');
                return;
            }
            try {
                const groupMetadata = await sock.groupMetadata(chatId);
                const participantsCount = groupMetadata.participants.length;
                if (participantsCount === 0) return;

                const pricePerPerson = Math.ceil(price / participantsCount);

                const statusText = `*📊 STATUS PATUNGAN GRUP*\n\n💰 Target Total: *Rp${price.toLocaleString('id-ID')}*\n👥 Jumlah Anggota: *${participantsCount} orang*\n\n*💵 Patungan Per Orang: Rp${pricePerPerson.toLocaleString('id-ID')}*`;
                await sendBotMessage(chatId, statusText);
            } catch (err) {
                console.error('Error fetching group metadata on !status:', err);
                await sendBotMessage(chatId, '❌ Gagal mengambil data anggota grup saat ini.');
            }
            return;
        }

        // Command: !image
        if (text.startsWith('!image')) {
            if (/^!image\s+(hapus|off|reset|delete)$/i.test(text)) {
                delete groupImages[chatId];
                await sock.sendMessage(chatId, { text: '🗑️ Gambar lampiran bot untuk grup ini telah dihapus. Bot sekarang akan membalas dengan teks biasa.' });
                return;
            }

            const urlMatch = text.match(/^!image\s+(https?:\/\/[^\s]+)/i);
            if (urlMatch) {
                const imageUrl = urlMatch[1];
                groupImages[chatId] = imageUrl;
                if (!globalImage) globalImage = imageUrl;
                await sendBotMessage(chatId, `✅ *Gambar Lampiran Berhasil Diatur dari URL!*\n\nLink: ${imageUrl}\nGambar ini akan otomatis muncul di setiap balasan bot (!status, !setharga, update patungan).`);
                return;
            }

            const targetImageMsg = extractImageMessage(msg);
            if (targetImageMsg) {
                try {
                    const buffer = await downloadMediaMessage(
                        { key: msg.key, message: { imageMessage: targetImageMsg } } as any,
                        'buffer',
                        {},
                        { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
                    );
                    if (buffer && Buffer.isBuffer(buffer)) {
                        const base64Str = `data:image/jpeg;base64,${buffer.toString('base64')}`;
                        groupImages[chatId] = base64Str;
                        if (!globalImage) globalImage = base64Str;
                        await sendBotMessage(chatId, `✅ *Gambar Lampiran Berhasil Disimpan!*\n\nGambar ini (contoh: QRIS / Info Rekening) akan otomatis muncul di setiap balasan bot.`);
                        return;
                    }
                } catch (dlErr) {
                    console.error('Error downloading media for !image:', dlErr);
                    await sock.sendMessage(chatId, { text: '❌ Gagal mengunduh gambar. Silakan kirim ulang foto dengan caption !image atau reply foto dengan !image.' });
                    return;
                }
            }

            const helpText = `🖼️ *PANDUAN PERINTAH !image*\n\nPerintah ini digunakan untuk menambahkan gambar (contoh: QRIS / Info Rekening) yang akan *selalu muncul di semua balasan bot* (!status, !setharga, maupun info patungan otomatis).\n\n*Cara Menggunakan:*\n1️⃣ *Kirim Foto:* Kirim gambar/foto ke grup dengan caption \`!image\`\n2️⃣ *Balas Foto:* Balas (reply) foto yang sudah ada di grup dengan ketik \`!image\`\n3️⃣ *Pakai Link URL:* Ketik \`!image https://contoh.com/qris.jpg\`\n4️⃣ *Hapus Gambar:* Ketik \`!image hapus\` untuk menghapus gambar.`;
            await sendBotMessage(chatId, helpText);
            return;
        }
    });

    sock.ev.on('group-participants.update', async (update: any) => {
        if (update.action === 'add' || update.action === 'remove') {
            await updatePatungan(update.id);
        }
    });

    } finally {
        isStarting = false;
    }
};

const updatePatungan = async (groupId: string) => {
    const price = groupPrices[groupId];
    if (!price) return;

    try {
        const groupMetadata = await sock.groupMetadata(groupId);
        const participantsCount = groupMetadata.participants.length;
        
        if (participantsCount === 0) return;

        const pricePerPerson = Math.ceil(price / participantsCount);

        const text = `*🔄 UPDATE PATUNGAN OTOMATIS*\n\n💰 Target Total: Rp${price.toLocaleString('id-ID')}\n👥 Jumlah Anggota: ${participantsCount}\n\n*💵 Patungan Per Orang: Rp${pricePerPerson.toLocaleString('id-ID')}*`;
        
        await sendBotMessage(groupId, text);
    } catch (error) {
        console.error('Error updating patungan:', error);
    }
}
