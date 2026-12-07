import * as XLSX from 'xlsx';
import {
  EggCategoryItem,
  EggSale,
  PaymentMethod,
  PaymentStatus,
} from '../types';
import { getTodayISO } from './format';
import { parseExcelInt } from './excelImport';

export interface SalesColumnMapping {
  dateIdx: number;
  buyerIdx: number;
  categoryIdx: number;
  customCategoryIdx: number;
  eggCountIdx: number;
  pricePerEggIdx: number;
  totalAmountIdx: number;
  paymentMethodIdx: number;
  paymentStatusIdx: number;
  notesIdx: number;
}

export interface SalesThreeTypeMapping {
  dateIdx: number;
  buyerIdx: number;
  normalQtyIdx: number;
  normalPriceIdx: number;
  tanggungQtyIdx: number;
  tanggungPriceIdx: number;
  kecilQtyIdx: number;
  kecilPriceIdx: number;
  paymentMethodIdx: number;
  paymentStatusIdx: number;
  notesIdx: number;
}

const METHOD_LABEL: Record<PaymentMethod, string> = {
  tunai: 'Tunai',
  transfer: 'Transfer',
  tempo: 'Tempo',
};

function getDisplayCategory(sale: EggSale): string {
  if (sale.eggCategory === 'Custom') {
    return sale.customCategoryName.trim() || 'Custom';
  }
  return sale.eggCategory;
}

export function exportSalesToExcel(sales: EggSale[]): void {
  const totalEggs = sales.reduce((acc, s) => acc + s.eggCount, 0);
  const totalRevenue = sales.reduce((acc, s) => acc + s.totalAmount, 0);

  const detailRows: (string | number)[][] = [
    [
      'Tanggal',
      'Pembeli',
      'Kategori',
      'Subkategori Custom',
      'Jumlah Butir',
      'Harga/Butir (Rp)',
      'Total Tagihan (Rp)',
      'Metode Pembayaran',
      'Status Pembayaran',
      'Catatan',
    ],
    ...sales.map((s) => [
      s.date,
      s.buyerName,
      getDisplayCategory(s),
      s.eggCategory === 'Custom' ? s.customCategoryName : '',
      s.eggCount,
      s.pricePerEgg,
      s.totalAmount,
      METHOD_LABEL[s.paymentMethod],
      s.paymentStatus === 'lunas' ? 'Lunas' : 'Belum Lunas',
      s.notes,
    ]),
    [
      'TOTAL',
      `${sales.length} transaksi`,
      '',
      '',
      totalEggs,
      '',
      totalRevenue,
      '',
      '',
      '',
    ],
  ];

  const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 14 },
    { wch: 26 },
    { wch: 20 },
    { wch: 22 },
    { wch: 15 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 30 },
  ];

  // Build category summary sheet
  const byCategory = new Map<
    string,
    { count: number; eggs: number; revenue: number }
  >();
  for (const s of sales) {
    const label = getDisplayCategory(s);
    const curr = byCategory.get(label) || { count: 0, eggs: 0, revenue: 0 };
    curr.count += 1;
    curr.eggs += s.eggCount;
    curr.revenue += s.totalAmount;
    byCategory.set(label, curr);
  }

  const summaryRows: (string | number)[][] = [
    ['Kategori Telur', 'Jumlah Transaksi', 'Total Butir', 'Total Omzet (Rp)'],
    ...Array.from(byCategory.entries()).map(([cat, stats]) => [
      cat,
      stats.count,
      stats.eggs,
      stats.revenue,
    ]),
    ['TOTAL', sales.length, totalEggs, totalRevenue],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 24 },
    { wch: 18 },
    { wch: 16 },
    { wch: 22 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Penjualan Telur');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Kategori');
  XLSX.writeFile(wb, `penjualan-telur-${getTodayISO()}.xlsx`);
}

export function downloadSalesExcelTemplate(
  eggCategories: EggCategoryItem[]
): void {
  const findDefaultPrice = (name: string, fallback: number): number => {
    const found = eggCategories.find(
      (c) => c.name.trim().toLowerCase() === name.toLowerCase()
    );
    return found ? found.defaultPricePerEgg : fallback;
  };

  const normalPrice = findDefaultPrice('Normal', 1750);
  const tanggungPrice = findDefaultPrice('Tanggung', 1600);
  const kecilPrice = findDefaultPrice('Kecil', 1400);

  const today = getTodayISO();
  const rows: (string | number)[][] = [
    [
      'tanggal',
      'pembeli',
      'normal',
      'harga_normal',
      'tanggung',
      'harga_tanggung',
      'kecil',
      'harga_kecil',
      'metode_bayar',
      'status_bayar',
      'catatan',
    ],
    [
      today,
      'Agen Telur Berkah Jaya',
      480,
      normalPrice,
      180,
      tanggungPrice,
      60,
      kecilPrice,
      'Tunai',
      'Lunas',
      'Pengiriman pagi',
    ],
    [
      today,
      'Toko Kue Sari',
      300,
      normalPrice,
      0,
      tanggungPrice,
      120,
      kecilPrice,
      'Transfer',
      'Belum Lunas',
      'Pembayaran tempo 3 hari',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 24 },
    { wch: 12 },
    { wch: 14 },
    { wch: 12 },
    { wch: 15 },
    { wch: 12 },
    { wch: 13 },
    { wch: 14 },
    { wch: 14 },
    { wch: 26 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template Penjualan');
  XLSX.writeFile(wb, `template-penjualan-telur-${today}.xlsx`);
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[_\-()/%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectSalesThreeTypeMapping(
  headers: string[]
): SalesThreeTypeMapping {
  const norm = headers.map(normalizeHeader);

  const findIndex = (
    keywords: string[],
    excludeKeywords: string[] = []
  ): number =>
    norm.findIndex(
      (h) =>
        keywords.some((kw) => h === kw || h.includes(kw)) &&
        !excludeKeywords.some((ex) => h.includes(ex))
    );

  const isPriceWord = ['harga', 'price', 'rp', 'tarif', 'satuan'];
  const isTotalWord = ['total', 'omzet', 'jumlah tagihan', 'subtotal'];

  const normalPriceIdx = norm.findIndex(
    (h) =>
      isPriceWord.some((p) => h.includes(p)) &&
      (h.includes('normal') || h.includes('besar'))
  );
  const tanggungPriceIdx = norm.findIndex(
    (h) =>
      isPriceWord.some((p) => h.includes(p)) &&
      (h.includes('tanggung') || h.includes('sedang') || h.includes('medium'))
  );
  const kecilPriceIdx = norm.findIndex(
    (h) =>
      isPriceWord.some((p) => h.includes(p)) &&
      (h.includes('kecil') || h.includes('pullet') || h.includes('small'))
  );

  const normalQtyIdx = findIndex(
    ['telur normal', 'butir normal', 'qty normal', 'jumlah normal', 'normal'],
    [...isPriceWord, ...isTotalWord]
  );
  const tanggungQtyIdx = findIndex(
    [
      'telur tanggung',
      'butir tanggung',
      'qty tanggung',
      'jumlah tanggung',
      'tanggung',
      'sedang',
      'medium',
    ],
    [...isPriceWord, ...isTotalWord]
  );
  const kecilQtyIdx = findIndex(
    [
      'telur kecil',
      'butir kecil',
      'qty kecil',
      'jumlah kecil',
      'kecil',
      'pullet',
      'small',
    ],
    [...isPriceWord, ...isTotalWord]
  );

  return {
    dateIdx: findIndex(['tanggal penjualan', 'tanggal', 'tgl', 'date']),
    buyerIdx: findIndex([
      'nama pembeli',
      'pembeli',
      'pelanggan',
      'customer',
      'buyer',
    ]),
    normalQtyIdx,
    normalPriceIdx,
    tanggungQtyIdx,
    tanggungPriceIdx,
    kecilQtyIdx,
    kecilPriceIdx,
    paymentMethodIdx: findIndex([
      'metode pembayaran',
      'metode bayar',
      'metode',
      'payment method',
    ]),
    paymentStatusIdx: findIndex([
      'status pembayaran',
      'status bayar',
      'status',
      'payment status',
    ]),
    notesIdx: findIndex(['catatan', 'keterangan', 'notes', 'note']),
  };
}

export function detectSalesColumnMapping(headers: string[]): SalesColumnMapping {
  const norm = headers.map(normalizeHeader);

  const findIndex = (keywords: string[]): number =>
    norm.findIndex((h) => keywords.some((kw) => h === kw || h.includes(kw)));

  return {
    dateIdx: findIndex(['tanggal penjualan', 'tanggal', 'tgl', 'date']),
    buyerIdx: findIndex(['nama pembeli', 'pembeli', 'pelanggan', 'customer', 'buyer']),
    categoryIdx: findIndex(['kategori telur', 'kategori', 'category', 'jenis']),
    customCategoryIdx: findIndex(['nama kategori custom', 'subkategori custom', 'custom category', 'subkategori']),
    eggCountIdx: findIndex(['jumlah butir', 'butir', 'qty', 'jumlah', 'egg count']),
    pricePerEggIdx: findIndex(['harga per butir', 'harga butir', 'harga satuan', 'price per egg', 'harga']),
    totalAmountIdx: findIndex(['total tagihan', 'total omzet', 'total harga', 'total amount', 'total']),
    paymentMethodIdx: findIndex(['metode pembayaran', 'metode bayar', 'metode', 'payment method']),
    paymentStatusIdx: findIndex(['status pembayaran', 'status bayar', 'status', 'payment status']),
    notesIdx: findIndex(['catatan', 'keterangan', 'notes', 'note']),
  };
}

export function parseExcelDecimal(cell: unknown): number | null {
  if (cell === null || cell === undefined || cell === '') return null;
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? Number(cell.toFixed(2)) : null;
  }
  const str = String(cell).trim();
  if (!str) return null;
  // Remove currency prefixes like "Rp" or spaces
  const cleaned = str.replace(/rp/gi, '').replace(/\s+/g, '');
  // Handle Indonesian thousand-dot formatting e.g. "1.750" or "840.000"
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
  }
  // Handle US comma thousand formatting e.g. "1,750"
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/,/g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
  }
  const fallback = Number(cleaned.replace(',', '.'));
  if (Number.isFinite(fallback)) return Number(fallback.toFixed(2));
  const intFallback = parseExcelInt(cell);
  return intFallback !== null ? intFallback : null;
}

export function parsePaymentMethodCell(
  cell: unknown,
  fallback: PaymentMethod
): PaymentMethod {
  const raw = String(cell ?? '').trim().toLowerCase();
  if (!raw) return fallback;
  if (raw.includes('transfer') || raw.includes('tf') || raw.includes('bank')) {
    return 'transfer';
  }
  if (raw.includes('tempo') || raw.includes('kredit') || raw.includes('hutang') || raw.includes('piutang')) {
    return 'tempo';
  }
  if (raw.includes('tunai') || raw.includes('cash')) {
    return 'tunai';
  }
  return fallback;
}

export function parsePaymentStatusCell(
  cell: unknown,
  fallback: PaymentStatus
): PaymentStatus {
  const raw = String(cell ?? '').trim().toLowerCase();
  if (!raw) return fallback;
  if (raw.includes('belum') || raw.includes('hutang') || raw.includes('piutang') || raw.includes('unpaid') || raw.includes('tempo')) {
    return 'belum_lunas';
  }
  if (raw.includes('lunas') || raw.includes('paid') || raw.includes('bayar')) {
    return 'lunas';
  }
  return fallback;
}
