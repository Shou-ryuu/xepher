import * as XLSX from 'xlsx';
import { Flock, VALIDATION_LIMITS } from '../types';
import { getTodayISO } from './format';

export interface ParsedSheetData {
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: unknown[][];
}

export interface ColumnMapping {
  dateIdx: number;
  flockIdx: number; // -1 if using fallback flock
  populationIdx: number; // -1 if using fallback flock population
  goodEggsIdx: number;
  crackedEggsIdx: number; // -1 if optional / 0
}

const ID_MONTHS: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, ags: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, november: 11, nop: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseExcelDate(cell: unknown): string | null {
  if (cell === null || cell === undefined || cell === '') return null;

  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const y = cell.getFullYear();
    const m = cell.getMonth() + 1;
    const d = cell.getDate();
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  if (typeof cell === 'number' && Number.isFinite(cell)) {
    // Excel serial date number (approx 1954 to 2119)
    if (cell >= 20000 && cell <= 80000) {
      const parsed = XLSX.SSF.parse_date_code(cell);
      if (parsed && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
        return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
      }
    }
    return null;
  }

  const raw = String(cell).trim();
  if (!raw) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let match = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  match = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const y = Number(match[3]);
    // Prefer DD/MM/YYYY (Indonesian standard), fallback MM/DD/YYYY if second > 12
    const d = second > 12 ? second : first;
    const m = second > 12 ? first : second;
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  // D MMM YYYY or D MMMM YYYY (e.g. "05 Des 2026" or "5 Desember 2026")
  match = raw.toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/);
  if (match) {
    const d = Number(match[1]);
    const m = ID_MONTHS[match[2]];
    const y = Number(match[3]);
    if (m && isValidCalendarDate(y, m, d)) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return null;
}

export function parseExcelInt(cell: unknown): number | null {
  if (cell === null || cell === undefined || cell === '') return null;
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? Math.round(cell) : null;
  }
  const str = String(cell).trim();
  if (!str) return null;
  // Handle thousand separators like "1.995" or "1,995" or "2.000.000"
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(str)) {
    const num = Number(str.replace(/[.,]/g, ''));
    return Number.isFinite(num) ? Math.round(num) : null;
  }
  const cleaned = str.replace(/[^\d-]/g, '');
  if (!cleaned || cleaned === '-') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[_\-()/%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const norm = headers.map(normalizeHeader);

  const findIndex = (keywords: string[]): number =>
    norm.findIndex((h) => keywords.some((kw) => h === kw || h.includes(kw)));

  const dateIdx = findIndex([
    'tanggal pencatatan',
    'tanggal',
    'tgl',
    'date',
    'hari',
  ]);
  const flockIdx = findIndex([
    'nama kandang',
    'kandang',
    'flock',
    'blok',
    'unit',
  ]);
  const populationIdx = findIndex([
    'populasi awal',
    'populasi hidup',
    'populasi',
    'jumlah ayam',
    'population',
    'ekor',
  ]);
  const goodEggsIdx = findIndex([
    'telur normal',
    'normal',
    'telur utuh',
    'utuh',
    'bagus',
    'good eggs',
    'good',
  ]);
  const crackedEggsIdx = findIndex([
    'telur retak',
    'retak',
    'bentes',
    'cracked',
  ]);

  return {
    dateIdx,
    flockIdx,
    populationIdx,
    goodEggsIdx,
    crackedEggsIdx,
  };
}

export function parseWorkbookSheet(
  workbook: XLSX.WorkBook,
  sheetName?: string
): ParsedSheetData {
  const activeSheet = sheetName || workbook.SheetNames[0] || '';
  const sheet = workbook.Sheets[activeSheet];
  if (!sheet) {
    return {
      sheetNames: workbook.SheetNames,
      activeSheet,
      headers: [],
      rows: [],
    };
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });

  // Find first row that looks like headers (>= 2 non-empty cells)
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rawRows.length, 10); i++) {
    const nonEmptyCount = rawRows[i].filter(
      (c) => String(c ?? '').trim() !== ''
    ).length;
    if (nonEmptyCount >= 2) {
      headerRowIndex = i;
      break;
    }
  }

  const headerRow = rawRows[headerRowIndex] || [];
  const headers = headerRow.map((h, idx) => {
    const str = String(h ?? '').trim();
    return str || `Kolom ${idx + 1}`;
  });

  const dataRows = rawRows.slice(headerRowIndex + 1).filter((row) =>
    row.some((cell) => String(cell ?? '').trim() !== '')
  );

  return {
    sheetNames: workbook.SheetNames,
    activeSheet,
    headers,
    rows: dataRows,
  };
}

export async function readExcelFile(file: File): Promise<XLSX.WorkBook> {
  const buffer = await file.arrayBuffer();
  return XLSX.read(buffer, { type: 'array', cellDates: false });
}

export function downloadProductionExcelTemplate(flocks: Flock[]): void {
  const activeFlock = flocks.find((f) => f.status === 'aktif') || flocks[0];
  const sampleFlockName = activeFlock?.name || 'Kandang A-01';
  const samplePop =
    activeFlock && activeFlock.currentPopulation > 0
      ? activeFlock.currentPopulation
      : activeFlock?.initialPopulation || 2000;

  const today = new Date();
  const formatOffset = (daysAgo: number): string => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };

  const rows = [
    [
      'tanggal_pencatatan',
      'nama_kandang',
      'populasi_awal',
      'telur_normal',
      'telur_retak',
    ],
    [formatOffset(1), sampleFlockName, samplePop, Math.round(samplePop * 0.87), 18],
    [getTodayISO(), sampleFlockName, samplePop, Math.round(samplePop * 0.88), 15],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 20 },
    { wch: 20 },
    { wch: 16 },
    { wch: 15 },
    { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pencatatan Harian');
  XLSX.writeFile(wb, `template-produksi-telur-${getTodayISO()}.xlsx`);
}

export function validateDateNotFuture(isoDate: string): boolean {
  if (!VALIDATION_LIMITS.DATE_PATTERN.test(isoDate)) return false;
  return isoDate <= getTodayISO();
}
