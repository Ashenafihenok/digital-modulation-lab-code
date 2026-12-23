import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  MODULATIONS,
  MODULATION_ORDER,
  type ModulationId,
  computeTheory,
  computeTheoryCurvePoints,
} from '../lib/modulations';
import { formatSci } from '../lib/math';

export interface MeasuredPoint {
  modId: ModulationId;
  ebN0Db: number;
  ber: number;
  errors: number;
  numBits: number;
}

interface BerCurveChartProps {
  selectedModId?: ModulationId;
  highlightEbN0Db?: number;
  targetBerLine?: number;
  measuredPoints?: MeasuredPoint[];
  minDb?: number;
  maxDb?: number;
  minBer?: number;
  height?: number;
  showToggleLegend?: boolean;
  visibleMods?: ModulationId[];
  onToggleMod?: (modId: ModulationId) => void;
}

export const BerCurveChart: React.FC<BerCurveChartProps> = ({
  selectedModId,
  highlightEbN0Db,
  targetBerLine,
  measuredPoints = [],
  minDb = 0,
  maxDb = 16,
  minBer = 1e-6,
  height = 360,
  showToggleLegend = true,
  visibleMods: controlledVisible,
  onToggleMod,
}) => {
  const [internalVisible, setInternalVisible] = useState<Set<ModulationId>>(
    () => new Set(MODULATION_ORDER)
  );
  const [hoverDb, setHoverDb] = useState<number | null>(null);

  const visibleSet = useMemo(
    () => (controlledVisible ? new Set(controlledVisible) : internalVisible),
    [controlledVisible, internalVisible]
  );

  const handleToggle = (modId: ModulationId) => {
    if (onToggleMod) {
      onToggleMod(modId);
      return;
    }
    setInternalVisible((prev) => {
      const next = new Set(prev);
      if (next.has(modId) && next.size > 1) {
        next.delete(modId);
      } else {
        next.add(modId);
      }
      return next;
    });
  };

  const viewW = 760;
  const viewH = height;
  const padL = 64;
  const padR = 24;
  const padT = 20;
  const padB = 46;
  const plotW = viewW - padL - padR;
  const plotH = viewH - padT - padB;

  const logMin = Math.log10(minBer);
  const logMax = 0; // 10^0 = 1

  const toX = (db: number) => padL + ((db - minDb) / (maxDb - minDb)) * plotW;
  const toY = (ber: number) => {
    const clamped = Math.max(minBer * 0.5, Math.min(1, ber));
    const lg = Math.log10(clamped);
    return padT + ((logMax - lg) / (logMax - logMin)) * plotH;
  };

  const yTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let exp = 0; exp >= Math.round(logMin); exp--) {
      ticks.push(Math.pow(10, exp));
    }
    return ticks;
  }, [logMin]);

  const xTicks = useMemo(() => {
    const ticks: number[] = [];
    const step = maxDb - minDb <= 16 ? 2 : 4;
    for (let db = minDb; db <= maxDb + 1e-6; db += step) {
      ticks.push(Math.round(db * 10) / 10);
    }
    return ticks;
  }, [minDb, maxDb]);

  const curves = useMemo(() => {
    return MODULATION_ORDER.map((modId) => {
      const pts = computeTheoryCurvePoints(modId, minDb, maxDb, 0.25);
      const segments: string[] = [];
      for (const p of pts) {
        if (p.ber < minBer * 0.45) continue;
        segments.push(`${toX(p.ebN0Db).toFixed(1)},${toY(p.ber).toFixed(1)}`);
      }
      return {
        modId,
        spec: MODULATIONS[modId],
        polyline: segments.join(' '),
      };
    });
  }, [minDb, maxDb, minBer, plotW, plotH]);

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xSvg = ((e.clientX - rect.left) / rect.width) * viewW;
    if (xSvg < padL || xSvg > padL + plotW) {
      setHoverDb(null);
      return;
    }
    const rawDb = minDb + ((xSvg - padL) / plotW) * (maxDb - minDb);
    setHoverDb(Math.round(rawDb * 4) / 4);
  };

  const handleExportCsv = () => {
    const header = ['EbN0_dB', ...MODULATION_ORDER.map((id) => `${id}_BER_${MODULATIONS[id].berFormulaType}`)];
    const rows: string[] = [header.join(',')];
    for (let db = minDb; db <= maxDb + 1e-9; db += 0.5) {
      const vals = MODULATION_ORDER.map((id) => computeTheory(id, db).ber.toExponential(6));
      rows.push([db.toFixed(1), ...vals].join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ber-theory-curves.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="text-xs text-slate-500">
          Logarithmic BER vs. E<sub>b</sub>/N<sub>0</sub> (0 to {maxDb} dB) · Theory curves labeled exact or approximation
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          aria-label="Export BER theory curves CSV"
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          CSV
        </button>
      </div>

      <div className="relative border border-slate-200 rounded bg-white">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full h-auto block cursor-crosshair"
          data-testid="ber-curve-svg"
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => setHoverDb(null)}
          role="img"
          aria-label="BER versus Eb/N0 logarithmic curve plot"
        >
          <defs>
            <clipPath id="ber-plot-clip">
              <rect x={padL} y={padT} width={plotW} height={plotH} />
            </clipPath>
          </defs>

          {/* Horizontal minor & major decade grid lines */}
          {yTicks.map((tick) => {
            const y = toY(tick);
            const exp = Math.round(Math.log10(tick));
            return (
              <g key={tick}>
                {[2, 3, 5, 7].map((mult) => {
                  const sub = tick * mult;
                  if (sub > 1 || sub < minBer) return null;
                  return (
                    <line
                      key={mult}
                      x1={padL}
                      x2={padL + plotW}
                      y1={toY(sub)}
                      y2={toY(sub)}
                      stroke="#f1f5f9"
                      strokeWidth={1}
                    />
                  );
                })}
                <line
                  x1={padL}
                  x2={padL + plotW}
                  y1={y}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#475569"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {exp === 0 ? '1' : `1e${exp}`}
                </text>
              </g>
            );
          })}

          {/* Vertical grid lines */}
          {xTicks.map((db) => {
            const x = toX(db);
            return (
              <g key={db}>
                <line
                  x1={x}
                  x2={x}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={padT + plotH + 18}
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {db}
                </text>
              </g>
            );
          })}

          {/* Outer plot box */}
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={plotH}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={1}
          />

          {/* Target BER horizontal reference */}
          {targetBerLine && targetBerLine >= minBer && targetBerLine <= 1 && (
            <g>
              <line
                x1={padL}
                x2={padL + plotW}
                y1={toY(targetBerLine)}
                y2={toY(targetBerLine)}
                stroke="#0f172a"
                strokeWidth={1.25}
                strokeDasharray="4 4"
              />
              <text
                x={padL + plotW - 6}
                y={toY(targetBerLine) - 5}
                textAnchor="end"
                fill="#0f172a"
                fontSize="10"
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="600"
              >
                Target BER = {targetBerLine.toExponential(0)}
              </text>
            </g>
          )}

          {/* Active Eb/N0 vertical marker */}
          {highlightEbN0Db !== undefined &&
            highlightEbN0Db >= minDb &&
            highlightEbN0Db <= maxDb && (
              <g>
                <line
                  x1={toX(highlightEbN0Db)}
                  x2={toX(highlightEbN0Db)}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="#1d4ed8"
                  strokeOpacity={0.35}
                  strokeWidth={1.5}
                  strokeDasharray="5 3"
                />
                <text
                  x={toX(highlightEbN0Db)}
                  y={padT - 5}
                  textAnchor="middle"
                  fill="#1d4ed8"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="600"
                >
                  {highlightEbN0Db.toFixed(1)} dB
                </text>
              </g>
            )}

          {/* Theory curves */}
          <g clipPath="url(#ber-plot-clip)">
            {curves.map(({ modId, spec, polyline }) => {
              if (!visibleSet.has(modId)) return null;
              const isSelected = selectedModId === modId;
              const strokeOpacity = selectedModId
                ? isSelected
                  ? 1
                  : 0.42
                : 0.92;
              return (
                <polyline
                  key={modId}
                  points={polyline}
                  fill="none"
                  stroke={spec.color}
                  strokeWidth={isSelected ? 2.8 : 1.75}
                  strokeDasharray={spec.strokeDash || undefined}
                  strokeOpacity={strokeOpacity}
                  strokeLinejoin="round"
                />
              );
            })}

            {/* Measured Monte Carlo points */}
            {measuredPoints.map((mp, idx) => {
              if (!visibleSet.has(mp.modId)) return null;
              if (mp.ebN0Db < minDb || mp.ebN0Db > maxDb) return null;
              const spec = MODULATIONS[mp.modId];
              const x = toX(mp.ebN0Db);
              if (mp.errors === 0) {
                // Plot downward triangle at 3/N detection limit
                const limitBer = Math.max(minBer, 3 / mp.numBits);
                const y = toY(limitBer);
                return (
                  <g key={`${mp.modId}-${mp.ebN0Db}-${idx}`}>
                    <polygon
                      points={`${x},${y + 6} ${x - 5},${y - 4} ${x + 5},${y - 4}`}
                      fill="#ffffff"
                      stroke={spec.color}
                      strokeWidth={1.8}
                    />
                  </g>
                );
              }
              const y = toY(Math.max(minBer, mp.ber));
              return (
                <circle
                  key={`${mp.modId}-${mp.ebN0Db}-${idx}`}
                  cx={x}
                  cy={y}
                  r={selectedModId === mp.modId ? 5.2 : 4}
                  fill={spec.color}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              );
            })}

            {/* Interactive hover crosshair */}
            {hoverDb !== null && (
              <line
                x1={toX(hoverDb)}
                x2={toX(hoverDb)}
                y1={padT}
                y2={padT + plotH}
                stroke="#475569"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
            )}
          </g>

          {/* Axis labels */}
          <text
            x={padL + plotW / 2}
            y={viewH - 8}
            textAnchor="middle"
            fill="#1e293b"
            fontSize="12"
            fontWeight="500"
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Eb / N0 (dB)
          </text>
          <text
            x={16}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 16 ${padT + plotH / 2})`}
            fill="#1e293b"
            fontSize="12"
            fontWeight="500"
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Bit Error Rate (BER)
          </text>
        </svg>

        {/* Crosshair floating readout */}
        {hoverDb !== null && (
          <div className="pointer-events-none absolute top-3 right-3 bg-white/95 border border-slate-200 rounded px-3 py-2 text-xs font-mono tabular-nums shadow-sm max-w-[240px]">
            <div className="font-semibold text-slate-900 mb-1 border-b border-slate-100 pb-1">
              Eb/N0 = {hoverDb.toFixed(2)} dB
            </div>
            <div className="space-y-0.5">
              {MODULATION_ORDER.filter((id) => visibleSet.has(id)).map((id) => {
                const th = computeTheory(id, hoverDb);
                return (
                  <div key={id} className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-slate-700">
                      <span
                        className="w-2.5 h-0.5 inline-block"
                        style={{ backgroundColor: MODULATIONS[id].color }}
                        aria-hidden="true"
                      />
                      {id}
                    </span>
                    <span className="text-slate-900">{formatSci(th.ber, 3)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Interactive legend labeling exact vs approximation */}
      {showToggleLegend && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          {MODULATION_ORDER.map((modId) => {
            const spec = MODULATIONS[modId];
            const active = visibleSet.has(modId);
            return (
              <button
                key={modId}
                type="button"
                onClick={() => handleToggle(modId)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                  active
                    ? 'border-slate-200 bg-white text-slate-900'
                    : 'border-transparent bg-slate-100 text-slate-400'
                }`}
              >
                <svg width="18" height="4" aria-hidden="true">
                  <line
                    x1="0"
                    y1="2"
                    x2="18"
                    y2="2"
                    stroke={active ? spec.color : '#94a3b8'}
                    strokeWidth="2.2"
                    strokeDasharray={spec.strokeDash || undefined}
                  />
                </svg>
                <span className={selectedModId === modId ? 'font-semibold' : 'font-medium'}>
                  {spec.name}
                </span>
                <span className="text-slate-500 font-mono text-[11px]">
                  ({spec.berFormulaType === 'exact' ? 'exact' : 'approx.'})
                </span>
              </button>
            );
          })}
          {measuredPoints.length > 0 && (
            <span className="inline-flex items-center gap-2 text-slate-500 pl-2 border-l border-slate-200">
              <span>● Measured</span>
              <span>▽ Zero-error limit (3/N)</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
};
