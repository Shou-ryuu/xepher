import React, { useMemo, useRef, useState } from 'react';
import type * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_EGG_CATEGORY_NAMES,
  EggCategoryItem,
  EggPrice,
  PaymentMethod,
  PaymentStatus,
  VALIDATION_LIMITS,
} from '../types';
import { importSalesBatch, SaleInput } from '../services/farmService';
import {
  parseExcelDate,
  parseExcelInt,
  parseWorkbookSheet,
  readExcelFile,
} from '../utils/excelImport';
import {
  detectSalesColumnMapping,
  detectSalesThreeTypeMapping,
  downloadSalesExcelTemplate,
  parseExcelDecimal,
  parsePaymentMethodCell,
  parsePaymentStatusCell,
  SalesColumnMapping,
  SalesThreeTypeMapping,
} from '../utils/salesExcel';
import { formatDateID, formatIDR, formatNumber } from '../utils/format';

interface SalesExcelImportCardProps {
  uid: string;
  eggCategories: EggCategoryItem[];
  latestPrice: EggPrice | null;
  onClose: () => void;
  onSuccess: (importedCount: number) => void;
}

type ImportFormatMode = 'three_types' | 'single_category';

interface PreviewSingleRow {
  rowNumber: number;
  date: string | null;
  buyerName: string;
  eggCategory: string;
  customCategoryName: string;
  eggCount: number;
  pricePerEgg: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  notes: string;
  status: 'ready' | 'error';
  message: string;
}

interface PreviewThreeTypeRow {
  rowNumber: number;
  date: string | null;
  buyerName: string;
  normalCount: number;
  normalPrice: number;
  tanggungCount: number;
  tanggungPrice: number;
  kecilCount: number;
  kecilPrice: number;
  totalEggs: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  notes: string;
  entries: SaleInput[];
  status: 'ready' | 'error';
  message: string;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 1000;

export const SalesExcelImportCard: React.FC<SalesExcelImportCardProps> = ({
  uid,
  eggCategories,
  latestPrice,
  onClose,
  onSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fallbackCategories = useMemo(() => {
    const active = eggCategories
      .filter((c) => c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => c.name);
    return active.length > 0 ? active : [...DEFAULT_EGG_CATEGORY_NAMES];
  }, [eggCategories]);

  const categoryLookup = useMemo(() => {
    const map = new Map<string, EggCategoryItem>();
    for (const c of eggCategories) {
      map.set(c.name.trim().toLowerCase(), c);
    }
    return map;
  }, [eggCategories]);

  const resolveDefaultPrice = (cat: string): number => {
    const found = categoryLookup.get(cat.trim().toLowerCase());
    if (found) return found.defaultPricePerEgg;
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

  const [formatMode, setFormatMode] = useState<ImportFormatMode>('three_types');
  const [fileName, setFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<unknown[][]>([]);

  const [threeMapping, setThreeMapping] = useState<SalesThreeTypeMapping>({
    dateIdx: -1,
    buyerIdx: -1,
    normalQtyIdx: -1,
    normalPriceIdx: -1,
    tanggungQtyIdx: -1,
    tanggungPriceIdx: -1,
    kecilQtyIdx: -1,
    kecilPriceIdx: -1,
    paymentMethodIdx: -1,
    paymentStatusIdx: -1,
    notesIdx: -1,
  });

  const [singleMapping, setSingleMapping] = useState<SalesColumnMapping>({
    dateIdx: -1,
    buyerIdx: -1,
    categoryIdx: -1,
    customCategoryIdx: -1,
    eggCountIdx: -1,
    pricePerEggIdx: -1,
    totalAmountIdx: -1,
    paymentMethodIdx: -1,
    paymentStatusIdx: -1,
    notesIdx: -1,
  });

  const [defaultNormalPrice, setDefaultNormalPrice] = useState<number>(() =>
    resolveDefaultPrice('Normal')
  );
  const [defaultTanggungPrice, setDefaultTanggungPrice] = useState<number>(() =>
    resolveDefaultPrice('Tanggung')
  );
  const [defaultKecilPrice, setDefaultKecilPrice] = useState<number>(() =>
    resolveDefaultPrice('Kecil')
  );

  const [fallbackCategory, setFallbackCategory] = useState<string>(
    fallbackCategories[0] || 'Normal'
  );
  const [fallbackMethod, setFallbackMethod] = useState<PaymentMethod>('tunai');
  const [fallbackStatus, setFallbackStatus] = useState<PaymentStatus>('lunas');
  const [dragActive, setDragActive] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadSheet = (wb: XLSX.WorkBook, sheetName?: string) => {
    const parsed = parseWorkbookSheet(wb, sheetName);
    setSelectedSheet(parsed.activeSheet);
    setHeaders(parsed.headers);
    setRawRows(parsed.rows.slice(0, MAX_IMPORT_ROWS));

    const detectedThree = detectSalesThreeTypeMapping(parsed.headers);
    const detectedSingle = detectSalesColumnMapping(parsed.headers);
    setThreeMapping(detectedThree);
    setSingleMapping(detectedSingle);

    const matchedThreeTypesCount = [
      detectedThree.normalQtyIdx >= 0,
      detectedThree.tanggungQtyIdx >= 0,
      detectedThree.kecilQtyIdx >= 0,
    ].filter(Boolean).length;

    if (matchedThreeTypesCount >= 2) {
      setFormatMode('three_types');
    } else if (
      detectedSingle.categoryIdx >= 0 &&
      detectedSingle.eggCountIdx >= 0
    ) {
      setFormatMode('single_category');
    } else {
      setFormatMode('three_types');
    }

    if (parsed.rows.length > MAX_IMPORT_ROWS) {
      setParseError(
        `File berisi ${formatNumber(parsed.rows.length)} baris. Maksimal ${formatNumber(MAX_IMPORT_ROWS)} baris pertama yang diproses per impor.`
      );
    } else {
      setParseError(null);
    }
  };

  const handleFile = async (file: File) => {
    setParseError(null);
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.xlsx') &&
      !lower.endsWith('.xls') &&
      !lower.endsWith('.csv')
    ) {
      setParseError(
        'Format file tidak didukung. Gunakan file .xlsx, .xls, atau .csv.'
      );
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setParseError('Ukuran file melebihi batas maksimal 5 MB.');
      return;
    }
    try {
      const wb = await readExcelFile(file);
      if (wb.SheetNames.length === 0) {
        setParseError('File Excel tidak memiliki sheet yang dapat dibaca.');
        return;
      }
      setFileName(file.name);
      setWorkbook(wb);
      loadSheet(wb, wb.SheetNames[0]);
    } catch {
      setParseError(
        'Gagal membaca file Excel. Pastikan file tidak rusak atau terenkripsi.'
      );
    }
  };

  // Preview for 3-Type Columns Mode (Normal, Tanggung, Kecil)
  const previewThreeTypeRows = useMemo<PreviewThreeTypeRow[]>(() => {
    if (formatMode !== 'three_types' || rawRows.length === 0) return [];

    return rawRows.map((row, idx) => {
      const rowNumber = idx + 2;
      const dateStr =
        threeMapping.dateIdx >= 0 ? parseExcelDate(row[threeMapping.dateIdx]) : null;
      const buyerRaw =
        threeMapping.buyerIdx >= 0
          ? String(row[threeMapping.buyerIdx] ?? '')
              .trim()
              .slice(0, VALIDATION_LIMITS.BUYER_NAME_MAX)
          : '';

      if (
        buyerRaw.toUpperCase() === 'TOTAL' ||
        (dateStr === null &&
          threeMapping.dateIdx >= 0 &&
          String(row[threeMapping.dateIdx] ?? '').trim().toUpperCase() === 'TOTAL')
      ) {
        return {
          rowNumber,
          date: null,
          buyerName: 'TOTAL',
          normalCount: 0,
          normalPrice: 0,
          tanggungCount: 0,
          tanggungPrice: 0,
          kecilCount: 0,
          kecilPrice: 0,
          totalEggs: 0,
          totalAmount: 0,
          paymentMethod: fallbackMethod,
          paymentStatus: fallbackStatus,
          notes: '',
          entries: [],
          status: 'error',
          message: 'Baris rekap/total diabaikan',
        };
      }

      const rawNormalQty =
        threeMapping.normalQtyIdx >= 0
          ? parseExcelInt(row[threeMapping.normalQtyIdx]) ?? 0
          : 0;
      const rawTanggungQty =
        threeMapping.tanggungQtyIdx >= 0
          ? parseExcelInt(row[threeMapping.tanggungQtyIdx]) ?? 0
          : 0;
      const rawKecilQty =
        threeMapping.kecilQtyIdx >= 0
          ? parseExcelInt(row[threeMapping.kecilQtyIdx]) ?? 0
          : 0;

      const normalCount = Math.max(0, rawNormalQty);
      const tanggungCount = Math.max(0, rawTanggungQty);
      const kecilCount = Math.max(0, rawKecilQty);

      const cellNormalPrice =
        threeMapping.normalPriceIdx >= 0
          ? parseExcelDecimal(row[threeMapping.normalPriceIdx])
          : null;
      const cellTanggungPrice =
        threeMapping.tanggungPriceIdx >= 0
          ? parseExcelDecimal(row[threeMapping.tanggungPriceIdx])
          : null;
      const cellKecilPrice =
        threeMapping.kecilPriceIdx >= 0
          ? parseExcelDecimal(row[threeMapping.kecilPriceIdx])
          : null;

      const normalPrice =
        cellNormalPrice !== null && cellNormalPrice >= 0
          ? cellNormalPrice
          : Math.max(0, defaultNormalPrice);
      const tanggungPrice =
        cellTanggungPrice !== null && cellTanggungPrice >= 0
          ? cellTanggungPrice
          : Math.max(0, defaultTanggungPrice);
      const kecilPrice =
        cellKecilPrice !== null && cellKecilPrice >= 0
          ? cellKecilPrice
          : Math.max(0, defaultKecilPrice);

      const paymentMethod =
        threeMapping.paymentMethodIdx >= 0
          ? parsePaymentMethodCell(
              row[threeMapping.paymentMethodIdx],
              fallbackMethod
            )
          : fallbackMethod;
      const paymentStatus =
        threeMapping.paymentStatusIdx >= 0
          ? parsePaymentStatusCell(
              row[threeMapping.paymentStatusIdx],
              fallbackStatus
            )
          : fallbackStatus;
      const notes =
        threeMapping.notesIdx >= 0
          ? String(row[threeMapping.notesIdx] ?? '')
              .trim()
              .slice(0, VALIDATION_LIMITS.NOTES_MAX)
          : '';

      const totalEggs = normalCount + tanggungCount + kecilCount;
      const totalAmount = Number(
        (
          normalCount * normalPrice +
          tanggungCount * tanggungPrice +
          kecilCount * kecilPrice
        ).toFixed(2)
      );

      if (!dateStr) {
        return {
          rowNumber,
          date: null,
          buyerName: buyerRaw,
          normalCount,
          normalPrice,
          tanggungCount,
          tanggungPrice,
          kecilCount,
          kecilPrice,
          totalEggs,
          totalAmount,
          paymentMethod,
          paymentStatus,
          notes,
          entries: [],
          status: 'error',
          message: 'Format tanggal tidak valid',
        };
      }

      if (!buyerRaw) {
        return {
          rowNumber,
          date: dateStr,
          buyerName: '',
          normalCount,
          normalPrice,
          tanggungCount,
          tanggungPrice,
          kecilCount,
          kecilPrice,
          totalEggs,
          totalAmount,
          paymentMethod,
          paymentStatus,
          notes,
          entries: [],
          status: 'error',
          message: 'Nama pembeli kosong',
        };
      }

      if (rawNormalQty < 0 || rawTanggungQty < 0 || rawKecilQty < 0) {
        return {
          rowNumber,
          date: dateStr,
          buyerName: buyerRaw,
          normalCount,
          normalPrice,
          tanggungCount,
          tanggungPrice,
          kecilCount,
          kecilPrice,
          totalEggs,
          totalAmount,
          paymentMethod,
          paymentStatus,
          notes,
          entries: [],
          status: 'error',
          message: 'Jumlah butir tidak boleh negatif',
        };
      }

      if (totalEggs <= 0) {
        return {
          rowNumber,
          date: dateStr,
          buyerName: buyerRaw,
          normalCount: 0,
          normalPrice,
          tanggungCount: 0,
          tanggungPrice,
          kecilCount: 0,
          kecilPrice,
          totalEggs: 0,
          totalAmount: 0,
          paymentMethod,
          paymentStatus,
          notes,
          entries: [],
          status: 'error',
          message: 'Normal, Tanggung & Kecil kosong / 0',
        };
      }

      const entries: SaleInput[] = [];
      if (normalCount > 0) {
        entries.push({
          date: dateStr,
          buyerName: buyerRaw,
          eggCategory: 'Normal',
          customCategoryName: '',
          eggCount: normalCount,
          pricePerEgg: normalPrice,
          paymentMethod,
          paymentStatus,
          notes,
        });
      }
      if (tanggungCount > 0) {
        entries.push({
          date: dateStr,
          buyerName: buyerRaw,
          eggCategory: 'Tanggung',
          customCategoryName: '',
          eggCount: tanggungCount,
          pricePerEgg: tanggungPrice,
          paymentMethod,
          paymentStatus,
          notes,
        });
      }
      if (kecilCount > 0) {
        entries.push({
          date: dateStr,
          buyerName: buyerRaw,
          eggCategory: 'Kecil',
          customCategoryName: '',
          eggCount: kecilCount,
          pricePerEgg: kecilPrice,
          paymentMethod,
          paymentStatus,
          notes,
        });
      }

      return {
        rowNumber,
        date: dateStr,
        buyerName: buyerRaw,
        normalCount,
        normalPrice,
        tanggungCount,
        tanggungPrice,
        kecilCount,
        kecilPrice,
        totalEggs,
        totalAmount,
        paymentMethod,
        paymentStatus,
        notes,
        entries,
        status: 'ready',
        message: `Siap impor (${entries.length} jenis)`,
      };
    });
  }, [
    formatMode,
    rawRows,
    threeMapping,
    defaultNormalPrice,
    defaultTanggungPrice,
    defaultKecilPrice,
    fallbackMethod,
    fallbackStatus,
  ]);

  // Preview for 1-Category-Per-Row Mode
  const previewSingleRows = useMemo<PreviewSingleRow[]>(() => {
    if (formatMode !== 'single_category' || rawRows.length === 0) return [];

    return rawRows.map((row, idx) => {
      const rowNumber = idx + 2;
      const dateStr =
        singleMapping.dateIdx >= 0
          ? parseExcelDate(row[singleMapping.dateIdx])
          : null;
      const buyerRaw =
        singleMapping.buyerIdx >= 0
          ? String(row[singleMapping.buyerIdx] ?? '')
              .trim()
              .slice(0, VALIDATION_LIMITS.BUYER_NAME_MAX)
          : '';

      if (
        buyerRaw.toUpperCase() === 'TOTAL' ||
        (dateStr === null &&
          singleMapping.dateIdx >= 0 &&
          String(row[singleMapping.dateIdx] ?? '').trim().toUpperCase() === 'TOTAL')
      ) {
        return {
          rowNumber,
          date: null,
          buyerName: 'TOTAL',
          eggCategory: fallbackCategory,
          customCategoryName: '',
          eggCount: 0,
          pricePerEgg: 0,
          totalAmount: 0,
          paymentMethod: fallbackMethod,
          paymentStatus: fallbackStatus,
          notes: '',
          status: 'error',
          message: 'Baris rekap/total diabaikan',
        };
      }

      const rawCatText =
        singleMapping.categoryIdx >= 0
          ? String(row[singleMapping.categoryIdx] ?? '').trim()
          : '';
      const rawCustomText =
        singleMapping.customCategoryIdx >= 0
          ? String(row[singleMapping.customCategoryIdx] ?? '').trim()
          : '';

      let resolvedCategory = rawCatText || fallbackCategory;
      let resolvedCustomName = '';

      if (resolvedCategory.toLowerCase() === 'custom') {
        resolvedCategory = 'Custom';
        resolvedCustomName =
          rawCustomText.slice(0, VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX) ||
          'Custom';
      } else {
        const masterMatch = categoryLookup.get(resolvedCategory.toLowerCase());
        if (masterMatch) {
          resolvedCategory = masterMatch.name;
        } else if (resolvedCategory.length > VALIDATION_LIMITS.CATEGORY_NAME_MAX) {
          resolvedCustomName = resolvedCategory.slice(
            0,
            VALIDATION_LIMITS.CUSTOM_CATEGORY_MAX
          );
          resolvedCategory = 'Custom';
        }
      }

      const eggCount =
        singleMapping.eggCountIdx >= 0
          ? parseExcelInt(row[singleMapping.eggCountIdx])
          : null;
      const explicitPrice =
        singleMapping.pricePerEggIdx >= 0
          ? parseExcelDecimal(row[singleMapping.pricePerEggIdx])
          : null;
      const explicitTotal =
        singleMapping.totalAmountIdx >= 0
          ? parseExcelDecimal(row[singleMapping.totalAmountIdx])
          : null;

      let pricePerEgg = resolveDefaultPrice(resolvedCategory);
      if (explicitPrice !== null && explicitPrice >= 0) {
        pricePerEgg = explicitPrice;
      } else if (
        explicitTotal !== null &&
        explicitTotal >= 0 &&
        eggCount !== null &&
        eggCount > 0
      ) {
        pricePerEgg = Number((explicitTotal / eggCount).toFixed(2));
      }

      const paymentMethod =
        singleMapping.paymentMethodIdx >= 0
          ? parsePaymentMethodCell(
              row[singleMapping.paymentMethodIdx],
              fallbackMethod
            )
          : fallbackMethod;
      const paymentStatus =
        singleMapping.paymentStatusIdx >= 0
          ? parsePaymentStatusCell(
              row[singleMapping.paymentStatusIdx],
              fallbackStatus
            )
          : fallbackStatus;
      const notes =
        singleMapping.notesIdx >= 0
          ? String(row[singleMapping.notesIdx] ?? '')
              .trim()
              .slice(0, VALIDATION_LIMITS.NOTES_MAX)
          : '';

      const safeCount = eggCount ?? 0;
      const totalAmount = Number(
        (Math.max(0, safeCount) * Math.max(0, pricePerEgg)).toFixed(2)
      );

      if (!dateStr) {
        return {
          rowNumber,
          date: null,
          buyerName: buyerRaw,
          eggCategory: resolvedCategory,
          customCategoryName: resolvedCustomName,
          eggCount: safeCount,
          pricePerEgg,
          totalAmount,
          paymentMethod,
          paymentStatus,
          notes,
          status: 'error',
          message: 'Format tanggal tidak valid',
        };
      }

      if (!buyerRaw) {
        return {
          rowNumber,
          date: dateStr,
          buyerName: '',
          eggCategory: resolvedCategory,
          customCategoryName: resolvedCustomName,
          eggCount: safeCount,
          pricePerEgg,
          totalAmount,
          paymentMethod,
          paymentStatus,
          notes,
          status: 'error',
          message: 'Nama pembeli kosong',
        };
      }

      if (eggCount === null || eggCount <= 0) {
        return {
          rowNumber,
          date: dateStr,
          buyerName: buyerRaw,
          eggCategory: resolvedCategory,
          customCategoryName: resolvedCustomName,
          eggCount: safeCount,
          pricePerEgg,
          totalAmount,
          paymentMethod,
          paymentStatus,
          notes,
          status: 'error',
          message: 'Jumlah butir harus > 0',
        };
      }

      if (pricePerEgg < 0) {
        return {
          rowNumber,
          date: dateStr,
          buyerName: buyerRaw,
          eggCategory: resolvedCategory,
          customCategoryName: resolvedCustomName,
          eggCount: safeCount,
          pricePerEgg,
          totalAmount,
          paymentMethod,
          paymentStatus,
          notes,
          status: 'error',
          message: 'Harga per butir tidak valid',
        };
      }

      return {
        rowNumber,
        date: dateStr,
        buyerName: buyerRaw,
        eggCategory: resolvedCategory,
        customCategoryName: resolvedCustomName,
        eggCount: safeCount,
        pricePerEgg,
        totalAmount,
        paymentMethod,
        paymentStatus,
        notes,
        status: 'ready',
        message: 'Siap impor',
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    formatMode,
    rawRows,
    singleMapping,
    fallbackCategory,
    fallbackMethod,
    fallbackStatus,
    categoryLookup,
    latestPrice,
  ]);

  const actionableSales = useMemo<SaleInput[]>(() => {
    if (formatMode === 'three_types') {
      return previewThreeTypeRows
        .filter((r) => r.status === 'ready')
        .flatMap((r) => r.entries);
    }
    return previewSingleRows
      .filter((r) => r.status === 'ready' && r.date)
      .map((r) => ({
        date: r.date!,
        buyerName: r.buyerName,
        eggCategory: r.eggCategory,
        customCategoryName: r.customCategoryName,
        eggCount: r.eggCount,
        pricePerEgg: r.pricePerEgg,
        paymentMethod: r.paymentMethod,
        paymentStatus: r.paymentStatus,
        notes: r.notes,
      }));
  }, [formatMode, previewThreeTypeRows, previewSingleRows]);

  const stats = useMemo(() => {
    if (formatMode === 'three_types') {
      const readyRows = previewThreeTypeRows.filter((r) => r.status === 'ready');
      return {
        readyRowCount: readyRows.length,
        entryCount: actionableSales.length,
        errorCount: previewThreeTypeRows.length - readyRows.length,
        totalNormal: readyRows.reduce((s, r) => s + r.normalCount, 0),
        totalTanggung: readyRows.reduce((s, r) => s + r.tanggungCount, 0),
        totalKecil: readyRows.reduce((s, r) => s + r.kecilCount, 0),
        totalEggs: readyRows.reduce((s, r) => s + r.totalEggs, 0),
        totalRevenue: readyRows.reduce((s, r) => s + r.totalAmount, 0),
      };
    }

    const readyRows = previewSingleRows.filter((r) => r.status === 'ready');
    return {
      readyRowCount: readyRows.length,
      entryCount: actionableSales.length,
      errorCount: previewSingleRows.length - readyRows.length,
      totalNormal: 0,
      totalTanggung: 0,
      totalKecil: 0,
      totalEggs: readyRows.reduce((s, r) => s + r.eggCount, 0),
      totalRevenue: readyRows.reduce((s, r) => s + r.totalAmount, 0),
    };
  }, [formatMode, previewThreeTypeRows, previewSingleRows, actionableSales.length]);

  const handleImport = async () => {
    if (actionableSales.length === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      const count = await importSalesBatch(uid, actionableSales);
      onSuccess(count);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Gagal mengimpor data penjualan ke database.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Impor Penjualan Telur dari Excel
            </h2>
            <p className="text-xs text-slate-500">
              Mendukung kolom terpisah untuk telur Normal, Tanggung, dan Kecil dalam satu baris transaksi.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadSalesExcelTemplate(eggCategories)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Template (.xlsx)
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel impor penjualan"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {parseError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{parseError}</span>
        </div>
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handleFile(dropped);
        }}
        className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
          dragActive
            ? 'border-slate-900 bg-slate-50'
            : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) void handleFile(chosen);
            e.target.value = '';
          }}
        />
        <Upload className="w-6 h-6 text-slate-500 mx-auto mb-2" />
        {fileName ? (
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">{fileName}</p>
            <p className="text-xs text-slate-500">
              {formatNumber(rawRows.length)} baris terbaca ·{' '}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-slate-900 font-medium underline"
              >
                Ganti file Excel
              </button>
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-slate-800">
              Seret file Excel penjualan ke sini, atau{' '}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-slate-900 font-semibold underline"
              >
                pilih file dari perangkat
              </button>
            </p>
            <p className="text-xs text-slate-500">
              Kolom template: Tanggal, Pembeli, Normal, Harga Normal, Tanggung, Harga Tanggung, Kecil, Harga Kecil, Metode &amp; Status Bayar.
            </p>
          </div>
        )}
      </div>

      {/* Format Mode & Column Mapping */}
      {workbook && headers.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFormatMode('three_types')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  formatMode === 'three_types'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kolom Normal, Tanggung &amp; Kecil
              </button>
              <button
                type="button"
                onClick={() => setFormatMode('single_category')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  formatMode === 'single_category'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1 Kategori per Baris
              </button>
            </div>

            {workbook.SheetNames.length > 1 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Sheet:</span>
                <select
                  value={selectedSheet}
                  onChange={(e) => loadSheet(workbook, e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {workbook.SheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {formatMode === 'three_types' ? (
            <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Kolom Tanggal *
                  </label>
                  <select
                    value={threeMapping.dateIdx}
                    onChange={(e) =>
                      setThreeMapping({
                        ...threeMapping,
                        dateIdx: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={-1}>-- Pilih Kolom --</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Kolom Nama Pembeli *
                  </label>
                  <select
                    value={threeMapping.buyerIdx}
                    onChange={(e) =>
                      setThreeMapping({
                        ...threeMapping,
                        buyerIdx: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={-1}>-- Pilih Kolom --</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Kolom Metode &amp; Status Bayar
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Kolom metode bayar"
                      value={threeMapping.paymentMethodIdx}
                      onChange={(e) =>
                        setThreeMapping({
                          ...threeMapping,
                          paymentMethodIdx: Number(e.target.value),
                        })
                      }
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={-1}>Default: {fallbackMethod}</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Kolom status bayar"
                      value={threeMapping.paymentStatusIdx}
                      onChange={(e) =>
                        setThreeMapping({
                          ...threeMapping,
                          paymentStatusIdx: Number(e.target.value),
                        })
                      }
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={-1}>
                        Default: {fallbackStatus === 'lunas' ? 'Lunas' : 'Belum'}
                      </option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Default Metode / Status
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Default metode bayar"
                      value={fallbackMethod}
                      onChange={(e) =>
                        setFallbackMethod(e.target.value as PaymentMethod)
                      }
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="tunai">Tunai</option>
                      <option value="transfer">Transfer</option>
                      <option value="tempo">Tempo</option>
                    </select>
                    <select
                      aria-label="Default status bayar"
                      value={fallbackStatus}
                      onChange={(e) =>
                        setFallbackStatus(e.target.value as PaymentStatus)
                      }
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="lunas">Lunas</option>
                      <option value="belum_lunas">Belum Lunas</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 3 Egg Type Column Pairs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                {/* Normal */}
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-900">
                    1. Telur Normal
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Kolom Jumlah Butir Normal
                    </label>
                    <select
                      value={threeMapping.normalQtyIdx}
                      onChange={(e) =>
                        setThreeMapping({
                          ...threeMapping,
                          normalQtyIdx: Number(e.target.value),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={-1}>-- Tidak Ada / 0 --</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Kolom Harga Normal
                      </label>
                      <select
                        value={threeMapping.normalPriceIdx}
                        onChange={(e) =>
                          setThreeMapping({
                            ...threeMapping,
                            normalPriceIdx: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={-1}>Pakai Default</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Default (Rp/btr)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={defaultNormalPrice}
                        onChange={(e) =>
                          setDefaultNormalPrice(Number(e.target.value))
                        }
                        className="w-full px-2 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Tanggung */}
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-900">
                    2. Telur Tanggung
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Kolom Jumlah Butir Tanggung
                    </label>
                    <select
                      value={threeMapping.tanggungQtyIdx}
                      onChange={(e) =>
                        setThreeMapping({
                          ...threeMapping,
                          tanggungQtyIdx: Number(e.target.value),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={-1}>-- Tidak Ada / 0 --</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Kolom Harga Tanggung
                      </label>
                      <select
                        value={threeMapping.tanggungPriceIdx}
                        onChange={(e) =>
                          setThreeMapping({
                            ...threeMapping,
                            tanggungPriceIdx: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={-1}>Pakai Default</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Default (Rp/btr)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={defaultTanggungPrice}
                        onChange={(e) =>
                          setDefaultTanggungPrice(Number(e.target.value))
                        }
                        className="w-full px-2 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Kecil */}
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-900">
                    3. Telur Kecil
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Kolom Jumlah Butir Kecil
                    </label>
                    <select
                      value={threeMapping.kecilQtyIdx}
                      onChange={(e) =>
                        setThreeMapping({
                          ...threeMapping,
                          kecilQtyIdx: Number(e.target.value),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={-1}>-- Tidak Ada / 0 --</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Kolom Harga Kecil
                      </label>
                      <select
                        value={threeMapping.kecilPriceIdx}
                        onChange={(e) =>
                          setThreeMapping({
                            ...threeMapping,
                            kecilPriceIdx: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={-1}>Pakai Default</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Default (Rp/btr)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={defaultKecilPrice}
                        onChange={(e) =>
                          setDefaultKecilPrice(Number(e.target.value))
                        }
                        className="w-full px-2 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kolom Tanggal *
                </label>
                <select
                  value={singleMapping.dateIdx}
                  onChange={(e) =>
                    setSingleMapping({
                      ...singleMapping,
                      dateIdx: Number(e.target.value),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={-1}>-- Pilih Kolom --</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kolom Nama Pembeli *
                </label>
                <select
                  value={singleMapping.buyerIdx}
                  onChange={(e) =>
                    setSingleMapping({
                      ...singleMapping,
                      buyerIdx: Number(e.target.value),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={-1}>-- Pilih Kolom --</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kolom Jumlah Butir *
                </label>
                <select
                  value={singleMapping.eggCountIdx}
                  onChange={(e) =>
                    setSingleMapping({
                      ...singleMapping,
                      eggCountIdx: Number(e.target.value),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={-1}>-- Pilih Kolom --</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kolom Harga / Butir
                </label>
                <select
                  value={singleMapping.pricePerEggIdx}
                  onChange={(e) =>
                    setSingleMapping({
                      ...singleMapping,
                      pricePerEggIdx: Number(e.target.value),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={-1}>Otomatis dari Kategori / Total</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kolom Kategori
                </label>
                <select
                  value={singleMapping.categoryIdx}
                  onChange={(e) =>
                    setSingleMapping({
                      ...singleMapping,
                      categoryIdx: Number(e.target.value),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={-1}>Gunakan Kategori Bawaan</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kategori Bawaan (jika kosong)
                </label>
                <select
                  value={fallbackCategory}
                  onChange={(e) => setFallbackCategory(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {fallbackCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kolom Metode &amp; Status Bayar
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Kolom metode pembayaran"
                    value={singleMapping.paymentMethodIdx}
                    onChange={(e) =>
                      setSingleMapping({
                        ...singleMapping,
                        paymentMethodIdx: Number(e.target.value),
                      })
                    }
                    className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={-1}>Default: {fallbackMethod}</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Kolom status pembayaran"
                    value={singleMapping.paymentStatusIdx}
                    onChange={(e) =>
                      setSingleMapping({
                        ...singleMapping,
                        paymentStatusIdx: Number(e.target.value),
                      })
                    }
                    className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={-1}>
                      Default: {fallbackStatus === 'lunas' ? 'Lunas' : 'Belum'}
                    </option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Default Metode / Status
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Default metode bayar"
                    value={fallbackMethod}
                    onChange={(e) =>
                      setFallbackMethod(e.target.value as PaymentMethod)
                    }
                    className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="tunai">Tunai</option>
                    <option value="transfer">Transfer</option>
                    <option value="tempo">Tempo</option>
                  </select>
                  <select
                    aria-label="Default status bayar"
                    value={fallbackStatus}
                    onChange={(e) =>
                      setFallbackStatus(e.target.value as PaymentStatus)
                    }
                    className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="lunas">Lunas</option>
                    <option value="belum_lunas">Belum Lunas</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Summary Bar */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-emerald-700 font-semibold font-mono-num">
              {stats.readyRowCount} baris siap ({stats.entryCount} transaksi)
            </span>
            {formatMode === 'three_types' && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-600 font-mono-num">
                  Normal {formatNumber(stats.totalNormal)} · Tanggung{' '}
                  {formatNumber(stats.totalTanggung)} · Kecil{' '}
                  {formatNumber(stats.totalKecil)}
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="text-slate-700 font-mono-num">
              Total {formatNumber(stats.totalEggs)} butir
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="text-slate-900 font-semibold font-mono-num">
              {formatIDR(stats.totalRevenue)}
            </span>
            {stats.errorCount > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-red-700 font-semibold font-mono-num">
                  {stats.errorCount} baris diabaikan/bermasalah
                </span>
              </>
            )}
          </div>

          {/* Preview Table */}
          {formatMode === 'three_types' && previewThreeTypeRows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                    <tr className="text-left font-semibold text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Tanggal</th>
                      <th className="py-2 px-3">Pembeli</th>
                      <th className="py-2 px-3 text-right">Normal</th>
                      <th className="py-2 px-3 text-right">Tanggung</th>
                      <th className="py-2 px-3 text-right">Kecil</th>
                      <th className="py-2 px-3 text-right">Total Tagihan</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {previewThreeTypeRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.status === 'error'
                            ? 'bg-red-50/50 text-slate-500'
                            : 'hover:bg-slate-50/70'
                        }
                      >
                        <td className="py-2 px-3 font-mono-num text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="py-2 px-3 font-mono-num text-slate-900 whitespace-nowrap">
                          {row.date ? formatDateID(row.date) : '-'}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {row.buyerName || '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {row.normalCount > 0 ? (
                            <div>
                              <span className="font-medium text-slate-900">
                                {formatNumber(row.normalCount)}
                              </span>
                              <span className="block text-[10px] text-slate-400">
                                @{formatIDR(row.normalPrice)}
                              </span>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {row.tanggungCount > 0 ? (
                            <div>
                              <span className="font-medium text-slate-900">
                                {formatNumber(row.tanggungCount)}
                              </span>
                              <span className="block text-[10px] text-slate-400">
                                @{formatIDR(row.tanggungPrice)}
                              </span>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {row.kecilCount > 0 ? (
                            <div>
                              <span className="font-medium text-slate-900">
                                {formatNumber(row.kecilCount)}
                              </span>
                              <span className="block text-[10px] text-slate-400">
                                @{formatIDR(row.kecilPrice)}
                              </span>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {formatIDR(row.totalAmount)}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              row.status === 'ready'
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            {row.message}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {formatMode === 'single_category' && previewSingleRows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                    <tr className="text-left font-semibold text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Tanggal</th>
                      <th className="py-2 px-3">Pembeli</th>
                      <th className="py-2 px-3">Kategori</th>
                      <th className="py-2 px-3 text-right">Butir</th>
                      <th className="py-2 px-3 text-right">Harga/Btr</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {previewSingleRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.status === 'error'
                            ? 'bg-red-50/50 text-slate-500'
                            : 'hover:bg-slate-50/70'
                        }
                      >
                        <td className="py-2 px-3 font-mono-num text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="py-2 px-3 font-mono-num text-slate-900 whitespace-nowrap">
                          {row.date ? formatDateID(row.date) : '-'}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {row.buyerName || '-'}
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          {row.eggCategory === 'Custom'
                            ? row.customCategoryName || 'Custom'
                            : row.eggCategory}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {row.eggCount > 0 ? formatNumber(row.eggCount) : '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatIDR(row.pricePerEgg)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {formatIDR(row.totalAmount)}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              row.status === 'ready'
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            {row.message}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={importing || actionableSales.length === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              {importing
                ? 'Mengimpor ke Database...'
                : `Impor ${formatNumber(actionableSales.length)} Penjualan`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
