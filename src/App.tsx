import React, { useEffect, useState } from 'react';
import { QrCode, Smartphone, CheckCircle, Info, KeyRound, Loader2, Image as ImageIcon, Trash2, Upload, MessageSquare, RefreshCw } from 'lucide-react';

interface BotStatus {
  isConnected: boolean;
  qr: string | null;
  pairingCode: string | null;
  activeGroupsCount?: number;
  globalImage?: string | null;
}

export default function App() {
  const [status, setStatus] = useState<BotStatus>({ isConnected: false, qr: null, pairingCode: null });
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isRequestingPair, setIsRequestingPair] = useState(false);
  const [pairError, setPairError] = useState('');
  const [authMethod, setAuthMethod] = useState<'qr' | 'pairing'>('qr');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [isSavingImage, setIsSavingImage] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    const fetchStatus = () => {
      fetch('/api/status')
        .then(res => res.json())
        .then(data => setStatus(data))
        .catch(err => console.error('Error fetching status:', err));
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  const handleRequestPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber) return;
    
    setIsRequestingPair(true);
    setPairError('');
    
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber })
      });
      const data = await res.json();
      if (!data.success) {
        setPairError(data.error || 'Gagal meminta kode pairing');
      }
    } catch (err) {
      setPairError('Terjadi kesalahan koneksi');
    } finally {
      setIsRequestingPair(false);
    }
  };

  const handleResetSession = async () => {
    setIsResetting(true);
    setPairError('');
    try {
      await fetch('/api/reset', { method: 'POST' });
      setStatus({ isConnected: false, qr: null, pairingCode: null });
    } catch (err) {
      console.error('Error resetting session:', err);
    } finally {
      setIsResetting(false);
    }
  };

  const handleSaveGlobalImage = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingImage(true);
    try {
      await fetch('/api/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: imageUrlInput || null })
      });
      setImageUrlInput('');
    } catch (err) {
      console.error('Error saving global image:', err);
    } finally {
      setIsSavingImage(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      setIsSavingImage(true);
      try {
        await fetch('/api/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: reader.result })
        });
      } finally {
        setIsSavingImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteGlobalImage = async () => {
    setIsSavingImage(true);
    try {
      await fetch('/api/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: null })
      });
    } finally {
      setIsSavingImage(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4 font-sans text-zinc-900">
      <div className="max-w-xl w-full bg-white rounded-2xl shadow-xl overflow-hidden border border-zinc-100">
        <div className="p-6 bg-zinc-900 text-white text-center">
          <h1 className="text-2xl font-semibold tracking-tight mb-2">Patungan Bot</h1>
          <p className="text-zinc-400 text-sm">Dashboard WhatsApp Bot Unofficial</p>
        </div>

        <div className="p-8 flex flex-col items-center">
          {status.isConnected ? (
            <div className="flex flex-col items-center animate-in fade-in zoom-in duration-500 w-full">
              <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-4">
                <CheckCircle className="w-10 h-10 text-green-600" />
              </div>
              <h2 className="text-xl font-medium text-zinc-800 mb-1">Bot Terhubung & Aktif</h2>
              <p className="text-zinc-500 text-center text-sm mb-6">Bot siap merespons perintah di grup WhatsApp Anda.</p>

              {/* Stats Bar */}
              <div className="grid grid-cols-2 gap-3 w-full max-w-sm mb-6">
                <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 flex flex-col items-center">
                  <span className="text-xs text-zinc-400 font-medium uppercase tracking-wider mb-1">Grup Aktif</span>
                  <span className="text-lg font-semibold text-zinc-800 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-zinc-500" />
                    {status.activeGroupsCount || 0} Grup
                  </span>
                </div>
                <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 flex flex-col items-center">
                  <span className="text-xs text-zinc-400 font-medium uppercase tracking-wider mb-1">Status Gambar</span>
                  <span className="text-sm font-semibold text-zinc-800 flex items-center gap-1.5 mt-0.5">
                    <ImageIcon className="w-4 h-4 text-zinc-500" />
                    {status.globalImage ? 'Aktif' : 'Teks Saja'}
                  </span>
                </div>
              </div>

              {/* Global Image Configuration */}
              <div className="w-full bg-zinc-50 rounded-xl p-4 border border-zinc-200 text-left">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-zinc-700 uppercase tracking-wider flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-zinc-600" />
                    Gambar Balasan Default (QRIS / Info Rekening)
                  </h4>
                  {status.globalImage && (
                    <button
                      onClick={handleDeleteGlobalImage}
                      disabled={isSavingImage}
                      className="text-xs text-red-600 hover:text-red-700 font-medium flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Hapus
                    </button>
                  )}
                </div>
                <p className="text-xs text-zinc-500 mb-3">
                  Gambar ini akan otomatis disertakan pada <strong>semua reply bot</strong> (<code className="bg-zinc-200 px-1 rounded">!status</code>, <code className="bg-zinc-200 px-1 rounded">!setharga</code>, dan info patungan otomatis).
                </p>

                {status.globalImage ? (
                  <div className="relative rounded-lg overflow-hidden border border-zinc-300 max-h-40 flex items-center justify-center bg-white mb-2">
                    <img src={status.globalImage} alt="Global Default Reply" className="max-h-40 object-contain py-1" />
                  </div>
                ) : null}

                <div className="flex gap-2 items-center">
                  <form onSubmit={handleSaveGlobalImage} className="flex-1 flex gap-2">
                    <input
                      type="url"
                      placeholder="Masukkan URL Gambar (https://...)"
                      value={imageUrlInput}
                      onChange={(e) => setImageUrlInput(e.target.value)}
                      className="flex-1 text-xs px-3 py-2 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-zinc-500"
                    />
                    <button
                      type="submit"
                      disabled={isSavingImage || !imageUrlInput}
                      className="px-3 py-2 bg-zinc-800 text-white text-xs font-medium rounded-lg hover:bg-zinc-700 transition-colors disabled:opacity-50"
                    >
                      Simpan URL
                    </button>
                  </form>

                  <label className="cursor-pointer px-3 py-2 bg-white border border-zinc-300 hover:bg-zinc-100 text-zinc-700 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Foto
                    <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
              </div>
            </div>
          ) : status.pairingCode ? (
             <div className="flex flex-col items-center animate-in fade-in duration-500 w-full">
              <div className="p-6 bg-zinc-50 rounded-xl shadow-inner border border-zinc-200 mb-4 w-full flex items-center justify-center">
                <span className="text-4xl font-mono font-bold tracking-widest text-zinc-800">{status.pairingCode}</span>
              </div>
              <h2 className="text-lg font-medium text-zinc-800 mb-1 flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-zinc-400" />
                Kode Pairing
              </h2>
              <p className="text-zinc-500 text-center text-sm">
                Buka WhatsApp &gt; Perangkat Tertaut &gt; Tautkan dengan nomor telepon, lalu masukkan kode di atas.
              </p>
            </div>
          ) : status.qr ? (
            <div className="flex flex-col items-center animate-in fade-in duration-500 w-full">
              {/* Method Switcher */}
              <div className="flex bg-zinc-100 p-1 rounded-lg mb-6 w-full">
                <button 
                  onClick={() => setAuthMethod('qr')}
                  className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors ${authMethod === 'qr' ? 'bg-white shadow-sm text-zinc-800' : 'text-zinc-500 hover:text-zinc-700'}`}
                >
                  QR Code
                </button>
                <button 
                  onClick={() => setAuthMethod('pairing')}
                  className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors ${authMethod === 'pairing' ? 'bg-white shadow-sm text-zinc-800' : 'text-zinc-500 hover:text-zinc-700'}`}
                >
                  Kode Pairing
                </button>
              </div>

              {authMethod === 'qr' ? (
                <>
                  <div className="p-4 bg-white rounded-xl shadow-sm border border-zinc-100 mb-4">
                    <img src={status.qr} alt="WhatsApp QR Code" className="w-64 h-64 object-contain" />
                  </div>
                  <h2 className="text-lg font-medium text-zinc-800 mb-1 flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-zinc-400" />
                    Scan QR Code
                  </h2>
                  <p className="text-zinc-500 text-center text-sm max-w-[250px]">
                    Buka WhatsApp di HP Anda, pilih Perangkat Tertaut, dan scan QR ini.
                  </p>
                </>
              ) : (
                <div className="w-full max-w-sm">
                  <h2 className="text-lg font-medium text-zinc-800 mb-2 flex items-center gap-2 justify-center">
                    <KeyRound className="w-5 h-5 text-zinc-400" />
                    Tautkan dengan Nomor
                  </h2>
                  <p className="text-zinc-500 text-center text-sm mb-6">
                    Masukkan nomor WhatsApp bot untuk mendapatkan kode pairing.
                  </p>
                  
                  <form onSubmit={handleRequestPairing} className="space-y-4">
                    <div>
                      <input 
                        type="tel" 
                        placeholder="Contoh: 628123456789" 
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        className="w-full px-4 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500"
                        disabled={isRequestingPair}
                      />
                      {pairError && <p className="text-red-500 text-xs mt-1">{pairError}</p>}
                    </div>
                    <button 
                      type="submit" 
                      disabled={isRequestingPair || !phoneNumber}
                      className="w-full bg-zinc-900 text-white font-medium py-2 rounded-lg hover:bg-zinc-800 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isRequestingPair ? (
                        <><Loader2 className="w-4 h-4 animate-spin" /> Meminta Kode...</>
                      ) : (
                        'Dapatkan Kode Pairing'
                      )}
                    </button>
                  </form>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 animate-pulse">
              <Smartphone className="w-12 h-12 text-zinc-300 mb-4" />
              <p className="text-zinc-400 font-medium text-sm">Memuat status bot...</p>
            </div>
          )}

          {!status.isConnected && (
            <div className="mt-6 pt-6 border-t border-zinc-100 w-full max-w-sm flex flex-col items-center text-center">
              <p className="text-xs text-zinc-500 mb-3">
                Mengalami pesan <span className="font-semibold text-zinc-700">"Gagal menautkan perangkat"</span>? Klik tombol di bawah untuk menyegarkan koneksi & kode baru:
              </p>
              <button
                onClick={handleResetSession}
                disabled={isResetting}
                className="w-full py-2 px-4 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 border border-zinc-200 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
                {isResetting ? 'Menyegarkan Sesi...' : 'Segarkan Sesi WhatsApp (Reset)'}
              </button>
            </div>
          )}
        </div>

        <div className="bg-zinc-50 p-6 border-t border-zinc-100">
          <h3 className="font-medium flex items-center gap-2 text-zinc-800 mb-4 text-sm uppercase tracking-wider">
            <Info className="w-4 h-4 text-zinc-600" />
            Daftar Perintah WhatsApp Bot
          </h3>
          <ul className="space-y-3.5 text-xs text-zinc-600">
            <li className="flex gap-3 items-start">
              <span className="w-6 h-6 rounded-full bg-zinc-200 flex items-center justify-center font-semibold text-zinc-800 shrink-0">1</span>
              <div>
                <p className="mb-1 font-medium text-zinc-800">Atur Target Harga Patungan</p>
                <code className="bg-zinc-200 px-2 py-1 rounded text-zinc-900 font-mono text-xs font-semibold">!setharga 300000</code>
                <p className="mt-1 text-zinc-500">Menetapkan target total nominal yang akan dibagi rata ke seluruh anggota grup.</p>
              </div>
            </li>
            <li className="flex gap-3 items-start">
              <span className="w-6 h-6 rounded-full bg-zinc-200 flex items-center justify-center font-semibold text-zinc-800 shrink-0">2</span>
              <div>
                <p className="mb-1 font-medium text-zinc-800">Cek Status & Reply Hasil Patungan</p>
                <code className="bg-zinc-200 px-2 py-1 rounded text-zinc-900 font-mono text-xs font-semibold">!status</code>
                <p className="mt-1 text-zinc-500">Bot langsung membalas rincian harga patungan per orang terbaru berdasarkan jumlah anggota saat ini.</p>
              </div>
            </li>
            <li className="flex gap-3 items-start">
              <span className="w-6 h-6 rounded-full bg-zinc-200 flex items-center justify-center font-semibold text-zinc-800 shrink-0">3</span>
              <div>
                <p className="mb-1 font-medium text-zinc-800">Atur Gambar Balasan (QRIS / Rekening)</p>
                <div className="flex flex-wrap gap-1.5 my-1">
                  <code className="bg-zinc-200 px-1.5 py-0.5 rounded text-zinc-900 font-mono text-xs">!image</code>
                  <code className="bg-zinc-200 px-1.5 py-0.5 rounded text-zinc-900 font-mono text-xs">!image [url]</code>
                  <code className="bg-zinc-200 px-1.5 py-0.5 rounded text-zinc-900 font-mono text-xs">!image hapus</code>
                </div>
                <p className="text-zinc-500">Kirim foto dengan caption <code className="font-semibold">!image</code> atau balas foto dengan <code className="font-semibold">!image</code>. Gambar ini otomatis muncul di semua balasan bot.</p>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
