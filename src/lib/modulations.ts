/**
 * Modulation definitions, Gray-coded constellations (normalized to Es = 1),
 * theoretical BER/SER formulas, spectral metrics, and inverse-BER bisection solver.
 */

import { Q, dbToLinear, linearToDb } from './math';

export type ModulationId =
  | 'BPSK'
  | 'QPSK'
  | '4-PAM'
  | '8-PSK'
  | '16-PSK'
  | '16-QAM'
  | '64-QAM';

export interface ConstellationPoint {
  symbolIndex: number;
  label: string; // binary Gray bit string, length k
  bits: number[]; // MSB-first bit array
  i: number;
  q: number;
}

export interface ModulationSpec {
  id: ModulationId;
  name: string;
  family: 'PSK' | 'QAM' | 'PAM';
  M: number;
  k: number; // bits per symbol = log2(M)
  realOnly: boolean; // true for 4-PAM (add noise to real axis only)
  grayMapping: true;
  berFormulaType: 'exact' | 'approximation';
  serFormulaType: 'exact' | 'approximation';
  berFormulaLabel: string;
  serFormulaLabel: string;
  defaultComplexity: number; // 1–5 reasoned estimate, not an AWGN output
  color: string;
  strokeDash: string;
  points: ConstellationPoint[];
  /** Lookup table indexed by integer value of the k-bit Gray word -> ConstellationPoint */
  bitsToPoint: ConstellationPoint[];
  /** Bounding range for plotting (symmetric [-plotBound, +plotBound]) */
  plotBound: number;
  /** Decision thresholds on I (and Q for square QAM) when separable */
  pamLevels?: number[];
  qamAxisLevels?: number[];
}

export const MODULATION_ORDER: ModulationId[] = [
  'BPSK',
  'QPSK',
  '4-PAM',
  '8-PSK',
  '16-PSK',
  '16-QAM',
  '64-QAM',
];

function toBinaryString(value: number, bits: number): string {
  return value.toString(2).padStart(bits, '0');
}

function toBitArray(value: number, k: number): number[] {
  const arr = new Array<number>(k);
  for (let b = 0; b < k; b++) {
    arr[b] = (value >>> (k - 1 - b)) & 1;
  }
  return arr;
}

function grayCode(index: number): number {
  return index ^ (index >>> 1);
}

function buildConstellation(
  points: Array<{ symbolIndex: number; i: number; q: number }>,
  k: number
): { points: ConstellationPoint[]; bitsToPoint: ConstellationPoint[] } {
  const M = 1 << k;
  // Normalize average symbol energy strictly to Es = 1
  const rawEs =
    points.reduce((acc, p) => acc + p.i * p.i + p.q * p.q, 0) / points.length;
  const scale = rawEs > 0 ? 1 / Math.sqrt(rawEs) : 1;

  const fullPoints: ConstellationPoint[] = points.map((p) => {
    const label = toBinaryString(p.symbolIndex, k);
    return {
      symbolIndex: p.symbolIndex,
      label,
      bits: toBitArray(p.symbolIndex, k),
      i: Math.abs(p.i * scale) < 1e-12 ? 0 : p.i * scale,
      q: Math.abs(p.q * scale) < 1e-12 ? 0 : p.q * scale,
    };
  });

  // Sort by Gray bit integer value for clean table ordering & O(1) lookup
  const bitsToPoint = new Array<ConstellationPoint>(M);
  for (const pt of fullPoints) {
    bitsToPoint[pt.symbolIndex] = pt;
  }

  return {
    points: [...bitsToPoint],
    bitsToPoint,
  };
}

function buildBpsk(): ModulationSpec {
  const built = buildConstellation(
    [
      { symbolIndex: 0, i: -1, q: 0 },
      { symbolIndex: 1, i: 1, q: 0 },
    ],
    1
  );
  return {
    id: 'BPSK',
    name: 'BPSK',
    family: 'PSK',
    M: 2,
    k: 1,
    realOnly: false,
    grayMapping: true,
    berFormulaType: 'exact',
    serFormulaType: 'exact',
    berFormulaLabel: 'Pb = Q(√(2γb))',
    serFormulaLabel: 'Ps = Q(√(2γb))',
    defaultComplexity: 1,
    color: '#1d4ed8', // Cobalt blue
    strokeDash: '',
    ...built,
    plotBound: 1.85,
  };
}

function buildQpsk(): ModulationSpec {
  // Gray mapping around the unit circle: 00 -> +45°, 01 -> +135°, 11 -> -135°, 10 -> -45°
  const raw = [
    { symbolIndex: 0b00, i: 1, q: 1 },
    { symbolIndex: 0b01, i: -1, q: 1 },
    { symbolIndex: 0b11, i: -1, q: -1 },
    { symbolIndex: 0b10, i: 1, q: -1 },
  ];
  const built = buildConstellation(raw, 2);
  return {
    id: 'QPSK',
    name: 'QPSK',
    family: 'PSK',
    M: 4,
    k: 2,
    realOnly: false,
    grayMapping: true,
    berFormulaType: 'exact',
    serFormulaType: 'exact',
    berFormulaLabel: 'Pb = Q(√(2γb))',
    serFormulaLabel: 'Ps = 2Q(√(2γb)) − Q²(√(2γb))',
    defaultComplexity: 2,
    color: '#0891b2', // Calibrated cyan
    strokeDash: '6 3',
    ...built,
    plotBound: 1.85,
  };
}

function build4Pam(): ModulationSpec {
  // Levels {-3, -1, +1, +3} with binary-reflected Gray labels {00, 01, 11, 10}
  const levels = [-3, -1, 1, 3];
  const raw = levels.map((lvl, idx) => ({
    symbolIndex: grayCode(idx),
    i: lvl,
    q: 0,
  }));
  const built = buildConstellation(raw, 2);
  const scale = 1 / Math.sqrt(5);
  return {
    id: '4-PAM',
    name: '4-PAM',
    family: 'PAM',
    M: 4,
    k: 2,
    realOnly: true,
    grayMapping: true,
    berFormulaType: 'approximation',
    serFormulaType: 'exact',
    berFormulaLabel: 'Pb ≈ Ps / 2 (Gray approx.)',
    serFormulaLabel: 'Ps = 2(1 − 1/4)Q(√(6·2γb/(16−1)))',
    defaultComplexity: 2,
    color: '#b45309', // Telemetry amber
    strokeDash: '3 3',
    ...built,
    plotBound: 1.95,
    pamLevels: levels.map((l) => l * scale),
  };
}

function buildMPsk(
  id: '8-PSK' | '16-PSK',
  M: number,
  k: number,
  color: string,
  strokeDash: string,
  defaultComplexity: number
): ModulationSpec {
  const raw: Array<{ symbolIndex: number; i: number; q: number }> = [];
  for (let idx = 0; idx < M; idx++) {
    const theta = (2 * Math.PI * idx) / M;
    raw.push({
      symbolIndex: grayCode(idx),
      i: Math.cos(theta),
      q: Math.sin(theta),
    });
  }
  const built = buildConstellation(raw, k);
  return {
    id,
    name: id,
    family: 'PSK',
    M,
    k,
    realOnly: false,
    grayMapping: true,
    berFormulaType: 'approximation',
    serFormulaType: 'approximation',
    berFormulaLabel: 'Pb ≈ Ps / k (Gray approx.)',
    serFormulaLabel: `Ps ≈ 2Q(√(2·${k}γb)·sin(π/${M}))`,
    defaultComplexity,
    color,
    strokeDash,
    ...built,
    plotBound: 1.75,
  };
}

function buildSquareQam(
  id: '16-QAM' | '64-QAM',
  M: number,
  k: number,
  color: string,
  strokeDash: string,
  defaultComplexity: number
): ModulationSpec {
  const side = Math.sqrt(M); // 4 or 8
  const halfBits = k / 2;
  const levels: number[] = [];
  for (let i = 0; i < side; i++) {
    levels.push(-(side - 1) + 2 * i);
  }
  const raw: Array<{ symbolIndex: number; i: number; q: number }> = [];
  for (let ri = 0; ri < side; ri++) {
    const gI = grayCode(ri);
    for (let rq = 0; rq < side; rq++) {
      const gQ = grayCode(rq);
      const symbolIndex = (gI << halfBits) | gQ;
      raw.push({
        symbolIndex,
        i: levels[ri],
        q: levels[rq],
      });
    }
  }
  const built = buildConstellation(raw, k);
  const rawEs =
    (2 * levels.reduce((acc, l) => acc + l * l, 0)) / levels.length;
  const scale = 1 / Math.sqrt(rawEs);
  return {
    id,
    name: id,
    family: 'QAM',
    M,
    k,
    realOnly: false,
    grayMapping: true,
    berFormulaType: 'approximation',
    serFormulaType: 'exact',
    berFormulaLabel: 'Pb ≈ Ps / k (Gray approx.)',
    serFormulaLabel: `Ps = 1 − (1 − 2(1 − 1/${side})Q(√(3·${k}γb/(${M}−1))))²`,
    defaultComplexity,
    color,
    strokeDash,
    ...built,
    plotBound: 1.75,
    qamAxisLevels: levels.map((l) => l * scale),
  };
}

export const MODULATIONS: Record<ModulationId, ModulationSpec> = {
  BPSK: buildBpsk(),
  QPSK: buildQpsk(),
  '4-PAM': build4Pam(),
  '8-PSK': buildMPsk('8-PSK', 8, 3, '#047857', '8 3 2 3', 3),
  '16-PSK': buildMPsk('16-PSK', 16, 4, '#6d28d9', '2 2', 4),
  '16-QAM': buildSquareQam('16-QAM', 16, 4, '#be123c', '', 3),
  '64-QAM': buildSquareQam('64-QAM', 64, 6, '#334155', '10 3', 5),
};

export interface TheoryResult {
  ber: number;
  ser: number;
  berType: 'exact' | 'approximation';
  serType: 'exact' | 'approximation';
}

/**
 * Compute theoretical BER and SER for a modulation at a given Eb/N0 (in dB).
 */
export function computeTheory(modId: ModulationId, ebN0Db: number): TheoryResult {
  const mod = MODULATIONS[modId];
  const gammaB = dbToLinear(ebN0Db);
  const { M, k } = mod;

  if (modId === 'BPSK') {
    const pb = Q(Math.sqrt(2 * gammaB));
    return { ber: pb, ser: pb, berType: 'exact', serType: 'exact' };
  }

  if (modId === 'QPSK') {
    const qVal = Q(Math.sqrt(2 * gammaB));
    const ps = 2 * qVal - qVal * qVal;
    return { ber: qVal, ser: ps, berType: 'exact', serType: 'exact' };
  }

  if (modId === '4-PAM') {
    const ps =
      2 * (1 - 1 / M) * Q(Math.sqrt((6 * k * gammaB) / (M * M - 1)));
    const pb = ps / k;
    return {
      ber: pb,
      ser: ps,
      berType: 'approximation',
      serType: 'exact',
    };
  }

  if (mod.family === 'PSK') {
    // M >= 8 PSK approximation
    const ps = Math.min(
      1,
      2 * Q(Math.sqrt(2 * k * gammaB) * Math.sin(Math.PI / M))
    );
    const pb = ps / k;
    return {
      ber: pb,
      ser: ps,
      berType: 'approximation',
      serType: 'approximation',
    };
  }

  // Square M-QAM
  const sqrtM = Math.sqrt(M);
  const pse =
    2 * (1 - 1 / sqrtM) * Q(Math.sqrt((3 * k * gammaB) / (M - 1)));
  const ps = 1 - Math.pow(1 - pse, 2);
  const pb = ps / k;
  return {
    ber: pb,
    ser: ps,
    berType: 'approximation',
    serType: 'exact',
  };
}

/**
 * Find the nearest constellation point (minimum Euclidean distance).
 * For 4-PAM, distance is strictly along the real axis.
 */
export function detectNearestSymbol(
  mod: ModulationSpec,
  yI: number,
  yQ: number
): ConstellationPoint {
  const pts = mod.points;
  let best = pts[0];
  let bestDist = Infinity;

  if (mod.realOnly) {
    for (let idx = 0; idx < pts.length; idx++) {
      const p = pts[idx];
      const di = yI - p.i;
      const d = di * di;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  for (let idx = 0; idx < pts.length; idx++) {
    const p = pts[idx];
    const di = yI - p.i;
    const dq = yQ - p.q;
    const d = di * di + dq * dq;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export interface SpectralMetrics {
  symbolRateKsps: number; // Rs = Rb / k (kSym/s)
  bandwidthKHz: number; // B = (1 + alpha) * Rs (kHz)
  spectralEfficiency: number; // eta = Rb / B (b/s/Hz)
}

/**
 * Compute idealized root-raised-cosine spectral metrics.
 */
export function computeSpectralMetrics(
  modId: ModulationId,
  bitRateKbps: number,
  alpha: number
): SpectralMetrics {
  const k = MODULATIONS[modId].k;
  const rs = bitRateKbps / k;
  const bw = (1 + alpha) * rs;
  const eta = bw > 0 ? bitRateKbps / bw : 0;
  return {
    symbolRateKsps: rs,
    bandwidthKHz: bw,
    spectralEfficiency: eta,
  };
}

/**
 * Compute achievable bit rate and symbol rate given a fixed bandwidth B (kHz).
 */
export function computeFixedBandwidthRates(
  modId: ModulationId,
  bandwidthKHz: number,
  alpha: number
): { symbolRateKsps: number; bitRateKbps: number; spectralEfficiency: number } {
  const k = MODULATIONS[modId].k;
  const rs = bandwidthKHz / (1 + alpha);
  const rb = k * rs;
  const eta = bandwidthKHz > 0 ? rb / bandwidthKHz : 0;
  return {
    symbolRateKsps: rs,
    bitRateKbps: rb,
    spectralEfficiency: eta,
  };
}

/**
 * Bisection solver to find required Eb/N0 (in dB) to achieve target theoretical BER.
 */
export function solveRequiredEbN0Db(
  modId: ModulationId,
  targetBer: number
): number {
  const clampedTarget = Math.min(0.49, Math.max(1e-12, targetBer));
  let lo = -10;
  let hi = 40;

  // Ensure bracket covers the target
  while (computeTheory(modId, lo).ber < clampedTarget && lo > -30) {
    lo -= 5;
  }
  while (computeTheory(modId, hi).ber > clampedTarget && hi < 60) {
    hi += 5;
  }

  for (let iter = 0; iter < 80; iter++) {
    const mid = 0.5 * (lo + hi);
    const ber = computeTheory(modId, mid).ber;
    if (ber > clampedTarget) {
      lo = mid;
    } else {
      hi = mid;
    }
    if (Math.abs(hi - lo) < 1e-6) break;
  }

  return 0.5 * (lo + hi);
}

/**
 * Compute linear energy ratio relative to BPSK at a given target BER.
 */
export function computeRelativeEnergyVsBpsk(
  modId: ModulationId,
  targetBer: number
): { reqEbN0Db: number; bpskEbN0Db: number; gapDb: number; linearRatio: number } {
  const reqEbN0Db = solveRequiredEbN0Db(modId, targetBer);
  const bpskEbN0Db = solveRequiredEbN0Db('BPSK', targetBer);
  const gapDb = reqEbN0Db - bpskEbN0Db;
  const linearRatio = dbToLinear(gapDb);
  return { reqEbN0Db, bpskEbN0Db, gapDb, linearRatio };
}

export interface ScenarioSpec {
  id: 'rural' | 'campus' | 'short-range';
  title: string;
  subtitle: string;
  ebN0Db: number;
  availableBandwidthKHz: number;
  targetBer: number;
  requiredBitRateKbps: number;
  alpha: number;
  description: string;
}

export const DEFAULT_SCENARIOS: ScenarioSpec[] = [
  {
    id: 'rural',
    title: 'Low-SNR rural link',
    subtitle: 'Power-limited long-range path',
    ebN0Db: 7.2,
    availableBandwidthKHz: 400,
    targetBer: 1e-3,
    requiredBitRateKbps: 240,
    alpha: 0.25,
    description:
      'Long propagation path with weak received signal where link margin matters more than narrow spectrum.',
  },
  {
    id: 'campus',
    title: 'Congested campus Wi-Fi',
    subtitle: 'Bandwidth-scarce, decent SNR',
    ebN0Db: 12.5,
    availableBandwidthKHz: 110,
    targetBer: 1e-3,
    requiredBitRateKbps: 240,
    alpha: 0.25,
    description:
      'Shared spectrum where channels are tight, favoring higher spectral efficiency without exceeding the SNR budget.',
  },
  {
    id: 'short-range',
    title: 'High-throughput short-range',
    subtitle: 'High SNR, maximize bit rate',
    ebN0Db: 19.5,
    availableBandwidthKHz: 300,
    targetBer: 1e-4,
    requiredBitRateKbps: 1000,
    alpha: 0.25,
    description:
      'Strong line-of-sight link seeking the highest bit rate inside the allocated channel while meeting target BER.',
  },
];

export interface ScenarioEvaluationRow {
  modId: ModulationId;
  k: number;
  berAtScenario: number;
  reqEbN0Db: number;
  snrMarginDb: number;
  requiredBwKHz: number;
  maxAchRbKbps: number;
  meetsBer: boolean;
  meetsBw: boolean;
  meetsRate: boolean;
  eligible: boolean;
}

export interface ScenarioRecommendation {
  rows: ScenarioEvaluationRow[];
  recommendedId: ModulationId | null;
  rationale: string;
}

export function evaluateScenario(
  scenario: ScenarioSpec,
  complexityMap: Record<ModulationId, number>
): ScenarioRecommendation {
  const rows: ScenarioEvaluationRow[] = MODULATION_ORDER.map((modId) => {
    const mod = MODULATIONS[modId];
    const theory = computeTheory(modId, scenario.ebN0Db);
    const reqEbN0Db = solveRequiredEbN0Db(modId, scenario.targetBer);
    const snrMarginDb = scenario.ebN0Db - reqEbN0Db;
    const spec = computeSpectralMetrics(
      modId,
      scenario.requiredBitRateKbps,
      scenario.alpha
    );
    const fixed = computeFixedBandwidthRates(
      modId,
      scenario.availableBandwidthKHz,
      scenario.alpha
    );
    const meetsBer = theory.ber <= scenario.targetBer;
    const meetsBw = spec.bandwidthKHz <= scenario.availableBandwidthKHz + 1e-9;
    const meetsRate = fixed.bitRateKbps >= scenario.requiredBitRateKbps - 1e-6;
    return {
      modId,
      k: mod.k,
      berAtScenario: theory.ber,
      reqEbN0Db,
      snrMarginDb,
      requiredBwKHz: spec.bandwidthKHz,
      maxAchRbKbps: fixed.bitRateKbps,
      meetsBer,
      meetsBw,
      meetsRate,
      eligible: meetsBer && meetsBw,
    };
  });

  const eligible = rows.filter((r) => r.eligible);
  if (eligible.length === 0) {
    const closest = [...rows].sort((a, b) => a.berAtScenario - b.berAtScenario)[0];
    return {
      rows,
      recommendedId: null,
      rationale: `No single modulation satisfies both BER ≤ ${scenario.targetBer.toExponential(
        1
      )} at ${scenario.ebN0Db.toFixed(1)} dB Eb/N0 and B ≤ ${scenario.availableBandwidthKHz.toFixed(
        0
      )} kHz for Rb = ${scenario.requiredBitRateKbps} kb/s (α = ${scenario.alpha.toFixed(
        2
      )}). Relax the bandwidth, lower the target Rb, add channel coding (FEC), or raise Eb/N0. Closest in BER is ${closest.modId} (${closest.berAtScenario.toExponential(
        2
      )}).`,
    };
  }

  let best: ScenarioEvaluationRow;
  if (scenario.id === 'rural') {
    // Prefer lowest complexity and strongest SNR margin (most robust)
    best = [...eligible].sort((a, b) => {
      if (Math.abs(a.snrMarginDb - b.snrMarginDb) > 0.1) {
        return b.snrMarginDb - a.snrMarginDb;
      }
      return complexityMap[a.modId] - complexityMap[b.modId];
    })[0];
  } else if (scenario.id === 'campus') {
    // Prefer highest spectral efficiency (smallest required bandwidth) with reasonable complexity
    best = [...eligible].sort((a, b) => {
      if (a.k !== b.k) return b.k - a.k;
      if (Math.abs(a.snrMarginDb - b.snrMarginDb) > 0.1) {
        return b.snrMarginDb - a.snrMarginDb;
      }
      return complexityMap[a.modId] - complexityMap[b.modId];
    })[0];
  } else {
    // Short-range: maximize achievable bit rate inside available bandwidth (largest k), tie-break by SNR margin
    best = [...eligible].sort((a, b) => {
      if (b.k !== a.k) return b.k - a.k;
      return b.snrMarginDb - a.snrMarginDb;
    })[0];
  }

  const eta = computeSpectralMetrics(
    best.modId,
    scenario.requiredBitRateKbps,
    scenario.alpha
  ).spectralEfficiency;

  const rationale = `Recommended ${best.modId} (${best.k} bits/symbol, Gray-coded). Under the assumptions Eb/N0 = ${scenario.ebN0Db.toFixed(
    1
  )} dB, available bandwidth = ${scenario.availableBandwidthKHz.toFixed(
    0
  )} kHz, required Rb = ${scenario.requiredBitRateKbps} kb/s, target BER ≤ ${scenario.targetBer.toExponential(
    1
  )}, and roll-off α = ${scenario.alpha.toFixed(2)}: ${best.modId} achieves theoretical BER = ${best.berAtScenario.toExponential(
    2
  )} (${best.snrMarginDb >= 0 ? '+' : ''}${best.snrMarginDb.toFixed(
    2
  )} dB SNR margin), needs ${best.requiredBwKHz.toFixed(
    1
  )} kHz (η = ${eta.toFixed(
    2
  )} b/s/Hz), and can carry up to ${best.maxAchRbKbps.toFixed(
    1
  )} kb/s in the available channel. ${eligible.length} of ${rows.length} modulations passed both filters (${eligible
    .map((e) => e.modId)
    .join(', ')}).`;

  return {
    rows,
    recommendedId: best.modId,
    rationale,
  };
}

export function computeTheoryCurvePoints(
  modId: ModulationId,
  minDb = 0,
  maxDb = 16,
  stepDb = 0.25
): Array<{ ebN0Db: number; ber: number; ser: number }> {
  const pts: Array<{ ebN0Db: number; ber: number; ser: number }> = [];
  for (let db = minDb; db <= maxDb + 1e-9; db += stepDb) {
    const t = computeTheory(modId, db);
    pts.push({
      ebN0Db: Number(db.toFixed(4)),
      ber: t.ber,
      ser: t.ser,
    });
  }
  return pts;
}

export { linearToDb };
