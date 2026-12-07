import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import {
  Check,
  ClipboardList,
  Copy,
  Egg,
  ExternalLink,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import { auth, ensureAuthPersistence, googleProvider } from '../firebase';
import { PWAInstallButton } from './PWAInstallControls';
import firebaseConfig from '../../firebase-applet-config.json';

interface AuthGateProps {
  initialError?: {
    code?: string;
    message: string;
  } | null;
}

const ANDROID_PACKAGE_ID = 'com.telurlog.app';

export const AuthGate: React.FC<AuthGateProps> = ({ initialError = null }) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isUnauthorizedDomain, setIsUnauthorizedDomain] = useState(false);
  const [isAndroidConfigError, setIsAndroidConfigError] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);
  const [copiedPackage, setCopiedPackage] = useState(false);

  const isNativePlatform = Capacitor.isNativePlatform();
  const currentHostname =
    typeof window !== 'undefined' ? window.location.hostname : '';
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
  const firebaseProjectSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/settings/general`;

  const applyAuthError = (code: string, rawMsg: string) => {
    const lower = `${code} ${rawMsg}`.toLowerCase();

    if (
      isNativePlatform &&
      (lower.includes('nocredential') ||
        lower.includes('developer_error') ||
        lower.includes('28444') ||
        lower.includes('apiexception: 10') ||
        lower.includes('default_web_client_id') ||
        lower.includes('status code: 10'))
    ) {
      setIsAndroidConfigError(true);
      setErrorMsg(
        'Login Google di APK Android membutuhkan pendaftaran aplikasi Android (SHA-1) pada Firebase Console.'
      );
      return;
    }

    if (
      isNativePlatform &&
      (lower.includes('cancel') ||
        lower.includes('12501') ||
        lower.includes('16'))
    ) {
      setErrorMsg('Login dibatalkan sebelum selesai. Silakan coba masuk kembali.');
      return;
    }

    if (
      code === 'auth/unauthorized-domain' ||
      rawMsg.includes('auth/unauthorized-domain')
    ) {
      setIsUnauthorizedDomain(true);
      setErrorMsg(
        `Domain "${currentHostname}" belum didaftarkan di Authorized domains Firebase Authentication.`
      );
    } else if (code === 'auth/popup-blocked') {
      setErrorMsg(
        'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba masuk lagi.'
      );
    } else if (code === 'auth/popup-closed-by-user') {
      setErrorMsg('Login dibatalkan sebelum selesai. Silakan coba masuk kembali.');
    } else {
      setErrorMsg(rawMsg);
    }
  };

  useEffect(() => {
    if (initialError) {
      applyAuthError(initialError.code || '', initialError.message);
    }
  }, [initialError]);

  const handleCopyHostname = async () => {
    if (!currentHostname) return;
    try {
      await navigator.clipboard.writeText(currentHostname);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCopyPackage = async () => {
    try {
      await navigator.clipboard.writeText(ANDROID_PACKAGE_ID);
      setCopiedPackage(true);
      setTimeout(() => setCopiedPackage(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleLogin = async () => {
    setLoading(true);
    setErrorMsg(null);
    setIsUnauthorizedDomain(false);
    setIsAndroidConfigError(false);

    try {
      await ensureAuthPersistence();

      if (isNativePlatform) {
        let nativeResult;
        try {
          nativeResult = await FirebaseAuthentication.signInWithGoogle();
        } catch (nativeErr) {
          const nativeMsg =
            nativeErr instanceof Error
              ? nativeErr.message.toLowerCase()
              : String(nativeErr || '').toLowerCase();
          if (nativeMsg.includes('unsupported')) {
            nativeResult = await FirebaseAuthentication.signInWithGoogle({
              useCredentialManager: false,
            });
          } else {
            throw nativeErr;
          }
        }

        const idToken = nativeResult.credential?.idToken;
        if (!idToken) {
          throw new Error(
            'Token Google tidak diterima dari perangkat. Pastikan aplikasi Android dan SHA-1 sudah terdaftar di Firebase Console.'
          );
        }

        const credential = GoogleAuthProvider.credential(idToken);
        await signInWithCredential(auth, credential);
        return;
      }

      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      const rawMsg =
        error instanceof Error ? error.message : 'Gagal masuk dengan akun Google.';

      const isTopLevelWindow =
        typeof window !== 'undefined' && window.self === window.top;
      if (
        !isNativePlatform &&
        isTopLevelWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          const redirectCode =
            typeof redirectErr === 'object' &&
            redirectErr !== null &&
            'code' in redirectErr
              ? String((redirectErr as { code?: unknown }).code || '')
              : '';
          const redirectMsg =
            redirectErr instanceof Error
              ? redirectErr.message
              : 'Gagal mengalihkan ke halaman login Google.';
          applyAuthError(redirectCode, redirectMsg);
          return;
        }
      }

      applyAuthError(code, rawMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          TelurLog
        </span>
        <button
          type="button"
          onClick={handleLogin}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          {loading ? 'Memproses...' : 'Masuk dengan Google'}
        </button>
      </header>

      <main className="max-w-5xl mx-auto w-full px-6 py-12 lg:py-20 grid lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-6">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
            Recording Produksi Telur, Penjualan, Harga &amp; Grafik Hen Day Production
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
            Catat hasil panen harian per kandang, pantau persentase Hen Day Production (HDP)
            secara otomatis, kelola harga acuan pasar, dan rekap penjualan serta piutang
            pelanggan dalam satu lembar kerja terpadu.
          </p>

          <div className="pt-2 space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleLogin}
                disabled={loading}
                className="min-h-[44px] px-6 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {loading ? 'Menghubungkan...' : 'Mulai Kelola Peternakan'}
              </button>
              <PWAInstallButton variant="header" />
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Login Google cukup 1x — sesi tersimpan otomatis di browser maupun aplikasi Android (di browser HP, gunakan Chrome utama agar tidak perlu login ulang).
            </p>
          </div>

          {errorMsg && (
            <div className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl p-4 space-y-3">
              <p className="font-medium leading-relaxed">{errorMsg}</p>
              {isUnauthorizedDomain && currentHostname && (
                <div className="space-y-2.5 text-xs text-red-800">
                  <p>
                    Tambahkan domain di bawah ini pada menu{' '}
                    <strong>Authentication → Settings → Authorized domains</strong> di Firebase Console:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1.5 bg-white border border-red-200 rounded-lg font-mono-num text-slate-900">
                      {currentHostname}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyHostname}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-medium text-slate-800 bg-white border border-red-200 rounded-lg hover:bg-red-100/50 transition-colors"
                    >
                      {copiedHost ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedHost ? 'Domain Disalin' : 'Salin Domain'}
                    </button>
                    <a
                      href={firebaseAuthSettingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka Authorized Domains
                    </a>
                  </div>
                </div>
              )}

              {isAndroidConfigError && (
                <div className="space-y-2.5 text-xs text-red-800">
                  <p>
                    Tambahkan aplikasi Android di{' '}
                    <strong>Project Settings → Your apps → Add app (Android)</strong> pada Firebase Console, masukkan package name berikut beserta{' '}
                    <strong>SHA-1</strong> dari ringkasan workflow GitHub Actions:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1.5 bg-white border border-red-200 rounded-lg font-mono-num text-slate-900">
                      {ANDROID_PACKAGE_ID}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPackage}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-medium text-slate-800 bg-white border border-red-200 rounded-lg hover:bg-red-100/50 transition-colors"
                    >
                      {copiedPackage ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedPackage ? 'Package Disalin' : 'Salin Package Name'}
                    </button>
                    <a
                      href={firebaseProjectSettingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka Project Settings Firebase
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          <div className="p-5 flex items-start gap-3.5">
            <ClipboardList className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Recording Produksi Harian
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Pisahkan telur utuh, retak/bentes, dan BS beserta berat (kg), pakan, dan mortalitas per kandang.
              </p>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3.5">
            <TrendingUp className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Grafik Hen Day Production (HDP)
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Perhitungan HDP otomatis dengan garis acuan standar 80% dan puncak 90% per flock.
              </p>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3.5">
            <Egg className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Manajemen Harga Telur
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Catat harga acuan per kg dan per tray untuk mengisi transaksi penjualan secara otomatis.
              </p>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3.5">
            <Receipt className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Penjualan &amp; Kontrol Piutang
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Rekap transaksi tunai, transfer, maupun tempo lengkap dengan ekspor laporan CSV.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 text-center">
        TelurLog · Sistem Pencatatan Ayam Petelur
      </footer>
    </div>
  );
};
