import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Download,
  FileSpreadsheet,
  Pencil,
  Trash2,
  Check,
  X,
  Search,
} from 'lucide-react';
import { DailyProduction, Flock, VALIDATION_LIMITS } from '../types';
import {
  createProduction,
  deleteProduction,
  deleteProductionsBatch,
  ImportBatchResult,
  updateProduction,
} from '../services/farmService';
import { ExcelImportCard } from './ExcelImportCard';
import {
  calculateHDP,
  exportToCSV,
  formatDateID,
  formatNumber,
  getTodayISO,
} from '../utils/format';

interface ProductionPanelProps {
  uid: string;
  flocks: Flock[];
  productions: DailyProduction[];
  openFormSignal?: number;
  onGoToFlocks: () => void;
}

export const ProductionPanel: React.FC<ProductionPanelProps> = ({
  uid,
  flocks,
  productions,
  openFormSignal,
  onGoToFlocks,
}) => {
  const activeFlocks = useMemo(
    () => flocks.filter((f) => f.status === 'aktif'),
    [flocks]
  );

  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [flockId, setFlockId] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayISO());
  const [populationCount, setPopulationCount] = useState<number>(0);
  const [goodEggs, setGoodEggs] = useState<number>(0);
  const [crackedEggs, setCrackedEggs] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [filterFlockId, setFilterFlockId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState<'selected' | 'all' | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (openFormSignal && openFormSignal > 0) {
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openFormSignal]);

  const getDefaultFlockPop = (f: Flock | undefined): number => {
    if (!f) return 0;
    return f.currentPopulation > 0 ? f.currentPopulation : f.initialPopulation;
  };

  const openCreate = () => {
    const defaultFlock = activeFlocks[0];
    setShowImport(false);
    setEditingId(null);
    setFlockId(defaultFlock?.id || '');
    setDate(getTodayISO());
    setPopulationCount(getDefaultFlockPop(defaultFlock));
    setGoodEggs(0);
    setCrackedEggs(0);
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (p: DailyProduction) => {
    setShowImport(false);
    setEditingId(p.id);
    setFlockId(p.flockId);
    setDate(p.date);
    setPopulationCount(p.populationCount);
    setGoodEggs(p.goodEggs);
    setCrackedEggs(p.crackedEggs);
    setFormError(null);
    setShowForm(true);
  };

  const handleFlockChange = (nextFlockId: string) => {
    setFlockId(nextFlockId);
    if (!editingId) {
      const nextFlock = flocks.find((f) => f.id === nextFlockId);
      setPopulationCount(getDefaultFlockPop(nextFlock));
    }
  };

  const selectedFlock = useMemo(
    () => flocks.find((f) => f.id === flockId) || null,
    [flocks, flockId]
  );

  const totalEggsPreview = Math.max(0, goodEggs) + Math.max(0, crackedEggs);
  const hdpPreview = calculateHDP(totalEggsPreview, populationCount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFlock) {
      setFormError('Pilih kandang terlebih dahulu.');
      return;
    }
    if (!VALIDATION_LIMITS.DATE_PATTERN.test(date)) {
      setFormError('Tanggal pencatatan tidak valid.');
      return;
    }
    if (date > getTodayISO()) {
      setFormError('Tanggal pencatatan tidak boleh di masa depan.');
      return;
    }
    if (populationCount <= 0) {
      setFormError('Populasi awal harus lebih dari 0 ekor.');
      return;
    }
    if (goodEggs < 0 || crackedEggs < 0) {
      setFormError('Jumlah telur normal dan telur retak tidak boleh negatif.');
      return;
    }

    // Enforce uq_kandang_tanggal_pencatatan UNIQUE (kandang_id, tanggal_pencatatan)
    const duplicate = productions.find(
      (p) => p.flockId === selectedFlock.id && p.date === date && p.id !== editingId
    );
    if (duplicate) {
      setFormError(
        `Catatan produksi untuk ${selectedFlock.name} pada ${formatDateID(date)} sudah ada. Silakan ubah baris yang sudah tersimpan.`
      );
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        flock: selectedFlock,
        date,
        populationCount,
        goodEggs,
        crackedEggs,
      };
      if (editingId) {
        await updateProduction(editingId, payload);
      } else {
        await createProduction(uid, payload);
      }
      setShowForm(false);
      setEditingId(null);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal menyimpan data produksi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteProduction(id);
    setConfirmDeleteId(null);
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  // Query Riwayat Telur Harian: ORDER BY tanggal_pencatatan DESC, nama_kandang ASC
  const filteredRows = useMemo(() => {
    return productions
      .filter((p) => (filterFlockId === 'all' ? true : p.flockId === filterFlockId))
      .filter((p) => {
        if (!searchTerm.trim()) return true;
        const q = searchTerm.toLowerCase();
        return p.flockName.toLowerCase().includes(q) || p.date.includes(q);
      })
      .sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        return a.flockName.localeCompare(b.flockName);
      });
  }, [productions, filterFlockId, searchTerm]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedVisibleIds = useMemo(
    () => filteredRows.filter((r) => selectedSet.has(r.id)).map((r) => r.id),
    [filteredRows, selectedSet]
  );
  const allFilteredSelected =
    filteredRows.length > 0 && selectedVisibleIds.length === filteredRows.length;
  const someFilteredSelected = selectedVisibleIds.length > 0;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate =
        someFilteredSelected && !allFilteredSelected;
    }
  }, [someFilteredSelected, allFilteredSelected]);

  const toggleSelectAll = () => {
    setBulkDeleteTarget(null);
    if (allFilteredSelected) {
      const visibleSet = new Set(filteredRows.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...filteredRows.map((r) => r.id)]))
      );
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
        ? filteredRows.map((r) => r.id)
        : selectedVisibleIds;
    if (targetIds.length === 0) {
      setBulkDeleteTarget(null);
      return;
    }
    setBulkDeleting(true);
    try {
      const deletedCount = await deleteProductionsBatch(targetIds);
      const removedSet = new Set(targetIds);
      setSelectedIds((prev) => prev.filter((id) => !removedSet.has(id)));
      setBulkDeleteTarget(null);
      setImportNotice(
        `${formatNumber(deletedCount)} catatan produksi harian berhasil dihapus.`
      );
    } finally {
      setBulkDeleting(false);
    }
  };

  const summary = useMemo(() => {
    const totalNormal = filteredRows.reduce((s, r) => s + r.goodEggs, 0);
    const totalCracked = filteredRows.reduce((s, r) => s + r.crackedEggs, 0);
    const totalEggs = filteredRows.reduce((s, r) => s + r.totalEggs, 0);
    const totalPop = filteredRows.reduce((s, r) => s + r.populationCount, 0);
    const avgHdp = totalPop > 0 ? calculateHDP(totalEggs, totalPop) : 0;
    return { totalNormal, totalCracked, totalEggs, avgHdp };
  }, [filteredRows]);

  const handleExport = () => {
    exportToCSV(
      `riwayat-produksi-telur-${getTodayISO()}.csv`,
      [
        'Tanggal',
        'Nama Kandang',
        'Populasi Awal',
        'Telur Normal (btr)',
        'Telur Retak (btr)',
        'Total Telur (btr)',
        'Hen Day (%)',
      ],
      filteredRows.map((r) => [
        r.date,
        r.flockName,
        r.populationCount,
        r.goodEggs,
        r.crackedEggs,
        r.totalEggs,
        r.hdpPercent,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Pencatatan Produksi Telur Harian
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {filteredRows.length} catatan <span aria-hidden="true">·</span> Total{' '}
            <span className="font-mono-num font-semibold text-slate-900">
              {formatNumber(summary.totalEggs)} butir
            </span>{' '}
            ({formatNumber(summary.totalNormal)} normal <span aria-hidden="true">·</span>{' '}
            {formatNumber(summary.totalCracked)} retak){' '}
            <span aria-hidden="true">·</span> Hen Day{' '}
            <span className="font-mono-num font-semibold text-amber-700">
              {formatNumber(summary.avgHdp, 2)}%
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setShowForm(false);
              setImportNotice(null);
              setShowImport((prev) => !prev);
            }}
            disabled={flocks.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Impor Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setShowImport(false);
              openCreate();
            }}
            disabled={activeFlocks.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Catat Produksi
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-900">
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showImport && flocks.length > 0 && (
        <ExcelImportCard
          uid={uid}
          flocks={flocks}
          productions={productions}
          onClose={() => setShowImport(false)}
          onSuccess={(res: ImportBatchResult) => {
            setShowImport(false);
            setImportNotice(
              `Impor Excel selesai: ${res.createdCount} catatan baru ditambahkan, ${res.updatedCount} catatan diperbarui, ${res.skippedCount} catatan dilewati.`
            );
          }}
        />
      )}

      {activeFlocks.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Belum Ada Kandang Berstatus Aktif
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Tambahkan atau aktifkan kandang di menu Data Kandang agar pencatatan
              produksi harian dan perhitungan HDP dapat dilakukan.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToFlocks}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Buka Data Kandang
          </button>
        </div>
      )}

      {showForm && (activeFlocks.length > 0 || editingId) && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? 'Ubah Catatan Produksi Harian' : 'Catat Produksi Telur Harian'}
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
                Tanggal Pencatatan
              </label>
              <input
                type="date"
                required
                max={getTodayISO()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Kandang
              </label>
              <select
                value={flockId}
                onChange={(e) => handleFlockChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                {(editingId ? flocks : activeFlocks).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({formatNumber(f.currentPopulation)} ekor)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Populasi Awal (ekor)
              </label>
              <input
                type="number"
                required
                min={1}
                max={10000000}
                value={populationCount}
                onChange={(e) => setPopulationCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Telur Normal (butir)
              </label>
              <input
                type="number"
                required
                min={0}
                max={10000000}
                value={goodEggs}
                onChange={(e) => setGoodEggs(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Telur Retak (butir)
              </label>
              <input
                type="number"
                required
                min={0}
                max={10000000}
                value={crackedEggs}
                onChange={(e) => setCrackedEggs(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
          </div>

          {/* Live Calculation Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-6">
              <span>
                Total Telur:{' '}
                <strong className="font-mono-num text-slate-900">
                  {formatNumber(totalEggsPreview)} butir
                </strong>
              </span>
              <span>
                Hen Day (%):{' '}
                <strong className="font-mono-num text-amber-700">
                  {formatNumber(hdpPreview, 2)}%
                </strong>
              </span>
            </div>
            <span className="text-slate-500">
              Rumus: (Telur Normal + Telur Retak) / Populasi Awal × 100%
            </span>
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
              {saving
                ? 'Menyimpan...'
                : editingId
                ? 'Simpan Perubahan'
                : 'Simpan Produksi'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Toolbar + Table (Query Riwayat Telur Harian) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari tanggal atau nama kandang..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {someFilteredSelected ? (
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
              filteredRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkDeleteTarget('all')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Semua ({formatNumber(filteredRows.length)})
                </button>
              )
            )}

            {flocks.length > 0 && (
              <select
                aria-label="Filter kandang pada tabel"
                value={filterFlockId}
                onChange={(e) => setFilterFlockId(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                <option value="all">Semua Kandang</option>
                {flocks.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.status === 'aktif' ? 'Aktif' : f.status === 'selesai' ? 'Selesai' : f.status === 'sanitasi' ? 'Sanitasi' : 'Non-aktif'})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {bulkDeleteTarget && (
          <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-red-900">
              {bulkDeleteTarget === 'all'
                ? `Yakin ingin menghapus semua ${formatNumber(filteredRows.length)} catatan produksi yang tampil secara permanen?`
                : `Yakin ingin menghapus ${formatNumber(selectedVisibleIds.length)} catatan produksi yang dipilih secara permanen?`}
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
                        ? filteredRows.length
                        : selectedVisibleIds.length
                    )} Data`}
              </button>
            </div>
          </div>
        )}

        {filteredRows.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada riwayat produksi harian
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Klik tombol Catat Produksi untuk merekam jumlah telur normal, telur retak, dan persentase Hen Day.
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
                      aria-label="Pilih semua produksi yang tampil"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Nama Kandang</th>
                  <th className="py-3 px-4 text-right">Populasi Awal</th>
                  <th className="py-3 px-4 text-right">Telur Normal</th>
                  <th className="py-3 px-4 text-right">Telur Retak</th>
                  <th className="py-3 px-4 text-right">Total Telur</th>
                  <th className="py-3 px-4 text-right">Hen Day (%)</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      selectedSet.has(row.id)
                        ? 'bg-slate-50'
                        : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-2">
                      <input
                        type="checkbox"
                        aria-label={`Pilih produksi ${row.flockName} ${row.date}`}
                        checked={selectedSet.has(row.id)}
                        onChange={() => toggleSelectRow(row.id)}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-900 whitespace-nowrap">
                      {formatDateID(row.date)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {row.flockName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatNumber(row.populationCount)}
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
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                      <span
                        className={
                          row.hdpPercent >= 85
                            ? 'text-emerald-700'
                            : row.hdpPercent >= 70
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }
                      >
                        {formatNumber(row.hdpPercent, 2)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === row.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Konfirmasi hapus"
                            onClick={() => handleDelete(row.id)}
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
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Ubah produksi"
                            onClick={() => openEdit(row)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus produksi"
                            onClick={() => setConfirmDeleteId(row.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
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
