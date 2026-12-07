import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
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

  if (Capacitor.isNativePlatform() || isInstalled) {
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

type HostingTab = 'apk' | 'vercel' | 'firebase';

const ANDROID_PACKAGE_ID = 'com.telurlog.app';

const ANDROID_WORKFLOW_YAML = `name: Build Android APK

on:
  push:
    branches:
      - main
      - master
  workflow_dispatch:

jobs:
  build-apk:
    name: Build TelurLog Android APK
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Verify Android project folder exists
        run: |
          if [ ! -f "android/gradlew" ]; then
            echo "::error::Folder android/ belum ditemukan di repositori. Unggah seluruh folder proyek dari AI Studio (termasuk folder android/ dan capacitor.config.ts) ke GitHub."
            exit 1
          fi

      - name: Set up Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Set up Java 21
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Cache Android debug keystore (persistent SHA-1)
        uses: actions/cache@v4
        with:
          path: ~/.android/debug.keystore
          key: telurlog-android-debug-keystore-v1

      - name: Ensure persistent Android debug keystore exists
        run: |
          mkdir -p ~/.android
          if [ ! -f ~/.android/debug.keystore ]; then
            keytool -genkeypair -v \\
              -keystore ~/.android/debug.keystore \\
              -storepass android \\
              -alias androiddebugkey \\
              -keypass android \\
              -keyalg RSA \\
              -keysize 2048 \\
              -validity 10000 \\
              -dname "CN=TelurLog Debug,O=TelurLog,C=ID"
          fi

      - name: Install npm dependencies
        run: |
          if [ -f package-lock.json ]; then
            npm ci --no-audit --no-fund
          else
            npm install --no-audit --no-fund
          fi

      - name: Restore optional google-services.json from GitHub Secret
        env:
          GOOGLE_SERVICES_JSON_BASE64: \${{ secrets.GOOGLE_SERVICES_JSON_BASE64 }}
        run: |
          if [ -n "$GOOGLE_SERVICES_JSON_BASE64" ]; then
            echo "$GOOGLE_SERVICES_JSON_BASE64" | base64 --decode > android/app/google-services.json
          fi

      - name: Build web assets and sync Capacitor Android
        run: |
          npm run build
          npx cap sync android

      - name: Setup Gradle permissions & build Debug APK
        working-directory: android
        run: |
          chmod +x gradlew
          ./gradlew assembleDebug --no-daemon

      - name: Export APK signing SHA-1 to Job Summary
        run: |
          echo "### TelurLog Android APK Build" >> "$GITHUB_STEP_SUMMARY"
          echo "- Package Name: \\\`com.telurlog.app\\\`" >> "$GITHUB_STEP_SUMMARY"
          echo "" >> "$GITHUB_STEP_SUMMARY"
          echo "#### SHA-1 & SHA-256 untuk Firebase Console (Google Sign-In)" >> "$GITHUB_STEP_SUMMARY"
          echo '\`\`\`text' >> "$GITHUB_STEP_SUMMARY"
          keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android | grep -E "SHA1:|SHA256:" >> "$GITHUB_STEP_SUMMARY"
          echo '\`\`\`' >> "$GITHUB_STEP_SUMMARY"

      - name: Upload TelurLog APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: TelurLog-android-debug
          path: android/app/build/outputs/apk/debug/app-debug.apk
          retention-days: 30`;

export const AndroidPublishGuideModal: React.FC<AndroidPublishGuideModalProps> = ({
  open,
  onClose,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const isNative = Capacitor.isNativePlatform();
  const [hostingTab, setHostingTab] = useState<HostingTab>('apk');
  const [copiedKey, setCopiedKey] = useState<
    'git' | 'firebase' | 'authUrl' | 'apkPkg' | 'capSync' | 'workflowYaml' | null
  >(null);

  if (!open) return null;

  const gitPushCommand = 'git init && git add . && git commit -m "Deploy TelurLog"';
  const firebaseDeployCommand = 'npm run build && firebase deploy --only hosting';
  const capSyncCommand = 'npm run android:sync';
  const freeHostingUrl = `https://${firebaseConfig.projectId}.web.app`;
  const firebaseAuthUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
  const firebaseProjectSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/settings/general`;

  const handleCopy = async (
    key: 'git' | 'firebase' | 'authUrl' | 'apkPkg' | 'capSync' | 'workflowYaml',
    text: string
  ) => {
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
              Aplikasi Android (APK) &amp; Publish Web Gratis
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bangun file APK Android via GitHub Actions atau pasang langsung di HP.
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
            <span>1. Pasang di HP Android (Instan via Chrome atau File APK)</span>
          </div>
          {isNative ? (
            <p className="text-xs text-slate-600 leading-relaxed">
              Anda sedang menjalankan versi aplikasi Android native TelurLog (<span className="font-mono-num text-slate-800">{ANDROID_PACKAGE_ID}</span>). Semua catatan disinkronkan ke akun Google dan cloud TelurLog yang sama dengan versi web.
            </p>
          ) : (
            <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
              <li>
                <strong className="text-slate-900">Cara Cepat (PWA):</strong> Buka URL TelurLog di <strong className="text-slate-900">Google Chrome</strong> HP, lalu ketuk <strong className="text-slate-900">Instal App</strong> atau menu titik tiga (<span className="font-mono-num">⋮</span>) → <strong className="text-slate-900">Instal aplikasi</strong>.
              </li>
              <li>
                <strong className="text-slate-900">Cara File APK Native:</strong> Gunakan tab <strong className="text-slate-900">APK Android</strong> di bawah untuk membangun file <span className="font-mono-num text-slate-800">app-debug.apk</span> gratis lewat GitHub Actions.
              </li>
            </ol>
          )}

          {!isNative && isInstallable && !isInstalled && (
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

        {/* Section 2: APK Build & Free Hosting */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Globe className="w-4 h-4 text-slate-700 shrink-0" />
              <span>2. Build APK Android &amp; Publish Web</span>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setHostingTab('apk')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  hostingTab === 'apk'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                APK Android
              </button>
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
                Firebase
              </button>
            </div>
          </div>

          {hostingTab === 'apk' ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5 text-xs text-amber-950">
                <div className="flex items-center gap-2 font-semibold text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Jika Workflow &ldquo;Android CI&rdquo; Gagal dalam ~12 Detik</span>
                </div>
                <p className="text-amber-900/90 leading-relaxed">
                  Hapus file <span className="font-mono-num text-amber-950">.github/workflows/android.yml</span> bawaan template GitHub (karena mencari Gradle di folder utama, bukan di <span className="font-mono-num text-amber-950">android/</span>). Pastikan seluruh proyek termasuk folder <span className="font-mono-num text-amber-950">android/</span> sudah terunggah ke GitHub, lalu pakai workflow proyek di bawah.
                </p>
              </div>

              <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
                <li>
                  Unduh seluruh proyek dari AI Studio, ekstrak ZIP-nya, lalu unggah <strong className="text-slate-900">semua folder</strong> termasuk <span className="font-mono-num text-slate-800">android/</span> dan <span className="font-mono-num text-slate-800">capacitor.config.ts</span> ke GitHub (paling aman memakai Git agar folder <span className="font-mono-num text-slate-800">.github/</span> ikut terunggah).
                </li>
                <li>
                  Jika folder <span className="font-mono-num text-slate-800">.github/</span> terlewat saat unggah manual lewat browser, buat file baru di GitHub bernama <span className="font-mono-num text-slate-800">.github/workflows/build-android-apk.yml</span> lalu tempel YAML dari tombol <strong className="text-slate-900">Salin Workflow YAML</strong> di bawah.
                </li>
                <li>
                  Buka tab <strong className="text-slate-900">Actions → Build Android APK</strong> hingga selesai hijau, lalu unduh file <strong className="text-slate-900">TelurLog-android-debug</strong> (<span className="font-mono-num text-slate-800">.apk</span>) di bagian <strong className="text-slate-900">Artifacts</strong>.
                </li>
                <li>
                  <strong className="text-slate-900">Aktifkan Login Google di APK (1x):</strong> Buka ringkasan (Summary) run Actions tersebut, salin kode <strong className="text-slate-900">SHA-1</strong>, lalu daftarkan aplikasi Android dengan package <span className="font-mono-num text-slate-800">{ANDROID_PACKAGE_ID}</span> + SHA-1 ke <strong className="text-slate-900">Firebase Console → Project Settings → Add app (Android)</strong>.
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('workflowYaml', ANDROID_WORKFLOW_YAML)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'workflowYaml' ? (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {copiedKey === 'workflowYaml'
                    ? 'YAML Disalin'
                    : 'Salin Workflow YAML'}
                </button>
                <span className="px-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono-num text-slate-900">
                  {ANDROID_PACKAGE_ID}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('apkPkg', ANDROID_PACKAGE_ID)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'apkPkg' ? (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {copiedKey === 'apkPkg' ? 'Disalin' : 'Salin Package'}
                </button>
                <a
                  href={firebaseProjectSettingsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  Firebase Project Settings
                </a>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Perintah sinkronisasi Android Studio (opsional di PC lokal):
                </div>
                <div className="flex items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded-lg px-3 py-2 text-xs font-mono-num">
                  <span className="truncate">{capSyncCommand}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('capSync', capSyncCommand)}
                    className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-sans font-medium bg-slate-800 hover:bg-slate-700 rounded text-white shrink-0"
                  >
                    {copiedKey === 'capSync' ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedKey === 'capSync' ? 'Disalin' : 'Salin'}
                  </button>
                </div>
              </div>
            </div>
          ) : hostingTab === 'vercel' ? (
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
