import React, { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import {
  MODULATIONS,
  MODULATION_ORDER,
  computeFixedBandwidthRates,
  computeRelativeEnergyVsBpsk,
  computeSpectralMetrics,
  computeTheory,
} from '../lib/modulations';
import type { SimulationResult } from '../lib/simulation';
import { formatInt, formatSci } from '../lib/math';

interface ComparisonViewProps {
  defaultEbN0Db: number;
  defaultRbKbps: number;
  defaultAlpha: number;
  isRunningComparison: boolean;
  progressLabel: string;
  comparisonResults: SimulationResult[] | null;
  onRunComparison: (ebN0Db: number, numBits: number, rbKbps: number, alpha: number) => void;
}

export const ComparisonView: React.FC<ComparisonViewProps> = ({
  defaultEbN0Db,
  defaultRbKbps,
  defaultAlpha,
  isRunningComparison,
  progressLabel,
  comparisonResults,
  onRunComparison,
}) => {
  const [ebN0Db, setEbN0Db] = useState(defaultEbN0Db);
  const [rbKbps, setRbKbps] = useState(defaultRbKbps);
  const [fixedBwKHz, setFixedBwKHz] = useState(100);
  const [alpha, setAlpha] = useState(defaultAlpha);
  const [targetBer, setTargetBer] = useState(1e-3);
  const [mcBits, setMcBits] = useState(100_000);

  const mcMap = useMemo(() => {
    const map = new Map<string, SimulationResult>();
    if (comparisonResults) {
      for (const r of comparisonResults) {
        map.set(r.params.modId, r);
      }
    }
    return map;
  }, [comparisonResults]);

  const sameEbRows = useMemo(
    () =>
      MODULATION_ORDER.map((id) => {
        const mod = MODULATIONS[id];
        const th = computeTheory(id, ebN0Db);
        const sp = computeSpectralMetrics(id, rbKbps, alpha);
        const mc = mcMap.get(id);
        return { id, mod, th, sp, mc };
      }),
    [ebN0Db, rbKbps, alpha, mcMap]
  );

  const sameBwRows = useMemo(
    () =>
      MODULATION_ORDER.map((id) => {
        const mod = MODULATIONS[id];
        const rates = computeFixedBandwidthRates(id, fixedBwKHz, alpha);
        const th = computeTheory(id, ebN0Db);
        return { id, mod, rates, th };
      }),
    [fixedBwKHz, alpha, ebN0Db]
  );

  const maxAchRb = Math.max(...sameBwRows.map((r) => r.rates.bitRateKbps), 1);

  const sameBerRows = useMemo(
    () =>
      MODULATION_ORDER.map((id) => {
        const mod = MODULATIONS[id];
        const rel = computeRelativeEnergyVsBpsk(id, targetBer);
        const sp = computeSpectralMetrics(id, rbKbps, alpha);
        return { id, mod, rel, sp };
      }),
    [targetBer, rbKbps, alpha]
  );

  return (
    <div className="space-y-6">
      {/* Shared Comparison Controls */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 flex-1 min-w-0">
            <div>
              <label htmlFor="cmp-ebn0" className="block text-xs font-medium text-slate-700 mb-1">
                Fixed E<sub>b</sub>/N<sub>0</sub> (dB)
              </label>
              <input
                id="cmp-ebn0"
                type="number"
                min={-2}
                max={20}
                step={0.5}
                value={ebN0Db}
                onChange={(e) => setEbN0Db(Number(e.target.value) || 0)}
                className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="cmp-rb" className="block text-xs font-medium text-slate-700 mb-1">
                R<sub>b</sub> (kb/s)
              </label>
              <input
                id="cmp-rb"
                type="number"
                min={1}
                step={10}
                value={rbKbps}
                onChange={(e) => setRbKbps(Math.max(1, Number(e.target.value) || 1))}
                className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="cmp-bw" className="block text-xs font-medium text-slate-700 mb-1">
                Fixed B (kHz)
              </label>
              <input
                id="cmp-bw"
                type="number"
                min={1}
                step={10}
                value={fixedBwKHz}
                onChange={(e) => setFixedBwKHz(Math.max(1, Number(e.target.value) || 1))}
                className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="cmp-alpha" className="block text-xs font-medium text-slate-700 mb-1">
                Roll-off α
              </label>
              <input
                id="cmp-alpha"
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={alpha}
                onChange={(e) => setAlpha(Math.max(0, Math.min(1, Number(e.target.value) || 0)))}
                className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="cmp-ber" className="block text-xs font-medium text-slate-700 mb-1">
                Target BER
              </label>
              <select
                id="cmp-ber"
                value={String(targetBer)}
                onChange={(e) => setTargetBer(Number(e.target.value))}
                className="w-full h-9 px-2 text-sm font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="0.01">1e-2</option>
                <option value="0.001">1e-3</option>
                <option value="0.0001">1e-4</option>
                <option value="0.00001">1e-5</option>
                <option value="0.000001">1e-6</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Monte Carlo bit count per modulation"
              value={mcBits}
              onChange={(e) => setMcBits(Number(e.target.value))}
              className="h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
            >
              <option value={20_000}>N = 2e4/mod</option>
              <option value={100_000}>N = 1e5/mod</option>
              <option value={500_000}>N = 5e5/mod</option>
            </select>
            <button
              type="button"
              disabled={isRunningComparison}
              onClick={() => onRunComparison(ebN0Db, mcBits, rbKbps, alpha)}
              className="h-9 inline-flex items-center gap-2 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {isRunningComparison ? progressLabel || 'Running…' : 'Run All Modulations'}
            </button>
          </div>
        </div>
      </section>

      {/* Mode (i): Same Eb/N0 */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="pb-3 mb-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            (i) Same E<sub>b</sub>/N<sub>0</sub> ({ebN0Db.toFixed(1)} dB)
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Held fixed: E<sub>b</sub>/N<sub>0</sub>, bit rate R<sub>b</sub> ({rbKbps} kb/s), and roll-off α ({alpha.toFixed(2)}); what changes: BER, symbol rate R<sub>s</sub>, and required bandwidth B.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Modulation</th>
                <th className="py-2.5 px-3 text-right font-medium">k</th>
                <th className="py-2.5 px-3 text-right font-medium">Theory BER</th>
                <th className="py-2.5 px-3 text-left font-medium">Formula</th>
                <th className="py-2.5 px-3 text-right font-medium">Measured BER</th>
                <th className="py-2.5 px-3 text-right font-medium">Errors / N</th>
                <th className="py-2.5 px-3 text-right font-medium">B (kHz)</th>
                <th className="py-2.5 px-3 text-right font-medium">η (b/s/Hz)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sameEbRows.map(({ id, mod, th, sp, mc }) => (
                <tr key={id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-sans font-semibold text-slate-900">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: mod.color }}
                        aria-hidden="true"
                      />
                      {mod.name}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right">{mod.k}</td>
                  <td className="py-2 px-3 text-right text-slate-900">{formatSci(th.ber, 3)}</td>
                  <td className="py-2 px-3 text-left text-slate-500">
                    {th.berType === 'exact' ? 'exact' : 'approx.'}
                  </td>
                  <td className="py-2 px-3 text-right font-medium text-blue-800">
                    {mc
                      ? mc.bitErrors === 0
                        ? `< ${formatSci(mc.detectionLimitBer, 2)}`
                        : formatSci(mc.measuredBer, 3)
                      : '—'}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-600">
                    {mc ? `${formatInt(mc.bitErrors)} / ${formatInt(mc.numBitsActual)}` : '—'}
                  </td>
                  <td className="py-2 px-3 text-right">{sp.bandwidthKHz.toFixed(1)}</td>
                  <td className="py-2 px-3 text-right">{sp.spectralEfficiency.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mode (ii): Same Bandwidth */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="pb-3 mb-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            (ii) Same Bandwidth (B = {fixedBwKHz.toFixed(1)} kHz)
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Held fixed: channel bandwidth B ({fixedBwKHz.toFixed(1)} kHz), roll-off α ({alpha.toFixed(2)}), and E<sub>b</sub>/N<sub>0</sub> ({ebN0Db.toFixed(1)} dB); what changes: achievable bit rate R<sub>b</sub> = k·R<sub>s</sub> and BER (with R<sub>s</sub> = {(fixedBwKHz / (1 + alpha)).toFixed(2)} kSym/s).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Modulation</th>
                <th className="py-2.5 px-3 text-right font-medium">R<sub>s</sub> (kSym/s)</th>
                <th className="py-2.5 px-3 text-right font-medium">Achievable R<sub>b</sub> (kb/s)</th>
                <th className="py-2.5 px-3 text-left font-medium w-48">Throughput Comparison</th>
                <th className="py-2.5 px-3 text-right font-medium">η (b/s/Hz)</th>
                <th className="py-2.5 px-3 text-right font-medium">Theory BER @ {ebN0Db.toFixed(1)} dB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sameBwRows.map(({ id, mod, rates, th }) => (
                <tr key={id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-sans font-semibold text-slate-900">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: mod.color }}
                        aria-hidden="true"
                      />
                      {mod.name}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right">{rates.symbolRateKsps.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right font-semibold text-slate-900">
                    {rates.bitRateKbps.toFixed(1)}
                  </td>
                  <td className="py-2 px-3">
                    <div className="w-full h-2.5 bg-slate-100 rounded-xs overflow-hidden">
                      <div
                        className="h-full rounded-xs"
                        style={{
                          width: `${(rates.bitRateKbps / maxAchRb) * 100}%`,
                          backgroundColor: mod.color,
                        }}
                      />
                    </div>
                  </td>
                  <td className="py-2 px-3 text-right">{rates.spectralEfficiency.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right">{formatSci(th.ber, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mode (iii): Same Target BER */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="pb-3 mb-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            (iii) Same Target BER ({targetBer.toExponential(0)})
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Held fixed: target theoretical BER ({targetBer.toExponential(0)}) computed via bisection; what changes: required E<sub>b</sub>/N<sub>0</sub>, power penalty relative to BPSK, and bandwidth at R<sub>b</sub> = {rbKbps} kb/s.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Modulation</th>
                <th className="py-2.5 px-3 text-right font-medium">Required E<sub>b</sub>/N<sub>0</sub> (dB)</th>
                <th className="py-2.5 px-3 text-right font-medium">Gap vs. BPSK (dB)</th>
                <th className="py-2.5 px-3 text-right font-medium">Power Ratio (linear)</th>
                <th className="py-2.5 px-3 text-left font-medium w-44">Penalty Bar</th>
                <th className="py-2.5 px-3 text-right font-medium">B @ {rbKbps} kb/s (kHz)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sameBerRows.map(({ id, mod, rel, sp }) => (
                <tr key={id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-sans font-semibold text-slate-900">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: mod.color }}
                        aria-hidden="true"
                      />
                      {mod.name}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right font-semibold text-slate-900">
                    {rel.reqEbN0Db.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {rel.gapDb >= 0 ? '+' : ''}
                    {rel.gapDb.toFixed(2)} dB
                  </td>
                  <td className="py-2 px-3 text-right">{rel.linearRatio.toFixed(2)}×</td>
                  <td className="py-2 px-3">
                    <div className="w-full h-2.5 bg-slate-100 rounded-xs overflow-hidden">
                      <div
                        className="h-full rounded-xs"
                        style={{
                          width: `${Math.min(100, Math.max(2, (Math.max(0, rel.gapDb) / 10) * 100))}%`,
                          backgroundColor: rel.gapDb <= 0.05 ? '#059669' : mod.color,
                        }}
                      />
                    </div>
                  </td>
                  <td className="py-2 px-3 text-right">{sp.bandwidthKHz.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Note: Idealized root-raised-cosine model (B = (1 + α)·R<sub>b</sub>/k). BPSK and QPSK share identical theoretical BER in AWGN with Gray labeling, so the gap is 0.00 dB while QPSK uses half the bandwidth.
        </p>
      </section>
    </div>
  );
};
