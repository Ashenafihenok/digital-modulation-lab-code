import React, { useMemo, useState } from 'react';
import {
  MODULATIONS,
  MODULATION_ORDER,
  type ModulationId,
  computeRelativeEnergyVsBpsk,
  computeSpectralMetrics,
} from '../lib/modulations';

interface CostEnergyViewProps {
  defaultRbKbps: number;
  defaultAlpha: number;
  complexityMap: Record<ModulationId, number>;
  onChangeComplexity: (modId: ModulationId, value: number) => void;
}

export const CostEnergyView: React.FC<CostEnergyViewProps> = ({
  defaultRbKbps,
  defaultAlpha,
  complexityMap,
  onChangeComplexity,
}) => {
  const [targetRbKbps, setTargetRbKbps] = useState(defaultRbKbps);
  const [alpha, setAlpha] = useState(defaultAlpha);
  const [pricePerKHzMonth, setPricePerKHzMonth] = useState(80);
  const [targetBer, setTargetBer] = useState(1e-3);

  const rows = useMemo(() => {
    return MODULATION_ORDER.map((id) => {
      const mod = MODULATIONS[id];
      const sp = computeSpectralMetrics(id, targetRbKbps, alpha);
      const annualCost = sp.bandwidthKHz * pricePerKHzMonth * 12;
      const monthlyCost = sp.bandwidthKHz * pricePerKHzMonth;
      const rel = computeRelativeEnergyVsBpsk(id, targetBer);
      return {
        id,
        mod,
        sp,
        monthlyCost,
        annualCost,
        reqEbN0Db: rel.reqEbN0Db,
        gapDb: rel.gapDb,
        energyRatio: rel.linearRatio,
        complexity: complexityMap[id],
      };
    });
  }, [targetRbKbps, alpha, pricePerKHzMonth, targetBer, complexityMap]);

  const maxCost = Math.max(...rows.map((r) => r.annualCost), 1);
  const maxEnergy = Math.max(...rows.map((r) => r.energyRatio), 1);

  return (
    <div className="space-y-6">
      {/* Inputs */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Spectrum Cost &amp; Energy Tradeoff
          </h2>
          <span className="text-xs font-mono text-amber-800">
            ILLUSTRATIVE ASSUMPTION, not a real tariff
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="cost-rb" className="block text-xs font-medium text-slate-700 mb-1">
              Target bit rate R<sub>b</sub> (kb/s)
            </label>
            <input
              id="cost-rb"
              type="number"
              min={1}
              step={10}
              value={targetRbKbps}
              onChange={(e) => setTargetRbKbps(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="cost-alpha" className="block text-xs font-medium text-slate-700 mb-1">
              Roll-off α (0–1)
            </label>
            <input
              id="cost-alpha"
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={alpha}
              onChange={(e) => setAlpha(Math.max(0, Math.min(1, Number(e.target.value) || 0)))}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="cost-price" className="block text-xs font-medium text-slate-700 mb-1">
              Spectrum price (ETB/kHz/month)
            </label>
            <input
              id="cost-price"
              type="number"
              min={0}
              step={5}
              value={pricePerKHzMonth}
              onChange={(e) => setPricePerKHzMonth(Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <p className="text-[11px] text-amber-700 mt-1">
              ILLUSTRATIVE ASSUMPTION, not a real tariff
            </p>
          </div>
          <div>
            <label htmlFor="cost-ber" className="block text-xs font-medium text-slate-700 mb-1">
              Target BER
            </label>
            <select
              id="cost-ber"
              value={String(targetBer)}
              onChange={(e) => setTargetBer(Number(e.target.value))}
              className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="0.01">1e-2</option>
              <option value="0.001">1e-3</option>
              <option value="0.0001">1e-4</option>
              <option value="0.00001">1e-5</option>
              <option value="0.000001">1e-6</option>
            </select>
          </div>
        </div>
      </section>

      {/* Main Economics Table */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Modulation</th>
                <th className="py-2.5 px-3 text-right font-medium">B (kHz)</th>
                <th className="py-2.5 px-3 text-right font-medium">Monthly (ETB)</th>
                <th className="py-2.5 px-3 text-right font-medium">Annual Charge (ETB)</th>
                <th className="py-2.5 px-3 text-right font-medium">Req. E<sub>b</sub>/N<sub>0</sub> (dB)</th>
                <th className="py-2.5 px-3 text-right font-medium">Rel. Energy (vs BPSK)</th>
                <th className="py-2.5 px-3 text-left font-medium">
                  Hardware Complexity (1–5)
                  <div className="text-[10px] font-normal text-slate-500 font-sans">
                    reasoned estimate, not an AWGN output
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-sans font-semibold text-slate-900">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: r.mod.color }}
                        aria-hidden="true"
                      />
                      {r.mod.name}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">{r.sp.bandwidthKHz.toFixed(1)}</td>
                  <td className="py-2.5 px-3 text-right text-slate-600">
                    {r.monthlyCost.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                    {r.annualCost.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {r.reqEbN0Db.toFixed(2)}
                    <span className="text-slate-400 ml-1">
                      ({r.gapDb >= 0 ? '+' : ''}
                      {r.gapDb.toFixed(1)})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                    {r.energyRatio.toFixed(2)}×
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="inline-flex items-center gap-2">
                      <select
                        aria-label={`Hardware complexity rating for ${r.mod.name}`}
                        value={r.complexity}
                        onChange={(e) => onChangeComplexity(r.id, Number(e.target.value))}
                        className="h-7 px-2 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {[1, 2, 3, 4, 5].map((v) => (
                          <option key={v} value={v}>
                            {v} / 5
                          </option>
                        ))}
                      </select>
                      <span className="text-[11px] font-sans text-slate-500 whitespace-nowrap">
                        {r.complexity === 1
                          ? 'Very low'
                          : r.complexity === 2
                          ? 'Low'
                          : r.complexity === 3
                          ? 'Moderate'
                          : r.complexity === 4
                          ? 'High'
                          : 'Very high'}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Annual spectrum charge = B<sub>kHz</sub> × {pricePerKHzMonth} × 12 (ETB/year), using the idealized root-raised-cosine model B = (1 + α)·R<sub>b</sub>/k. Relative energy ratio is the linear ratio of required E<sub>b</sub>/N<sub>0</sub> to BPSK at BER = {targetBer.toExponential(0)}.
        </p>
      </section>

      {/* Side-by-side Tradeoff Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-md p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Annual Spectrum Charge (ETB / year)
          </h3>
          <div className="space-y-2.5">
            {rows.map((r) => (
              <div key={r.id} className="grid grid-cols-[72px_1fr_92px] items-center gap-3 text-xs font-mono tabular-nums">
                <span className="font-sans font-medium text-slate-800">{r.mod.name}</span>
                <div className="h-3 bg-slate-100 rounded-xs overflow-hidden">
                  <div
                    className="h-full rounded-xs"
                    style={{
                      width: `${(r.annualCost / maxCost) * 100}%`,
                      backgroundColor: r.mod.color,
                    }}
                  />
                </div>
                <span className="text-right text-slate-700">
                  {r.annualCost.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-md p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Relative Required Energy (linear vs. BPSK)
          </h3>
          <div className="space-y-2.5">
            {rows.map((r) => (
              <div key={r.id} className="grid grid-cols-[72px_1fr_64px] items-center gap-3 text-xs font-mono tabular-nums">
                <span className="font-sans font-medium text-slate-800">{r.mod.name}</span>
                <div className="h-3 bg-slate-100 rounded-xs overflow-hidden">
                  <div
                    className="h-full rounded-xs"
                    style={{
                      width: `${(r.energyRatio / maxEnergy) * 100}%`,
                      backgroundColor: r.energyRatio <= 1.01 ? '#059669' : r.mod.color,
                    }}
                  />
                </div>
                <span className="text-right text-slate-700">{r.energyRatio.toFixed(2)}×</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
