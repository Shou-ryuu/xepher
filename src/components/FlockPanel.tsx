import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  AlertTriangle,
  Archive,
  RotateCcw,
  WifiOff,
  History,
} from 'lucide-react';
import {
  DailyProduction,
  Flock,
  FlockStatus,
  VALIDATION_LIMITS,
} from '../types';
import {
  closeFlockCycle,
  createFlock,
  deleteFlock,
  FlockInput,
  startNewCycleFromSanitasi,
  updateFlock,
} from '../services/farmService';
import {
  calculateCurrentAgeDays,
  calculateDepletionPercent,
  formatAgeWeeksAndDays,
  formatDateID,
  formatNumber,
  getTodayISO,
  getYesterdayISO,
} from '../utils/format';

interface FlockPanelProps {
  uid: string;
  flocks: Flock[];
  productions: DailyProduction[];
  isOnline: boolean;
}

type AgeUnit = 'weeks' | 'days';
type FlockViewTab = 'active' | 'history';

const STATUS_LABEL: Record<FlockStatus, string> = {
  aktif: 'Aktif Berproduksi',
  sanitasi: 'Istirahat / Sanitasi',
  selesai: 'Siklus Selesai',
  non_aktif: 'Non-aktif',
};

const emptyForm = (): FlockInput => ({
  name: '',
  chickInDate: getTodayISO(),
  entryAgeDays: 112,
  initialPopulation: 2000,
  currentPopulation: 2000,
  status: 'aktif',
});

export const FlockPanel: React.FC<FlockPanelProps> = ({
  uid,
  flocks,
  productions,
  isOnline,
}) => {
  const [viewTab, setViewTab] = useState<FlockViewTab>('active');
  const [showForm, setShowForm] = useState(false);
  const [editingFlock, setEditingFlock] = useState<Flock | null>(null);
  const [startingFromSanitasi, setStartingFromSanitasi] = useState<Flock | null>(null);

  const [form, setForm] = useState<FlockInput>(emptyForm());
  const [ageUnit, setAgeUnit] = useState<AgeUnit>('weeks');
  const [ageInputValue, setAgeInputValue] = useState<number>(16);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [closingCycleFlock, setClosingCycleFlock] = useState<Flock | null>(null);
  const [inspectCycle, setInspectCycle] = useState<Flock | null>(null);

  const activeAndSanitasiFlocks = useMemo(
    () => flocks.filter((f) => f.status !== 'selesai'),
    [flocks]
  );

  const archivedCycles = useMemo(
    () =>
      flocks
        .filter((f) => f.status === 'selesai')
        .sort((a, b) => (b.closedAtDate || '').localeCompare(a.closedAtDate || '')),
    [flocks]
  );

  const todayISO = getTodayISO();

  const openCreate = () => {
    if (!isOnline) return;
    setEditingFlock(null);
    setStartingFromSanitasi(null);
    const base = emptyForm();
    setForm(base);
    setAgeUnit('weeks');
    setAgeInputValue(16);
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (flock: Flock) => {
    if (!isOnline) return;
    setEditingFlock(flock);
    setStartingFromSanitasi(null);
    setForm({
      name: flock.name,
      chickInDate: flock.chickInDate,
      entryAgeDays: flock.entryAgeDays,
      initialPopulation: flock.initialPopulation,
      currentPopulation: flock.currentPopulation,
      status: flock.status,
    });
    if (flock.entryAgeDays % 7 === 0) {
      setAgeUnit('weeks');
      setAgeInputValue(Math.floor(flock.entryAgeDays / 7));
    } else {
      setAgeUnit('days');
      setAgeInputValue(flock.entryAgeDays);
    }
    setFormError(null);
    setShowForm(true);
  };

  const openNewCycleFromSanitasi = (sanitasiFlock: Flock) => {
    if (!isOnline) return;
    setEditingFlock(null);
    setStartingFromSanitasi(sanitasiFlock);
    setForm({
      name: sanitasiFlock.name,
      chickInDate: getTodayISO(),
      entryAgeDays: 112,
      initialPopulation: 2000,
      currentPopulation: 2000,
      status: 'aktif',
    });
    setAgeUnit('weeks');
    setAgeInputValue(16);
    setFormError(null);
    setShowForm(true);
  };

  const handleAgeValueChange = (val: number, unit: AgeUnit) => {
    const safeVal = Math.max(0, Math.round(val || 0));
    setAgeInputValue(safeVal);
    const days = unit === 'weeks' ? safeVal * 7 : safeVal;
    setForm((prev) => ({ ...prev, entryAgeDays: days }));
  };

  const handleUnitToggle = (nextUnit: AgeUnit) => {
    if (nextUnit === ageUnit) return;
    setAgeUnit(nextUnit);
    if (nextUnit === 'days') {
      setAgeInputValue(form.entryAgeDays);
    } else {
      const weeks = Math.round(form.entryAgeDays / 7);
      setAgeInputValue(weeks);
      setForm((prev) => ({ ...prev, entryAgeDays: weeks * 7 }));
    }
  };

  const editingFlockProductions = useMemo(() => {
    if (!editingFlock) return [];
    return productions.filter((p) => p.flockId === editingFlock.id);
  }, [editingFlock, productions]);

  const previewAgeText = useMemo(() => {
    const days = calculateCurrentAgeDays(form.chickInDate, form.entryAgeDays, todayISO);
    return formatAgeWeeksAndDays(days);
  }, [form.chickInDate, form.entryAgeDays, todayISO]);

  const livePopPreview = editingFlock
    ? Math.max(0, Number(form.currentPopulation ?? 0))
    : form.status === 'sanitasi'
    ? 0
    : Math.max(0, Number(form.initialPopulation ?? 0));

  const validateForm = (): string | null => {
    const cleanName = form.name.trim();
    if (!cleanName) return 'Nama kandang wajib diisi.';
    if (cleanName.length > VALIDATION_LIMITS.FLOCK_NAME_MAX) {
      return `Nama kandang maksimal ${VALIDATION_LIMITS.FLOCK_NAME_MAX} karakter.`;
    }
    const duplicate = activeAndSanitasiFlocks.find(
      (f) =>
        f.name.trim().toLowerCase() === cleanName.toLowerCase() &&
        f.id !== editingFlock?.id &&
        f.id !== startingFromSanitasi?.id &&
        (f.status === 'aktif' || f.status === 'sanitasi')
    );
    if (duplicate && (form.status === 'aktif' || form.status === 'sanitasi')) {
      return `Nama kandang "${cleanName}" sudah digunakan oleh kandang aktif lain.`;
    }
    if (!VALIDATION_LIMITS.DATE_PATTERN.test(form.chickInDate)) {
      return 'Format tanggal masuk tidak valid.';
    }
    if (form.chickInDate > todayISO) {
      return 'Tanggal masuk tidak boleh melebihi tanggal hari ini.';
    }
    if (form.status !== 'sanitasi' && form.initialPopulation <= 0) {
      return 'Populasi awal harus lebih dari 0 ekor.';
    }
    if (editingFlock && Number(form.currentPopulation ?? 0) < 0) {
      return 'Populasi hidup tidak boleh bernilai negatif.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setFormError('Perubahan data master kandang memerlukan koneksi internet.');
      return;
    }
    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (startingFromSanitasi) {
        await startNewCycleFromSanitasi(startingFromSanitasi, form);
      } else if (editingFlock) {
        await updateFlock(editingFlock, form, editingFlockProductions);
      } else {
        await createFlock(uid, form);
      }
      setShowForm(false);
      setEditingFlock(null);
      setStartingFromSanitasi(null);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal menyimpan data kandang.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCloseCycle = async () => {
    if (!closingCycleFlock || !isOnline) return;
    setSaving(true);
    try {
      await closeFlockCycle(uid, closingCycleFlock);
      setClosingCycleFlock(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isOnline) return;
    await deleteFlock(id);
    setConfirmDeleteId(null);
  };

  const totalLive = activeAndSanitasiFlocks
    .filter((f) => f.status === 'aktif')
    .reduce((acc, f) => acc + f.currentPopulation, 0);
  const activeCount = activeAndSanitasiFlocks.filter((f) => f.status === 'aktif').length;

  return (
    <div className="space-y-6">
      {/* Header + Segmented View Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Manajemen Data Kandang &amp; Flok
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {activeCount} kandang aktif <span aria-hidden="true">·</span> Total populasi hidup{' '}
            <span className="font-mono-num font-semibold text-slate-900">
              {formatNumber(totalLive)} ekor
            </span>{' '}
            <span aria-hidden="true">·</span> {archivedCycles.length} siklus diarsipkan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewTab('active')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewTab === 'active'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Kandang
            </button>
            <button
              type="button"
              onClick={() => setViewTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewTab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Riwayat Siklus ({archivedCycles.length})
            </button>
          </div>

          <button
            type="button"
            onClick={openCreate}
            disabled={!isOnline}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Kandang
          </button>
        </div>
      </div>

      {/* Offline Notice Banner */}
      {!isOnline && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-amber-900">
          <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Mode Offline Aktif.</span> Daftar kandang dan
            angka populasi hidup tetap dapat dibaca dari cache lokal, namun penambahan atau
            perubahan data master kandang memerlukan koneksi internet.
          </div>
        </div>
      )}

      {/* Add / Edit / New Cycle Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {startingFromSanitasi
                ? `Mulai Siklus Baru — ${startingFromSanitasi.name}`
                : editingFlock
                ? `Ubah Data Kandang — ${editingFlock.name}`
                : 'Tambah Kandang & Siklus Flok Baru'}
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Kandang (maks. 50 karakter)
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.FLOCK_NAME_MAX}
                placeholder="Contoh: Kandang A-01"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Tanggal Masuk (Chick-In)
                </label>
                <div className="inline-flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, chickInDate: getTodayISO() })}
                    className="text-slate-600 hover:text-slate-900 underline"
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, chickInDate: getYesterdayISO() })}
                    className="text-slate-600 hover:text-slate-900 underline"
                  >
                    Kemarin
                  </button>
                </div>
              </div>
              <input
                type="date"
                required
                max={todayISO}
                value={form.chickInDate}
                onChange={(e) => setForm({ ...form, chickInDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Status Kandang
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as FlockStatus })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                <option value="aktif">Aktif Berproduksi</option>
                <option value="sanitasi">Istirahat / Sanitasi</option>
                <option value="non_aktif">Non-aktif</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Umur Saat Masuk
                </label>
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleUnitToggle('weeks')}
                    className={`px-2 py-0.5 rounded font-medium ${
                      ageUnit === 'weeks'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Minggu
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnitToggle('days')}
                    className={`px-2 py-0.5 rounded font-medium ${
                      ageUnit === 'days'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Hari
                  </button>
                </div>
              </div>
              <input
                type="number"
                required
                min={0}
                max={ageUnit === 'weeks' ? 520 : 3650}
                value={ageInputValue}
                onChange={(e) => handleAgeValueChange(Number(e.target.value), ageUnit)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
              <span className="block text-[11px] text-slate-500 mt-1 font-mono-num">
                Disimpan sebagai {form.entryAgeDays} hari
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Populasi Awal (ekor)
              </label>
              <input
                type="number"
                required
                min={form.status === 'sanitasi' ? 0 : 1}
                max={10000000}
                value={form.initialPopulation}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setForm((prev) => ({
                    ...prev,
                    initialPopulation: val,
                    currentPopulation: editingFlock ? prev.currentPopulation : val,
                  }));
                }}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
              <span className="block text-[11px] text-slate-500 mt-1 font-mono-num">
                Terformat: {formatNumber(form.initialPopulation)} ekor
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {editingFlock
                  ? 'Populasi Hidup Terkini (ekor)'
                  : 'Populasi Hidup Terkini (Otomatis)'}
              </label>
              {editingFlock ? (
                <input
                  type="number"
                  required
                  min={0}
                  max={10000000}
                  value={form.currentPopulation ?? 0}
                  onChange={(e) =>
                    setForm({ ...form, currentPopulation: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              ) : (
                <div className="px-3 py-2 text-sm font-mono-num font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-900">
                  {formatNumber(livePopPreview)} ekor
                </div>
              )}
              <span className="block text-[11px] text-slate-500 mt-1">
                {editingFlock
                  ? 'Dapat diperbarui langsung sesuai jumlah ayam hidup terkini'
                  : 'Sama dengan Populasi Awal saat kandang baru dibuat'}
              </span>
            </div>
          </div>

          {/* Automatic System Preview Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-3">
            <span>
              Pratinjau Sistem: Per hari ini, ayam berumur{' '}
              <strong className="text-slate-900">{previewAgeText}</strong> dengan populasi
              hidup{' '}
              <strong className="font-mono-num text-slate-900">
                {formatNumber(livePopPreview)} ekor
              </strong>
              .
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || !isOnline}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {saving
                ? 'Menyimpan...'
                : startingFromSanitasi
                ? 'Aktifkan Siklus Baru'
                : editingFlock
                ? 'Simpan Perubahan'
                : 'Simpan Kandang'}
            </button>
          </div>
        </form>
      )}

      {/* VIEW 1: Active / Sanitasi / Non-aktif Kandang Cards */}
      {viewTab === 'active' && (
        <>
          {activeAndSanitasiFlocks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada data kandang terdaftar
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tambahkan kandang beserta data chick-in agar pencatatan produksi dan HDP berjalan akurat.
              </p>
              <button
                type="button"
                onClick={openCreate}
                disabled={!isOnline}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                Tambah Kandang Pertama
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {activeAndSanitasiFlocks.map((flock) => {
                const ageDays = calculateCurrentAgeDays(
                  flock.chickInDate,
                  flock.entryAgeDays,
                  todayISO
                );
                const ageLabel = formatAgeWeeksAndDays(ageDays);
                const depletion = calculateDepletionPercent(
                  flock.initialPopulation,
                  flock.currentPopulation
                );
                const survivalPct =
                  flock.initialPopulation > 0
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          (flock.currentPopulation / flock.initialPopulation) * 100
                        )
                      )
                    : 0;
                const prodCount = productions.filter(
                  (p) => p.flockId === flock.id
                ).length;

                const depletionWarning =
                  depletion > 5
                    ? 'high'
                    : depletion > 3
                    ? 'medium'
                    : 'normal';

                return (
                  <article
                    key={flock.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-4">
                      {/* Card Top */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {flock.name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Masuk {formatDateID(flock.chickInDate)}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                            flock.status === 'aktif'
                              ? 'text-emerald-700'
                              : flock.status === 'sanitasi'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {STATUS_LABEL[flock.status]}
                        </span>
                      </div>

                      {flock.status === 'sanitasi' ? (
                        <div className="py-4 border-y border-slate-100 text-xs text-slate-600 space-y-1">
                          <p>
                            Populasi hidup saat ini:{' '}
                            <strong className="font-mono-num text-slate-900">
                              {formatNumber(flock.currentPopulation)} ekor
                            </strong>
                          </p>
                          <p className="text-slate-500">
                            Kandang sedang kosong untuk pembersihan dan sanitasi sebelum
                            chick-in siklus berikutnya.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3 pt-1">
                          <div className="flex items-baseline justify-between text-xs border-t border-slate-100 pt-3">
                            <span className="text-slate-500">Umur Saat Ini</span>
                            <span className="font-semibold text-slate-900 font-mono-num">
                              {ageLabel}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-baseline justify-between text-xs">
                              <span className="text-slate-500">
                                Populasi Hidup / Awal
                              </span>
                              <span className="font-mono-num font-semibold text-slate-900">
                                {formatNumber(flock.currentPopulation)} /{' '}
                                {formatNumber(flock.initialPopulation)} ekor
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  depletionWarning === 'high'
                                    ? 'bg-red-600'
                                    : depletionWarning === 'medium'
                                    ? 'bg-amber-500'
                                    : 'bg-slate-900'
                                }`}
                                style={{ width: `${survivalPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-xs pt-1">
                            <span className="text-slate-500">
                              {prodCount} catatan produksi
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 font-mono-num font-semibold ${
                                depletionWarning === 'high'
                                  ? 'text-red-700'
                                  : depletionWarning === 'medium'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {depletionWarning !== 'normal' && (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              Deplesi {formatNumber(depletion, 2)}%
                              {depletionWarning === 'high' && ' (>5%)'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Card Footer Actions */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      {flock.status === 'sanitasi' ? (
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => openNewCycleFromSanitasi(flock)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Mulai Siklus Baru
                        </button>
                      ) : flock.status === 'aktif' ? (
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => setClosingCycleFlock(flock)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-red-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Tutup Siklus Kandang
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Non-aktif</span>
                      )}

                      <div className="flex items-center gap-1">
                        {flock.status !== 'sanitasi' && (
                          <button
                            type="button"
                            disabled={!isOnline}
                            aria-label={`Ubah ${flock.name}`}
                            onClick={() => openEdit(flock)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100 disabled:opacity-40"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {confirmDeleteId === flock.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Konfirmasi hapus"
                              onClick={() => handleDelete(flock.id)}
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
                            disabled={!isOnline}
                            aria-label={`Hapus ${flock.name}`}
                            onClick={() => setConfirmDeleteId(flock.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50 disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* VIEW 2: Riwayat Siklus (Archived Cycles) */}
      {viewTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {archivedCycles.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada riwayat siklus yang ditutup
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Saat Anda menutup siklus kandang (afkir total), seluruh catatan produksinya
                diarsipkan di sini.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Kandang</th>
                    <th className="py-3 px-4">Periode Siklus</th>
                    <th className="py-3 px-4 text-right">Populasi Awal -&gt; Akhir</th>
                    <th className="py-3 px-4 text-right">Deplesi</th>
                    <th className="py-3 px-4 text-right">Total Produksi</th>
                    <th className="py-3 px-4 text-right">Rata-rata HDP</th>
                    <th className="py-3 px-4 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {archivedCycles.map((cycle) => {
                    const cycleProds = productions.filter(
                      (p) => p.flockId === cycle.id
                    );
                    const totalEggs = cycleProds.reduce((s, p) => s + p.totalEggs, 0);
                    const avgHdp =
                      cycleProds.length > 0
                        ? cycleProds.reduce((s, p) => s + p.hdpPercent, 0) /
                          cycleProds.length
                        : 0;
                    const depletion = calculateDepletionPercent(
                      cycle.initialPopulation,
                      cycle.currentPopulation
                    );
                    return (
                      <tr key={cycle.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {cycle.name}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-700">
                          {formatDateID(cycle.chickInDate)} —{' '}
                          {cycle.closedAtDate ? formatDateID(cycle.closedAtDate) : '-'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-900">
                          {formatNumber(cycle.initialPopulation)} -&gt;{' '}
                          {formatNumber(cycle.currentPopulation)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                          {formatNumber(depletion, 2)}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                          {formatNumber(totalEggs)} btr
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-amber-700">
                          {formatNumber(avgHdp, 2)}%
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setInspectCycle(cycle)}
                            className="text-xs font-medium text-slate-900 hover:underline"
                          >
                            Lihat Log ({cycleProds.length})
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Close Cycle Confirmation Modal */}
      {closingCycleFlock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Archive className="w-5 h-5 text-slate-900 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Tutup Siklus {closingCycleFlock.name}?
                </h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Seluruh riwayat produksi <strong>{closingCycleFlock.name}</strong> (populasi hidup saat ini{' '}
                  <span className="font-mono-num">
                    {formatNumber(closingCycleFlock.currentPopulation)} ekor
                  </span>
                  ) akan diarsipkan ke menu <strong>Riwayat Siklus</strong>, dan status{' '}
                  <strong>{closingCycleFlock.name}</strong> akan berubah menjadi{' '}
                  <strong>Istirahat / Sanitasi</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setClosingCycleFlock(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmCloseCycle}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {saving ? 'Mengarsipkan...' : 'Ya, Tutup Siklus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Archived Cycle Logs Modal */}
      {inspectCycle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Riwayat Produksi — {inspectCycle.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {formatDateID(inspectCycle.chickInDate)} s.d.{' '}
                  {inspectCycle.closedAtDate
                    ? formatDateID(inspectCycle.closedAtDate)
                    : '-'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectCycle(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1">
              {(() => {
                const logs = productions
                  .filter((p) => p.flockId === inspectCycle.id)
                  .sort((a, b) => b.date.localeCompare(a.date));
                if (logs.length === 0) {
                  return (
                    <div className="p-8 text-center text-xs text-slate-500">
                      Tidak ada log produksi pada siklus ini.
                    </div>
                  );
                }
                return (
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-left font-semibold text-slate-600">
                        <th className="py-2.5 px-4">Tanggal</th>
                        <th className="py-2.5 px-4 text-right">Populasi Awal</th>
                        <th className="py-2.5 px-4 text-right">Telur Normal</th>
                        <th className="py-2.5 px-4 text-right">Telur Retak</th>
                        <th className="py-2.5 px-4 text-right">Total Telur</th>
                        <th className="py-2.5 px-4 text-right">Hen Day (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {logs.map((row) => (
                        <tr key={row.id}>
                          <td className="py-2.5 px-4 font-mono-num text-slate-900">
                            {formatDateID(row.date)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                            {formatNumber(row.populationCount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                            {formatNumber(row.goodEggs)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-600">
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
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
