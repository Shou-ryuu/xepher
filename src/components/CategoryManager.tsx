import React, { useMemo, useState } from 'react';
import {
  Check,
  Info,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { EggCategoryItem, EggPrice, VALIDATION_LIMITS } from '../types';
import {
  createEggCategory,
  deleteEggCategory,
  seedDefaultEggCategories,
  updateEggCategory,
} from '../services/farmService';
import { formatIDR } from '../utils/format';

interface CategoryManagerProps {
  uid: string;
  eggCategories: EggCategoryItem[];
  latestPrice: EggPrice | null;
  compact?: boolean;
}

export const CategoryManager: React.FC<CategoryManagerProps> = ({
  uid,
  eggCategories,
  latestPrice,
  compact = false,
}) => {
  const sortedCategories = useMemo(
    () =>
      [...eggCategories].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.name.localeCompare(b.name, 'id-ID');
      }),
    [eggCategories]
  );

  const nextSortOrder = useMemo(() => {
    if (sortedCategories.length === 0) return 1;
    return Math.max(...sortedCategories.map((c) => c.sortOrder)) + 1;
  }, [sortedCategories]);

  // Create form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState<number>(
    latestPrice?.normalPricePerEgg || 1750
  );
  const [newSortOrder, setNewSortOrder] = useState<number>(1);
  const [newIsActive, setNewIsActive] = useState<boolean>(true);
  const [creating, setCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editSortOrder, setEditSortOrder] = useState<number>(1);
  const [editIsActive, setEditIsActive] = useState<boolean>(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const validateCategoryName = (
    rawName: string,
    ignoreId: string | null
  ): string | null => {
    const clean = rawName.trim();
    if (!clean) {
      return 'Nama kategori wajib diisi.';
    }
    if (clean.length > VALIDATION_LIMITS.CATEGORY_NAME_MAX) {
      return `Nama kategori maksimal ${VALIDATION_LIMITS.CATEGORY_NAME_MAX} karakter.`;
    }
    if (clean.toLowerCase() === 'custom') {
      return 'Nama "Custom" sudah dicadangkan untuk input kategori manual di form penjualan.';
    }
    const duplicate = eggCategories.some(
      (c) => c.id !== ignoreId && c.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      return `Kategori "${clean}" sudah ada di daftar.`;
    }
    return null;
  };

  const openAdd = () => {
    setNewName('');
    setNewPrice(latestPrice?.normalPricePerEgg || 1750);
    setNewSortOrder(nextSortOrder);
    setNewIsActive(true);
    setErrorMsg(null);
    setShowAddForm(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateCategoryName(newName, null);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    if (newPrice < 0) {
      setErrorMsg('Harga default per butir tidak boleh negatif.');
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    try {
      await createEggCategory(uid, {
        name: newName.trim(),
        defaultPricePerEgg: newPrice,
        isActive: newIsActive,
        sortOrder: newSortOrder,
      });
      setShowAddForm(false);
      setNewName('');
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menambahkan kategori.'
      );
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (cat: EggCategoryItem) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditPrice(cat.defaultPricePerEgg);
    setEditSortOrder(cat.sortOrder);
    setEditIsActive(cat.isActive);
    setConfirmDeleteId(null);
    setErrorMsg(null);
  };

  const handleSaveEdit = async (catId: string) => {
    const validationErr = validateCategoryName(editName, catId);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    if (editPrice < 0) {
      setErrorMsg('Harga default per butir tidak boleh negatif.');
      return;
    }

    setSavingEdit(true);
    setErrorMsg(null);
    try {
      await updateEggCategory(catId, {
        name: editName.trim(),
        defaultPricePerEgg: editPrice,
        isActive: editIsActive,
        sortOrder: editSortOrder,
      });
      setEditingId(null);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menyimpan perubahan kategori.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (cat: EggCategoryItem) => {
    setErrorMsg(null);
    try {
      await updateEggCategory(cat.id, {
        name: cat.name,
        defaultPricePerEgg: cat.defaultPricePerEgg,
        isActive: !cat.isActive,
        sortOrder: cat.sortOrder,
      });
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal mengubah status kategori.'
      );
    }
  };

  const handleDelete = async (catId: string) => {
    setErrorMsg(null);
    try {
      await deleteEggCategory(catId);
      setConfirmDeleteId(null);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menghapus kategori.'
      );
    }
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    setErrorMsg(null);
    try {
      await seedDefaultEggCategories(uid, latestPrice);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal memuat kategori standar.'
      );
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div
      className={
        compact
          ? 'space-y-4'
          : 'bg-white border border-slate-200 rounded-xl overflow-hidden'
      }
    >
      <div
        className={
          compact
            ? 'flex flex-wrap items-center justify-between gap-3'
            : 'p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3'
        }
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Daftar Kategori Telur (Dapat Diedit Sewaktu-waktu)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Mengubah, menonaktifkan, atau menghapus kategori di sini tidak akan
              mengubah riwayat transaksi penjualan yang sudah tersimpan.
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Kategori
        </button>
      </div>

      {errorMsg && (
        <div className={compact ? '' : 'px-5 pt-4'}>
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
            {errorMsg}
          </p>
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleCreate}
          className={
            compact
              ? 'bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3'
              : 'p-5 bg-slate-50 border-b border-slate-200 space-y-4'
          }
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Tambah Kategori Baru
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Tutup
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kategori
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.CATEGORY_NAME_MAX}
                placeholder="Contoh: Jumbo, Omega, Retak / Bentes"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Harga Default / Butir (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={newPrice}
                onChange={(e) => setNewPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Urutan
              </label>
              <input
                type="number"
                required
                min={0}
                max={10000}
                value={newSortOrder}
                onChange={(e) => setNewSortOrder(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-2 pb-2">
              <input
                id="new-cat-active"
                type="checkbox"
                checked={newIsActive}
                onChange={(e) => setNewIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <label
                htmlFor="new-cat-active"
                className="text-xs font-medium text-slate-700 cursor-pointer"
              >
                Aktif
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {creating ? 'Menyimpan...' : 'Simpan Kategori'}
            </button>
          </div>
        </form>
      )}

      {sortedCategories.length === 0 ? (
        <div
          className={
            compact
              ? 'border border-dashed border-slate-300 rounded-lg p-8 text-center'
              : 'p-10 text-center'
          }
        >
          <p className="text-sm font-semibold text-slate-900">
            Belum ada daftar kategori khusus
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Saat ini form penjualan memakai kategori bawaan (Normal, Tanggung, Kecil).
            Muat kategori standar untuk mulai mengedit nama dan harga defaultnya.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleSeedDefaults}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              {seeding
                ? 'Memuat...'
                : 'Muat Kategori Standar (Normal, Tanggung, Kecil)'}
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Buat Kategori Baru
            </button>
          </div>
        </div>
      ) : (
        <div
          className={
            compact
              ? 'border border-slate-200 rounded-lg overflow-hidden overflow-x-auto'
              : 'overflow-x-auto'
          }
        >
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 w-20">Urutan</th>
                <th className="py-2.5 px-4">Nama Kategori</th>
                <th className="py-2.5 px-4 text-right">Harga Default / Butir</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sortedCategories.map((cat) => {
                const isEditing = editingId === cat.id;
                return (
                  <tr
                    key={cat.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono-num text-slate-600">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          aria-label="Urutan kategori"
                          value={editSortOrder}
                          onChange={(e) => setEditSortOrder(Number(e.target.value))}
                          className="w-16 px-2 py-1 text-xs font-mono-num border border-slate-300 rounded"
                        />
                      ) : (
                        cat.sortOrder
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {isEditing ? (
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.CATEGORY_NAME_MAX}
                          aria-label="Nama kategori"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full min-w-[140px] px-2.5 py-1 text-sm border border-slate-300 rounded"
                          autoFocus
                        />
                      ) : (
                        cat.name
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-900">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label="Harga default per butir"
                          value={editPrice}
                          onChange={(e) => setEditPrice(Number(e.target.value))}
                          className="w-28 ml-auto px-2.5 py-1 text-sm font-mono-num text-right border border-slate-300 rounded"
                        />
                      ) : (
                        formatIDR(cat.defaultPricePerEgg)
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      {isEditing ? (
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editIsActive}
                            onChange={(e) => setEditIsActive(e.target.checked)}
                            className="w-3.5 h-3.5 rounded border-slate-300"
                          />
                          <span>{editIsActive ? 'Aktif' : 'Nonaktif'}</span>
                        </label>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(cat)}
                          className={`text-xs font-semibold hover:underline ${
                            cat.isActive ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {cat.isActive ? 'Aktif' : 'Nonaktif'}
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Simpan kategori"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(cat.id)}
                            className="p-1.5 text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Batal ubah"
                            onClick={() => {
                              setEditingId(null);
                              setErrorMsg(null);
                            }}
                            className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : confirmDeleteId === cat.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Konfirmasi hapus kategori"
                            onClick={() => handleDelete(cat.id)}
                            className="p-1.5 text-white bg-red-600 rounded hover:bg-red-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Batal hapus kategori"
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
                            aria-label="Ubah kategori"
                            onClick={() => startEdit(cat)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus kategori"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(cat.id);
                            }}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
