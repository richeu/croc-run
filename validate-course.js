'use strict';

const { Generator, PHASES } = require('./course-generator.js');

const seedCount = Math.max(1, Number(process.argv[2] || 300));
const chunksPerSeed = Math.max(10, Number(process.argv[3] || 500));
let surfaces = 0, chunks = 0, hazards = 0, landSurfaces = 0, hardGaps = 0, maxRatio = 0, minMargin = Infinity, minMandatoryMargin = Infinity, furthest = 0, minSpeed = Infinity, maxSpeed = 0;
const pickupTypes = {};
const failures = [];

function fail(seed, chunk, message) {
  if (failures.length < 20) failures.push({ seed, chunk, message });
}

for (let s = 0; s < seedCount; s++) {
  const seed = `VALIDATE-${s.toString(36).toUpperCase()}`;
  const gen = new Generator({ seed, speed: 220, gravity: 1550, jumpVelocity: 575, playerWidth: 34 });
  let previousEdge = 660, previousY = 405;
  const phaseSeen = new Set();

  for (let c = 0; c < chunksPerSeed; c++) {
    const result = gen.generateChunk(); chunks++; phaseSeen.add(result.phase);
    if (!result.platforms.length) fail(seed, c, 'empty chunk');
    for (const item of result.pickups) {
      pickupTypes[item.type] = (pickupTypes[item.type] || 0) + 1;
      if (!['boots', 'water', 'shield', 'feather', 'idol'].includes(item.type)) fail(seed, c, `unknown pickup type ${item.type}`);
    }

    for (const p of result.platforms) {
      surfaces++;
      if (p.type === 'land') landSurfaces++;
      if (p.needsHold) hardGaps++;
      const gap = p.x - previousEdge;
      const recomputedLimit = gen.safeGap(previousY, p.y, p.gapSpeed);
      const mandatoryGap = gen.minimumJumpGap(previousY, p.y, p.gapSpeed);
      const ratio = gap / recomputedLimit;
      maxRatio = Math.max(maxRatio, ratio); minMargin = Math.min(minMargin, recomputedLimit - gap);
      minMandatoryMargin = Math.min(minMandatoryMargin, gap - mandatoryGap);
      if (!Number.isFinite(p.x + p.y + p.w)) fail(seed, c, 'non-finite platform geometry');
      if (p.w <= 0 || p.h <= 0) fail(seed, c, 'non-positive platform size');
      if (gap < 0) fail(seed, c, `overlapping/reversed platform gap ${gap}`);
      if (gap > recomputedLimit + 1e-7) fail(seed, c, `unreachable gap ${gap.toFixed(2)} > ${recomputedLimit.toFixed(2)}`);
      if (gap < mandatoryGap - 1e-7) fail(seed, c, `walkable gap ${gap.toFixed(2)} < ${mandatoryGap.toFixed(2)}`);
      if (Math.abs(p.sourceY - previousY) > 1e-7) fail(seed, c, 'source surface tracking drift');
      if (Math.abs(p.sourceEdge - previousEdge) > 1e-7) fail(seed, c, 'source edge tracking drift');
      if (!Number.isFinite(p.runSpeed) || !Number.isFinite(p.gapSpeed)) fail(seed, c, 'non-finite speed metadata');
      if (p.gapSpeed + 1e-7 < p.runSpeed) fail(seed, c, 'gap speed below destination run speed');
      minSpeed = Math.min(minSpeed, p.runSpeed); maxSpeed = Math.max(maxSpeed, p.runSpeed);
      for (const h of p.hazards || []) {
        hazards++;
        if (p.type !== 'land') fail(seed, c, 'hazard generated off land');
        if (h.x < p.x + 45 || h.x + h.w > p.x + p.w - 40) fail(seed, c, 'hazard too close to platform edge');
        if (h.y + h.h !== p.y) fail(seed, c, 'hazard does not sit on platform');
        if (h.h > 34 || h.w > 44) fail(seed, c, 'hazard exceeds low-jump envelope');
        if (!['root', 'rock', 'spikes'].includes(h.type)) fail(seed, c, `unknown hazard type ${h.type}`);
      }
      previousEdge = p.x + p.w; previousY = p.y;
    }
    if (Math.abs(previousEdge - result.edge) > 1e-7) fail(seed, c, 'generator edge does not match final surface');
  }

  for (const phase of PHASES) if (!phaseSeen.has(phase.name)) fail(seed, -1, `phase never generated: ${phase.name}`);
  furthest = Math.max(furthest, previousEdge / 10);

  // Same seed must generate byte-identical geometry and pickups.
  const a = new Generator({ seed }), b = new Generator({ seed });
  for (let i = 0; i < 20; i++) {
    const one = JSON.stringify(a.generateChunk()), two = JSON.stringify(b.generateChunk());
    if (one !== two) { fail(seed, i, 'determinism mismatch'); break; }
  }
}

const report = {
  ok: failures.length === 0,
  seeds: seedCount,
  chunks,
  surfaces,
  hazards,
  hazardsPerLandSurface: Number((hazards / landSurfaces).toFixed(3)),
  hardGaps,
  hardGapRate: Number((hardGaps / surfaces).toFixed(4)),
  pickupTypes,
  furthestMetersPerSeed: Math.floor(furthest),
  maximumGapToSafeLimit: Number(maxRatio.toFixed(4)),
  minimumSafetyMarginPx: Number(minMargin.toFixed(2)),
  minimumMandatoryJumpMarginPx: Number(minMandatoryMargin.toFixed(2)),
  runSpeedRange: [Number(minSpeed.toFixed(2)), Number(maxSpeed.toFixed(2))],
  phases: PHASES.map(p => p.name),
  failures
};

console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exitCode = 1;
