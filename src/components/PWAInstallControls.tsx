import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import firebaseConfig from '../../firebase-applet-config.json';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header';
  onOpenGuide?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'sidebar',
  onOpenGuide,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    onOpenGuide?.();
  };

  return (
    <>
      {variant === 'header' ? (
        isInstallable || isIOS ? (
          <button
            type="button"
            onClick={handleClick}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>{isIOS ? 'Instal di iOS' : 'Instal App'}</span>
          </button>
        ) : null
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[44px] inline-flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-slate-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
        >
          <span className="inline-flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {isInstallable
                ? 'Instal ke HP Android'
                : isIOS
                ? 'Instal di iPhone / iPad'
                : 'App Android & Publish'}
            </span>
          </span>
        </button>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Instal TelurLog di iPhone / iPad
              </h3>
              <button
                type="button"
                aria-label="Tutup panduan iOS"
                onClick={() => setShowIOSGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-600 space-y-2 list-decimal pl-4 leading-relaxed">
              <li>
                Ketuk tombol <strong className="text-slate-900">Bagikan (Share)</strong> di bilah Safari.
              </li>
              <li>
                Gulir ke bawah lalu pilih{' '}
                <strong className="text-slate-900">Tambah ke Layar Utama</strong>.
              </li>
              <li>
                Ketuk <strong className="text-slate-900">Tambah</strong> agar TelurLog muncul sebagai ikon aplikasi.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};

interface AndroidPublishGuideModalProps {
  open: boolean;
  onClose: () => void;
}

type HostingTab = 'vercel' | 'firebase';

export const AndroidPublishGuideModal: React.FC<AndroidPublishGuideModalProps> = ({
  open,
  onClose,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [hostingTab, setHostingTab] = useState<HostingTab>('vercel');
  const [copiedKey, setCopiedKey] = useState<'git' | 'firebase' | 'authUrl' | null>(null);

  if (!open) return null;

  const gitPushCommand = 'git init && git add . && git commit -m "Deploy TelurLog"';
  const firebaseDeployCommand = 'npm run build && firebase deploy --only hosting';
  const freeHostingUrl = `https://${firebaseConfig.projectId}.web.app`;
  const firebaseAuthUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const handleCopy = async (key: 'git' | 'firebase' | 'authUrl', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Aplikasi Android &amp; Publish Web Gratis
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Panduan pasang di HP Android dan publikasi pribadi tanpa biaya server.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup panduan"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section 1: Android Install */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Smartphone className="w-4 h-4 text-amber-600 shrink-0" />
            <span>1. Cara Pasang sebagai Aplikasi Android</span>
          </div>
          <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
            <li>
              Buka URL TelurLog di browser <strong className="text-slate-900">Google Chrome</strong> pada HP Android Anda.
            </li>
            <li>
              Ketuk tombol <strong className="text-slate-900">Instal App Android</strong> jika muncul, atau tekan ikon titik tiga Chrome (<span className="font-mono-num">⋮</span>) lalu pilih{' '}
              <strong className="text-slate-900">Tambahkan ke layar utama / Instal aplikasi</strong>.
            </li>
            <li>
              TelurLog akan tampil layar penuh tanpa bilah browser dan tetap menyimpan cache data saat sinyal lemah di kandang.
            </li>
          </ol>

          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={install}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              Instal ke HP Sekarang
            </button>
          )}
        </div>

        {/* Section 2: Free Hosting (Vercel & Firebase) */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Globe className="w-4 h-4 text-slate-700 shrink-0" />
              <span>2. Cara Publish Web Gratis</span>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setHostingTab('vercel')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  hostingTab === 'vercel'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Vercel (GitHub)
              </button>
              <button
                type="button"
                onClick={() => setHostingTab('firebase')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  hostingTab === 'firebase'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Firebase Hosting
              </button>
            </div>
          </div>

          {hostingTab === 'vercel' ? (
            <div className="space-y-3">
              <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
                <li>
                  Unduh proyek ini lalu unggah ke repositori <strong className="text-slate-900">GitHub</strong> pribadi Anda (tidak perlu mengisi Environment Variable di Vercel karena konfigurasi Firebase sudah siap).
                </li>
                <li>
                  Masuk ke dashboard <strong className="text-slate-900">Vercel</strong>, klik{' '}
                  <strong className="text-slate-900">Add New → Project</strong>, pilih repositori TelurLog, lalu klik <strong className="text-slate-900">Deploy</strong>. Setiap kali Anda push update ke GitHub, Vercel otomatis memperbarui aplikasi.
                </li>
                <li>
                  Setelah link <span className="font-mono-num text-slate-800">*.vercel.app</span> aktif, buka pengaturan <strong className="text-slate-900">Authorized domains</strong> di Firebase Authentication lalu tambahkan domain Vercel tersebut agar tombol <strong className="text-slate-900">Masuk dengan Google</strong> berfungsi.
                </li>
                <li>
                  Buka link Vercel tersebut di Chrome Android lalu pasang ke Home Screen HP Anda.
                </li>
              </ol>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Perintah awal jika mengunggah ke GitHub via terminal:
                </div>
                <div className="flex items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded-lg px-3 py-2 text-xs font-mono-num">
                  <span className="truncate">{gitPushCommand}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('git', gitPushCommand)}
                    className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-sans font-medium bg-slate-800 hover:bg-slate-700 rounded text-white shrink-0"
                  >
                    {copiedKey === 'git' ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedKey === 'git' ? 'Disalin' : 'Salin'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={firebaseAuthUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  Buka Authorized Domains Firebase
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy('authUrl', firebaseAuthUrl)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {copiedKey === 'authUrl' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'authUrl' ? 'Tautan Disalin' : 'Salin Tautan'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-600 leading-relaxed">
                Konfigurasi hosting gratis sudah disiapkan untuk proyek Firebase Anda (
                <span className="font-mono-num text-slate-800">{freeHostingUrl}</span>
                ). Unduh proyek ini lalu jalankan perintah berikut di terminal:
              </p>
              <div className="flex items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded-lg px-3 py-2 text-xs font-mono-num">
                <span className="truncate">{firebaseDeployCommand}</span>
                <button
                  type="button"
                  onClick={() => handleCopy('firebase', firebaseDeployCommand)}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-sans font-medium bg-slate-800 hover:bg-slate-700 rounded text-white shrink-0"
                >
                  {copiedKey === 'firebase' ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedKey === 'firebase' ? 'Disalin' : 'Salin'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Personal Privacy */}
        <div className="pt-4 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-slate-900">Privasi Penggunaan Pribadi:</span>{' '}
            Semua catatan produksi, harga, penjualan, dan pakan dikunci per akun Google Anda melalui aturan keamanan Firestore, sehingga orang lain tidak dapat melihat data Anda.
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
        >
          Tutup Panduan
        </button>
      </div>
    </div>
  );
};
