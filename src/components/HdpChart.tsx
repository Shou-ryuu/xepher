import React, { useMemo, useRef, useState, useEffect } from 'react';
import { DailyProduction, EggPrice, Flock } from '../types';
import { formatIDR, formatNumber, formatShortDate, formatDateID } from '../utils/format';

export type ChartMode = 'hdp' | 'eggs' | 'price';
export type RangeFilter = '7' | '14' | '30' | 'all';

interface HdpChartProps {
  productions: DailyProduction[];
  prices: EggPrice[];
  flocks: Flock[];
  onQuickLogProduction: () => void;
}

interface AggregatedDayPoint {
  date: string;
  populationCount: number;
  goodEggs: number;
  crackedEggs: number;
  totalEggs: number;
  hdpPercent: number;
}

export const HdpChart: React.FC<HdpChartProps> = ({
  productions,
  prices,
  flocks,
  onQuickLogProduction,
}) => {
  const [mode, setMode] = useState<ChartMode>('hdp');
  const [range, setRange] = useState<RangeFilter>('14');
  const [selectedFlockId, setSelectedFlockId] = useState<string>('all');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>(820);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Query Grafik Hen Day: GROUP BY tanggal_pencatatan ORDER BY tanggal_pencatatan ASC
  const daySeries = useMemo(() => {
    const filteredProds =
      selectedFlockId === 'all'
        ? productions
        : productions.filter((p) => p.flockId === selectedFlockId);

    const map = new Map<string, AggregatedDayPoint>();

    for (const p of filteredProds) {
      const existing = map.get(p.date);
      if (existing) {
        existing.populationCount += p.populationCount;
        existing.goodEggs += p.goodEggs;
        existing.crackedEggs += p.crackedEggs;
        existing.totalEggs += p.totalEggs;
      } else {
        map.set(p.date, {
          date: p.date,
          populationCount: p.populationCount,
          goodEggs: p.goodEggs,
          crackedEggs: p.crackedEggs,
          totalEggs: p.totalEggs,
          hdpPercent: 0,
        });
      }
    }

    const sorted = Array.from(map.values())
      .map((item) => ({
        ...item,
        hdpPercent:
          item.populationCount > 0
            ? Number(((item.totalEggs / item.populationCount) * 100).toFixed(2))
            : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    if (range === 'all') return sorted;
    return sorted.slice(-Number(range));
  }, [productions, selectedFlockId, range]);

  const priceSeries = useMemo(() => {
    const sorted = [...prices].sort((a, b) => a.date.localeCompare(b.date));
    if (range === 'all') return sorted;
    return sorted.slice(-Number(range));
  }, [prices, range]);

  const activeCount = mode === 'price' ? priceSeries.length : daySeries.length;
  const chartHeight = 310;
  const pad = { top: 24, right: 24, bottom: 38, left: 60 };
  const plotWidth = Math.max(240, width - pad.left - pad.right);
  const plotHeight = chartHeight - pad.top - pad.bottom;

  const getX = (idx: number, len: number) => {
    if (len <= 1) return pad.left + plotWidth / 2;
    return pad.left + (idx / (len - 1)) * plotWidth;
  };

  const { yMin, yMax, yTicks } = useMemo(() => {
    if (mode === 'hdp') {
      const vals = daySeries.map((d) => d.hdpPercent);
      const maxVal = Math.max(100, ...vals);
      const minVal = Math.min(40, ...vals.map((v) => Math.floor(v / 10) * 10));
      const top = Math.ceil(maxVal / 10) * 10;
      const bottom = Math.max(0, minVal);
      const ticks: number[] = [];
      const step = top - bottom > 60 ? 20 : 10;
      for (let v = bottom; v <= top; v += step) ticks.push(v);
      return { yMin: bottom, yMax: top, yTicks: ticks };
    }
    if (mode === 'eggs') {
      const maxEggs = Math.max(100, ...daySeries.map((d) => d.totalEggs));
      const rawStep = Math.ceil((maxEggs * 1.15) / 4);
      const magnitude = Math.pow(10, Math.max(1, Math.floor(Math.log10(rawStep))));
      const step = Math.max(25, Math.ceil(rawStep / (magnitude / 2)) * (magnitude / 2));
      const ticks = [0, step, step * 2, step * 3, step * 4];
      return { yMin: 0, yMax: ticks[ticks.length - 1], yTicks: ticks };
    }
    const vals = priceSeries.flatMap((p) => [
      p.normalPricePerEgg,
      p.mediumPricePerEgg,
      p.smallPricePerEgg,
    ]);
    const maxP = Math.max(2000, ...vals);
    const minVal = vals.length > 0 ? Math.min(...vals) : 1000;
    const minP = Math.max(0, Math.floor((minVal * 0.9) / 100) * 100);
    const top = Math.ceil((maxP * 1.08) / 100) * 100;
    const span = Math.max(400, top - minP);
    const step = Math.max(100, Math.ceil(span / 4 / 100) * 100);
    const ticks = [minP, minP + step, minP + step * 2, minP + step * 3, minP + step * 4];
    return { yMin: minP, yMax: ticks[ticks.length - 1], yTicks: ticks };
  }, [mode, daySeries, priceSeries]);

  const getY = (val: number) => {
    const span = Math.max(1, yMax - yMin);
    const ratio = (val - yMin) / span;
    return pad.top + plotHeight - ratio * plotHeight;
  };

  const buildPath = (points: { x: number; y: number }[]) => {
    if (points.length === 0) return '';
    return points
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
  };

  const buildAreaPath = (points: { x: number; y: number }[]) => {
    if (points.length === 0) return '';
    const line = buildPath(points);
    const baseY = pad.top + plotHeight;
    return `${line} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (activeCount === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    if (activeCount === 1) {
      setHoverIndex(0);
      return;
    }
    const clampedX = Math.max(pad.left, Math.min(pad.left + plotWidth, mouseX));
    const ratio = (clampedX - pad.left) / plotWidth;
    const idx = Math.round(ratio * (activeCount - 1));
    setHoverIndex(Math.max(0, Math.min(activeCount - 1, idx)));
  };

  const hoveredDay =
    mode !== 'price' && hoverIndex !== null ? daySeries[hoverIndex] : null;
  const hoveredPrice =
    mode === 'price' && hoverIndex !== null ? priceSeries[hoverIndex] : null;

  const avgHdpWindow = useMemo(() => {
    const totalEggs = daySeries.reduce((s, d) => s + d.totalEggs, 0);
    const totalPop = daySeries.reduce((s, d) => s + d.populationCount, 0);
    if (totalPop <= 0) return 0;
    return Number(((totalEggs / totalPop) * 100).toFixed(2));
  }, [daySeries]);

  const peakHdpWindow = useMemo(() => {
    if (daySeries.length === 0) return 0;
    return Math.max(...daySeries.map((d) => d.hdpPercent));
  }, [daySeries]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === 'hdp' && 'Grafik Hen Day Production (HDP)'}
            {mode === 'eggs' && 'Grafik Produksi Telur Harian (Butir)'}
            {mode === 'price' && 'Pergerakan Harga Telur (Rp/Butir)'}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {mode === 'hdp' && (
              <>
                HDP periode:{' '}
                <span className="font-mono-num font-semibold text-slate-900">
                  {formatNumber(avgHdpWindow, 2)}%
                </span>{' '}
                <span aria-hidden="true">·</span> Puncak:{' '}
                <span className="font-mono-num font-semibold text-amber-700">
                  {formatNumber(peakHdpWindow, 2)}%
                </span>{' '}
                <span aria-hidden="true">·</span> Target puncak standar 90%
              </>
            )}
            {mode === 'eggs' &&
              'Menampilkan total butir harian beserta rincian telur normal dan telur retak.'}
            {mode === 'price' &&
              'Histori perubahan harga telur per butir untuk kategori Normal, Tanggung, dan Kecil.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chart Mode Segmented Switch */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('hdp');
                setHoverIndex(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'hdp'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Grafik HDP (%)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('eggs');
                setHoverIndex(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'eggs'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Jumlah Telur
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('price');
                setHoverIndex(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'price'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tren Harga
            </button>
          </div>

          {/* Flock Filter (for HDP & Eggs) */}
          {mode !== 'price' && flocks.length > 0 && (
            <select
              aria-label="Filter Kandang"
              value={selectedFlockId}
              onChange={(e) => setSelectedFlockId(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            >
              <option value="all">Semua Kandang</option>
              {flocks.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}

          {/* Range Filter */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(['7', '14', '30', 'all'] as RangeFilter[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRange(r);
                  setHoverIndex(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  range === r
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r === 'all' ? 'Semua' : `${r}H`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chart Body */}
      <div ref={containerRef} className="relative pt-5">
        {activeCount === 0 ? (
          <div className="h-[280px] flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-slate-900">
              {mode === 'price'
                ? 'Belum ada riwayat perubahan harga telur.'
                : 'Belum ada data produksi harian untuk ditampilkan pada grafik.'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              {mode === 'price'
                ? 'Catat harga acuan telur di menu Harga Telur untuk melihat grafik pergerakan pasar.'
                : 'Mulai catat produksi harian kandang Anda untuk memantau kurva Hen Day Production.'}
            </p>
            {mode !== 'price' && (
              <button
                type="button"
                onClick={onQuickLogProduction}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                Catat Produksi Pertama
              </button>
            )}
          </div>
        ) : (
          <>
            <svg
              width={width}
              height={chartHeight}
              viewBox={`0 0 ${width} ${chartHeight}`}
              className="w-full overflow-visible select-none"
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoverIndex(null)}
            >
              <defs>
                <linearGradient id="hdpAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#d97706" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#d97706" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="eggsAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0f172a" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#0f172a" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid Lines & Y Labels */}
              {yTicks.map((tick) => {
                const y = getY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={width - pad.right}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />
                    <text
                      x={pad.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[11px] font-mono-num"
                    >
                      {mode === 'hdp'
                        ? `${tick}%`
                        : formatNumber(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Benchmark Lines for HDP */}
              {mode === 'hdp' && (
                <>
                  {90 >= yMin && 90 <= yMax && (
                    <g>
                      <line
                        x1={pad.left}
                        y1={getY(90)}
                        x2={width - pad.right}
                        y2={getY(90)}
                        stroke="#16a34a"
                        strokeWidth="1.25"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={width - pad.right}
                        y={getY(90) - 5}
                        textAnchor="end"
                        className="fill-emerald-700 text-[10px] font-medium"
                      >
                        Puncak 90%
                      </text>
                    </g>
                  )}
                  {80 >= yMin && 80 <= yMax && (
                    <g>
                      <line
                        x1={pad.left}
                        y1={getY(80)}
                        x2={width - pad.right}
                        y2={getY(80)}
                        stroke="#64748b"
                        strokeWidth="1"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={width - pad.right}
                        y={getY(80) - 5}
                        textAnchor="end"
                        className="fill-slate-500 text-[10px] font-medium"
                      >
                        Standar 80%
                      </text>
                    </g>
                  )}
                </>
              )}

              {/* Data Series */}
              {mode === 'hdp' &&
                (() => {
                  const pts = daySeries.map((d, i) => ({
                    x: getX(i, daySeries.length),
                    y: getY(d.hdpPercent),
                  }));
                  return (
                    <>
                      {pts.length > 1 && (
                        <path d={buildAreaPath(pts)} fill="url(#hdpAreaGrad)" />
                      )}
                      {pts.length > 1 && (
                        <path
                          d={buildPath(pts)}
                          fill="none"
                          stroke="#d97706"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      {pts.map((pt, i) => (
                        <circle
                          key={daySeries[i].date}
                          cx={pt.x}
                          cy={pt.y}
                          r={hoverIndex === i ? 5.5 : 3.5}
                          fill={hoverIndex === i ? '#b45309' : '#ffffff'}
                          stroke="#d97706"
                          strokeWidth="2"
                        />
                      ))}
                    </>
                  );
                })()}

              {mode === 'eggs' &&
                (() => {
                  const totalPts = daySeries.map((d, i) => ({
                    x: getX(i, daySeries.length),
                    y: getY(d.totalEggs),
                  }));
                  const normalPts = daySeries.map((d, i) => ({
                    x: getX(i, daySeries.length),
                    y: getY(d.goodEggs),
                  }));
                  const crackedPts = daySeries.map((d, i) => ({
                    x: getX(i, daySeries.length),
                    y: getY(d.crackedEggs),
                  }));
                  return (
                    <>
                      {totalPts.length > 1 && (
                        <path d={buildAreaPath(totalPts)} fill="url(#eggsAreaGrad)" />
                      )}
                      {totalPts.length > 1 && (
                        <path
                          d={buildPath(totalPts)}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth="2.25"
                        />
                      )}
                      {normalPts.length > 1 && (
                        <path
                          d={buildPath(normalPts)}
                          fill="none"
                          stroke="#16a34a"
                          strokeWidth="1.75"
                          strokeDasharray="5 3"
                        />
                      )}
                      {crackedPts.length > 1 && (
                        <path
                          d={buildPath(crackedPts)}
                          fill="none"
                          stroke="#d97706"
                          strokeWidth="1.75"
                        />
                      )}
                      {totalPts.map((pt, i) => (
                        <g key={daySeries[i].date}>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={hoverIndex === i ? 5 : 3}
                            fill="#0f172a"
                          />
                          <circle
                            cx={crackedPts[i].x}
                            cy={crackedPts[i].y}
                            r={hoverIndex === i ? 4.5 : 2.5}
                            fill="#d97706"
                          />
                        </g>
                      ))}
                    </>
                  );
                })()}

              {mode === 'price' &&
                (() => {
                  const normalPts = priceSeries.map((p, i) => ({
                    x: getX(i, priceSeries.length),
                    y: getY(p.normalPricePerEgg),
                  }));
                  const mediumPts = priceSeries.map((p, i) => ({
                    x: getX(i, priceSeries.length),
                    y: getY(p.mediumPricePerEgg),
                  }));
                  const smallPts = priceSeries.map((p, i) => ({
                    x: getX(i, priceSeries.length),
                    y: getY(p.smallPricePerEgg),
                  }));
                  return (
                    <>
                      {normalPts.length > 1 && (
                        <path
                          d={buildPath(normalPts)}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth="2.5"
                        />
                      )}
                      {mediumPts.length > 1 && (
                        <path
                          d={buildPath(mediumPts)}
                          fill="none"
                          stroke="#d97706"
                          strokeWidth="2"
                          strokeDasharray="5 3"
                        />
                      )}
                      {smallPts.length > 1 && (
                        <path
                          d={buildPath(smallPts)}
                          fill="none"
                          stroke="#16a34a"
                          strokeWidth="1.75"
                        />
                      )}
                      {normalPts.map((pt, i) => (
                        <g key={priceSeries[i].id}>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={hoverIndex === i ? 5 : 3.5}
                            fill="#0f172a"
                          />
                          <circle
                            cx={mediumPts[i].x}
                            cy={mediumPts[i].y}
                            r={hoverIndex === i ? 5 : 3.5}
                            fill="#d97706"
                          />
                          <circle
                            cx={smallPts[i].x}
                            cy={smallPts[i].y}
                            r={hoverIndex === i ? 4.5 : 3}
                            fill="#16a34a"
                          />
                        </g>
                      ))}
                    </>
                  );
                })()}

              {/* Hover Crosshair */}
              {hoverIndex !== null && activeCount > 0 && (
                <line
                  x1={getX(hoverIndex, activeCount)}
                  y1={pad.top}
                  x2={getX(hoverIndex, activeCount)}
                  y2={pad.top + plotHeight}
                  stroke="#94a3b8"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )}

              {/* X-Axis Dates */}
              {(mode === 'price' ? priceSeries : daySeries).map((item, i, arr) => {
                const step = Math.max(1, Math.ceil(arr.length / 8));
                if (i % step !== 0 && i !== arr.length - 1) return null;
                return (
                  <text
                    key={`${item.date}-${i}`}
                    x={getX(i, arr.length)}
                    y={chartHeight - 10}
                    textAnchor="middle"
                    className="fill-slate-500 text-[11px] font-mono-num"
                  >
                    {formatShortDate(item.date)}
                  </text>
                );
              })}
            </svg>

            {/* Legend & Hovered Details Bar */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-5 text-slate-600">
                {mode === 'hdp' && (
                  <span className="inline-flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-amber-600 inline-block" />
                    Hen Day Production (%)
                  </span>
                )}
                {mode === 'eggs' && (
                  <>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-3 h-0.5 bg-slate-900 inline-block" />
                      Total Telur (Butir)
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
                      Telur Normal
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-3 h-0.5 bg-amber-600 inline-block" />
                      Telur Retak
                    </span>
                  </>
                )}
                {mode === 'price' && (
                  <>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-3 h-0.5 bg-slate-900 inline-block" />
                      Normal (Rp/btr)
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-3 h-0.5 bg-amber-600 inline-block" />
                      Tanggung (Rp/btr)
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
                      Kecil (Rp/btr)
                    </span>
                  </>
                )}
              </div>

              {hoveredDay && (
                <div className="flex flex-wrap items-center gap-3 text-slate-700 font-mono-num">
                  <span className="font-sans font-semibold text-slate-900">
                    {formatDateID(hoveredDay.date)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    HDP:{' '}
                    <strong className="text-amber-700">
                      {formatNumber(hoveredDay.hdpPercent, 2)}%
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Populasi: {formatNumber(hoveredDay.populationCount)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Normal: {formatNumber(hoveredDay.goodEggs)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Retak: {formatNumber(hoveredDay.crackedEggs)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-slate-900">
                    Total: {formatNumber(hoveredDay.totalEggs)} btr
                  </span>
                </div>
              )}

              {hoveredPrice && (
                <div className="flex flex-wrap items-center gap-3 text-slate-700 font-mono-num">
                  <span className="font-sans font-semibold text-slate-900">
                    {formatDateID(hoveredPrice.date)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Normal: {formatIDR(hoveredPrice.normalPricePerEgg)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Tanggung: {formatIDR(hoveredPrice.mediumPricePerEgg)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Kecil: {formatIDR(hoveredPrice.smallPricePerEgg)}</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
