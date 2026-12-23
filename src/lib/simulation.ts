/**
 * Real Monte Carlo AWGN simulation engine.
 * Generates random bits, maps to Es=1 Gray constellation symbols, adds Box-Muller Gaussian noise
 * with variance N0/2 per real dimension (real axis only for 4-PAM), detects via minimum Euclidean
 * distance, demaps to bits, and counts bit and symbol errors.
 */

import {
  BoxMullerSampler,
  createSeededRng,
  dbToLinear,
  hammingDistance,
  normalizeSeed,
} from './math';
import {
  MODULATIONS,
  type ModulationId,
  computeSpectralMetrics,
  computeTheory,
  detectNearestSymbol,
} from './modulations';

export const MAX_SCATTER_POINTS = 5000;
export const SAMPLE_TABLE_SIZE = 20;

export interface SimulationParams {
  modId: ModulationId;
  ebN0Db: number;
  numBitsRequested: number;
  bitRateKbps: number;
  alpha: number;
  seed: string;
}

export interface ScatterSample {
  /** Interleaved floats: [rxI, rxQ, isError(0/1), txSymbolIdx, ...] */
  count: number;
  rxI: Float32Array;
  rxQ: Float32Array;
  isError: Uint8Array;
  txIndex: Uint8Array;
}

export interface SymbolRecord {
  idx: number;
  txBits: string;
  txI: number;
  txQ: number;
  rxI: number;
  rxQ: number;
  detBits: string;
  bitErrors: number;
  symbolError: boolean;
}

export interface SimulationResult {
  params: SimulationParams;
  seedUint32: number;
  k: number;
  M: number;
  numBitsActual: number;
  numSymbols: number;
  bitErrors: number;
  symbolErrors: number;
  measuredBer: number;
  measuredSer: number;
  detectionLimitBer: number; // 3 / N at 95% confidence
  zeroErrorNote: string | null;
  theoryBer: number;
  theorySer: number;
  berFormulaType: 'exact' | 'approximation';
  serFormulaType: 'exact' | 'approximation';
  noiseVariancePerDim: number; // N0 / 2
  sigmaPerDim: number; // sqrt(N0 / 2)
  n0: number;
  es: number;
  symbolRateKsps: number;
  bandwidthKHz: number;
  spectralEfficiency: number;
  elapsedMs: number;
  scatter: ScatterSample;
  first20: SymbolRecord[];
}

export interface ValidationRow {
  ebN0Db: number;
  numBitsActual: number;
  numSymbols: number;
  bitErrors: number;
  symbolErrors: number;
  measuredBer: number;
  theoryBer: number;
  ratio: number | null; // measured / theory
  zeroErrorNote: string | null;
  cappedAtMaxN: boolean;
}

/**
 * Clamp and round down requested bit count N to an exact multiple of k.
 */
export function normalizeBitCount(requested: number, k: number): number {
  const clamped = Math.max(1000, Math.min(10_000_000, Math.floor(requested)));
  const symbols = Math.max(1, Math.floor(clamped / k));
  return symbols * k;
}

/**
 * Run a single Monte Carlo AWGN simulation synchronously (or inside a Web Worker).
 * Optional `onProgress` callback reports fraction [0, 1].
 */
export function runMonteCarlo(
  params: SimulationParams,
  onProgress?: (fraction: number) => void
): SimulationResult {
  const startTime =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  const mod = MODULATIONS[params.modId];
  const { k, M, realOnly, bitsToPoint } = mod;

  const numBitsActual = normalizeBitCount(params.numBitsRequested, k);
  const numSymbols = Math.floor(numBitsActual / k);

  const seedUint32 = normalizeSeed(params.seed);
  const rng = createSeededRng(seedUint32);
  const gauss = new BoxMullerSampler(rng);

  // Es = 1 normalized constellation
  const es = 1.0;
  const gammaB = dbToLinear(params.ebN0Db);
  const n0 = es / (k * gammaB);
  const noiseVariancePerDim = n0 / 2;
  const sigmaPerDim = Math.sqrt(noiseVariancePerDim);

  const scatterCount = Math.min(MAX_SCATTER_POINTS, numSymbols);
  const rxI = new Float32Array(scatterCount);
  const rxQ = new Float32Array(scatterCount);
  const isError = new Uint8Array(scatterCount);
  const txIndex = new Uint8Array(scatterCount);
  const first20: SymbolRecord[] = [];

  let bitErrors = 0;
  let symbolErrors = 0;

  // Report progress roughly 20 times for large runs
  const progressInterval = Math.max(10_000, Math.floor(numSymbols / 20));

  for (let s = 0; s < numSymbols; s++) {
    // 1. Generate k uniform random bits and pack into symbol index
    let txSymIdx = 0;
    for (let b = 0; b < k; b++) {
      const bit = rng() < 0.5 ? 0 : 1;
      txSymIdx = (txSymIdx << 1) | bit;
    }

    // 2. Map to Es = 1 Gray constellation symbol
    const txPt = bitsToPoint[txSymIdx];

    // 3–4. Add independent Box-Muller Gaussian noise (variance = N0/2 per real dimension)
    // For 4-PAM (realOnly), add noise strictly to the real axis (Q stays 0).
    let yI: number;
    let yQ: number;
    if (realOnly) {
      yI = txPt.i + sigmaPerDim * gauss.nextGaussian();
      yQ = 0;
    } else {
      const [zI, zQ] = gauss.nextPair();
      yI = txPt.i + sigmaPerDim * zI;
      yQ = txPt.q + sigmaPerDim * zQ;
    }

    // 5. Minimum Euclidean distance detector
    const detPt = detectNearestSymbol(mod, yI, yQ);

    // 6. Count symbol and bit errors
    const symErr = detPt.symbolIndex !== txPt.symbolIndex;
    let bErr = 0;
    if (symErr) {
      symbolErrors++;
      bErr = hammingDistance(txPt.symbolIndex, detPt.symbolIndex);
      bitErrors += bErr;
    }

    // Capture up to 5000 points for scatter plot
    if (s < scatterCount) {
      rxI[s] = yI;
      rxQ[s] = yQ;
      isError[s] = symErr ? 1 : 0;
      txIndex[s] = txPt.symbolIndex;
    }

    // Capture first 20 symbols for inspection table
    if (s < SAMPLE_TABLE_SIZE) {
      first20.push({
        idx: s + 1,
        txBits: txPt.label,
        txI: txPt.i,
        txQ: txPt.q,
        rxI: yI,
        rxQ: yQ,
        detBits: detPt.label,
        bitErrors: bErr,
        symbolError: symErr,
      });
    }

    if (onProgress && s > 0 && s % progressInterval === 0) {
      onProgress(s / numSymbols);
    }
  }

  const measuredBer = bitErrors / numBitsActual;
  const measuredSer = symbolErrors / numSymbols;
  const detectionLimitBer = 3 / numBitsActual;
  const zeroErrorNote =
    bitErrors === 0 ? 'BER < 3/N, not proof that BER = 0' : null;

  const theory = computeTheory(params.modId, params.ebN0Db);
  const spectral = computeSpectralMetrics(
    params.modId,
    params.bitRateKbps,
    params.alpha
  );

  const endTime =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (onProgress) onProgress(1);

  return {
    params,
    seedUint32,
    k,
    M,
    numBitsActual,
    numSymbols,
    bitErrors,
    symbolErrors,
    measuredBer,
    measuredSer,
    detectionLimitBer,
    zeroErrorNote,
    theoryBer: theory.ber,
    theorySer: theory.ser,
    berFormulaType: theory.berType,
    serFormulaType: theory.serType,
    noiseVariancePerDim,
    sigmaPerDim,
    n0,
    es,
    symbolRateKsps: spectral.symbolRateKsps,
    bandwidthKHz: spectral.bandwidthKHz,
    spectralEfficiency: spectral.spectralEfficiency,
    elapsedMs: endTime - startTime,
    scatter: {
      count: scatterCount,
      rxI,
      rxQ,
      isError,
      txIndex,
    },
    first20,
  };
}

/**
 * Determine N automatically so that expected bit errors >= targetErrors (default 100),
 * bounded between minBits and maxBits, and rounded down to a multiple of k.
 */
export function computeAutoBitCount(
  modId: ModulationId,
  ebN0Db: number,
  targetErrors = 100,
  minBits = 2000,
  maxBits = 2_000_000
): { numBits: number; capped: boolean } {
  const k = MODULATIONS[modId].k;
  const theoryBer = computeTheory(modId, ebN0Db).ber;
  if (theoryBer <= 0 || !Number.isFinite(theoryBer)) {
    return { numBits: normalizeBitCount(maxBits, k), capped: true };
  }
  const ideal = Math.ceil(targetErrors / theoryBer);
  const capped = ideal > maxBits;
  const clamped = Math.max(minBits, Math.min(maxBits, ideal));
  const numBits = Math.max(k, Math.floor(clamped / k) * k);
  return { numBits, capped };
}

/**
 * Run a validation sweep across multiple Eb/N0 values for a single modulation.
 */
export function runValidationSweep(
  modId: ModulationId,
  ebN0ListDb: number[],
  baseSeed: string,
  targetErrors = 100,
  maxBits = 2_000_000,
  onStep?: (doneCount: number, total: number, row: ValidationRow) => void
): ValidationRow[] {
  const rows: ValidationRow[] = [];
  for (let i = 0; i < ebN0ListDb.length; i++) {
    const db = ebN0ListDb[i];
    const { numBits, capped } = computeAutoBitCount(
      modId,
      db,
      targetErrors,
      2000,
      maxBits
    );
    const sim = runMonteCarlo({
      modId,
      ebN0Db: db,
      numBitsRequested: numBits,
      bitRateKbps: 240,
      alpha: 0.25,
      seed: `${baseSeed}-val-${i}-${db}`,
    });
    const ratio =
      sim.theoryBer > 0 && sim.bitErrors > 0
        ? sim.measuredBer / sim.theoryBer
        : null;
    const row: ValidationRow = {
      ebN0Db: db,
      numBitsActual: sim.numBitsActual,
      numSymbols: sim.numSymbols,
      bitErrors: sim.bitErrors,
      symbolErrors: sim.symbolErrors,
      measuredBer: sim.measuredBer,
      theoryBer: sim.theoryBer,
      ratio,
      zeroErrorNote: sim.zeroErrorNote,
      cappedAtMaxN: capped,
    };
    rows.push(row);
    if (onStep) onStep(i + 1, ebN0ListDb.length, row);
  }
  return rows;
}
