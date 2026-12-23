/**
 * Pure mathematical utilities for AWGN digital communications simulation.
 * Includes high-accuracy erfc / Q-function, seeded PRNG, and Box-Muller Gaussian sampling.
 */

/**
 * Complementary error function erfc(x) using Cody's / Abramowitz & Stegun rational approximation
 * with high accuracy across the entire real line (relative error < 1.2e-7 for small x and
 * accurate asymptotic behavior in the deep tail so BER curves down to 1e-12 stay smooth and accurate).
 */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  if (x === Infinity) return 0;
  if (x === -Infinity) return 2;
  if (x < 0) return 2 - erfc(-x);

  // For very large x, erfc(x) underflows smoothly to 0 in IEEE 754 double precision
  if (x > 27) return 0;

  // Abramowitz & Stegun 7.1.26 is accurate to 1.5e-7 absolute, which breaks down in the tail (BER < 1e-6).
  // Use W. J. Cody's Chebyshev approximation (accurate to ~1e-15 relative error across all x >= 0).
  const p = [
    3.1611237438705656e0,
    1.13864154151050156e2,
    3.77485237685302021e2,
    3.20937758913846947e3,
    1.85777706184603153e-1,
  ];
  const q = [
    2.36012909523441209e1,
    2.44024637934444173e2,
    1.28261652607737228e3,
    2.84423683343917062e3,
  ];

  const c = [
    5.64188496988670089e-1,
    8.88314979438837594e0,
    6.61191906371416295e1,
    2.98635138197400131e2,
    8.8195222124176909e2,
    1.71204761263407058e3,
    2.05107837782607147e3,
    1.23033935479799725e3,
    2.15311535474403846e-8,
  ];
  const d = [
    1.57449261107098347e1,
    1.17693950891312499e2,
    5.37181101862009858e2,
    1.62138957456669019e3,
    3.29079923573345963e3,
    4.36261909014324716e3,
    3.43936767414372164e3,
    1.23033935480374942e3,
  ];

  const pp = [
    3.05326634961232344e-1,
    3.60344899949804439e-1,
    1.25781726111229246e-1,
    1.60837851487422766e-2,
    6.58749161529837803e-4,
    1.63153871373020978e-2,
  ];
  const qq = [
    2.56852019228982242e0,
    1.87295284992346047e0,
    5.27905102951428412e-1,
    6.05183413124413191e-2,
    2.33520497626869185e-3,
  ];

  const ysq = x * x;

  if (x <= 0.46875) {
    // 1 - erf(x)
    let xnum = p[4] * ysq;
    let xden = ysq;
    for (let i = 0; i < 3; i++) {
      xnum = (xnum + p[i]) * ysq;
      xden = (xden + q[i]) * ysq;
    }
    const erfVal = (x * (xnum + p[3])) / (xden + q[3]);
    return 1 - erfVal;
  }

  if (x <= 4.0) {
    let xnum = c[8] * x;
    let xden = x;
    for (let i = 0; i < 7; i++) {
      xnum = (xnum + c[i]) * x;
      xden = (xden + d[i]) * x;
    }
    const raw = (xnum + c[7]) / (xden + d[7]);
    const xsq = Math.trunc(x * 16) / 16;
    const del = (x - xsq) * (x + xsq);
    return Math.exp(-xsq * xsq) * Math.exp(-del) * raw;
  }

  // x > 4.0
  const invYsq = 1 / ysq;
  let xnum = pp[5] * invYsq;
  let xden = invYsq;
  for (let i = 0; i < 4; i++) {
    xnum = (xnum + pp[i]) * invYsq;
    xden = (xden + qq[i]) * invYsq;
  }
  const r = (invYsq * (xnum + pp[4])) / (xden + qq[4]);
  const s = (1 / Math.sqrt(Math.PI) - r) / x;
  const xsq = Math.trunc(x * 16) / 16;
  const del = (x - xsq) * (x + xsq);
  return Math.exp(-xsq * xsq) * Math.exp(-del) * s;
}

/**
 * Gaussian Q-function: Q(x) = P(Z > x) = 0.5 * erfc(x / sqrt(2))
 */
export function Q(x: number): number {
  return 0.5 * erfc(x / Math.SQRT2);
}

/**
 * Convert dB to linear ratio.
 */
export function dbToLinear(db: number): number {
  return Math.pow(10, db / 10);
}

/**
 * Convert linear ratio to dB.
 */
export function linearToDb(linear: number): number {
  return 10 * Math.log10(linear);
}

/**
 * Fast, high-quality deterministic PRNG (Mulberry32) seeded by an unsigned 32-bit integer.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parse a user-supplied seed string or number into a stable 32-bit unsigned integer.
 */
export function normalizeSeed(seedInput: string | number): number {
  if (typeof seedInput === 'number' && Number.isFinite(seedInput)) {
    return (Math.floor(seedInput) >>> 0);
  }
  const str = String(seedInput).trim();
  if (/^\d+$/.test(str)) {
    return (Number(str) >>> 0);
  }
  // FNV-1a hash for arbitrary text seeds
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Stateful Box-Muller standard normal N(0,1) sampler that generates pairs cleanly.
 */
export class BoxMullerSampler {
  private readonly nextUniform: () => number;
  private spare: number | null = null;

  constructor(nextUniform: () => number) {
    this.nextUniform = nextUniform;
  }

  /** Returns an independent standard normal variate Z ~ N(0, 1). */
  nextGaussian(): number {
    if (this.spare !== null) {
      const value = this.spare;
      this.spare = null;
      return value;
    }
    let u1 = this.nextUniform();
    // Avoid log(0)
    while (u1 <= Number.EPSILON) {
      u1 = this.nextUniform();
    }
    const u2 = this.nextUniform();
    const radius = Math.sqrt(-2.0 * Math.log(u1));
    const theta = 2.0 * Math.PI * u2;
    this.spare = radius * Math.sin(theta);
    return radius * Math.cos(theta);
  }

  /** Returns a pair of independent standard normal variates [z1, z2]. */
  nextPair(): [number, number] {
    let u1 = this.nextUniform();
    while (u1 <= Number.EPSILON) {
      u1 = this.nextUniform();
    }
    const u2 = this.nextUniform();
    const radius = Math.sqrt(-2.0 * Math.log(u1));
    const theta = 2.0 * Math.PI * u2;
    return [radius * Math.cos(theta), radius * Math.sin(theta)];
  }
}

/**
 * Count differing bits (Hamming distance) between two unsigned integers.
 */
export function hammingDistance(a: number, b: number): number {
  let x = (a ^ b) >>> 0;
  let count = 0;
  while (x !== 0) {
    x &= x - 1;
    count++;
  }
  return count;
}

/**
 * Format a number in clean scientific notation (e.g. "3.42e-4").
 */
export function formatSci(value: number, sigFigs = 3): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  if (value >= 0.01 && value < 1000) {
    return value.toPrecision(sigFigs);
  }
  return value.toExponential(Math.max(0, sigFigs - 1));
}

/**
 * Format bit count nicely (e.g., 1e5 -> "100,000").
 */
export function formatInt(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}
