import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Download, Trash2, Check, X } from 'lucide-react';
import { EggCategoryItem, EggPrice, VALIDATION_LIMITS } from '../types';
import {
  createPrice,
  deletePrice,
  deletePricesBatch,
} from '../services/farmService';
import {
  exportToCSV,
  formatDateID,
  formatIDR,
  formatNumber,
  getTodayISO,
} from '../utils/format';
import { CategoryManager } from './CategoryManager';

interface PricePanelProps {
  uid: string;
  prices: EggPrice[];
  eggCategories: EggCategoryItem[];
}

export const PricePanel: React.FC<PricePanelProps> = ({
  uid,
  prices,
  eggCategories,
}) => {
  const sortedPrices = useMemo(
    () => [...prices].sort((a, b) => b.date.localeCompare(a.date)),
    [prices]
  );

  const latest = sortedPrices[0] || null;
  const previous = sortedPrices[1] || null;

  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(getTodayISO());
  const [normalPricePerEgg, setNormalPricePerEgg] = useState<number>(
    latest?.normalPricePerEgg || 1750
  );
  const [mediumPricePerEgg, setMediumPricePerEgg] = useState<number>(
    latest?.mediumPricePerEgg || 1600
  );
  const [smallPricePerEgg, setSmallPricePerEgg] = useState<number>(
    latest?.smallPricePerEgg || 1400
  );
  const [customPricePerEgg, setCustomPricePerEgg] = useState<number>(
    latest?.customPricePerEgg || 1400
  );
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState<'selected' | 'all' | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedVisibleIds = useMemo(
    () => sortedPrices.filter((p) => selectedSet.has(p.id)).map((p) => p.id),
    [sortedPrices, selectedSet]
  );
  const allSelected =
    sortedPrices.length > 0 && selectedVisibleIds.length === sortedPrices.length;
  const someSelected = selectedVisibleIds.length > 0;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [someSelected, allSelected]);

  const toggleSelectAll = () => {
    setBulkDeleteTarget(null);
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(sortedPrices.map((p) => p.id));
    }
  };

  const toggleSelectRow = (id: string) => {
    setBulkDeleteTarget(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDelete = async () => {
    const targetIds =
      bulkDeleteTarget === 'all'
        ? sortedPrices.map((p) => p.id)
        : selectedVisibleIds;
    if (targetIds.length === 0) {
      setBulkDeleteTarget(null);
      return;
    }
    setBulkDeleting(true);
    try {
      await deletePricesBatch(targetIds);
      const removedSet = new Set(targetIds);
      setSelectedIds((prev) => prev.filter((id) => !removedSet.has(id)));
      setBulkDeleteTarget(null);
    } finally {
      setBulkDeleting(false);
    }
  };

  const openCreate = () => {
    setDate(getTodayISO());
    setNormalPricePerEgg(latest?.normalPricePerEgg || 1750);
    setMediumPricePerEgg(latest?.mediumPricePerEgg || 1600);
    setSmallPricePerEgg(latest?.smallPricePerEgg || 1400);
    setCustomPricePerEgg(latest?.customPricePerEgg || 1400);
    setNotes('');
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!VALIDATION_LIMITS.DATE_PATTERN.test(date)) {
      setFormError('Format tanggal tidak valid.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await createPrice(uid, {
        date,
        normalPricePerEgg,
        mediumPricePerEgg,
        smallPricePerEgg,
        customPricePerEgg,
        notes,
      });
      setShowForm(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Gagal menyimpan harga.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deletePrice(id);
    setConfirmDeleteId(null);
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const normalDelta =
    latest && previous ? latest.normalPricePerEgg - previous.normalPricePerEgg : 0;

  const handleExport = () => {
    exportToCSV(
      `riwayat-harga-telur-per-butir-${getTodayISO()}.csv`,
      [
        'Tanggal Berlaku',
        'Normal (Rp/butir)',
        'Tanggung (Rp/butir)',
        'Kecil (Rp/butir)',
        'Custom (Rp/butir)',
        'Catatan',
      ],
      sortedPrices.map((p) => [
        p.date,
        p.normalPricePerEgg,
        p.mediumPricePerEgg,
        p.smallPricePerEgg,
        p.customPricePerEgg,
        p.notes,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Kategori &amp; Harga Telur (Per Butir)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Atur daftar kategori telur kapan saja tanpa mengubah riwayat penjualan, serta catat histori harga pasar per butir.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            disabled={sortedPrices.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Perbarui Harga
          </button>
        </div>
      </div>

      {/* Editable Master Egg Categories */}
      <CategoryManager
        uid={uid}
        eggCategories={eggCategories}
        latestPrice={latest}
      />

      {/* Current Active Price Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Kategori Normal / Butir</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {latest ? formatIDR(latest.normalPricePerEgg) : '-'}
          </div>
          <div className="text-xs mt-1 text-slate-500">
            {normalDelta !== 0 ? (
              <span className={normalDelta > 0 ? 'text-emerald-700' : 'text-red-700'}>
                {normalDelta > 0 ? `+${formatIDR(normalDelta)}` : formatIDR(normalDelta)} dari
                sebelumnya
              </span>
            ) : latest ? (
              `Berlaku ${formatDateID(latest.date)}`
            ) : (
              'Belum ditetapkan'
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Kategori Tanggung / Butir</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {latest ? formatIDR(latest.mediumPricePerEgg) : '-'}
          </div>
          <div className="text-xs mt-1 text-slate-500">Ukuran sedang / tanggung</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Kategori Kecil / Butir</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {latest ? formatIDR(latest.smallPricePerEgg) : '-'}
          </div>
          <div className="text-xs mt-1 text-slate-500">Ukuran kecil / pullet</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Kategori Custom / Butir</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {latest ? formatIDR(latest.customPricePerEgg) : '-'}
          </div>
          <div className="text-xs mt-1 text-slate-500">Acuan default kategori Custom</div>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Input Harga Acuan Telur per Butir
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-sm text-slate-500 hover:text-slate-900"
            >
              Tutup
            </button>
          </div>

          {formError && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal Berlaku
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Normal / Butir (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={normalPricePerEgg}
                onChange={(e) => setNormalPricePerEgg(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggung / Butir (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={mediumPricePerEgg}
                onChange={(e) => setMediumPricePerEgg(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Kecil / Butir (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={smallPricePerEgg}
                onChange={(e) => setSmallPricePerEgg(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Custom / Butir (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={customPricePerEgg}
                onChange={(e) => setCustomPricePerEgg(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Catatan Kondisi Pasar
            </label>
            <input
              type="text"
              maxLength={VALIDATION_LIMITS.NOTES_MAX}
              placeholder="Contoh: Harga kandang per butir per kategori"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {saving ? 'Menyimpan...' : 'Simpan Harga'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {sortedPrices.length > 0 && (
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700">
              Riwayat Harga Acuan ({formatNumber(sortedPrices.length)})
            </span>
            {someSelected ? (
              <div className="inline-flex items-center gap-2">
                <span className="text-xs font-medium text-slate-700 font-mono-num">
                  {formatNumber(selectedVisibleIds.length)} dipilih
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    setBulkDeleteTarget(null);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg transition-colors"
                >
                  Batal Pilih
                </button>
                <button
                  type="button"
                  onClick={() => setBulkDeleteTarget('selected')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Terpilih ({formatNumber(selectedVisibleIds.length)})
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setBulkDeleteTarget('all')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Semua ({formatNumber(sortedPrices.length)})
              </button>
            )}
          </div>
        )}

        {bulkDeleteTarget && (
          <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-red-900">
              {bulkDeleteTarget === 'all'
                ? `Yakin ingin menghapus semua ${formatNumber(sortedPrices.length)} riwayat harga secara permanen?`
                : `Yakin ingin menghapus ${formatNumber(selectedVisibleIds.length)} riwayat harga yang dipilih secara permanen?`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={() => setBulkDeleteTarget(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={handleConfirmBulkDelete}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {bulkDeleting
                  ? 'Menghapus...'
                  : `Ya, Hapus ${formatNumber(
                      bulkDeleteTarget === 'all'
                        ? sortedPrices.length
                        : selectedVisibleIds.length
                    )} Data`}
              </button>
            </div>
          </div>
        )}

        {sortedPrices.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada histori harga telur per butir
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Tambahkan harga acuan per butir untuk setiap kategori agar transaksi penjualan dapat menghitung total tagihan secara otomatis.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="Pilih semua riwayat harga"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">Tanggal Berlaku</th>
                  <th className="py-3 px-4 text-right">Normal / Butir</th>
                  <th className="py-3 px-4 text-right">Tanggung / Butir</th>
                  <th className="py-3 px-4 text-right">Kecil / Butir</th>
                  <th className="py-3 px-4 text-right">Custom / Butir</th>
                  <th className="py-3 px-4">Catatan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedPrices.map((p, idx) => (
                  <tr
                    key={p.id}
                    className={`transition-colors ${
                      selectedSet.has(p.id)
                        ? 'bg-slate-50'
                        : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-2">
                      <input
                        type="checkbox"
                        aria-label={`Pilih harga ${p.date}`}
                        checked={selectedSet.has(p.id)}
                        onChange={() => toggleSelectRow(p.id)}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-900 whitespace-nowrap">
                      {formatDateID(p.date)}
                      {idx === 0 && (
                        <span className="ml-2 font-sans text-xs font-semibold text-emerald-700">
                          Aktif
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {formatIDR(p.normalPricePerEgg)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatIDR(p.mediumPricePerEgg)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatIDR(p.smallPricePerEgg)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatIDR(p.customPricePerEgg)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 text-xs max-w-[220px] truncate">
                      {p.notes || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === p.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Konfirmasi hapus"
                            onClick={() => handleDelete(p.id)}
                            className="p-1.5 text-white bg-red-600 rounded hover:bg-red-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Batal hapus"
                            onClick={() => setConfirmDeleteId(null)}
                            className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label="Hapus harga"
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
