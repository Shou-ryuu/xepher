import React, { useMemo, useRef, useState } from 'react';
import type * as XLSX from 'xlsx';
import { FileSpreadsheet, Download, Upload, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { DailyProduction, Flock } from '../types';
import {
  DuplicateImportMode,
  ImportBatchResult,
  importProductionsBatch,
  ProductionInput,
} from '../services/farmService';
import {
  ColumnMapping,
  detectColumnMapping,
  downloadProductionExcelTemplate,
  parseExcelDate,
  parseExcelInt,
  parseWorkbookSheet,
  readExcelFile,
  validateDateNotFuture,
} from '../utils/excelImport';
import { calculateHDP, formatDateID, formatNumber } from '../utils/format';

interface ExcelImportCardProps {
  uid: string;
  flocks: Flock[];
  productions: DailyProduction[];
  onClose: () => void;
  onSuccess: (result: ImportBatchResult) => void;
}

interface PreviewRow {
  rowNumber: number;
  date: string | null;
  flock: Flock | null;
  rawFlockName: string;
  populationCount: number;
  goodEggs: number;
  crackedEggs: number;
  totalEggs: number;
  hdpPercent: number;
  status: 'ready' | 'update' | 'skip_existing' | 'error';
  message: string;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 1000;

export const ExcelImportCard: React.FC<ExcelImportCardProps> = ({
  uid,
  flocks,
  productions,
  onClose,
  onSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeFlocks = useMemo(
    () => flocks.filter((f) => f.status === 'aktif'),
    [flocks]
  );

  const [fileName, setFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<unknown[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    dateIdx: -1,
    flockIdx: -1,
    populationIdx: -1,
    goodEggsIdx: -1,
    crackedEggsIdx: -1,
  });
  const [fallbackFlockId, setFallbackFlockId] = useState<string>(
    activeFlocks[0]?.id || flocks[0]?.id || ''
  );
  const [duplicateMode, setDuplicateMode] = useState<DuplicateImportMode>('skip');
  const [dragActive, setDragActive] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadSheet = (wb: XLSX.WorkBook, sheetName?: string) => {
    const parsed = parseWorkbookSheet(wb, sheetName);
    setSelectedSheet(parsed.activeSheet);
    setHeaders(parsed.headers);
    setRawRows(parsed.rows.slice(0, MAX_IMPORT_ROWS));
    setMapping(detectColumnMapping(parsed.headers));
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
      setParseError('Format file tidak didukung. Gunakan file .xlsx, .xls, atau .csv.');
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
      setParseError('Gagal membaca file Excel. Pastikan file tidak rusak atau terenkripsi.');
    }
  };

  const existingSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of productions) {
      set.add(`${p.flockId}__${p.date}`);
    }
    return set;
  }, [productions]);

  const flockByName = useMemo(() => {
    const map = new Map<string, Flock>();
    // Prefer active flocks first if duplicate archived names exist
    const ordered = [...flocks].sort((a, b) => {
      if (a.status === 'aktif' && b.status !== 'aktif') return -1;
      if (a.status !== 'aktif' && b.status === 'aktif') return 1;
      return 0;
    });
    for (const f of ordered) {
      const key = f.name.trim().toLowerCase();
      if (!map.has(key)) map.set(key, f);
    }
    return map;
  }, [flocks]);

  const fallbackFlock = useMemo(
    () => flocks.find((f) => f.id === fallbackFlockId) || null,
    [flocks, fallbackFlockId]
  );

  const previewRows = useMemo<PreviewRow[]>(() => {
    if (rawRows.length === 0) return [];
    const seenInFile = new Set<string>();

    return rawRows.map((row, idx) => {
      const rowNumber = idx + 2;
      const dateStr =
        mapping.dateIdx >= 0 ? parseExcelDate(row[mapping.dateIdx]) : null;
      const rawFlockName =
        mapping.flockIdx >= 0 ? String(row[mapping.flockIdx] ?? '').trim() : '';

      let matchedFlock: Flock | null = null;
      if (mapping.flockIdx >= 0 && rawFlockName) {
        matchedFlock = flockByName.get(rawFlockName.toLowerCase()) || null;
      } else {
        matchedFlock = fallbackFlock;
      }

      const rawPop =
        mapping.populationIdx >= 0
          ? parseExcelInt(row[mapping.populationIdx])
          : matchedFlock
          ? matchedFlock.currentPopulation > 0
            ? matchedFlock.currentPopulation
            : matchedFlock.initialPopulation
          : null;

      const goodEggs =
        mapping.goodEggsIdx >= 0 ? parseExcelInt(row[mapping.goodEggsIdx]) : null;
      const crackedEggs =
        mapping.crackedEggsIdx >= 0
          ? parseExcelInt(row[mapping.crackedEggsIdx]) ?? 0
          : 0;

      const popVal = rawPop ?? 0;
      const goodVal = goodEggs ?? 0;
      const crackedVal = crackedEggs;
      const totalEggs = Math.max(0, goodVal) + Math.max(0, crackedVal);
      const hdpPercent = calculateHDP(totalEggs, popVal);

      if (!dateStr) {
        return {
          rowNumber,
          date: null,
          flock: matchedFlock,
          rawFlockName,
          populationCount: popVal,
          goodEggs: goodVal,
          crackedEggs: crackedVal,
          totalEggs,
          hdpPercent,
          status: 'error',
          message: 'Format tanggal tidak valid',
        };
      }

      if (!validateDateNotFuture(dateStr)) {
        return {
          rowNumber,
          date: dateStr,
          flock: matchedFlock,
          rawFlockName,
          populationCount: popVal,
          goodEggs: goodVal,
          crackedEggs: crackedVal,
          totalEggs,
          hdpPercent,
          status: 'error',
          message: 'Tanggal melebihi hari ini',
        };
      }

      if (!matchedFlock) {
        return {
          rowNumber,
          date: dateStr,
          flock: null,
          rawFlockName,
          populationCount: popVal,
          goodEggs: goodVal,
          crackedEggs: crackedVal,
          totalEggs,
          hdpPercent,
          status: 'error',
          message: rawFlockName
            ? `Kandang "${rawFlockName}" belum terdaftar`
            : 'Kandang belum dipilih',
        };
      }

      if (rawPop === null || rawPop <= 0) {
        return {
          rowNumber,
          date: dateStr,
          flock: matchedFlock,
          rawFlockName,
          populationCount: popVal,
          goodEggs: goodVal,
          crackedEggs: crackedVal,
          totalEggs,
          hdpPercent,
          status: 'error',
          message: 'Populasi awal harus > 0',
        };
      }

      if (goodEggs === null || goodEggs < 0 || crackedVal < 0) {
        return {
          rowNumber,
          date: dateStr,
          flock: matchedFlock,
          rawFlockName,
          populationCount: popVal,
          goodEggs: goodVal,
          crackedEggs: crackedVal,
          totalEggs,
          hdpPercent,
          status: 'error',
          message: 'Jumlah telur tidak valid',
        };
      }

      const uniqueKey = `${matchedFlock.id}__${dateStr}`;
      if (seenInFile.has(uniqueKey)) {
        return {
          rowNumber,
          date: dateStr,
          flock: matchedFlock,
          rawFlockName,
          populationCount: popVal,
          goodEggs: goodVal,
          crackedEggs: crackedVal,
          totalEggs,
          hdpPercent,
          status: 'error',
          message: 'Duplikat kandang & tanggal di dalam file',
        };
      }
      seenInFile.add(uniqueKey);

      if (existingSet.has(uniqueKey)) {
        if (duplicateMode === 'skip') {
          return {
            rowNumber,
            date: dateStr,
            flock: matchedFlock,
            rawFlockName,
            populationCount: popVal,
            goodEggs: goodVal,
            crackedEggs: crackedVal,
            totalEggs,
            hdpPercent,
            status: 'skip_existing',
            message: 'Sudah ada (dilewati)',
          };
        }
        return {
          rowNumber,
          date: dateStr,
          flock: matchedFlock,
          rawFlockName,
          populationCount: popVal,
          goodEggs: goodVal,
          crackedEggs: crackedVal,
          totalEggs,
          hdpPercent,
          status: 'update',
          message: 'Akan diperbarui',
        };
      }

      return {
        rowNumber,
        date: dateStr,
        flock: matchedFlock,
        rawFlockName,
        populationCount: popVal,
        goodEggs: goodVal,
        crackedEggs: crackedVal,
        totalEggs,
        hdpPercent,
        status: 'ready',
        message: 'Siap impor',
      };
    });
  }, [rawRows, mapping, flockByName, fallbackFlock, existingSet, duplicateMode]);

  const stats = useMemo(() => {
    let ready = 0;
    let update = 0;
    let skip = 0;
    let error = 0;
    for (const r of previewRows) {
      if (r.status === 'ready') ready++;
      else if (r.status === 'update') update++;
      else if (r.status === 'skip_existing') skip++;
      else error++;
    }
    return { ready, update, skip, error, actionable: ready + update };
  }, [previewRows]);

  const handleImport = async () => {
    const actionableRows: ProductionInput[] = previewRows
      .filter((r) => (r.status === 'ready' || r.status === 'update') && r.flock && r.date)
      .map((r) => ({
        flock: r.flock!,
        date: r.date!,
        populationCount: r.populationCount,
        goodEggs: r.goodEggs,
        crackedEggs: r.crackedEggs,
      }));

    if (actionableRows.length === 0) return;

    setImporting(true);
    setParseError(null);
    try {
      const result = await importProductionsBatch(
        uid,
        actionableRows,
        duplicateMode,
        productions
      );
      onSuccess(result);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Gagal mengimpor data Excel ke database.'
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
              Impor Pencatatan Produksi dari Excel
            </h2>
            <p className="text-xs text-slate-500">
              Mendukung file .xlsx, .xls, dan .csv dengan pemetaan kolom otomatis.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadProductionExcelTemplate(flocks)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Template (.xlsx)
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel impor"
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
              {formatNumber(rawRows.length)} baris data terbaca ·{' '}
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
              Seret file Excel ke sini, atau{' '}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-slate-900 font-semibold underline"
              >
                pilih file dari perangkat
              </button>
            </p>
            <p className="text-xs text-slate-500">
              Kolom yang didukung: Tanggal Pencatatan, Nama Kandang, Populasi Awal, Telur Normal, Telur Retak.
            </p>
          </div>
        )}
      </div>

      {/* Column Mapping & Options */}
      {workbook && headers.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
            {workbook.SheetNames.length > 1 && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Sheet Excel
                </label>
                <select
                  value={selectedSheet}
                  onChange={(e) => loadSheet(workbook, e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {workbook.SheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kolom Tanggal *
              </label>
              <select
                value={mapping.dateIdx}
                onChange={(e) =>
                  setMapping({ ...mapping, dateIdx: Number(e.target.value) })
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
                Kolom Nama Kandang
              </label>
              <select
                value={mapping.flockIdx}
                onChange={(e) =>
                  setMapping({ ...mapping, flockIdx: Number(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value={-1}>Gunakan Kandang Bawaan</option>
                {headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kandang Bawaan (jika kosong)
              </label>
              <select
                value={fallbackFlockId}
                onChange={(e) => setFallbackFlockId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Kandang --</option>
                {flocks.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({formatNumber(f.currentPopulation)} ekor)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kolom Populasi Awal
              </label>
              <select
                value={mapping.populationIdx}
                onChange={(e) =>
                  setMapping({ ...mapping, populationIdx: Number(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value={-1}>Otomatis dari Populasi Kandang</option>
                {headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kolom Telur Normal *
              </label>
              <select
                value={mapping.goodEggsIdx}
                onChange={(e) =>
                  setMapping({ ...mapping, goodEggsIdx: Number(e.target.value) })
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
                Kolom Telur Retak
              </label>
              <select
                value={mapping.crackedEggsIdx}
                onChange={(e) =>
                  setMapping({ ...mapping, crackedEggsIdx: Number(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value={-1}>Tidak ada (diisi 0)</option>
                {headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Jika Tanggal &amp; Kandang Sudah Ada
              </label>
              <select
                value={duplicateMode}
                onChange={(e) =>
                  setDuplicateMode(e.target.value as DuplicateImportMode)
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="skip">Lewati baris yang sudah ada</option>
                <option value="overwrite">Timpa / perbarui data lama</option>
              </select>
            </div>
          </div>

          {/* Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-emerald-700 font-semibold font-mono-num">
                {stats.ready} siap impor
              </span>
              {stats.update > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-amber-700 font-semibold font-mono-num">
                    {stats.update} diperbarui
                  </span>
                </>
              )}
              {stats.skip > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-500 font-mono-num">
                    {stats.skip} dilewati
                  </span>
                </>
              )}
              {stats.error > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-red-700 font-semibold font-mono-num">
                    {stats.error} bermasalah
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Preview Table */}
          {previewRows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                    <tr className="text-left font-semibold text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Tanggal</th>
                      <th className="py-2 px-3">Nama Kandang</th>
                      <th className="py-2 px-3 text-right">Populasi</th>
                      <th className="py-2 px-3 text-right">Normal</th>
                      <th className="py-2 px-3 text-right">Retak</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 px-3 text-right">HDP (%)</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {previewRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.status === 'error'
                            ? 'bg-red-50/50'
                            : row.status === 'skip_existing'
                            ? 'bg-slate-50/60 text-slate-400'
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
                          {row.flock?.name || row.rawFlockName || '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {row.populationCount > 0 ? formatNumber(row.populationCount) : '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatNumber(row.goodEggs)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatNumber(row.crackedEggs)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold">
                          {formatNumber(row.totalEggs)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold text-amber-700">
                          {row.populationCount > 0
                            ? `${formatNumber(row.hdpPercent, 2)}%`
                            : '-'}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              row.status === 'ready'
                                ? 'text-emerald-700'
                                : row.status === 'update'
                                ? 'text-amber-700'
                                : row.status === 'skip_existing'
                                ? 'text-slate-500'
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

          {/* Footer Buttons */}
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
              disabled={importing || stats.actionable === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              {importing
                ? 'Mengimpor ke Database...'
                : `Impor ${formatNumber(stats.actionable)} Catatan`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
