import React, { useMemo, useState } from 'react';
import { Play, RefreshCw, Download, AlertTriangle, Check } from 'lucide-react';
import {
  MODULATIONS,
  MODULATION_ORDER,
  type ModulationId,
  computeSpectralMetrics,
} from '../lib/modulations';
import {
  type SimulationParams,
  type SimulationResult,
  normalizeBitCount,
} from '../lib/simulation';
import { formatInt, formatSci } from '../lib/math';
import { ConstellationCanvas } from './ConstellationCanvas';
import { BerCurveChart, type MeasuredPoint } from './BerCurveChart';

interface SimulatorViewProps {
  params: SimulationParams;
  onChangeParams: (next: SimulationParams) => void;
  result: SimulationResult | null;
  historyPoints: MeasuredPoint[];
  isRunning: boolean;
  progress: number;
  progressLabel: string;
  onRun: () => void;
  onClearHistory: () => void;
}

const BIT_PRESETS = [
  { label: '1e3', value: 1000 },
  { label: '1e4', value: 10_000 },
  { label: '1e5', value: 100_000 },
  { label: '1e6', value: 1_000_000 },
  { label: '1e7', value: 10_000_000 },
];

export const SimulatorView: React.FC<SimulatorViewProps> = ({
  params,
  onChangeParams,
  result,
  historyPoints,
  isRunning,
  progress,
  progressLabel,
  onRun,
  onClearHistory,
}) => {
  const [showDecisionRegions, setShowDecisionRegions] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [constellationMode, setConstellationMode] = useState<'both' | 'noisy' | 'clean'>('both');

  const mod = MODULATIONS[params.modId];
  const actualNPreview = normalizeBitCount(params.numBitsRequested, mod.k);
  const previewSpectral = useMemo(
    () => computeSpectralMetrics(params.modId, params.bitRateKbps, params.alpha),
    [params.modId, params.bitRateKbps, params.alpha]
  );

  // Average energy verification for mapping table footer
  const avgEnergy = useMemo(
    () => mod.points.reduce((acc, p) => acc + p.i * p.i + p.q * p.q, 0) / mod.M,
    [mod]
  );

  const handleRandomSeed = () => {
    const rand = Math.floor(Math.random() * 999999) + 1;
    onChangeParams({ ...params, seed: String(rand) });
  };

  const handleExportFirst20Csv = () => {
    if (!result) return;
    const header = 'Index,TxBits,TxI,TxQ,RxI,RxQ,DetectedBits,BitErrors,SymbolError';
    const rows = result.first20.map((row) =>
      [
        row.idx,
        `="${row.txBits}"`,
        row.txI.toFixed(5),
        row.txQ.toFixed(5),
        row.rxI.toFixed(5),
        row.rxQ.toFixed(5),
        `="${row.detBits}"`,
        row.bitErrors,
        row.symbolError ? 'YES' : 'NO',
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `symbols-${result.params.modId}-${result.params.ebN0Db}dB.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleModChange = (nextMod: ModulationId) => {
    onChangeParams({ ...params, modId: nextMod });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[316px_minmax(0,1fr)] gap-6 items-start">
      {/* Left Control Column */}
      <aside className="bg-white border border-slate-200 rounded-md p-4 xl:sticky xl:top-20">
        <div className="flex items-baseline justify-between gap-2 pb-2.5 mb-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Link Parameters</h2>
          <span className="text-xs font-mono text-slate-500">Gray mapping: YES</span>
        </div>

        <div className="space-y-3">
          {/* Modulation dropdown */}
          <div>
            <label htmlFor="mod-select" className="block text-xs font-medium text-slate-700 mb-1">
              Modulation
            </label>
            <select
              id="mod-select"
              value={params.modId}
              onChange={(e) => handleModChange(e.target.value as ModulationId)}
              className="w-full h-9 px-3 text-sm font-medium bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            >
              {MODULATION_ORDER.map((id) => {
                const m = MODULATIONS[id];
                return (
                  <option key={id} value={id}>
                    {m.name} ({m.k} bit{m.k > 1 ? 's' : ''}/sym, M = {m.M})
                  </option>
                );
              })}
            </select>
            <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums whitespace-nowrap">
              M={mod.M} · k={mod.k} · Es=1.00 · {mod.realOnly ? 'real-only' : 'I/Q'}
            </p>
          </div>

          {/* Eb/N0 slider + numeric */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="ebn0-range" className="text-xs font-medium text-slate-700">
                E<sub>b</sub>/N<sub>0</sub> (dB)
              </label>
              <input
                id="ebn0-number"
                type="number"
                min={-2}
                max={20}
                step={0.1}
                value={params.ebN0Db}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onChangeParams({ ...params, ebN0Db: Math.max(-2, Math.min(20, v)) });
                  }
                }}
                aria-label="Eb/N0 numeric value in dB"
                className="w-20 h-7 px-2 text-right text-xs font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <input
              id="ebn0-range"
              type="range"
              min={-2}
              max={20}
              step={0.2}
              value={params.ebN0Db}
              onChange={(e) =>
                onChangeParams({ ...params, ebN0Db: Number(e.target.value) })
              }
              className="w-full h-2 bg-slate-200 rounded-lg cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
              <span>−2 dB</span>
              <span>4</span>
              <span>10</span>
              <span>16</span>
              <span>20 dB</span>
            </div>
          </div>

          {/* Number of transmitted bits N */}
          <div>
            <label htmlFor="num-bits" className="block text-xs font-medium text-slate-700 mb-1.5">
              Transmitted bits (N)
            </label>
            <input
              id="num-bits"
              type="number"
              min={1000}
              max={10000000}
              step={1000}
              value={params.numBitsRequested}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) {
                  onChangeParams({ ...params, numBitsRequested: v });
                }
              }}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="grid grid-cols-5 gap-1 mt-1.5">
              {BIT_PRESETS.map((preset) => {
                const active = Math.abs(params.numBitsRequested - preset.value) < mod.k;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      onChangeParams({ ...params, numBitsRequested: preset.value })
                    }
                    className={`h-7 text-[11px] font-mono rounded border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              Rounded to multiple of {mod.k}: N = {formatInt(actualNPreview)} ({formatInt(actualNPreview / mod.k)} sym)
            </p>
          </div>

          {/* Bit rate Rb & Roll-off alpha */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bit-rate" className="block text-xs font-medium text-slate-700 mb-1.5">
                Bit rate R<sub>b</sub> (kb/s)
              </label>
              <input
                id="bit-rate"
                type="number"
                min={1}
                max={100000}
                step={10}
                value={params.bitRateKbps}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v > 0) {
                    onChangeParams({ ...params, bitRateKbps: v });
                  }
                }}
                className="w-full h-9 px-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="alpha-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Roll-off α (0–1)
              </label>
              <input
                id="alpha-input"
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={params.alpha}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onChangeParams({
                      ...params,
                      alpha: Math.max(0, Math.min(1, v)),
                    });
                  }
                }}
                className="w-full h-9 px-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Alpha slider */}
          <div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={params.alpha}
              onChange={(e) =>
                onChangeParams({ ...params, alpha: Number(e.target.value) })
              }
              aria-label="Roll-off alpha slider"
              className="w-full h-1.5 bg-slate-200 rounded-lg cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
              <span>R<sub>s</sub> = {previewSpectral.symbolRateKsps.toFixed(1)} kSym/s</span>
              <span>B = {previewSpectral.bandwidthKHz.toFixed(1)} kHz</span>
            </div>
          </div>

          {/* Reproducible seed */}
          <div>
            <label htmlFor="seed-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              PRNG Seed (reproducible)
            </label>
            <div className="flex gap-2">
              <input
                id="seed-input"
                type="text"
                value={params.seed}
                onChange={(e) => onChangeParams({ ...params, seed: e.target.value })}
                className="flex-1 min-w-0 h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
                placeholder="e.g. 2026"
              />
              <button
                type="button"
                onClick={handleRandomSeed}
                aria-label="Generate random seed"
                title="Randomize seed"
                className="h-9 w-9 inline-flex items-center justify-center border border-slate-300 rounded bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Run button */}
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            {isRunning ? `Running ${Math.round(progress * 100)}%` : 'Run Simulation'}
          </button>

          {isRunning && (
            <div>
              <div className="w-full h-1.5 bg-slate-200 rounded overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">{progressLabel}</p>
            </div>
          )}

          {/* Formula Reference Summary */}
          <div className="pt-2.5 border-t border-slate-200 text-xs text-slate-600 space-y-1">
            <div className="font-medium text-slate-800">Active Theory Formulas</div>
            <div className="font-mono text-[11px] leading-snug text-slate-700">
              <div>{mod.berFormulaLabel}</div>
              <div className="break-words">{mod.serFormulaLabel}</div>
              <div className="text-slate-500 mt-0.5">
                Q(x) = 0.5 · erfc(x / √2)
              </div>
            </div>
            <div className="text-[11px] text-slate-500">
              σ² = N₀/2 per dim{mod.realOnly ? ' (real axis only)' : ' (I and Q)'}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="space-y-6 min-w-0">
        {/* Primary KPI Readout Strip (flat hairline dividers, zero pill clutter) */}
        <section
          aria-label="Simulation summary metrics"
          className="bg-white border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
        >
          {/* Measured BER */}
          <div className="p-4">
            <div className="text-xs text-slate-500 font-medium">Measured BER</div>
            <div
              data-testid="metric-measured-ber"
              className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums"
            >
              {result ? (result.bitErrors === 0 ? `< ${formatSci(result.detectionLimitBer, 2)}` : formatSci(result.measuredBer, 3)) : '—'}
            </div>
            <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
              {result
                ? `Theory (${result.berFormulaType === 'exact' ? 'exact' : 'approx.'}): ${formatSci(result.theoryBer, 3)}`
                : 'Click Run Simulation'}
            </div>
          </div>

          {/* Measured SER */}
          <div className="p-4">
            <div className="text-xs text-slate-500 font-medium">Measured SER</div>
            <div
              data-testid="metric-measured-ser"
              className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums"
            >
              {result ? (result.symbolErrors === 0 ? `< ${formatSci(3 / result.numSymbols, 2)}` : formatSci(result.measuredSer, 3)) : '—'}
            </div>
            <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
              {result
                ? `Theory (${result.serFormulaType === 'exact' ? 'exact' : 'approx.'}): ${formatSci(result.theorySer, 3)}`
                : 'Symbol error rate'}
            </div>
          </div>

          {/* Error counts & Detection limit */}
          <div className="p-4">
            <div className="text-xs text-slate-500 font-medium">Bit Errors / N</div>
            <div
              data-testid="metric-errors"
              className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums"
            >
              {result ? `${formatInt(result.bitErrors)}` : '—'}
              {result && (
                <span className="text-xs font-normal text-slate-500 ml-1.5">
                  / {formatInt(result.numBitsActual)}
                </span>
              )}
            </div>
            <div className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
              {result
                ? `Sym err: ${formatInt(result.symbolErrors)} · 3/N = ${formatSci(result.detectionLimitBer, 2)}`
                : '95% detection limit: 3/N'}
            </div>
          </div>

          {/* Spectral efficiency */}
          <div className="p-4">
            <div className="text-xs text-slate-500 font-medium">Spectral Efficiency (η)</div>
            <div className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
              {previewSpectral.spectralEfficiency.toFixed(2)}
              <span className="text-xs font-normal text-slate-500 ml-1.5">b/s/Hz</span>
            </div>
            <div className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
              R<sub>s</sub> = {previewSpectral.symbolRateKsps.toFixed(1)} · B = {previewSpectral.bandwidthKHz.toFixed(1)} kHz
            </div>
          </div>
        </section>

        {/* Zero-error honest statistical warning */}
        {result && result.zeroErrorNote && (
          <div
            role="status"
            data-testid="zero-error-banner"
            className="flex items-start gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-900"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
            <div>
              <strong className="font-semibold">{result.zeroErrorNote}.</strong>{' '}
              Observed 0 bit errors in {formatInt(result.numBitsActual)} bits at{' '}
              {result.params.ebN0Db.toFixed(1)} dB. At 95% confidence, the upper bound is roughly
              3/N = <span className="font-mono">{formatSci(result.detectionLimitBer, 3)}</span>. Increase N or lower E<sub>b</sub>/N<sub>0</sub> to count errors.
            </div>
          </div>
        )}

        {/* Constellation Stage (Clean + Noisy Received Scatter) */}
        <section className="bg-white border border-slate-200 rounded-md p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Constellation Diagram
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Gray mapping: YES · Average symbol energy Es = 1 · Minimum Euclidean distance detection
                {result ? ` · σ² = N₀/2 = ${formatSci(result.noiseVariancePerDim, 3)}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded border border-slate-200 text-xs">
                {(['both', 'noisy', 'clean'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setConstellationMode(m)}
                    className={`px-2.5 py-1 rounded capitalize transition-colors cursor-pointer whitespace-nowrap ${
                      constellationMode === m
                        ? 'bg-white text-slate-900 font-medium shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m === 'both' ? 'Side by Side' : m === 'noisy' ? 'Noisy' : 'Clean'}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showDecisionRegions}
                  onChange={(e) => setShowDecisionRegions(e.target.checked)}
                  className="accent-blue-700 rounded"
                />
                Decision regions
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-blue-700 rounded"
                />
                Bit labels
              </label>
            </div>
          </div>

          <div
            className={`grid gap-6 ${
              constellationMode === 'both' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 max-w-xl'
            }`}
          >
            {(constellationMode === 'both' || constellationMode === 'clean') && (
              <ConstellationCanvas
                modId={params.modId}
                scatter={null}
                showNoisy={false}
                showDecisionRegions={showDecisionRegions}
                showLabels={showLabels}
                compact={constellationMode === 'both'}
                title={`Clean ${mod.name} (Gray, Es = 1)`}
              />
            )}
            {(constellationMode === 'both' || constellationMode === 'noisy') && (
              <ConstellationCanvas
                modId={result?.params.modId ?? params.modId}
                scatter={result?.params.modId === params.modId ? result.scatter : null}
                showNoisy={true}
                showDecisionRegions={showDecisionRegions}
                showLabels={showLabels && mod.M <= 16}
                compact={constellationMode === 'both'}
                title={
                  result?.params.modId === params.modId
                    ? `Received ${mod.name} at ${result.params.ebN0Db.toFixed(1)} dB (${formatInt(result.scatter.count)} pts)`
                    : `Received ${mod.name} (run to update)`
                }
              />
            )}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Idealized root-raised-cosine model: R<sub>s</sub> ={' '}
                <span className="font-mono text-slate-700">{previewSpectral.symbolRateKsps.toFixed(2)} kSym/s</span>, B ={' '}
                <span className="font-mono text-slate-700">{previewSpectral.bandwidthKHz.toFixed(2)} kHz</span>, η ={' '}
                <span className="font-mono text-slate-700">{previewSpectral.spectralEfficiency.toFixed(2)} b/s/Hz</span>.
              </span>
              {constellationMode !== 'clean' && (
                <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-blue-700/60 inline-block" aria-hidden="true" />
                    Correct
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-red-600 inline-block" aria-hidden="true" />
                    Symbol error
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-slate-900 inline-block" aria-hidden="true" />
                    Ideal Gray pt
                  </span>
                </span>
              )}
            </div>
            {result && (
              <span className="font-mono text-slate-500 tabular-nums">
                Seed #{result.seedUint32} · {result.elapsedMs.toFixed(0)} ms
              </span>
            )}
          </div>
        </section>

        {/* BER vs Eb/N0 Theory + Measured Curves */}
        <section className="bg-white border border-slate-200 rounded-md p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                BER Performance vs. E<sub>b</sub>/N<sub>0</sub>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Solid/dashed curves show analytical formulas; dots show live Monte Carlo runs from this session.
              </p>
            </div>
            {historyPoints.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="text-xs text-slate-600 hover:text-slate-900 px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear {historyPoints.length} measured pts
              </button>
            )}
          </div>
          <BerCurveChart
            selectedModId={params.modId}
            highlightEbN0Db={params.ebN0Db}
            measuredPoints={historyPoints}
            minDb={0}
            maxDb={16}
            minBer={1e-6}
          />
        </section>

        {/* Bottom 2-column Inspection Tables: First 20 Symbols + Bit-to-Symbol Map */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* First 20 transmitted vs detected symbols */}
          <section className="bg-white border border-slate-200 rounded-md p-5 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  First 20 Symbols (Tx vs. Detected)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Symbol and bit errors highlighted inline.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportFirst20Csv}
                disabled={!result}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-xs font-mono tabular-nums border-collapse">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2 text-left font-medium">#</th>
                    <th className="py-2 px-2 text-left font-medium">Tx</th>
                    <th className="py-2 px-2 text-right font-medium">Rx (I, Q)</th>
                    <th className="py-2 px-2 text-left font-medium">Det</th>
                    <th className="py-2 px-2 text-center font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result ? (
                    result.first20.map((row) => (
                      <tr
                        key={row.idx}
                        className={row.symbolError ? 'bg-red-50/90 text-red-950' : 'hover:bg-slate-50'}
                      >
                        <td className="py-1.5 px-2 text-slate-500">{row.idx}</td>
                        <td className="py-1.5 px-2 font-semibold">{row.txBits}</td>
                        <td className="py-1.5 px-2 text-right text-slate-700 whitespace-nowrap">
                          {row.rxI >= 0 ? '+' : ''}
                          {row.rxI.toFixed(2)}, {row.rxQ >= 0 ? '+' : ''}
                          {row.rxQ.toFixed(2)}
                        </td>
                        <td className={`py-1.5 px-2 font-semibold ${row.symbolError ? 'text-red-700' : ''}`}>
                          {row.detBits}
                        </td>
                        <td className="py-1.5 px-2 text-center whitespace-nowrap">
                          {row.symbolError ? (
                            <span className="font-semibold text-red-700">
                              ERR ({row.bitErrors}b)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700">
                              <Check className="w-3 h-3" /> OK
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 font-sans">
                        Run a simulation to inspect received symbols.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Bit-to-Symbol Gray Map Table */}
          <section className="bg-white border border-slate-200 rounded-md p-5 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Bit-to-Symbol Map — {mod.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Gray mapping: YES · Normalized avg E<sub>s</sub> = {avgEnergy.toFixed(4)}
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">{mod.M} pts</span>
            </div>
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-xs font-mono tabular-nums border-collapse">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2 text-left font-medium">Gray Bits</th>
                    <th className="py-2 px-2 text-right font-medium">I</th>
                    <th className="py-2 px-2 text-right font-medium">Q</th>
                    <th className="py-2 px-2 text-right font-medium">I² + Q²</th>
                    <th className="py-2 px-2 text-right font-medium">Phase</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mod.points.map((pt) => {
                    const energy = pt.i * pt.i + pt.q * pt.q;
                    const phaseDeg = (Math.atan2(pt.q, pt.i) * 180) / Math.PI;
                    return (
                      <tr key={pt.symbolIndex} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2 font-semibold text-slate-900">{pt.label}</td>
                        <td className="py-1.5 px-2 text-right text-slate-700">
                          {pt.i >= 0 ? '+' : ''}
                          {pt.i.toFixed(3)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-700">
                          {pt.q >= 0 ? '+' : ''}
                          {pt.q.toFixed(3)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-600">
                          {energy.toFixed(3)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-500">
                          {phaseDeg.toFixed(1)}°
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
