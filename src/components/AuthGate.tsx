import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Egg, TrendingUp, ClipboardList, Receipt } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { PWAInstallButton } from './PWAInstallControls';

export const AuthGate: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal masuk dengan akun Google.';
      setErrorMsg(msg);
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

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleLogin}
              disabled={loading}
              className="min-h-[44px] px-6 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {loading ? 'Menghubungkan...' : 'Mulai Kelola Peternakan'}
            </button>
            <PWAInstallButton variant="header" />
            <span className="text-xs text-slate-500">
              Data tersimpan aman di cloud per akun Google Anda
            </span>
          </div>

          {errorMsg && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              {errorMsg}
            </p>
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
