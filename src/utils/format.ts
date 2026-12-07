import { VALIDATION_LIMITS } from '../types';

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayISO(): string {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatNumber(val: number, decimals = 0): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(val) ? val : 0);
}

export function formatDateID(isoDate: string): string {
  if (!VALIDATION_LIMITS.DATE_PATTERN.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatShortDate(isoDate: string): string {
  if (!VALIDATION_LIMITS.DATE_PATTERN.test(isoDate)) return isoDate;
  const [, m, d] = isoDate.split('-');
  return `${d}/${m}`;
}

export function calculateHDP(totalEggs: number, population: number): number {
  if (population <= 0 || totalEggs <= 0) return 0;
  return Number(((totalEggs / population) * 100).toFixed(2));
}

export function calculateFCR(feedKg: number, eggWeightKg: number): number {
  if (feedKg <= 0 || eggWeightKg <= 0) return 0;
  return Number((feedKg / eggWeightKg).toFixed(2));
}

export function calculateCurrentAgeDays(
  chickInDate: string,
  entryAgeDays = 0,
  referenceDateISO?: string
): number {
  if (!VALIDATION_LIMITS.DATE_PATTERN.test(chickInDate)) return Math.max(0, entryAgeDays);
  const [y, m, d] = chickInDate.split('-').map(Number);
  const startUtc = Date.UTC(y, m - 1, d);

  const refStr = referenceDateISO || getTodayISO();
  const [ry, rm, rd] = refStr.split('-').map(Number);
  const refUtc = Date.UTC(ry, rm - 1, rd);

  const elapsedDays = Math.max(0, Math.floor((refUtc - startUtc) / (1000 * 60 * 60 * 24)));
  return Math.max(0, Math.round(entryAgeDays) + elapsedDays);
}

export function formatAgeWeeksAndDays(totalDays: number): string {
  const safeDays = Math.max(0, Math.floor(totalDays));
  const weeks = Math.floor(safeDays / 7);
  const days = safeDays % 7;
  return `${weeks} Minggu ${days} Hari`;
}

export function calculateFlockAgeWeeks(
  chickInDate: string,
  entryAgeDays = 0
): number {
  return Math.floor(calculateCurrentAgeDays(chickInDate, entryAgeDays) / 7);
}

export function calculateDepletionPercent(
  initialPopulation: number,
  currentPopulation: number
): number {
  if (initialPopulation <= 0) return 0;
  const lost = Math.max(0, initialPopulation - currentPopulation);
  return Number(((lost / initialPopulation) * 100).toFixed(2));
}

export function exportToCSV(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
