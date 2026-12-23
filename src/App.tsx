import { useCallback, useEffect, useState } from 'react';
import {
  MODULATIONS,
  MODULATION_ORDER,
  type ModulationId,
} from './lib/modulations';
import type {
  SimulationParams,
  SimulationResult,
  ValidationRow,
} from './lib/simulation';
import { useSimulationWorker } from './hooks/useSimulationWorker';
import { SimulatorView } from './components/SimulatorView';
import { ComparisonView } from './components/ComparisonView';
import { CostEnergyView } from './components/CostEnergyView';
import { LinkAdvisorView } from './components/LinkAdvisorView';
import { ValidationView } from './components/ValidationView';
import type { MeasuredPoint } from './components/BerCurveChart';

type TabId = 'simulator' | 'comparison' | 'cost' | 'advisor' | 'validation';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'simulator', label: 'Simulator' },
  { id: 'comparison', label: 'Comparison' },
  { id: 'cost', label: 'Cost & Energy' },
  { id: 'advisor', label: 'Link Advisor' },
  { id: 'validation', label: 'Validation' },
];

const INITIAL_PARAMS: SimulationParams = {
  modId: '16-QAM',
  ebN0Db: 10,
  numBitsRequested: 50_000,
  bitRateKbps: 240,
  alpha: 0.25,
  seed: '2026',
};

function buildDefaultComplexities(): Record<ModulationId, number> {
  return Object.fromEntries(
    MODULATION_ORDER.map((id) => [id, MODULATIONS[id].defaultComplexity])
  ) as Record<ModulationId, number>;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('simulator');
  const [params, setParams] = useState<SimulationParams>(INITIAL_PARAMS);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [historyPoints, setHistoryPoints] = useState<MeasuredPoint[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [comparisonResults, setComparisonResults] = useState<SimulationResult[] | null>(null);
  const [isRunningComparison, setIsRunningComparison] = useState(false);
  const [comparisonLabel, setComparisonLabel] = useState('');

  const [complexityMap, setComplexityMap] = useState<Record<ModulationId, number>>(
    buildDefaultComplexities
  );

  const [valRows, setValRows] = useState<ValidationRow[]>([]);
  const [validatedModId, setValidatedModId] = useState<ModulationId | null>(null);
  const [isRunningVal, setIsRunningVal] = useState(false);
  const [valDone, setValDone] = useState(0);
  const [valTotal, setValTotal] = useState(0);

  const { workerReady, runSingle, runComparison, runValidation } = useSimulationWorker();

  const executeSingle = useCallback(
    async (runParams: SimulationParams) => {
      setErrorMsg(null);
      setIsRunning(true);
      setProgress(0);
      setProgressLabel(`Simulating ${runParams.modId}…`);
      try {
        const res = await runSingle(runParams, (frac, label) => {
          setProgress(frac);
          if (label) setProgressLabel(label);
        });
        setResult(res);
        setHistoryPoints((prev) => {
          const filtered = prev.filter(
            (p) =>
              !(
                p.modId === res.params.modId &&
                Math.abs(p.ebN0Db - res.params.ebN0Db) < 0.05
              )
          );
          return [
            ...filtered,
            {
              modId: res.params.modId,
              ebN0Db: res.params.ebN0Db,
              ber: res.measuredBer,
              errors: res.bitErrors,
              numBits: res.numBitsActual,
            },
          ];
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Simulation failed.');
      } finally {
        setIsRunning(false);
        setProgress(1);
      }
    },
    [runSingle]
  );

  // Run an initial real Monte Carlo simulation once the Web Worker is ready
  useEffect(() => {
    if (!workerReady) return;
    void executeSingle(INITIAL_PARAMS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workerReady]);

  const handleHeaderRun = () => {
    setActiveTab('simulator');
    void executeSingle(params);
  };

  const handleRunComparison = async (
    ebN0Db: number,
    numBitsRequested: number,
    bitRateKbps: number,
    alpha: number
  ) => {
    setErrorMsg(null);
    setIsRunningComparison(true);
    setComparisonLabel('Starting…');
    try {
      const results = await runComparison(
        {
          modIds: MODULATION_ORDER,
          ebN0Db,
          numBitsRequested,
          bitRateKbps,
          alpha,
          seed: params.seed,
        },
        (_frac, label) => {
          if (label) setComparisonLabel(label);
        }
      );
      setComparisonResults(results);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setIsRunningComparison(false);
      setComparisonLabel('');
    }
  };

  const handleRunValidation = async (args: {
    modId: ModulationId;
    ebN0ListDb: number[];
    baseSeed: string;
    targetErrors: number;
    maxBits: number;
  }) => {
    setErrorMsg(null);
    setIsRunningVal(true);
    setValidatedModId(args.modId);
    setValRows([]);
    setValDone(0);
    setValTotal(args.ebN0ListDb.length);
    try {
      const rows = await runValidation(args, (done, total, row) => {
        setValDone(done);
        setValTotal(total);
        setValRows((prev) => [...prev, row]);
      });
      setValRows(rows);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Validation failed.');
    } finally {
      setIsRunningVal(false);
    }
  };

  const handleLoadFromAdvisor = (next: {
    modId: ModulationId;
    ebN0Db: number;
    bitRateKbps: number;
    alpha: number;
  }) => {
    const merged: SimulationParams = {
      ...params,
      ...next,
    };
    setParams(merged);
    setActiveTab('simulator');
    void executeSingle(merged);
  };

  const selectTab = useCallback((tabId: TabId) => {
    setActiveTab(tabId);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              selectTab('simulator');
            }}
            className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Digital Modulation Lab
          </a>

          <nav
            aria-label="Lab sections"
            className="hidden md:flex items-center gap-6"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1.5 text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'border-blue-700 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleHeaderRun}
            disabled={isRunning}
            className="h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning ? 'Simulating…' : 'Run Simulation'}
          </button>
        </div>

        {/* Mobile scrollable tab strip */}
        <nav
          aria-label="Mobile lab sections"
          className="md:hidden border-t border-slate-100 px-3 py-1.5 flex items-center gap-1 overflow-x-auto bg-white"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                className={`px-3 py-1.5 text-xs rounded whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 font-medium'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main id="top" className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 px-4 py-3 text-sm text-red-900 bg-red-50 border border-red-200 rounded-md"
          >
            {errorMsg}
          </div>
        )}

        {activeTab === 'simulator' && (
          <SimulatorView
            params={params}
            onChangeParams={setParams}
            result={result}
            historyPoints={historyPoints}
            isRunning={isRunning}
            progress={progress}
            progressLabel={progressLabel}
            onRun={() => void executeSingle(params)}
            onClearHistory={() => setHistoryPoints([])}
          />
        )}

        {activeTab === 'comparison' && (
          <ComparisonView
            defaultEbN0Db={params.ebN0Db}
            defaultRbKbps={params.bitRateKbps}
            defaultAlpha={params.alpha}
            isRunningComparison={isRunningComparison}
            progressLabel={comparisonLabel}
            comparisonResults={comparisonResults}
            onRunComparison={handleRunComparison}
          />
        )}

        {activeTab === 'cost' && (
          <CostEnergyView
            defaultRbKbps={params.bitRateKbps}
            defaultAlpha={params.alpha}
            complexityMap={complexityMap}
            onChangeComplexity={(id, value) =>
              setComplexityMap((prev) => ({ ...prev, [id]: value }))
            }
          />
        )}

        {activeTab === 'advisor' && (
          <LinkAdvisorView
            complexityMap={complexityMap}
            onLoadIntoSimulator={handleLoadFromAdvisor}
          />
        )}

        {activeTab === 'validation' && (
          <ValidationView
            defaultModId={params.modId}
            defaultSeed={params.seed}
            isRunning={isRunningVal}
            progressDone={valDone}
            progressTotal={valTotal}
            rows={valRows}
            validatedModId={validatedModId}
            onRunValidation={handleRunValidation}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Digital Modulation Lab · Real-time AWGN Monte Carlo link simulation in Web Worker
          </span>
          <span>
            Idealized root-raised-cosine model · Gray mapping: YES · Normalized E<sub>s</sub> = 1
          </span>
        </div>
      </footer>
    </div>
  );
}
