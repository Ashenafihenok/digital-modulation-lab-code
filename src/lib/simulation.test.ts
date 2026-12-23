import test from 'node:test';
import assert from 'node:assert/strict';
import { erfc, Q, hammingDistance } from './math';
import {
  MODULATIONS,
  MODULATION_ORDER,
  computeTheory,
  computeSpectralMetrics,
  solveRequiredEbN0Db,
  evaluateScenario,
  DEFAULT_SCENARIOS,
} from './modulations';
import { runMonteCarlo, normalizeBitCount } from './simulation';

test('erfc and Q-function match known analytical values', () => {
  assert.ok(Math.abs(erfc(0) - 1) < 1e-12);
  assert.ok(Math.abs(Q(0) - 0.5) < 1e-12);
  assert.ok(Math.abs(Q(1) - 0.15865525393145707) < 1e-10);
  assert.ok(Math.abs(Q(3) - 0.0013498980316300933) < 1e-10);
  assert.ok(Math.abs(Q(5) - 2.866515718791933e-7) < 1e-11);
  assert.ok(Q(-1) > 0.84 && Math.abs(Q(-1) + Q(1) - 1) < 1e-12);
});

test('all constellations are normalized to average energy Es = 1 and have unique M points', () => {
  for (const modId of MODULATION_ORDER) {
    const mod = MODULATIONS[modId];
    assert.equal(mod.points.length, mod.M);
    const avgEs =
      mod.points.reduce((acc, p) => acc + p.i * p.i + p.q * p.q, 0) / mod.M;
    assert.ok(
      Math.abs(avgEs - 1) < 1e-9,
      `${modId} avg Es should be 1, got ${avgEs}`
    );
    const labels = new Set(mod.points.map((p) => p.label));
    assert.equal(labels.size, mod.M, `${modId} should have unique Gray labels`);
  }
});

test('all constellations satisfy Gray adjacency (nearest neighbors differ by 1 bit)', () => {
  for (const modId of MODULATION_ORDER) {
    const mod = MODULATIONS[modId];
    // Compute minimum Euclidean distance dmin
    let dmin = Infinity;
    for (let i = 0; i < mod.points.length; i++) {
      for (let j = i + 1; j < mod.points.length; j++) {
        const a = mod.points[i];
        const b = mod.points[j];
        const d = Math.hypot(a.i - b.i, a.q - b.q);
        if (d < dmin) dmin = d;
      }
    }
    // Every pair at dmin must have Hamming distance === 1
    for (let i = 0; i < mod.points.length; i++) {
      for (let j = i + 1; j < mod.points.length; j++) {
        const a = mod.points[i];
        const b = mod.points[j];
        const d = Math.hypot(a.i - b.i, a.q - b.q);
        if (Math.abs(d - dmin) < 1e-6) {
          assert.equal(
            hammingDistance(a.symbolIndex, b.symbolIndex),
            1,
            `${modId} adjacent pair ${a.label}/${b.label} must differ by 1 bit`
          );
        }
      }
    }
  }
});

test('normalizeBitCount clamps and rounds down to exact multiple of k', () => {
  assert.equal(normalizeBitCount(1000, 3), 999);
  assert.equal(normalizeBitCount(1000, 6), 996);
  assert.equal(normalizeBitCount(50, 4), 1000);
  assert.equal(normalizeBitCount(100_000_000, 3), 9_999_999);
});

test('Monte Carlo simulation is reproducible for the same seed', () => {
  const params = {
    modId: '16-QAM' as const,
    ebN0Db: 8,
    numBitsRequested: 20_000,
    bitRateKbps: 240,
    alpha: 0.25,
    seed: '12345',
  };
  const r1 = runMonteCarlo(params);
  const r2 = runMonteCarlo(params);
  assert.equal(r1.bitErrors, r2.bitErrors);
  assert.equal(r1.symbolErrors, r2.symbolErrors);
  assert.equal(r1.measuredBer, r2.measuredBer);
  assert.equal(r1.first20.length, 20);
});

test('4-PAM adds noise strictly to the real axis (Q === 0)', () => {
  const r = runMonteCarlo({
    modId: '4-PAM',
    ebN0Db: 6,
    numBitsRequested: 20_000,
    bitRateKbps: 240,
    alpha: 0.25,
    seed: 'pam-test',
  });
  for (let i = 0; i < r.scatter.count; i++) {
    assert.equal(r.scatter.rxQ[i], 0);
  }
  const theory = computeTheory('4-PAM', 6).ber;
  assert.ok(Math.abs(r.measuredBer - theory) / theory < 0.2);
});

test('Monte Carlo BER agrees closely with theoretical BER for BPSK, QPSK, 8-PSK, 16-QAM, 64-QAM', () => {
  const cases: Array<{ modId: (typeof MODULATION_ORDER)[number]; db: number; N: number; tol: number }> = [
    { modId: 'BPSK', db: 4, N: 100_000, tol: 0.12 },
    { modId: 'QPSK', db: 4, N: 100_000, tol: 0.12 },
    { modId: '8-PSK', db: 8, N: 120_000, tol: 0.15 },
    { modId: '16-QAM', db: 8, N: 120_000, tol: 0.12 },
    { modId: '64-QAM', db: 12, N: 120_000, tol: 0.15 },
  ];

  for (const c of cases) {
    const r = runMonteCarlo({
      modId: c.modId,
      ebN0Db: c.db,
      numBitsRequested: c.N,
      bitRateKbps: 240,
      alpha: 0.25,
      seed: `verify-${c.modId}`,
    });
    const relErr = Math.abs(r.measuredBer - r.theoryBer) / r.theoryBer;
    assert.ok(
      relErr < c.tol,
      `${c.modId} at ${c.db} dB: measured ${r.measuredBer}, theory ${r.theoryBer}, relErr ${relErr}`
    );
  }
});

test('zero-error run reports detection limit note', () => {
  const r = runMonteCarlo({
    modId: 'BPSK',
    ebN0Db: 18,
    numBitsRequested: 2000,
    bitRateKbps: 240,
    alpha: 0.25,
    seed: 'zero-err',
  });
  assert.equal(r.bitErrors, 0);
  assert.equal(r.zeroErrorNote, 'BER < 3/N, not proof that BER = 0');
  assert.equal(r.detectionLimitBer, 3 / 2000);
});

test('spectral efficiency and bisection solver are accurate', () => {
  const sp = computeSpectralMetrics('16-QAM', 240, 0.25);
  assert.equal(sp.symbolRateKsps, 60);
  assert.equal(sp.bandwidthKHz, 75);
  assert.ok(Math.abs(sp.spectralEfficiency - 3.2) < 1e-9);

  for (const modId of MODULATION_ORDER) {
    const req = solveRequiredEbN0Db(modId, 1e-3);
    const berAtReq = computeTheory(modId, req).ber;
    assert.ok(
      Math.abs(berAtReq - 1e-3) / 1e-3 < 1e-4,
      `${modId} bisection failed: got BER ${berAtReq} at ${req} dB`
    );
  }
});

test('scenario evaluator returns valid recommendations for default scenarios', () => {
  const complexities = Object.fromEntries(
    MODULATION_ORDER.map((id) => [id, MODULATIONS[id].defaultComplexity])
  ) as Record<(typeof MODULATION_ORDER)[number], number>;
  for (const s of DEFAULT_SCENARIOS) {
    const rec = evaluateScenario(s, complexities);
    assert.ok(rec.recommendedId !== null, `Scenario ${s.id} should recommend a modulation`);
  }
});
