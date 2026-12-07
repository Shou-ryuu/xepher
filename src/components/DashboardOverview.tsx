import React, { useMemo, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import {
  ActiveTab,
  DailyProduction,
  EggPrice,
  EggSale,
  FarmExpense,
  Flock,
} from '../types';
import {
  formatDateID,
  formatIDR,
  formatNumber,
} from '../utils/format';
import { HdpChart } from './HdpChart';
import { seedSampleFarmData } from '../services/farmService';

interface DashboardOverviewProps {
  uid: string;
  flocks: Flock[];
  productions: DailyProduction[];
  sales: EggSale[];
  prices: EggPrice[];
  expenses?: FarmExpense[];
  loadingData: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onQuickLogProduction: () => void;
  onQuickLogSale: () => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  uid,
  flocks,
  productions,
  sales,
  prices,
  expenses = [],
  loadingData,
  onNavigate,
  onQuickLogProduction,
  onQuickLogSale,
}) => {
  const [seeding, setSeeding] = useState(false);

  const sortedProductions = useMemo(
    () =>
      [...productions].sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        return cmp !== 0 ? cmp : a.flockName.localeCompare(b.flockName);
      }),
    [productions]
  );
  const sortedSales = useMemo(
    () => [...sales].sort((a, b) => b.date.localeCompare(a.date)),
    [sales]
  );
  const sortedPrices = useMemo(
    () => [...prices].sort((a, b) => b.date.localeCompare(a.date)),
    [prices]
  );

  const kpis = useMemo(() => {
    const activeFlocks = flocks.filter((f) => f.status === 'aktif');
    const totalPopulation = activeFlocks.reduce((s, f) => s + f.currentPopulation, 0);

    const latestDate = sortedProductions[0]?.date || null;
    const latestProds = latestDate
      ? sortedProductions.filter((p) => p.date === latestDate)
      : [];
    const latestEggs = latestProds.reduce((s, p) => s + p.totalEggs, 0);
    const latestNormal = latestProds.reduce((s, p) => s + p.goodEggs, 0);
    const latestCracked = latestProds.reduce((s, p) => s + p.crackedEggs, 0);
    const latestPop = latestProds.reduce((s, p) => s + p.populationCount, 0);
    const latestHdp = latestPop > 0 ? (latestEggs / latestPop) * 100 : 0;

    const uniqueDates = Array.from(new Set(sortedProductions.map((p) => p.date))).slice(0, 7);
    const last7Prods = sortedProductions.filter((p) => uniqueDates.includes(p.date));
    const avg7Eggs = last7Prods.reduce((s, p) => s + p.totalEggs, 0);
    const avg7Pop = last7Prods.reduce((s, p) => s + p.populationCount, 0);
    const avg7Hdp = avg7Pop > 0 ? (avg7Eggs / avg7Pop) * 100 : 0;

    const totalSoldEggs = sales.reduce((s, x) => s + x.eggCount, 0);
    const totalRevenue = sales.reduce((s, x) => s + x.totalAmount, 0);
    const unpaidTotal = sales
      .filter((s) => s.paymentStatus === 'belum_lunas')
      .reduce((s, x) => s + x.totalAmount, 0);

    const totalExpenses = expenses.reduce((s, e) => s + e.totalAmount, 0);
    const activePrice = sortedPrices[0] || null;

    return {
      totalPopulation,
      activeFlockCount: activeFlocks.length,
      latestDate,
      latestEggs,
      latestNormal,
      latestCracked,
      latestHdp,
      avg7Hdp,
      totalSoldEggs,
      totalRevenue,
      unpaidTotal,
      totalExpenses,
      activePrice,
    };
  }, [flocks, sales, expenses, sortedProductions, sortedPrices]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await seedSampleFarmData(uid);
    } finally {
      setSeeding(false);
    }
  };

  if (loadingData) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-[390px] bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  const isEmpty =
    flocks.length === 0 &&
    productions.length === 0 &&
    sales.length === 0 &&
    prices.length === 0;

  return (
    <div className="space-y-6">
      {isEmpty && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Selamat datang di TelurLog
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Mulai dengan menambahkan data kandang Anda, atau muat data contoh 6 hari untuk
              melihat grafik Hen Day Production (HDP), harga, dan pencatatan penjualan secara langsung.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              {seeding ? 'Memuat Contoh...' : 'Muat Data Contoh'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('flocks')}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Tambah Kandang
            </button>
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Hen Day Production (Terbaru)
          </div>
          <div className="text-2xl font-bold font-mono-num text-amber-700 mt-1">
            {kpis.latestDate ? `${formatNumber(kpis.latestHdp, 2)}%` : '-'}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {kpis.latestDate ? (
              <>
                Rata-rata 7H:{' '}
                <span className="font-mono-num font-medium text-slate-700">
                  {formatNumber(kpis.avg7Hdp, 2)}%
                </span>{' '}
                · {formatNumber(kpis.totalPopulation)} ekor
              </>
            ) : (
              `${kpis.activeFlockCount} kandang · ${formatNumber(kpis.totalPopulation)} ekor`
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Panen Telur Terbaru
          </div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {kpis.latestDate ? `${formatNumber(kpis.latestEggs)} btr` : '-'}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {kpis.latestDate ? (
              <>
                <span className="font-mono-num font-medium text-slate-700">
                  {formatNumber(kpis.latestNormal)} normal
                </span>{' '}
                · {formatNumber(kpis.latestCracked)} retak ·{' '}
                {formatDateID(kpis.latestDate)}
              </>
            ) : (
              'Belum ada panen tercatat'
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Harga Acuan Normal / Butir
          </div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {kpis.activePrice ? formatIDR(kpis.activePrice.normalPricePerEgg) : '-'}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {kpis.activePrice ? (
              <>
                Tanggung:{' '}
                <span className="font-mono-num font-medium text-slate-700">
                  {formatIDR(kpis.activePrice.mediumPricePerEgg)}
                </span>{' '}
                · Kecil {formatIDR(kpis.activePrice.smallPricePerEgg)}
              </>
            ) : (
              'Atur harga di menu Harga Telur'
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Omzet Penjualan
          </div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {formatIDR(kpis.totalRevenue)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            Terjual{' '}
            <span className="font-mono-num font-medium text-slate-700">
              {formatNumber(kpis.totalSoldEggs)} butir
            </span>
            {kpis.totalExpenses > 0 && (
              <>
                {' '}
                ·{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('expenses')}
                  className="text-slate-700 hover:underline font-medium font-mono-num"
                >
                  Biaya {formatIDR(kpis.totalExpenses)}
                </button>
              </>
            )}
            {kpis.unpaidTotal > 0 && (
              <>
                {' '}
                ·{' '}
                <span className="text-red-700 font-medium font-mono-num">
                  Piutang {formatIDR(kpis.unpaidTotal)}
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Main Focal Anchor: Interactive HDP / Eggs / Price Chart */}
      <HdpChart
        productions={productions}
        prices={prices}
        flocks={flocks}
        onQuickLogProduction={onQuickLogProduction}
      />

      {/* Recent Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Productions */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Riwayat Telur Harian Terakhir
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onQuickLogProduction}
                className="text-xs font-medium text-slate-900 hover:underline whitespace-nowrap"
              >
                + Catat
              </button>
              <button
                type="button"
                onClick={() => onNavigate('production')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
              >
                Semua
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {sortedProductions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada catatan produksi harian.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Tanggal</th>
                    <th className="py-2.5 px-4">Kandang</th>
                    <th className="py-2.5 px-4 text-right">Normal</th>
                    <th className="py-2.5 px-4 text-right">Retak</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">HDP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedProductions.slice(0, 6).map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                        {formatDateID(row.date)}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {row.flockName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                        {formatNumber(row.goodEggs)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-500">
                        {formatNumber(row.crackedEggs)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                        {formatNumber(row.totalEggs)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-amber-700">
                        {formatNumber(row.hdpPercent, 2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Sales */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Transaksi Penjualan Terakhir
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onQuickLogSale}
                className="text-xs font-medium text-slate-900 hover:underline whitespace-nowrap"
              >
                + Jual
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
              >
                Semua
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {sortedSales.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada transaksi penjualan telur.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Tanggal</th>
                    <th className="py-2.5 px-4">Pembeli</th>
                    <th className="py-2.5 px-4">Kategori</th>
                    <th className="py-2.5 px-4 text-right">Butir</th>
                    <th className="py-2.5 px-4 text-right">Nominal</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedSales.slice(0, 6).map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                        {formatDateID(sale.date)}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 truncate max-w-[130px]">
                        {sale.buyerName}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 truncate max-w-[110px]">
                        {sale.eggCategory === 'Custom'
                          ? sale.customCategoryName || 'Custom'
                          : sale.eggCategory}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                        {formatNumber(sale.eggCount)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                        {formatIDR(sale.totalAmount)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <span
                          className={`font-medium ${
                            sale.paymentStatus === 'lunas'
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }`}
                        >
                          {sale.paymentStatus === 'lunas' ? 'Lunas' : 'Tempo'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
