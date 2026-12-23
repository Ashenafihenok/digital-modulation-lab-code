import React, { useMemo, useState } from 'react';
import { Check, X, ArrowRight, Compass } from 'lucide-react';
import {
  DEFAULT_SCENARIOS,
  MODULATIONS,
  type ModulationId,
  type ScenarioSpec,
  evaluateScenario,
} from '../lib/modulations';
import { formatSci } from '../lib/math';
import { BerCurveChart } from './BerCurveChart';

interface LinkAdvisorViewProps {
  complexityMap: Record<ModulationId, number>;
  onLoadIntoSimulator: (params: {
    modId: ModulationId;
    ebN0Db: number;
    bitRateKbps: number;
    alpha: number;
  }) => void;
}

export const LinkAdvisorView: React.FC<LinkAdvisorViewProps> = ({
  complexityMap,
  onLoadIntoSimulator,
}) => {
  const [scenarios, setScenarios] = useState<ScenarioSpec[]>(() =>
    DEFAULT_SCENARIOS.map((s) => ({ ...s }))
  );
  const [activeId, setActiveId] = useState<ScenarioSpec['id']>('campus');
  const [chosenKey, setChosenKey] = useState<string>('');

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === activeId) ?? scenarios[0],
    [scenarios, activeId]
  );

  const evaluation = useMemo(
    () => evaluateScenario(activeScenario, complexityMap),
    [activeScenario, complexityMap]
  );

  const updateField = <K extends keyof ScenarioSpec>(
    key: K,
    value: ScenarioSpec[K]
  ) => {
    setScenarios((prev) =>
      prev.map((s) => (s.id === activeId ? { ...s, [key]: value } : s))
    );
  };

  const handleChoose = () => {
    setChosenKey(
      `${activeScenario.id}-${activeScenario.ebN0Db}-${activeScenario.availableBandwidthKHz}-${activeScenario.targetBer}-${activeScenario.requiredBitRateKbps}-${activeScenario.alpha}`
    );
  };

  return (
    <div className="space-y-6">
      {/* Scenario Selector */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Choose the Right Modulation
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a deployment scenario, adjust its assumptions, and filter eligible modulations against BER and bandwidth constraints.
            </p>
          </div>
          <button
            type="button"
            onClick={handleChoose}
            className="h-10 inline-flex items-center gap-2 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Compass className="w-4 h-4" />
            Choose the Right Modulation
          </button>
        </div>

        {/* 3 Scenario Tabs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
          {scenarios.map((sc) => {
            const active = sc.id === activeId;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => setActiveId(sc.id)}
                className={`text-left p-4 rounded border transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-700 bg-blue-50/50 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">{sc.title}</div>
                <div className="text-xs text-slate-500 mt-0.5">{sc.subtitle}</div>
                <div className="mt-2 text-[11px] font-mono text-slate-600 tabular-nums">
                  {sc.ebN0Db.toFixed(1)} dB · {sc.availableBandwidthKHz} kHz · BER ≤ {sc.targetBer.toExponential(0)}
                </div>
              </button>
            );
          })}
        </div>

        {/* Editable Assumptions for Active Scenario */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-4 border-t border-slate-200">
          <div>
            <label htmlFor="sc-ebn0" className="block text-xs font-medium text-slate-700 mb-1">
              Available E<sub>b</sub>/N<sub>0</sub> (dB)
            </label>
            <input
              id="sc-ebn0"
              type="number"
              min={-2}
              max={30}
              step={0.5}
              value={activeScenario.ebN0Db}
              onChange={(e) => updateField('ebN0Db', Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="sc-bw" className="block text-xs font-medium text-slate-700 mb-1">
              Available B (kHz)
            </label>
            <input
              id="sc-bw"
              type="number"
              min={10}
              step={10}
              value={activeScenario.availableBandwidthKHz}
              onChange={(e) =>
                updateField('availableBandwidthKHz', Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="sc-rb" className="block text-xs font-medium text-slate-700 mb-1">
              Required R<sub>b</sub> (kb/s)
            </label>
            <input
              id="sc-rb"
              type="number"
              min={1}
              step={10}
              value={activeScenario.requiredBitRateKbps}
              onChange={(e) =>
                updateField('requiredBitRateKbps', Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="sc-ber" className="block text-xs font-medium text-slate-700 mb-1">
              Target BER
            </label>
            <select
              id="sc-ber"
              value={String(activeScenario.targetBer)}
              onChange={(e) => updateField('targetBer', Number(e.target.value))}
              className="w-full h-9 px-2 text-sm font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="0.01">1e-2</option>
              <option value="0.001">1e-3</option>
              <option value="0.0001">1e-4</option>
              <option value="0.00001">1e-5</option>
              <option value="0.000001">1e-6</option>
            </select>
          </div>
          <div>
            <label htmlFor="sc-alpha" className="block text-xs font-medium text-slate-700 mb-1">
              Roll-off α
            </label>
            <input
              id="sc-alpha"
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={activeScenario.alpha}
              onChange={(e) =>
                updateField('alpha', Math.max(0, Math.min(1, Number(e.target.value) || 0)))
              }
              className="w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </section>

      {/* Recommendation Summary */}
      <section
        data-testid="advisor-recommendation"
        data-updated={chosenKey}
        className={`border rounded-md p-5 ${
          evaluation.recommendedId
            ? 'bg-white border-blue-200'
            : 'bg-amber-50/70 border-amber-200'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-xs font-medium text-slate-500">
              {activeScenario.title} · Recommendation
            </div>
            <div className="mt-1 text-2xl font-semibold text-slate-900">
              {evaluation.recommendedId
                ? `Recommended: ${evaluation.recommendedId}`
                : 'No modulation meets both constraints'}
            </div>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">
              {evaluation.rationale}
            </p>
          </div>

          {evaluation.recommendedId && (
            <button
              type="button"
              onClick={() =>
                onLoadIntoSimulator({
                  modId: evaluation.recommendedId!,
                  ebN0Db: Math.min(20, Math.max(-2, activeScenario.ebN0Db)),
                  bitRateKbps: activeScenario.requiredBitRateKbps,
                  alpha: activeScenario.alpha,
                })
              }
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Simulate {evaluation.recommendedId}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* Eligibility Filter Table */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Constraint Filter Results (BER &amp; Bandwidth)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-left font-medium">Modulation</th>
                <th className="py-2.5 px-3 text-right font-medium">BER @ {activeScenario.ebN0Db.toFixed(1)} dB</th>
                <th className="py-2.5 px-3 text-center font-medium">BER ≤ {activeScenario.targetBer.toExponential(0)}</th>
                <th className="py-2.5 px-3 text-right font-medium">Margin (dB)</th>
                <th className="py-2.5 px-3 text-right font-medium">Req. B (kHz)</th>
                <th className="py-2.5 px-3 text-center font-medium">B ≤ {activeScenario.availableBandwidthKHz} kHz</th>
                <th className="py-2.5 px-3 text-right font-medium">Max R<sub>b</sub> (kb/s)</th>
                <th className="py-2.5 px-3 text-center font-medium">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {evaluation.rows.map((row) => {
                const mod = MODULATIONS[row.modId];
                const isRec = evaluation.recommendedId === row.modId;
                return (
                  <tr
                    key={row.modId}
                    className={
                      isRec
                        ? 'bg-blue-50/60'
                        : row.eligible
                        ? 'hover:bg-slate-50'
                        : 'text-slate-400'
                    }
                  >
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
                    <td className="py-2 px-3 text-right">{formatSci(row.berAtScenario, 3)}</td>
                    <td className="py-2 px-3 text-center">
                      {row.meetsBer ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <Check className="w-3.5 h-3.5" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <X className="w-3.5 h-3.5" /> FAIL
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {row.snrMarginDb >= 0 ? '+' : ''}
                      {row.snrMarginDb.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right">{row.requiredBwKHz.toFixed(1)}</td>
                    <td className="py-2 px-3 text-center">
                      {row.meetsBw ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <Check className="w-3.5 h-3.5" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <X className="w-3.5 h-3.5" /> FAIL
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right">{row.maxAchRbKbps.toFixed(1)}</td>
                    <td className="py-2 px-3 text-center font-sans font-semibold">
                      {isRec ? (
                        <span className="text-blue-800">Recommended</span>
                      ) : row.eligible ? (
                        <span className="text-slate-700">Eligible</span>
                      ) : (
                        <span className="text-slate-400">Filtered out</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Scenario Curves */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Scenario Operating Point on BER Curves
        </h3>
        <BerCurveChart
          selectedModId={evaluation.recommendedId ?? undefined}
          highlightEbN0Db={activeScenario.ebN0Db}
          targetBerLine={activeScenario.targetBer}
          minDb={0}
          maxDb={Math.max(16, Math.ceil(activeScenario.ebN0Db / 2) * 2 + 2)}
          minBer={1e-6}
        />
      </section>
    </div>
  );
};
