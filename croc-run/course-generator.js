(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CrocCourse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PHASES = [
    { name: 'INTRO', chunks: 3, landChance: .78, gapScale: .75, minLand: 300, maxLand: 450, crocs: [2, 3], pickup: .2, speedScale: 1, hazard: .3, hardGap: .005 },
    { name: 'RHYTHM', chunks: 5, landChance: .48, gapScale: .85, minLand: 210, maxLand: 370, crocs: [3, 5], pickup: .25, speedScale: 1.02, hazard: .58, hardGap: .016 },
    { name: 'CHALLENGE', chunks: 4, landChance: .32, gapScale: .94, minLand: 180, maxLand: 285, crocs: [4, 6], pickup: .17, speedScale: 1.045, hazard: .78, hardGap: .035 },
    { name: 'REWARD', chunks: 1, landChance: .5, gapScale: .78, minLand: 260, maxLand: 385, crocs: [3, 4], pickup: 1, speedScale: 1.01, hazard: .28, hardGap: .008 },
    { name: 'RECOVERY', chunks: 2, landChance: .9, gapScale: .72, minLand: 360, maxLand: 500, crocs: [2, 3], pickup: .34, speedScale: .975, hazard: .42, hardGap: .004 }
  ];

  function hashSeed(input) {
    const text = String(input || 'EXPEDITION');
    let h = 2166136261 >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i); h = Math.imul(h, 16777619);
    }
    return h >>> 0 || 0x6d2b79f5;
  }

  class Generator {
    constructor(options = {}) {
      this.speed = options.speed || 220;
      this.gravity = options.gravity || 1550;
      this.jumpVelocity = options.jumpVelocity || 575;
      this.playerWidth = options.playerWidth || 34;
      this.holdTime = options.holdTime || .18;
      this.holdGravityScale = options.holdGravityScale || .42;
      this.reset(options.seed || 'EXPEDITION');
    }

    reset(seed, edge = 660, surfaceY = 405) {
      this.seed = String(seed || 'EXPEDITION').toUpperCase();
      this.rngState = hashSeed(this.seed);
      this.edge = edge; this.lastY = surfaceY; this.lastSpeed = this.speed;
      this.phaseIndex = 0; this.phaseRemaining = PHASES[0].chunks; this.cycle = 0; this.chunkIndex = 0;
    }

    random() {
      let t = this.rngState += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }

    safeGap(fromY, toY, speed = this.speed) {
      const dy = toY - fromY;
      const g1 = this.gravity * this.holdGravityScale, h = this.holdTime;
      const y1 = -this.jumpVelocity * h + .5 * g1 * h * h;
      const v1 = -this.jumpVelocity + g1 * h;
      const disc = Math.max(0, v1 * v1 - 2 * this.gravity * (y1 - dy));
      const afterHold = (-v1 + Math.sqrt(disc)) / this.gravity;
      const theoreticalReach = speed * (h + afterHold) + this.playerWidth;
      return Math.max(170, Math.min(238, theoreticalReach * .82));
    }

    minimumJumpGap(fromY, toY, speed = this.speed) {
      const downwardTarget = Math.max(10, (toY - fromY) + 13);
      const fallTime = Math.sqrt(2 * downwardTarget / this.gravity);
      return this.playerWidth + speed * fallTime + 10;
    }

    speedFor(profile, difficulty) {
      return this.speed * (1 + difficulty * .1) * profile.speedScale;
    }

    hazardsFor(platform, profile) {
      if (platform.w < 190 || this.chunkIndex < 1 || this.random() >= profile.hazard) return [];
      const count = platform.w > 295 && this.random() < .55 ? 2 : 1;
      const hazards = [];
      for (let i = 0; i < count; i++) {
        const lane = (i + 1) / (count + 1);
        const kindRoll = this.random(), type = kindRoll < .4 ? 'root' : kindRoll < .76 ? 'rock' : 'spikes';
        const w = type === 'spikes' ? 34 + Math.floor(this.random() * 9) : 26 + Math.floor(this.random() * 12);
        const h = type === 'spikes' ? 18 + Math.floor(this.random() * 5) : 22 + Math.floor(this.random() * 11);
        const center = platform.x + platform.w * (lane * .58 + .22) + (this.random() - .5) * 24;
        hazards.push({ x: Math.max(platform.x + 58, Math.min(platform.x + platform.w - w - 48, center - w / 2)), y: platform.y - h, w, h, type });
      }
      return hazards;
    }

    nextLandHeight() {
      const desired = 390 + Math.floor(this.random() * 3) * 12;
      const bounded = Math.max(this.lastY - 22, Math.min(this.lastY + 22, desired));
      return Math.max(388, Math.min(416, bounded));
    }

    advancePhase() {
      this.phaseRemaining--;
      if (this.phaseRemaining > 0) return;
      this.phaseIndex = (this.phaseIndex + 1) % PHASES.length;
      if (this.phaseIndex === 0) this.cycle++;
      this.phaseRemaining = PHASES[this.phaseIndex].chunks;
    }

    pickup(x, y, guaranteed, chance) {
      if (!guaranteed && this.random() >= chance) return null;
      const roll = this.random();
      const type = roll < .25 ? 'boots' : roll < .45 ? 'water' : roll < .64 ? 'shield' : roll < .83 ? 'feather' : 'idol';
      return { x, y, type, taken: false, phase: this.random() * Math.PI * 2 };
    }

    chooseGap(low, high, limit, hardChance) {
      if (this.random() < hardChance) {
        const hardLow = Math.max(low, limit * .885);
        return hardLow + this.random() * Math.max(1, limit - 3 - hardLow);
      }
      return Math.min(limit - 3, low + this.random() * (high - low));
    }

    generateChunk() {
      const profile = PHASES[this.phaseIndex];
      const difficulty = Math.min(1, this.edge / 16000 + this.cycle * .035);
      const targetSpeed = this.speedFor(profile, difficulty);
      const platforms = [], pickups = [];
      const guaranteed = profile.name === 'REWARD';

      if (this.random() < profile.landChance) {
        const y = this.nextLandHeight(), gapSpeed = Math.max(this.lastSpeed, targetSpeed);
        const limit = this.safeGap(this.lastY, y, gapSpeed), mandatory = this.minimumJumpGap(this.lastY, y, gapSpeed);
        const scale = Math.min(.96, profile.gapScale + difficulty * .02);
        const low = Math.min(limit - 8, mandatory + 4 + this.random() * 8);
        const high = Math.max(low + 5, limit * scale);
        const gap = this.chooseGap(low, high, limit, profile.hardGap + difficulty * .004);
        const width = profile.minLand + this.random() * (profile.maxLand - profile.minLand);
        const sourceEdge = this.edge;
        this.edge += gap;
        const platform = { x: this.edge, y, w: width, h: 120, type: 'land', safeLimit: limit, mandatoryGap: mandatory, sourceY: this.lastY, sourceEdge, gap, gapRatio: gap / limit, needsHold: gap / limit >= .88, phaseName: profile.name, runSpeed: targetSpeed, gapSpeed, landed: false };
        platform.hazards = this.hazardsFor(platform, profile);
        platforms.push(platform);
        const item = this.pickup(this.edge + width * (.35 + this.random() * .3), y - 45, guaranteed, profile.pickup);
        if (item) pickups.push(item);
        this.edge += width; this.lastY = y; this.lastSpeed = targetSpeed;
      } else {
        const min = profile.crocs[0], max = profile.crocs[1];
        const count = min + Math.floor(this.random() * (max - min + 1));
        for (let i = 0; i < count; i++) {
          const y = 417 + this.random() * 7, gapSpeed = Math.max(this.lastSpeed, targetSpeed);
          const limit = this.safeGap(this.lastY, y, gapSpeed), mandatory = this.minimumJumpGap(this.lastY, y, gapSpeed);
          const scale = Math.min(.96, profile.gapScale + difficulty * .02);
          const low = Math.min(limit - 8, mandatory + 4 + this.random() * 7);
          const chainScale = i === 0 ? scale : Math.max(.74, scale - .08);
          const high = Math.max(low + 5, limit * chainScale);
          const gap = this.chooseGap(low, high, limit, profile.hardGap + difficulty * .004), width = 126 + this.random() * 28;
          const sourceEdge = this.edge;
          this.edge += gap;
          platforms.push({
            x: this.edge, y, w: width, h: 32, type: 'croc', phase: this.random() * Math.PI * 2,
            alert: 0, jaw: 0, rider: 0, sink: 0, sinkDelay: 0, squash: 0, landed: false,
            safeLimit: limit, mandatoryGap: mandatory, sourceY: this.lastY, sourceEdge, gap, gapRatio: gap / limit,
            needsHold: gap / limit >= .88, phaseName: profile.name, runSpeed: targetSpeed, gapSpeed, hazards: []
          });
          if (i === Math.floor(count / 2)) {
            const item = this.pickup(this.edge + width / 2, y - 55, guaranteed, profile.pickup + .12);
            if (item) pickups.push(item);
          }
          this.edge += width; this.lastY = y; this.lastSpeed = targetSpeed;
        }
      }

      const result = { platforms, pickups, phase: profile.name, chunkIndex: this.chunkIndex++, edge: this.edge, lastY: this.lastY };
      this.advancePhase();
      return result;
    }
  }

  return { Generator, PHASES, hashSeed };
});
