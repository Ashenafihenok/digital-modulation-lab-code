import React, { useMemo, useState } from 'react';
import { Play, Download } from 'lucide-react';
import {
  MODULATIONS,
  MODULATION_ORDER,
  type ModulationId,
} from '../lib/modulations';
import type { ValidationRow } from '../lib/simulation';
import { formatInt, formatSci } from '../lib/math';
import { BerCurveChart, type MeasuredPoint } from './BerCurveChart';

interface ValidationViewProps {
  defaultModId: ModulationId;
  defaultSeed: string;
  isRunning: boolean;
  progressDone: number;
  progressTotal: number;
  rows: ValidationRow[];
  validatedModId: ModulationId | null;
  onRunValidation: (args: {
    modId: ModulationId;
    ebN0ListDb: number[];
    baseSeed: string;
    targetErrors: number;
    maxBits: number;
  }) => void;
}

export const ValidationView: React.FC<ValidationViewProps> = ({
  defaultModId,
  defaultSeed,
  isRunning,
  progressDone,
  progressTotal,
  rows,
  validatedModId,
  onRunValidation,
}) => {
  const [modId, setModId] = useState<ModulationId>(defaultModId);
  const [dbListText, setDbListText] = useState('0, 4, 8, 10');
  const [targetErrors, setTargetErrors] = useState(100);
  const [maxBits, setMaxBits] = useState(2_000_000);
  const [seed, setSeed] = useState(defaultSeed);

  const parsedDbList = useMemo(() => {
    const vals = dbListText
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= -4 && n <= 22);
    return vals.length > 0 ? vals.slice(0, 12) : [0, 4, 8, 10];
  }, [dbListText]);

  const measuredPoints: MeasuredPoint[] = useMemo(() => {
    const id = validatedModId ?? modId;
    return rows.map((r) => ({
      modId: id,
      ebN0Db: r.ebN0Db,
      ber: r.measuredBer,
      errors: r.bitErrors,
      numBits: r.numBitsActual,
    }));
  }, [rows, validatedModId, modId]);

  const handleExportCsv = () => {
    if (rows.length === 0) return;
    const header = 'Modulation,EbN0_dB,N_bits,BitErrors,MeasuredBER,TheoryBER,Ratio_Meas_Over_Theory,Note';
    const body = rows.map((r) =>
      [
        validatedModId ?? modId,
        r.ebN0Db,
        r.numBitsActual,
        r.bitErrors,
        r.measuredBer.toExponential(6),
        r.theoryBer.toExponential(6),
        r.ratio !== null ? r.ratio.toFixed(4) : '',
        r.zeroErrorNote ? `"${r.zeroErrorNote}"` : r.cappedAtMaxN ? '"N capped"' : '',
      ].join(',')
    );
    const blob = new Blob([[header, ...body].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `validation-${validatedModId ?? modId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeCurveMod = validatedModId ?? modId;
  const maxDb = Math.max(16, ...parsedDbList, 10);

  return (
    <div className="space-y-6">
      {/* Controls */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="pb-3 mb-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Monte Carlo vs. Theory Validation Sweep
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically sets N at each E<sub>b</sub>/N<sub>0</sub> so expected bit errors ≥ target (default 100), bounded by Max N so the browser stays responsive.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[180px_1fr_130px_150px_120px_auto] gap-3 items-end">
          <div>
            <label htmlFor="val-mod" className="block text-xs font-medium text-slate-700 mb-1">
              Modulation
            </label>
            <select
              id="val-mod"
              value={modId}
              onChange={(e) => setModId(e.target.value as ModulationId)}
              className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {MODULATION_ORDER.map((id) => (
                <option key={id} value={id}>
                  {MODULATIONS[id].name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="val-dbs" className="block text-xs font-medium text-slate-700 mb-1">
              E<sub>b</sub>/N<sub>0</sub> sweep values (dB)
            </label>
            <input
              id="val-dbs"
              type="text"
              value={dbListText}
              onChange={(e) => setDbListText(e.target.value)}
              placeholder="0, 4, 8, 10"
              className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="val-err" className="block text-xs font-medium text-slate-700 mb-1">
              Target errors
            </label>
            <input
              id="val-err"
              type="number"
              min={20}
              max={1000}
              step={10}
              value={targetErrors}
              onChange={(e) =>
                setTargetErrors(Math.max(20, Math.min(1000, Number(e.target.value) || 100)))
              }
              className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="val-max" className="block text-xs font-medium text-slate-700 mb-1">
              Max N cap (bits)
            </label>
            <select
              id="val-max"
              value={maxBits}
              onChange={(e) => setMaxBits(Number(e.target.value))}
              className="w-full h-9 px-2 text-sm font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value={500_000}>5e5</option>
              <option value={2_000_000}>2e6</option>
              <option value={5_000_000}>5e6</option>
              <option value={10_000_000}>1e7</option>
            </select>
          </div>
          <div>
            <label htmlFor="val-seed" className="block text-xs font-medium text-slate-700 mb-1">
              Base seed
            </label>
            <input
              id="val-seed"
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              className="w-full h-9 px-2.5 text-sm font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={() =>
              onRunValidation({
                modId,
                ebN0ListDb: parsedDbList,
                baseSeed: seed,
                targetErrors,
                maxBits,
              })
            }
            className="h-9 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {isRunning
              ? `Step ${progressDone}/${progressTotal}`
              : 'Run Validation'}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Presets:</span>
          {[
            { label: '0, 4, 8, 10', value: '0, 4, 8, 10' },
            { label: '0, 2, 4, 6, 8, 10, 12', value: '0, 2, 4, 6, 8, 10, 12' },
            { label: '4, 8, 12, 14, 16', value: '4, 8, 12, 14, 16' },
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setDbListText(p.value)}
              className="px-2 py-0.5 font-mono text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded cursor-pointer"
            >
              {p.label} dB
            </button>
          ))}
        </div>
      </section>

      {/* Validation Table */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Validation Table — {activeCurveMod}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              A ratio close to 1.00 confirms strong agreement between Monte Carlo simulation and theory ({MODULATIONS[activeCurveMod].berFormulaType}).
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse" data-testid="validation-table">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-right font-medium">E<sub>b</sub>/N<sub>0</sub> (dB)</th>
                <th className="py-2.5 px-3 text-right font-medium">N (bits)</th>
                <th className="py-2.5 px-3 text-right font-medium">Bit Errors</th>
                <th className="py-2.5 px-3 text-right font-medium">Measured BER</th>
                <th className="py-2.5 px-3 text-right font-medium">Theory BER</th>
                <th className="py-2.5 px-3 text-right font-medium">Ratio (Meas/Theory)</th>
                <th className="py-2.5 px-3 text-left font-medium">Statistical Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length > 0 ? (
                rows.map((r) => (
                  <tr key={r.ebN0Db} className="hover:bg-slate-50">
                    <td className="py-2 px-3 text-right font-semibold text-slate-900">
                      {r.ebN0Db.toFixed(1)}
                    </td>
                    <td className="py-2 px-3 text-right">{formatInt(r.numBitsActual)}</td>
                    <td className="py-2 px-3 text-right">{formatInt(r.bitErrors)}</td>
                    <td className="py-2 px-3 text-right font-semibold text-blue-800">
                      {r.bitErrors === 0
                        ? `< ${formatSci(3 / r.numBitsActual, 2)}`
                        : formatSci(r.measuredBer, 3)}
                    </td>
                    <td className="py-2 px-3 text-right">{formatSci(r.theoryBer, 3)}</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {r.ratio !== null ? r.ratio.toFixed(3) : '—'}
                    </td>
                    <td className="py-2 px-3 text-left font-sans text-slate-600">
                      {r.zeroErrorNote ? (
                        <span className="text-amber-800">{r.zeroErrorNote}</span>
                      ) : r.cappedAtMaxN ? (
                        <span className="text-slate-500">N capped at max limit</span>
                      ) : r.bitErrors >= targetErrors * 0.8 ? (
                        <span className="text-emerald-700">Sufficient error count</span>
                      ) : (
                        <span className="text-slate-500">Low error count</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 font-sans">
                    Click “Run Validation” to execute the Monte Carlo sweep across the selected E<sub>b</sub>/N<sub>0</sub> values.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Validation Overlay Curve */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Measured Validation Points vs. Theoretical Curve ({activeCurveMod})
        </h3>
        <BerCurveChart
          selectedModId={activeCurveMod}
          visibleMods={[activeCurveMod]}
          showToggleLegend={false}
          measuredPoints={measuredPoints}
          minDb={0}
          maxDb={maxDb}
          minBer={1e-7}
        />
      </section>
    </div>
  );
};
