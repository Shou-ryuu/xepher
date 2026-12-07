import React, { useMemo, useState } from 'react';
import {
  Check,
  Info,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BuyerProfile,
  EggCategoryItem,
  EggPrice,
  EggSale,
  VALIDATION_LIMITS,
} from '../types';
import {
  createBuyer,
  deleteBuyer,
  seedBuyersFromSalesHistory,
  updateBuyer,
} from '../services/farmService';
import { formatIDR, formatNumber } from '../utils/format';

interface BuyerManagerProps {
  uid: string;
  buyers: BuyerProfile[];
  sales: EggSale[];
  eggCategories: EggCategoryItem[];
  latestPrice: EggPrice | null;
  compact?: boolean;
}

export const BuyerManager: React.FC<BuyerManagerProps> = ({
  uid,
  buyers,
  sales,
  eggCategories,
  latestPrice,
  compact = false,
}) => {
  const resolveDefaultPrice = (cat: 'Normal' | 'Tanggung' | 'Kecil' | 'Custom'): number => {
    const matched = eggCategories.find(
      (c) => c.name.trim().toLowerCase() === cat.toLowerCase()
    );
    if (matched) return matched.defaultPricePerEgg;
    if (cat === 'Normal') return latestPrice?.normalPricePerEgg || 1750;
    if (cat === 'Tanggung') return latestPrice?.mediumPricePerEgg || 1600;
    if (cat === 'Kecil') return latestPrice?.smallPricePerEgg || 1400;
    return latestPrice?.customPricePerEgg || 1400;
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNormalPrice, setNewNormalPrice] = useState<number>(() =>
    resolveDefaultPrice('Normal')
  );
  const [newMediumPrice, setNewMediumPrice] = useState<number>(() =>
    resolveDefaultPrice('Tanggung')
  );
  const [newSmallPrice, setNewSmallPrice] = useState<number>(() =>
    resolveDefaultPrice('Kecil')
  );
  const [newCustomPrice, setNewCustomPrice] = useState<number>(() =>
    resolveDefaultPrice('Custom')
  );
  const [newNotes, setNewNotes] = useState('');
  const [newIsActive, setNewIsActive] = useState(true);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNormalPrice, setEditNormalPrice] = useState<number>(0);
  const [editMediumPrice, setEditMediumPrice] = useState<number>(0);
  const [editSmallPrice, setEditSmallPrice] = useState<number>(0);
  const [editCustomPrice, setEditCustomPrice] = useState<number>(0);
  const [editNotes, setEditNotes] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedBuyers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...buyers]
      .filter((b) => {
        if (!q) return true;
        return (
          b.name.toLowerCase().includes(q) ||
          b.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return a.name.localeCompare(b.name, 'id-ID');
      });
  }, [buyers, searchTerm]);

  const unseededHistoryBuyersCount = useMemo(() => {
    const existingSet = new Set(buyers.map((b) => b.name.trim().toLowerCase()));
    const missingSet = new Set<string>();
    for (const s of sales) {
      const clean = s.buyerName.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (!existingSet.has(lower)) {
        missingSet.add(lower);
      }
    }
    return missingSet.size;
  }, [buyers, sales]);

  const validateBuyerName = (rawName: string, ignoreId: string | null): string | null => {
    const clean = rawName.trim();
    if (!clean) {
      return 'Nama pembeli wajib diisi.';
    }
    if (clean.length > VALIDATION_LIMITS.BUYER_NAME_MAX) {
      return `Nama pembeli maksimal ${VALIDATION_LIMITS.BUYER_NAME_MAX} karakter.`;
    }
    const duplicate = buyers.some(
      (b) => b.id !== ignoreId && b.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      return `Pembeli "${clean}" sudah ada di daftar.`;
    }
    return null;
  };

  const openAdd = () => {
    setNewName('');
    setNewNormalPrice(resolveDefaultPrice('Normal'));
    setNewMediumPrice(resolveDefaultPrice('Tanggung'));
    setNewSmallPrice(resolveDefaultPrice('Kecil'));
    setNewCustomPrice(resolveDefaultPrice('Custom'));
    setNewNotes('');
    setNewIsActive(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setShowAddForm(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateBuyerName(newName, null);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    if (
      newNormalPrice < 0 ||
      newMediumPrice < 0 ||
      newSmallPrice < 0 ||
      newCustomPrice < 0
    ) {
      setErrorMsg('Harga per butir tidak boleh negatif.');
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    try {
      await createBuyer(uid, {
        name: newName.trim(),
        normalPricePerEgg: newNormalPrice,
        mediumPricePerEgg: newMediumPrice,
        smallPricePerEgg: newSmallPrice,
        customPricePerEgg: newCustomPrice,
        isActive: newIsActive,
        notes: newNotes.trim(),
      });
      setShowAddForm(false);
      setNewName('');
      setNoticeMsg(`Pembeli "${newName.trim()}" berhasil ditambahkan.`);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menambahkan pembeli.'
      );
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (buyer: BuyerProfile) => {
    setEditingId(buyer.id);
    setEditName(buyer.name);
    setEditNormalPrice(buyer.normalPricePerEgg);
    setEditMediumPrice(buyer.mediumPricePerEgg);
    setEditSmallPrice(buyer.smallPricePerEgg);
    setEditCustomPrice(buyer.customPricePerEgg);
    setEditNotes(buyer.notes);
    setEditIsActive(buyer.isActive);
    setConfirmDeleteId(null);
    setErrorMsg(null);
    setNoticeMsg(null);
  };

  const handleSaveEdit = async (buyerId: string) => {
    const validationErr = validateBuyerName(editName, buyerId);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    if (
      editNormalPrice < 0 ||
      editMediumPrice < 0 ||
      editSmallPrice < 0 ||
      editCustomPrice < 0
    ) {
      setErrorMsg('Harga per butir tidak boleh negatif.');
      return;
    }

    setSavingEdit(true);
    setErrorMsg(null);
    try {
      await updateBuyer(buyerId, {
        name: editName.trim(),
        normalPricePerEgg: editNormalPrice,
        mediumPricePerEgg: editMediumPrice,
        smallPricePerEgg: editSmallPrice,
        customPricePerEgg: editCustomPrice,
        isActive: editIsActive,
        notes: editNotes.trim(),
      });
      setEditingId(null);
      setNoticeMsg('Data & harga pembeli berhasil diperbarui tanpa mengubah riwayat lama.');
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menyimpan perubahan pembeli.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (buyer: BuyerProfile) => {
    setErrorMsg(null);
    try {
      await updateBuyer(buyer.id, {
        name: buyer.name,
        normalPricePerEgg: buyer.normalPricePerEgg,
        mediumPricePerEgg: buyer.mediumPricePerEgg,
        smallPricePerEgg: buyer.smallPricePerEgg,
        customPricePerEgg: buyer.customPricePerEgg,
        isActive: !buyer.isActive,
        notes: buyer.notes,
      });
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal mengubah status pembeli.'
      );
    }
  };

  const handleDelete = async (buyerId: string) => {
    setErrorMsg(null);
    try {
      await deleteBuyer(buyerId);
      setConfirmDeleteId(null);
      setNoticeMsg('Pembeli berhasil dihapus dari daftar tanpa mengubah riwayat penjualan.');
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menghapus pembeli.'
      );
    }
  };

  const handleSeedFromHistory = async () => {
    setSeeding(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const added = await seedBuyersFromSalesHistory(uid, sales, buyers, {
        normal: resolveDefaultPrice('Normal'),
        medium: resolveDefaultPrice('Tanggung'),
        small: resolveDefaultPrice('Kecil'),
        custom: resolveDefaultPrice('Custom'),
      });
      if (added > 0) {
        setNoticeMsg(
          `${formatNumber(added)} pembeli dari riwayat penjualan berhasil dimuat beserta harga terakhirnya.`
        );
      }
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal memuat pembeli dari riwayat.'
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
            Daftar Kategori &amp; Harga per Pembeli
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 inline-flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Tiap pembeli menyimpan harga masing-masing. Saat harga diganti pada pencatatan
              penjualan baru, harga pembeli ini ikut diperbarui untuk transaksi berikutnya tanpa
              mengubah riwayat sebelumnya.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {unseededHistoryBuyersCount > 0 && (
            <button
              type="button"
              onClick={handleSeedFromHistory}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              {seeding
                ? 'Memuat...'
                : `Muat ${formatNumber(unseededHistoryBuyersCount)} dari Riwayat`}
            </button>
          )}
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Pembeli
          </button>
        </div>
      </div>

      {noticeMsg && (
        <div className={compact ? '' : 'px-5 pt-4'}>
          <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 flex items-center justify-between gap-2">
            <span>{noticeMsg}</span>
            <button
              type="button"
              onClick={() => setNoticeMsg(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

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
              ? 'bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4'
              : 'p-5 bg-slate-50 border-b border-slate-200 space-y-4'
          }
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Tambah Pembeli Baru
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
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Pembeli / Pelanggan *
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.BUYER_NAME_MAX}
                placeholder="Contoh: Agen Telur Berkah Jaya, Toko Kue Sari"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan (opsional)
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.NOTES_MAX}
                placeholder="Mis. Langganan rutin, harga khusus"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-2 pb-2">
              <input
                id="new-buyer-active"
                type="checkbox"
                checked={newIsActive}
                onChange={(e) => setNewIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <label
                htmlFor="new-buyer-active"
                className="text-xs font-medium text-slate-700 cursor-pointer"
              >
                Aktif
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Harga Normal / Btr (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={newNormalPrice}
                onChange={(e) => setNewNormalPrice(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Harga Tanggung / Btr (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={newMediumPrice}
                onChange={(e) => setNewMediumPrice(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Harga Kecil / Btr (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={newSmallPrice}
                onChange={(e) => setNewSmallPrice(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Harga Custom / Btr (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={newCustomPrice}
                onChange={(e) => setNewCustomPrice(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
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
              {creating ? 'Menyimpan...' : 'Simpan Pembeli'}
            </button>
          </div>
        </form>
      )}

      {buyers.length > 4 && (
        <div className="relative max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama pembeli..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          />
        </div>
      )}

      {buyers.length === 0 ? (
        <div
          className={
            compact
              ? 'border border-dashed border-slate-300 rounded-lg p-8 text-center'
              : 'p-10 text-center'
          }
        >
          <p className="text-sm font-semibold text-slate-900">
            Belum ada daftar pembeli tersimpan
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Tambahkan pembeli secara manual atau muat otomatis dari riwayat penjualan agar
            harga tiap pembeli terisi otomatis saat mencatat transaksi baru.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {unseededHistoryBuyersCount > 0 && (
              <button
                type="button"
                onClick={handleSeedFromHistory}
                disabled={seeding}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                {seeding
                  ? 'Memuat...'
                  : `Muat ${formatNumber(unseededHistoryBuyersCount)} Pembeli dari Riwayat`}
              </button>
            )}
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Pembeli Baru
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
                <th className="py-2.5 px-3.5">Nama Pembeli</th>
                <th className="py-2.5 px-3 text-right">Normal</th>
                <th className="py-2.5 px-3 text-right">Tanggung</th>
                <th className="py-2.5 px-3 text-right">Kecil</th>
                <th className="py-2.5 px-3 text-right">Custom</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sortedBuyers.map((buyer) => {
                const isEditing = editingId === buyer.id;
                return (
                  <tr
                    key={buyer.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-2.5 px-3.5">
                      {isEditing ? (
                        <div className="space-y-1.5 min-w-[170px]">
                          <input
                            type="text"
                            maxLength={VALIDATION_LIMITS.BUYER_NAME_MAX}
                            aria-label="Nama pembeli"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full px-2.5 py-1 text-sm border border-slate-300 rounded"
                            autoFocus
                          />
                          <input
                            type="text"
                            maxLength={VALIDATION_LIMITS.NOTES_MAX}
                            aria-label="Catatan pembeli"
                            placeholder="Catatan (opsional)"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded"
                          />
                        </div>
                      ) : (
                        <div>
                          <div className="font-medium text-slate-900">{buyer.name}</div>
                          {buyer.notes && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[210px]">
                              {buyer.notes}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-900 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label="Harga Normal"
                          value={editNormalPrice}
                          onChange={(e) => setEditNormalPrice(Number(e.target.value))}
                          className="w-24 ml-auto px-2 py-1 text-xs font-mono-num text-right border border-slate-300 rounded"
                        />
                      ) : (
                        formatIDR(buyer.normalPricePerEgg)
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-900 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label="Harga Tanggung"
                          value={editMediumPrice}
                          onChange={(e) => setEditMediumPrice(Number(e.target.value))}
                          className="w-24 ml-auto px-2 py-1 text-xs font-mono-num text-right border border-slate-300 rounded"
                        />
                      ) : (
                        formatIDR(buyer.mediumPricePerEgg)
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-900 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label="Harga Kecil"
                          value={editSmallPrice}
                          onChange={(e) => setEditSmallPrice(Number(e.target.value))}
                          className="w-24 ml-auto px-2 py-1 text-xs font-mono-num text-right border border-slate-300 rounded"
                        />
                      ) : (
                        formatIDR(buyer.smallPricePerEgg)
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-900 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label="Harga Custom"
                          value={editCustomPrice}
                          onChange={(e) => setEditCustomPrice(Number(e.target.value))}
                          className="w-24 ml-auto px-2 py-1 text-xs font-mono-num text-right border border-slate-300 rounded"
                        />
                      ) : (
                        formatIDR(buyer.customPricePerEgg)
                      )}
                    </td>
                    <td className="py-2.5 px-3">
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
                          onClick={() => handleToggleActive(buyer)}
                          className={`text-xs font-semibold hover:underline ${
                            buyer.isActive ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {buyer.isActive ? 'Aktif' : 'Nonaktif'}
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Simpan pembeli"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(buyer.id)}
                            className="p-1.5 text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Batal ubah pembeli"
                            onClick={() => {
                              setEditingId(null);
                              setErrorMsg(null);
                            }}
                            className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : confirmDeleteId === buyer.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Konfirmasi hapus pembeli"
                            onClick={() => handleDelete(buyer.id)}
                            className="p-1.5 text-white bg-red-600 rounded hover:bg-red-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Batal hapus pembeli"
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
                            aria-label="Ubah pembeli"
                            onClick={() => startEdit(buyer)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus pembeli"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(buyer.id);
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
