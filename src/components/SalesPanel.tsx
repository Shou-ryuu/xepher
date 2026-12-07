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
  Settings2,
  Users,
} from 'lucide-react';
import {
  BuyerProfile,
  DEFAULT_EGG_CATEGORY_NAMES,
  EggCategory,
  EggCategoryItem,
  EggPrice,
  EggSale,
  PaymentMethod,
  PaymentStatus,
  VALIDATION_LIMITS,
} from '../types';
import {
  deleteSale,
  deleteSalesBatch,
  importSalesBatch,
  SaleInput,
  updateSale,
  updateSalePaymentStatus,
  upsertBuyerPricesFromSale,
} from '../services/farmService';
import {
  exportToCSV,
  formatDateID,
  formatIDR,
  formatNumber,
  getTodayISO,
} from '../utils/format';
import { exportSalesToExcel } from '../utils/salesExcel';
import { BuyerManager } from './BuyerManager';
import { CategoryManager } from './CategoryManager';
import { SalesExcelImportCard } from './SalesExcelImportCard';

interface SalesPanelProps {
  uid: string;
  sales: EggSale[];
  buyers: BuyerProfile[];
  eggCategories: EggCategoryItem[];
  latestPrice: EggPrice | null;
  openFormSignal?: number;
}

const METHOD_LABEL: Record<PaymentMethod, string> = {
  tunai: 'Tunai',
  transfer: 'Transfer',
  tempo: 'Tempo',
};

export function getDisplayCategory(sale: EggSale): string {
  if (sale.eggCategory === 'Custom') {
    return sale.customCategoryName.trim() || 'Custom';
  }
  return sale.eggCategory;
}

export const SalesPanel: React.FC<SalesPanelProps> = ({
  uid,
  sales,
  buyers,
  eggCategories,
  latestPrice,
  openFormSignal,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showBuyerModal, setShowBuyerModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(getTodayISO());
  const [buyerName, setBuyerName] = useState<string>('');
  const [rememberBuyerPrices, setRememberBuyerPrices] = useState<boolean>(true);
  const [buyerPriceSourceHint, setBuyerPriceSourceHint] = useState<string | null>(null);
  const [eggCategory, setEggCategory] = useState<EggCategory>('Normal');
  const [customCategoryName, setCustomCategoryName] = useState<string>('');
  const [eggCount, setEggCount] = useState<number>(480);
  const [pricePerEgg, setPricePerEgg] = useState<number>(
    latestPrice?.normalPricePerEgg || 1750
  );
  // 4-type columns for create mode (Normal, Tanggung, Kecil, Custom)
  const [normalCount, setNormalCount] = useState<number>(0);
  const [normalPrice, setNormalPrice] = useState<number>(1750);
  const [tanggungCount, setTanggungCount] = useState<number>(0);
  const [tanggungPrice, setTanggungPrice] = useState<number>(1600);
  const [kecilCount, setKecilCount] = useState<number>(0);
  const [kecilPrice, setKecilPrice] = useState<number>(1400);
  const [customCount, setCustomCount] = useState<number>(0);
  const [customPrice, setCustomPrice] = useState<number>(1400);
  const [customTypeLabel, setCustomTypeLabel] = useState<string>('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tunai');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('lunas');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [filterStatus, setFilterStatus] = useState<'all' | PaymentStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState<'selected' | 'all' | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const activeCategoryItems = useMemo(() => {
    return [...eggCategories]
      .filter((c) => c.isActive)
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.name.localeCompare(b.name, 'id-ID');
      });
  }, [eggCategories]);

  const selectableCategoryNames = useMemo(() => {
    if (eggCategories.length === 0) {
      return [...DEFAULT_EGG_CATEGORY_NAMES];
    }
    return activeCategoryItems.map((c) => c.name);
  }, [eggCategories.length, activeCategoryItems]);

  const isArchivedCategoryInEdit = useMemo(() => {
    if (!editingId || eggCategory === 'Custom') return false;
    return !selectableCategoryNames.some(
      (name) => name.toLowerCase() === eggCategory.toLowerCase()
    );
  }, [editingId, eggCategory, selectableCategoryNames]);

  const resolvePriceByCategory = (cat: EggCategory): number => {
    const matched = eggCategories.find(
      (c) => c.name.trim().toLowerCase() === cat.trim().toLowerCase()
    );
    if (matched) {
      return matched.defaultPricePerEgg;
    }
    if (!latestPrice) {
      if (cat === 'Normal') return 1750;
      if (cat === 'Tanggung') return 1600;
      if (cat === 'Kecil') return 1400;
      return 1400;
    }
    if (cat === 'Normal') return latestPrice.normalPricePerEgg;
    if (cat === 'Tanggung') return latestPrice.mediumPricePerEgg;
    if (cat === 'Kecil') return latestPrice.smallPricePerEgg;
    return latestPrice.customPricePerEgg;
  };

  const extraCustomCategoryItems = useMemo(() => {
    const standardLower = new Set(['normal', 'tanggung', 'kecil', 'custom']);
    return activeCategoryItems.filter(
      (c) => !standardLower.has(c.name.trim().toLowerCase())
    );
  }, [activeCategoryItems]);

  const activeBuyers = useMemo(
    () =>
      [...buyers]
        .filter((b) => b.isActive)
        .sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
    [buyers]
  );

  const selectedBuyerProfile = useMemo(() => {
    const clean = buyerName.trim().toLowerCase();
    if (!clean) return null;
    return buyers.find((b) => b.name.trim().toLowerCase() === clean) ?? null;
  }, [buyerName, buyers]);

  const resolveBuyerPrices = (rawBuyerName: string) => {
    const clean = rawBuyerName.trim().toLowerCase();
    const defaultNormal = resolvePriceByCategory('Normal');
    const defaultMedium = resolvePriceByCategory('Tanggung');
    const defaultSmall = resolvePriceByCategory('Kecil');
    const defaultCustom = resolvePriceByCategory('Custom');

    if (!clean) {
      return {
        normal: defaultNormal,
        medium: defaultMedium,
        small: defaultSmall,
        custom: defaultCustom,
        sourceHint: null as string | null,
      };
    }

    const matchedBuyer = buyers.find(
      (b) => b.name.trim().toLowerCase() === clean
    );
    if (matchedBuyer) {
      return {
        normal: matchedBuyer.normalPricePerEgg,
        medium: matchedBuyer.mediumPricePerEgg,
        small: matchedBuyer.smallPricePerEgg,
        custom: matchedBuyer.customPricePerEgg,
        sourceHint: `Menggunakan harga tersimpan untuk ${matchedBuyer.name}.`,
      };
    }

    // Fallback to buyer's previous sales history if not yet saved in master buyers
    const buyerSales = [...sales]
      .filter((s) => s.buyerName.trim().toLowerCase() === clean)
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
      });

    if (buyerSales.length > 0) {
      let foundNormal: number | null = null;
      let foundMedium: number | null = null;
      let foundSmall: number | null = null;
      let foundCustom: number | null = null;

      for (const s of buyerSales) {
        const cat = s.eggCategory.trim().toLowerCase();
        if (cat === 'normal' && foundNormal === null) foundNormal = s.pricePerEgg;
        else if (cat === 'tanggung' && foundMedium === null) foundMedium = s.pricePerEgg;
        else if (cat === 'kecil' && foundSmall === null) foundSmall = s.pricePerEgg;
        else if (
          cat !== 'normal' &&
          cat !== 'tanggung' &&
          cat !== 'kecil' &&
          foundCustom === null
        ) {
          foundCustom = s.pricePerEgg;
        }
      }

      return {
        normal: foundNormal ?? defaultNormal,
        medium: foundMedium ?? defaultMedium,
        small: foundSmall ?? defaultSmall,
        custom: foundCustom ?? defaultCustom,
        sourceHint: `Harga diisi otomatis dari riwayat transaksi terakhir ${rawBuyerName.trim()}.`,
      };
    }

    return {
      normal: defaultNormal,
      medium: defaultMedium,
      small: defaultSmall,
      custom: defaultCustom,
      sourceHint: null as string | null,
    };
  };

  const handleBuyerNameInput = (nextName: string) => {
    setBuyerName(nextName);
    if (editingId) return;
    const resolved = resolveBuyerPrices(nextName);
    if (resolved.sourceHint) {
      setNormalPrice(resolved.normal);
      setTanggungPrice(resolved.medium);
      setKecilPrice(resolved.small);
      setCustomPrice(resolved.custom);
      setBuyerPriceSourceHint(resolved.sourceHint);
    } else {
      setBuyerPriceSourceHint(null);
    }
  };

  const handleSelectSavedBuyer = (buyerId: string) => {
    if (!buyerId) {
      setBuyerName('');
      setNormalPrice(resolvePriceByCategory('Normal'));
      setTanggungPrice(resolvePriceByCategory('Tanggung'));
      setKecilPrice(resolvePriceByCategory('Kecil'));
      setCustomPrice(resolvePriceByCategory('Custom'));
      setBuyerPriceSourceHint(null);
      return;
    }
    const found = buyers.find((b) => b.id === buyerId);
    if (!found) return;
    setBuyerName(found.name);
    setNormalPrice(found.normalPricePerEgg);
    setTanggungPrice(found.mediumPricePerEgg);
    setKecilPrice(found.smallPricePerEgg);
    setCustomPrice(found.customPricePerEgg);
    setBuyerPriceSourceHint(`Menggunakan harga tersimpan untuk ${found.name}.`);
  };

  const openCreate = () => {
    setShowImport(false);
    setEditingId(null);
    setDate(getTodayISO());
    setBuyerName('');
    setRememberBuyerPrices(true);
    setBuyerPriceSourceHint(null);
    setNormalCount(0);
    setNormalPrice(resolvePriceByCategory('Normal'));
    setTanggungCount(0);
    setTanggungPrice(resolvePriceByCategory('Tanggung'));
    setKecilCount(0);
    setKecilPrice(resolvePriceByCategory('Kecil'));
    setCustomCount(0);
    setCustomPrice(resolvePriceByCategory('Custom'));
    setCustomTypeLabel('');
    setPaymentMethod('tunai');
    setPaymentStatus('lunas');
    setNotes('');
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (sale: EggSale) => {
    setShowImport(false);
    setEditingId(sale.id);
    setDate(sale.date);
    setBuyerName(sale.buyerName);
    setEggCategory(sale.eggCategory);
    setCustomCategoryName(sale.customCategoryName);
    setEggCount(sale.eggCount);
    setPricePerEgg(sale.pricePerEgg);
    setPaymentMethod(sale.paymentMethod);
    setPaymentStatus(sale.paymentStatus);
    setNotes(sale.notes);
    setFormError(null);
    setShowForm(true);
  };

  React.useEffect(() => {
    if (openFormSignal && openFormSignal > 0) {
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openFormSignal]);

  const handleCategoryChange = (nextCategory: EggCategory) => {
    setEggCategory(nextCategory);
    if (nextCategory !== 'Custom') {
      setCustomCategoryName('');
    }
    if (!editingId) {
      setPricePerEgg(resolvePriceByCategory(nextCategory));
    }
  };

  const handleCustomTypeLabelChange = (val: string) => {
    setCustomTypeLabel(val);
    const matched = extraCustomCategoryItems.find(
      (c) => c.name.trim().toLowerCase() === val.trim().toLowerCase()
    );
    if (matched) {
      setCustomPrice(matched.defaultPricePerEgg);
    }
  };

  const createSummary = useMemo(() => {
    const safeNormal = Math.max(0, Math.round(normalCount || 0));
    const safeTanggung = Math.max(0, Math.round(tanggungCount || 0));
    const safeKecil = Math.max(0, Math.round(kecilCount || 0));
    const safeCustom = Math.max(0, Math.round(customCount || 0));

    const totalEggs = safeNormal + safeTanggung + safeKecil + safeCustom;
    const totalAmount = Number(
      (
        safeNormal * Math.max(0, normalPrice || 0) +
        safeTanggung * Math.max(0, tanggungPrice || 0) +
        safeKecil * Math.max(0, kecilPrice || 0) +
        safeCustom * Math.max(0, customPrice || 0)
      ).toFixed(2)
    );
    const activeTypes = [
      safeNormal > 0,
      safeTanggung > 0,
      safeKecil > 0,
      safeCustom > 0,
    ].filter(Boolean).length;

    return {
      safeNormal,
      safeTanggung,
      safeKecil,
      safeCustom,
      totalEggs,
      totalAmount,
      activeTypes,
    };
  }, [
    normalCount,
    normalPrice,
    tanggungCount,
    tanggungPrice,
    kecilCount,
    kecilPrice,
    customCount,
    customPrice,
  ]);

  const totalAmountPreview = editingId
    ? Number((Math.max(0, eggCount) * Math.max(0, pricePerEgg)).toFixed(2))
    : createSummary.totalAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!VALIDATION_LIMITS.DATE_PATTERN.test(date)) {
      setFormError('Format tanggal penjualan tidak valid.');
      return;
    }
    if (!buyerName.trim()) {
      setFormError('Nama pembeli wajib diisi.');
      return;
    }

    if (editingId) {
      if (eggCategory === 'Custom' && !customCategoryName.trim()) {
        setFormError('Nama kategori custom wajib diisi jika memilih kategori Custom.');
        return;
      }
      if (eggCount <= 0) {
        setFormError('Jumlah butir terjual harus lebih dari 0.');
        return;
      }
      if (pricePerEgg < 0) {
        setFormError('Harga per butir tidak boleh negatif.');
        return;
      }

      setSaving(true);
      setFormError(null);
      try {
        await updateSale(editingId, {
          date,
          buyerName,
          eggCategory,
          customCategoryName: eggCategory === 'Custom' ? customCategoryName : '',
          eggCount,
          pricePerEgg,
          paymentMethod,
          paymentStatus,
          notes,
        });
        setShowForm(false);
        setEditingId(null);
      } catch (error) {
        setFormError(
          error instanceof Error ? error.message : 'Gagal menyimpan transaksi penjualan.'
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    // Create Mode: 4 separate egg type columns (Normal, Tanggung, Kecil, Custom)
    if (
      normalCount < 0 ||
      tanggungCount < 0 ||
      kecilCount < 0 ||
      customCount < 0
    ) {
      setFormError('Jumlah butir tidak boleh negatif.');
      return;
    }
    if (
      normalPrice < 0 ||
      tanggungPrice < 0 ||
      kecilPrice < 0 ||
      customPrice < 0
    ) {
      setFormError('Harga per butir tidak boleh negatif.');
      return;
    }

    const entries: SaleInput[] = [];
    if (createSummary.safeNormal > 0) {
      entries.push({
        date,
        buyerName,
        eggCategory: 'Normal',
        customCategoryName: '',
        eggCount: createSummary.safeNormal,
        pricePerEgg: normalPrice,
        paymentMethod,
        paymentStatus,
        notes,
      });
    }
    if (createSummary.safeTanggung > 0) {
      entries.push({
        date,
        buyerName,
        eggCategory: 'Tanggung',
        customCategoryName: '',
        eggCount: createSummary.safeTanggung,
        pricePerEgg: tanggungPrice,
        paymentMethod,
        paymentStatus,
        notes,
      });
    }
    if (createSummary.safeKecil > 0) {
      entries.push({
        date,
        buyerName,
        eggCategory: 'Kecil',
        customCategoryName: '',
        eggCount: createSummary.safeKecil,
        pricePerEgg: kecilPrice,
        paymentMethod,
        paymentStatus,
        notes,
      });
    }
    if (createSummary.safeCustom > 0) {
      const cleanCustomLabel = customTypeLabel.trim();
      if (!cleanCustomLabel) {
        setFormError('Nama jenis telur Custom wajib diisi jika jumlah butir Custom > 0.');
        return;
      }
      const matchedExtra = extraCustomCategoryItems.find(
        (c) => c.name.trim().toLowerCase() === cleanCustomLabel.toLowerCase()
      );
      entries.push({
        date,
        buyerName,
        eggCategory: matchedExtra ? matchedExtra.name : 'Custom',
        customCategoryName: matchedExtra ? '' : cleanCustomLabel,
        eggCount: createSummary.safeCustom,
        pricePerEgg: customPrice,
        paymentMethod,
        paymentStatus,
        notes,
      });
    }

    if (entries.length === 0) {
      setFormError(
        'Isi jumlah butir minimal pada salah satu jenis telur (Normal, Tanggung, Kecil, atau Custom).'
      );
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const savedCount = await importSalesBatch(uid, entries);
      let buyerSyncError: string | null = null;
      if (rememberBuyerPrices && buyerName.trim()) {
        try {
          await upsertBuyerPricesFromSale(uid, buyerName, buyers, {
            normalPricePerEgg: normalPrice,
            mediumPricePerEgg: tanggungPrice,
            smallPricePerEgg: kecilPrice,
            customPricePerEgg: customPrice,
          });
        } catch (err) {
          buyerSyncError =
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui daftar harga pembeli.';
        }
      }
      setShowForm(false);
      setEditingId(null);
      if (buyerSyncError) {
        setImportNotice(
          `Penjualan berhasil dicatat, namun harga pembeli belum tersimpan otomatis: ${buyerSyncError}`
        );
      } else if (savedCount > 1) {
        setImportNotice(
          `${formatNumber(savedCount)} jenis penjualan untuk ${buyerName.trim()} berhasil dicatat.`
        );
      }
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal menyimpan transaksi penjualan.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSettled = async (sale: EggSale) => {
    const nextStatus: PaymentStatus =
      sale.paymentStatus === 'lunas' ? 'belum_lunas' : 'lunas';
    await updateSalePaymentStatus(sale, nextStatus, sale.paymentMethod);
  };

  const handleDelete = async (id: string) => {
    await deleteSale(id);
    setConfirmDeleteId(null);
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const filteredSales = useMemo(() => {
    return sales
      .filter((s) => (filterStatus === 'all' ? true : s.paymentStatus === filterStatus))
      .filter((s) => {
        if (!searchTerm.trim()) return true;
        const q = searchTerm.toLowerCase();
        const catLabel = getDisplayCategory(s).toLowerCase();
        return (
          s.buyerName.toLowerCase().includes(q) ||
          s.date.includes(q) ||
          catLabel.includes(q) ||
          s.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
      });
  }, [sales, filterStatus, searchTerm]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedVisibleIds = useMemo(
    () => filteredSales.filter((s) => selectedSet.has(s.id)).map((s) => s.id),
    [filteredSales, selectedSet]
  );
  const allFilteredSelected =
    filteredSales.length > 0 && selectedVisibleIds.length === filteredSales.length;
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
      const visibleSet = new Set(filteredSales.map((s) => s.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...filteredSales.map((s) => s.id)]))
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
        ? filteredSales.map((s) => s.id)
        : selectedVisibleIds;
    if (targetIds.length === 0) {
      setBulkDeleteTarget(null);
      return;
    }
    setBulkDeleting(true);
    try {
      const deletedCount = await deleteSalesBatch(targetIds);
      const removedSet = new Set(targetIds);
      setSelectedIds((prev) => prev.filter((id) => !removedSet.has(id)));
      setBulkDeleteTarget(null);
      setImportNotice(
        `${formatNumber(deletedCount)} transaksi penjualan berhasil dihapus.`
      );
    } finally {
      setBulkDeleting(false);
    }
  };

  const metrics = useMemo(() => {
    const totalTransactions = filteredSales.length;
    const totalEggs = filteredSales.reduce((acc, s) => acc + s.eggCount, 0);
    const totalRevenue = filteredSales.reduce((acc, s) => acc + s.totalAmount, 0);
    const unpaidAmount = filteredSales
      .filter((s) => s.paymentStatus === 'belum_lunas')
      .reduce((acc, s) => acc + s.totalAmount, 0);
    return { totalTransactions, totalEggs, totalRevenue, unpaidAmount };
  }, [filteredSales]);

  const handleExport = () => {
    exportToCSV(
      `penjualan-telur-${getTodayISO()}.csv`,
      [
        'Tanggal',
        'Pembeli',
        'Kategori',
        'Jumlah Butir',
        'Harga/Butir (Rp)',
        'Total Tagihan (Rp)',
        'Metode',
        'Status Pembayaran',
        'Catatan',
      ],
      filteredSales.map((s) => [
        s.date,
        s.buyerName,
        getDisplayCategory(s),
        s.eggCount,
        s.pricePerEgg,
        s.totalAmount,
        METHOD_LABEL[s.paymentMethod],
        s.paymentStatus === 'lunas' ? 'Lunas' : 'Belum Lunas',
        s.notes,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Penjualan Telur</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            <span className="font-mono-num">{formatNumber(metrics.totalTransactions)}</span>{' '}
            transaksi <span aria-hidden="true">·</span> Total{' '}
            <span className="font-mono-num font-semibold text-slate-900">
              {formatNumber(metrics.totalEggs)} butir
            </span>{' '}
            <span aria-hidden="true">·</span> Omzet{' '}
            <span className="font-mono-num font-semibold text-slate-900">
              {formatIDR(metrics.totalRevenue)}
            </span>
            {metrics.unpaidAmount > 0 && (
              <>
                {' '}
                <span aria-hidden="true">·</span> Piutang{' '}
                <span className="font-mono-num font-semibold text-red-700">
                  {formatIDR(metrics.unpaidAmount)}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowBuyerModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="w-3.5 h-3.5" />
            Atur Pembeli
          </button>
          <button
            type="button"
            onClick={() => setShowCategoryModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Atur Kategori
          </button>
          <button
            type="button"
            onClick={() => exportSalesToExcel(filteredSales)}
            disabled={filteredSales.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filteredSales.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setShowForm(false);
              setImportNotice(null);
              setShowImport((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Impor Excel
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Catat Penjualan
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

      {showImport && (
        <SalesExcelImportCard
          uid={uid}
          eggCategories={eggCategories}
          latestPrice={latestPrice}
          onClose={() => setShowImport(false)}
          onSuccess={(count) => {
            setShowImport(false);
            setImportNotice(
              `Impor Excel selesai: ${formatNumber(count)} transaksi penjualan berhasil disimpan.`
            );
          }}
        />
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? 'Ubah Transaksi Penjualan' : 'Catat Transaksi Penjualan Telur'}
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

          {editingId ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal Penjualan
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nama Pembeli / Pelanggan
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.BUYER_NAME_MAX}
                  placeholder="Contoh: Agen Telur Berkah Jaya"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Kategori Telur
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCategoryModal(true)}
                    className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
                  >
                    Edit List Kategori
                  </button>
                </div>
                <select
                  value={eggCategory}
                  onChange={(e) => handleCategoryChange(e.target.value as EggCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                >
                  {selectableCategoryNames.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {isArchivedCategoryInEdit && (
                    <option value={eggCategory}>
                      {eggCategory} (Riwayat Terdahulu)
                    </option>
                  )}
                  <option value="Custom">Custom (Ketik Manual)</option>
                </select>
              </div>

              {eggCategory === 'Custom' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Kategori Custom *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX}
                    placeholder="Contoh: Telur Retak / Sortir"
                    value={customCategoryName}
                    onChange={(e) => setCustomCategoryName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jumlah Butir
                </label>
                <input
                  type="number"
                  min={1}
                  max={50000000}
                  required
                  value={eggCount}
                  onChange={(e) => setEggCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Harga per Butir (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={pricePerEgg}
                  onChange={(e) => setPricePerEgg(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Metode &amp; Status Bayar
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Metode pembayaran"
                    value={paymentMethod}
                    onChange={(e) => {
                      const next = e.target.value as PaymentMethod;
                      setPaymentMethod(next);
                      if (next === 'tempo') setPaymentStatus('belum_lunas');
                    }}
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="tunai">Tunai</option>
                    <option value="transfer">Transfer</option>
                    <option value="tempo">Tempo</option>
                  </select>
                  <select
                    aria-label="Status pembayaran"
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                    className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="lunas">Lunas</option>
                    <option value="belum_lunas">Belum Lunas</option>
                  </select>
                </div>
              </div>

              <div className={eggCategory === 'Custom' ? 'sm:col-span-2 lg:col-span-3' : 'sm:col-span-2 lg:col-span-4'}>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catatan Transaksi (opsional)
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.NOTES_MAX}
                  placeholder="Contoh: Pengiriman pagi, jatuh tempo 7 hari, atau catatan pengemasan"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tanggal Penjualan
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Nama Pembeli / Pelanggan
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowBuyerModal(true)}
                      className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
                    >
                      Edit Daftar Pembeli
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeBuyers.length > 0 && (
                      <select
                        aria-label="Pilih pembeli tersimpan"
                        value={selectedBuyerProfile?.id ?? ''}
                        onChange={(e) => handleSelectSavedBuyer(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      >
                        <option value="">-- Pembeli Baru / Ketik Manual --</option>
                        {activeBuyers.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      required
                      list="saved-buyers-datalist"
                      maxLength={VALIDATION_LIMITS.BUYER_NAME_MAX}
                      placeholder="Contoh: Agen Telur Berkah Jaya"
                      value={buyerName}
                      onChange={(e) => handleBuyerNameInput(e.target.value)}
                      className={`${
                        activeBuyers.length > 0 ? '' : 'sm:col-span-2'
                      } w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15`}
                    />
                    {buyers.length > 0 && (
                      <datalist id="saved-buyers-datalist">
                        {buyers.map((b) => (
                          <option key={b.id} value={b.name} />
                        ))}
                      </datalist>
                    )}
                  </div>
                  {buyerPriceSourceHint && (
                    <p className="text-[11px] text-emerald-700 mt-1">
                      {buyerPriceSourceHint}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Metode &amp; Status Bayar
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="Metode pembayaran"
                      value={paymentMethod}
                      onChange={(e) => {
                        const next = e.target.value as PaymentMethod;
                        setPaymentMethod(next);
                        if (next === 'tempo') setPaymentStatus('belum_lunas');
                      }}
                      className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="tunai">Tunai</option>
                      <option value="transfer">Transfer</option>
                      <option value="tempo">Tempo</option>
                    </select>
                    <select
                      aria-label="Status pembayaran"
                      value={paymentStatus}
                      onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                      className="px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="lunas">Lunas</option>
                      <option value="belum_lunas">Belum Lunas</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 4 Egg Type Columns: Normal, Tanggung, Kecil, Custom */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Kolom Penjualan per Jenis Telur (isi 0 jika tidak ada)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCategoryModal(true)}
                    className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
                  >
                    Edit Harga Default &amp; List Kategori
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* 1. Normal */}
                  <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">
                        Normal
                      </span>
                      <span className="text-xs font-mono-num font-semibold text-slate-700">
                        {formatIDR(Math.max(0, normalCount || 0) * Math.max(0, normalPrice || 0))}
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Jumlah Butir Normal
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50000000}
                        value={normalCount}
                        onChange={(e) => setNormalCount(Number(e.target.value))}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Harga / Butir (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={normalPrice}
                        onChange={(e) => setNormalPrice(Number(e.target.value))}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                  </div>

                  {/* 2. Tanggung */}
                  <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">
                        Tanggung
                      </span>
                      <span className="text-xs font-mono-num font-semibold text-slate-700">
                        {formatIDR(Math.max(0, tanggungCount || 0) * Math.max(0, tanggungPrice || 0))}
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Jumlah Butir Tanggung
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50000000}
                        value={tanggungCount}
                        onChange={(e) => setTanggungCount(Number(e.target.value))}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Harga / Butir (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={tanggungPrice}
                        onChange={(e) => setTanggungPrice(Number(e.target.value))}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                  </div>

                  {/* 3. Kecil */}
                  <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">
                        Kecil
                      </span>
                      <span className="text-xs font-mono-num font-semibold text-slate-700">
                        {formatIDR(Math.max(0, kecilCount || 0) * Math.max(0, kecilPrice || 0))}
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Jumlah Butir Kecil
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50000000}
                        value={kecilCount}
                        onChange={(e) => setKecilCount(Number(e.target.value))}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Harga / Butir (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={kecilPrice}
                        onChange={(e) => setKecilPrice(Number(e.target.value))}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                  </div>

                  {/* 4. Custom */}
                  <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">
                        Custom
                      </span>
                      <span className="text-xs font-mono-num font-semibold text-slate-700">
                        {formatIDR(Math.max(0, customCount || 0) * Math.max(0, customPrice || 0))}
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Nama Jenis Custom
                      </label>
                      <input
                        type="text"
                        list="custom-egg-categories"
                        maxLength={VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX}
                        placeholder="Mis. Retak / Sortir / Jumbo"
                        value={customTypeLabel}
                        onChange={(e) => handleCustomTypeLabelChange(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                      {extraCustomCategoryItems.length > 0 && (
                        <datalist id="custom-egg-categories">
                          {extraCustomCategoryItems.map((c) => (
                            <option key={c.id} value={c.name} />
                          ))}
                        </datalist>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Butir
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={50000000}
                          value={customCount}
                          onChange={(e) => setCustomCount(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Harga / Btr
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={customPrice}
                          onChange={(e) => setCustomPrice(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-7">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Catatan Transaksi (opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={VALIDATION_LIMITS.NOTES_MAX}
                    placeholder="Contoh: Pengiriman pagi, jatuh tempo 7 hari, atau catatan pengemasan"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div className="lg:col-span-5 pb-1.5">
                  <label className="inline-flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberBuyerPrices}
                      onChange={(e) => setRememberBuyerPrices(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900 shrink-0"
                    />
                    <span>
                      Simpan / perbarui harga di atas untuk pembeli ini di transaksi berikutnya
                      (riwayat lama tidak berubah)
                    </span>
                  </label>
                </div>
              </div>
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              Total Tagihan:{' '}
              <strong className="font-mono-num text-base text-slate-900 ml-1">
                {formatIDR(totalAmountPreview)}
              </strong>
              {editingId ? (
                <span className="ml-3 text-slate-500 font-mono-num">
                  ({formatNumber(eggCount)} btr × {formatIDR(pricePerEgg)})
                </span>
              ) : (
                <span className="ml-3 text-slate-500 font-mono-num">
                  ({formatNumber(createSummary.totalEggs)} butir · {createSummary.activeTypes} jenis terisi)
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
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
                  : createSummary.activeTypes > 1
                  ? `Simpan ${createSummary.activeTypes} Jenis Penjualan`
                  : 'Simpan Penjualan'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Sales Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari pembeli, kategori, tanggal..."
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
              filteredSales.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkDeleteTarget('all')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Semua ({formatNumber(filteredSales.length)})
                </button>
              )
            )}

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {(['all', 'lunas', 'belum_lunas'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filterStatus === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'Semua' : st === 'lunas' ? 'Lunas' : 'Belum Lunas'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {bulkDeleteTarget && (
          <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-red-900">
              {bulkDeleteTarget === 'all'
                ? `Yakin ingin menghapus semua ${formatNumber(filteredSales.length)} transaksi penjualan yang tampil secara permanen?`
                : `Yakin ingin menghapus ${formatNumber(selectedVisibleIds.length)} transaksi penjualan yang dipilih secara permanen?`}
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
                        ? filteredSales.length
                        : selectedVisibleIds.length
                    )} Data`}
              </button>
            </div>
          </div>
        )}

        {filteredSales.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada transaksi penjualan telur
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Catat penjualan harian berdasarkan kategori dan jumlah butir untuk memantau omzet serta status pelunasan.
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
                      aria-label="Pilih semua penjualan yang tampil"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Pembeli</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4 text-right">Jumlah Butir</th>
                  <th className="py-3 px-4 text-right">Harga / Butir</th>
                  <th className="py-3 px-4 text-right">Total Tagihan</th>
                  <th className="py-3 px-4">Pembayaran</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSales.map((sale) => (
                  <tr
                    key={sale.id}
                    className={`transition-colors ${
                      selectedSet.has(sale.id)
                        ? 'bg-slate-50'
                        : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-2">
                      <input
                        type="checkbox"
                        aria-label={`Pilih penjualan ${sale.buyerName}`}
                        checked={selectedSet.has(sale.id)}
                        onChange={() => toggleSelectRow(sale.id)}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-900 whitespace-nowrap">
                      {formatDateID(sale.date)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{sale.buyerName}</div>
                      {sale.notes && (
                        <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                          {sale.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      <span>{getDisplayCategory(sale)}</span>
                      {sale.eggCategory === 'Custom' && (
                        <span className="block text-[11px] text-slate-400">Custom</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-medium text-slate-900">
                      {formatNumber(sale.eggCount)} btr
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatIDR(sale.pricePerEgg)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {formatIDR(sale.totalAmount)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-xs text-slate-500">
                        {METHOD_LABEL[sale.paymentMethod]} ·{' '}
                        <button
                          type="button"
                          onClick={() => handleToggleSettled(sale)}
                          className={`font-semibold hover:underline ${
                            sale.paymentStatus === 'lunas'
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }`}
                        >
                          {sale.paymentStatus === 'lunas' ? 'Lunas' : 'Belum Lunas'}
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === sale.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Konfirmasi hapus"
                            onClick={() => handleDelete(sale.id)}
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
                            aria-label="Ubah penjualan"
                            onClick={() => openEdit(sale)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus penjualan"
                            onClick={() => setConfirmDeleteId(sale.id)}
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

      {showCategoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Kelola List Kategori Telur
              </h3>
              <button
                type="button"
                aria-label="Tutup modal kategori"
                onClick={() => setShowCategoryModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <CategoryManager
                uid={uid}
                eggCategories={eggCategories}
                latestPrice={latestPrice}
                compact
              />
            </div>
          </div>
        </div>
      )}

      {showBuyerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Kelola Daftar Pembeli &amp; Harga Khusus
              </h3>
              <button
                type="button"
                aria-label="Tutup modal pembeli"
                onClick={() => setShowBuyerModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <BuyerManager
                uid={uid}
                buyers={buyers}
                sales={sales}
                eggCategories={eggCategories}
                latestPrice={latestPrice}
                compact
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
