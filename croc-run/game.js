(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const UI = {
    start: document.getElementById('startPanel'), over: document.getElementById('gameoverPanel'),
    startBtn: document.getElementById('startButton'), retry: document.getElementById('retryButton'),
    replaySeed: document.getElementById('replaySeedButton'), daily: document.getElementById('dailyButton'),
    seedInput: document.getElementById('seedInput'), useSeed: document.getElementById('useSeedButton'),
    jump: document.getElementById('jumpButton'), sound: document.getElementById('soundButton'),
    distance: document.getElementById('distance'), score: document.getElementById('score'), best: document.getElementById('best'), comboText: document.getElementById('comboText'), seedText: document.getElementById('seedText'),
    power: document.getElementById('powerText'), powerSlot: document.getElementById('powerSlot'),
    finalDistance: document.getElementById('finalDistance'), finalBest: document.getElementById('finalBest'),
    finalScore: document.getElementById('finalScore'), finalPerfects: document.getElementById('finalPerfects'), finalSeed: document.getElementById('finalSeed'),
    overEyebrow: document.getElementById('gameoverEyebrow'), overTitle: document.getElementById('gameoverTitle'),
    combo: document.getElementById('comboBanner'), stage: document.getElementById('stage')
  };

  const W = 960, H = 540, WATER_Y = 442, RUN_SPEED = 220, GRAVITY = 1550;
  const bg = new Image(); bg.src = 'assets/jungle-river.png';
  const course = new CrocCourse.Generator({ speed: RUN_SPEED, gravity: GRAVITY, jumpVelocity: 575, playerWidth: 34 });
  let state = 'menu', last = 0, camera = 0, generatedTo = 0, currentPhase = 'INTRO', audioOn = true, audioCtx;
  let runSpeed = RUN_SPEED, targetRunSpeed = RUN_SPEED, deathKind = '';
  let musicTimer = 0, musicStep = 0, nextMusicTime = 0, deathJingleTimers = [];
  let platforms = [], pickups = [], particles = [], ripples = [], elapsed = 0, shake = 0;
  let runSeed = 'PREVIEW', jumpHeld = false, jumpHoldTime = 0, comboTimer = 0, overTimer = 0;
  let stats = { score: 0, combo: 0, bestCombo: 0, perfects: 0, landings: 0, crocs: 0 };
  let best = Number(localStorage.getItem('crocRunBest') || 0);
  const player = { x: 130, y: 310, w: 34, h: 56, vy: 0, grounded: false, coyote: 0, jumpBuffer: 0, runFrame: 0, landSquash: 0, dustClock: 0, power: '', powerTime: 0, invincible: 0, airJumps: 0 };
  UI.best.textContent = pad(best) + 'm';

  function pad(n) { return String(Math.max(0, Math.floor(n))).padStart(4, '0'); }
  function cleanSeed(value) { return String(value || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'EXPEDITION'; }
  function randomSeed() {
    try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0].toString(36).toUpperCase().padStart(7, '0'); }
    catch (_) { return Date.now().toString(36).toUpperCase(); }
  }
  function dailySeed() {
    const d = new Date(), y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return `D${y}${m}${day}`;
  }
  function ensureAudio() {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function tone(freq, duration = .08, type = 'square', volume = .035) {
    if (!audioOn) return;
    try {
      ensureAudio();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, audioCtx.currentTime);
      g.gain.setValueAtTime(volume, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, audioCtx.currentTime + duration);
      o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + duration);
    } catch (_) {}
  }

  // Original 16-bit expedition theme in A minor. Each entry is a MIDI note;
  // nulls create the clipped, syncopated phrasing of classic cartridge audio.
  const SONG = {
    bpm: 156,
    lead: [
      69,null,72,76, 72,71,69,67, 69,null,72,77, 76,72,71,null,
      69,null,72,76, 79,76,74,72, 71,72,74,71, 68,null,71,null,
      69,72,76,81, 79,76,72,74, 76,null,74,72, 71,67,69,null,
      72,76,79,84, 83,79,76,74, 72,74,76,72, 71,68,69,null
    ],
    bass: [45,null,45,null, 43,null,43,null, 41,null,41,null, 40,null,40,null],
    arp: [57,60,64,60, 55,59,62,59, 53,57,60,57, 52,56,59,56]
  };

  function midi(note) { return 440 * Math.pow(2, (note - 69) / 12); }
  function chipNote(note, when, duration, type, volume, detune = 0) {
    if (note == null || !audioOn || !audioCtx) return;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.setValueAtTime(midi(note), when); o.detune.setValueAtTime(detune, when);
    g.gain.setValueAtTime(.0001, when);
    g.gain.linearRampToValueAtTime(volume, when + .008);
    g.gain.setValueAtTime(volume * .78, when + duration * .55);
    g.gain.exponentialRampToValueAtTime(.0001, when + duration);
    o.connect(g).connect(audioCtx.destination); o.start(when); o.stop(when + duration + .02);
  }

  function chipDrum(kind, when) {
    if (!audioOn || !audioCtx) return;
    if (kind === 'kick') {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(105, when); o.frequency.exponentialRampToValueAtTime(43, when + .075);
      g.gain.setValueAtTime(.026, when); g.gain.exponentialRampToValueAtTime(.0001, when + .09);
      o.connect(g).connect(audioCtx.destination); o.start(when); o.stop(when + .1);
    } else {
      const length = Math.floor(audioCtx.sampleRate * .025), buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
      const data = buffer.getChannelData(0); for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = audioCtx.createBufferSource(), g = audioCtx.createGain(); source.buffer = buffer;
      g.gain.setValueAtTime(kind === 'snare' ? .018 : .007, when); g.gain.exponentialRampToValueAtTime(.0001, when + .026);
      source.connect(g).connect(audioCtx.destination); source.start(when);
    }
  }

  function scheduleMusicStep(step, when) {
    const eighth = 60 / SONG.bpm / 2;
    const lead = SONG.lead[step % SONG.lead.length];
    chipNote(lead, when, eighth * .82, 'square', .014, step % 4 === 0 ? -3 : 3);
    chipNote(SONG.arp[step % SONG.arp.length] + 12, when, eighth * .45, 'triangle', .008);
    if (step % 2 === 0) chipNote(SONG.bass[step % SONG.bass.length], when, eighth * 1.75, 'square', .012);
    if (step % 4 === 0) chipDrum('kick', when);
    if (step % 8 === 4) chipDrum('snare', when);
    if (step % 2 === 1) chipDrum('hat', when);
  }

  function startMusic() {
    stopMusic();
    if (!audioOn) return;
    try {
      ensureAudio(); musicStep = 0; nextMusicTime = audioCtx.currentTime + .06;
      const eighth = 60 / SONG.bpm / 2;
      const scheduler = () => {
        if (!audioOn || state !== 'playing') return;
        while (nextMusicTime < audioCtx.currentTime + .12) {
          scheduleMusicStep(musicStep++, nextMusicTime); nextMusicTime += eighth;
        }
      };
      scheduler(); musicTimer = setInterval(scheduler, 35);
    } catch (_) {}
  }

  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = 0;
  }

  function stopDeathJingle() {
    deathJingleTimers.forEach(clearTimeout); deathJingleTimers = [];
  }

  function playDeathJingle(kind) {
    stopDeathJingle();
    if (!audioOn) return;
    // Original five-note cartridge sting. Water deaths tumble down an A-minor
    // shape; land impacts use a slightly sharper chromatic variation.
    const notes = kind === 'water' ? [76, 72, 69, 64] : [77, 74, 70, 65];
    const delays = [0, 95, 195, 315];
    notes.forEach((note, i) => {
      deathJingleTimers.push(setTimeout(() => tone(midi(note), i === 3 ? .18 : .085, i < 2 ? 'square' : 'triangle', .03), delays[i]));
    });
    deathJingleTimers.push(setTimeout(() => {
      const root = kind === 'water' ? 45 : 41;
      tone(midi(root), .32, 'square', .025); tone(midi(root + 7), .3, 'triangle', .018);
    }, 485));
  }

  function resetGame(seed = runSeed) {
    stopDeathJingle();
    platforms = [{ x: -100, y: 405, w: 760, h: 100, type: 'land', hazards: [], phaseName: 'INTRO', runSpeed: RUN_SPEED, landed: true }];
    pickups = []; particles = []; ripples = []; camera = 0; elapsed = 0; shake = 0; jumpHeld = false; jumpHoldTime = 0;
    runSpeed = RUN_SPEED; targetRunSpeed = RUN_SPEED; deathKind = '';
    clearTimeout(comboTimer); clearTimeout(overTimer); UI.combo.classList.add('hidden');
    stats = { score: 0, combo: 0, bestCombo: 0, perfects: 0, landings: 0, crocs: 0 };
    course.reset(seed, 660, 405); generatedTo = course.edge; currentPhase = 'INTRO';
    Object.assign(player, { x: 130, y: 330, vy: 0, grounded: true, coyote: .1, jumpBuffer: 0, runFrame: 0, landSquash: 0, dustClock: 0, power: '', powerTime: 0, invincible: 0, airJumps: 0 });
    while (generatedTo < W * 2.2) generateChunk();
    updateHud();
  }

  function generateChunk() {
    const chunk = course.generateChunk();
    platforms.push(...chunk.platforms); pickups.push(...chunk.pickups);
    generatedTo = chunk.edge; currentPhase = chunk.phase;
  }

  function startGame(seed = randomSeed()) {
    runSeed = cleanSeed(seed); resetGame(runSeed); state = 'playing'; UI.start.classList.add('hidden'); UI.over.classList.add('hidden');
    tone(220, .07); setTimeout(() => tone(330, .08), 80); startMusic();
  }

  function requestJump(e) {
    if (e) e.preventDefault();
    UI.jump.classList.add('pressed'); setTimeout(() => UI.jump.classList.remove('pressed'), 90);
    if (state === 'menu' || state === 'over') { startGame(); return; }
    jumpHeld = true;
    if (!player.grounded && player.coyote <= 0 && player.power === 'feather' && player.airJumps > 0) {
      player.airJumps--; player.vy = -520; jumpHoldTime = 0; player.jumpBuffer = 0;
      burst(player.x - camera + player.w / 2, player.y + player.h / 2, '#f6f0c8', 12); tone(740, .11, 'triangle', .035);
      return;
    }
    player.jumpBuffer = .14;
  }

  function releaseJump(e) {
    if (e && e.type === 'keyup') e.preventDefault();
    jumpHeld = false;
    // Releasing early cuts upward velocity, producing a controllable short hop.
    if (state === 'playing' && player.vy < -180) player.vy *= .54;
  }

  function doJump() {
    const boosted = player.power === 'boots';
    player.vy = boosted ? -690 : -575; player.grounded = false; player.coyote = 0; player.jumpBuffer = 0;
    player.landSquash = 0; jumpHoldTime = 0;
    burst(player.x - camera + 14, player.y + player.h, '#e8c46d', 5); tone(boosted ? 350 : 260, .1, 'square', .025);
  }

  function platformSurfaceY(p) {
    if (p.type !== 'croc') return p.y;
    return p.y + Math.sin(elapsed * 2 + p.phase) * 2.5 + p.sink + (p.squash > 0 ? 3 : 0);
  }

  function updateCrocodiles(dt) {
    for (const p of platforms) {
      if (p.type !== 'croc') continue;
      const ahead = p.x + p.w - player.x;
      const approaching = player.x < p.x + p.w && ahead < 210;
      const targetAlert = approaching ? Math.max(0, 1 - Math.max(0, p.x - player.x) / 180) : 0;
      p.alert += (targetAlert - p.alert) * Math.min(1, dt * 8);
      const surface = platformSurfaceY(p);
      const center = player.x + player.w * .5;
      const overCroc = center > p.x && center < p.x + p.w && Math.abs(player.y + player.h - surface) < 14;
      const position = (center - p.x) / p.w;
      // The jaw opens as the runner crosses the armored back. Once he reaches
      // the skull and long snout it closes beneath him, exactly as telegraphed.
      const targetRider = overCroc ? 1 : 0;
      p.rider += (targetRider - p.rider) * Math.min(1, dt * 14);
      const targetJaw = overCroc && position < .63 ? 1 : 0;
      const jawSpeed = targetJaw > p.jaw ? 7 : 12;
      p.jaw += (targetJaw - p.jaw) * Math.min(1, dt * jawSpeed);
      p.squash = Math.max(0, p.squash - dt);
      if (p.sinkDelay > 0) p.sinkDelay -= dt;
      if (p.landed && p.sinkDelay <= 0) p.sink = Math.min(9, p.sink + dt * 24);
    }
  }

  function reactCrocodile(p, impactVelocity) {
    if (p.landed) return;
    const landingPosition = (player.x + player.w * .5 - p.x) / p.w;
    p.landed = true; p.squash = .14; p.sinkDelay = .3; p.jaw = landingPosition < .63 ? 1 : 0;
    shake = Math.max(shake, Math.min(3, impactVelocity / 180));
    const left = p.x - camera + 9, right = p.x - camera + p.w - 9;
    ripples.push({ x: left, y: WATER_Y, life: 1 }, { x: right, y: WATER_Y, life: 1 });
    burst(player.x - camera + player.w / 2, WATER_Y - 4, '#65d7c4', 8);
    tone(132, .055, 'square', .022); setTimeout(() => tone(88, .045, 'square', .015), 38);
  }

  function showCombo(text, strong = false) {
    UI.combo.textContent = text; UI.combo.style.color = strong ? '#fff2a5' : '#8ff4d9';
    UI.combo.classList.add('hidden'); void UI.combo.offsetWidth; UI.combo.classList.remove('hidden');
    clearTimeout(comboTimer); comboTimer = setTimeout(() => UI.combo.classList.add('hidden'), 480);
  }

  function registerLanding(p, impactVelocity) {
    if (!p) return;
    p.landed = true;
    if (player.power === 'feather') player.airJumps = 1;
    stats.landings++;
    if (p.type === 'croc') stats.crocs++;
    const depth = player.x + player.w * .5 - p.x;
    const ideal = p.type === 'croc' ? p.w * .46 : Math.min(82, p.w * .24);
    const tolerance = p.type === 'croc' ? p.w * .14 : 25;
    const perfect = Math.abs(depth - ideal) <= tolerance && impactVelocity > 190;
    const scoreMultiplier = player.power === 'idol' ? 2 : 1;
    if (perfect) {
      stats.combo++; stats.bestCombo = Math.max(stats.bestCombo, stats.combo); stats.perfects++;
      stats.score += (250 * stats.combo + (p.type === 'croc' ? 100 : 0)) * scoreMultiplier;
      showCombo(`PERFECT ×${stats.combo}`, true); tone(520 + Math.min(300, stats.combo * 35), .07, 'square', .025);
    } else {
      const lostCombo = stats.combo;
      stats.combo = 0; stats.score += (p.type === 'croc' ? 100 : 35) * scoreMultiplier;
      if (lostCombo > 0) showCombo('GOOD · COMBO LOST');
      else if (p.type === 'croc') showCombo('CROC +100');
    }
  }

  function endGame(kind = 'water') {
    if (state !== 'playing') return;
    state = 'over'; deathKind = kind; stopMusic(); shake = kind === 'water' ? 10 : 7;
    if (kind === 'water') {
      const splashX = player.x - camera + player.w / 2;
      player.y = WATER_Y - player.h + 12; player.vy = 0;
      ripples.push({ x: splashX, y: WATER_Y, life: 1 }, { x: splashX - 16, y: WATER_Y + 3, life: .8 });
      burst(splashX, WATER_Y - 3, '#77ead6', 22);
      UI.overEyebrow.textContent = 'THE RIVER GOT YOU'; UI.overTitle.innerHTML = 'BACK TO<br>THE SHORE';
    } else {
      burst(player.x - camera + player.w / 2, player.y + player.h / 2, '#e8a33a', 14);
      UI.overEyebrow.textContent = 'WATCH YOUR STEP'; UI.overTitle.innerHTML = 'THE JUNGLE<br>STRIKES BACK';
    }
    const d = Math.floor((player.x - 130) / 10);
    best = Math.max(best, d); localStorage.setItem('crocRunBest', best);
    const daily = runSeed === dailySeed();
    if (daily) {
      const dailyKey = `crocRunDaily:${runSeed}`, dailyBest = Math.max(Number(localStorage.getItem(dailyKey) || 0), d);
      localStorage.setItem(dailyKey, dailyBest);
    }
    UI.finalDistance.textContent = d + 'm'; UI.finalBest.textContent = best + 'm'; UI.best.textContent = pad(best) + 'm';
    UI.finalScore.textContent = stats.score.toLocaleString(); UI.finalPerfects.textContent = `${stats.perfects} (×${stats.bestCombo})`; UI.finalSeed.textContent = runSeed;
    overTimer = setTimeout(() => UI.over.classList.remove('hidden'), 230);
    playDeathJingle(kind);
  }

  function update(dt) {
    elapsed += dt;
    if (state !== 'playing') { updateParticles(dt); return; }
    const pacePlatform = platforms.find(p => p.x + p.w > player.x + player.w * .5);
    targetRunSpeed = pacePlatform?.runSpeed || RUN_SPEED;
    currentPhase = pacePlatform?.phaseName || currentPhase;
    runSpeed += (targetRunSpeed - runSpeed) * Math.min(1, dt * 1.6);
    player.x += runSpeed * dt;
    player.runFrame += dt * 13 * (runSpeed / RUN_SPEED);
    player.landSquash = Math.max(0, player.landSquash - dt);
    player.dustClock -= dt;
    player.jumpBuffer -= dt; player.coyote -= dt; player.invincible -= dt;
    jumpHoldTime = jumpHeld ? jumpHoldTime + dt : 0;
    if (player.powerTime > 0) {
      player.powerTime -= dt;
      if (player.powerTime <= 0) { player.power = ''; player.airJumps = 0; tone(120, .1); }
    }
    if (player.jumpBuffer > 0 && (player.grounded || player.coyote > 0)) doJump();

    updateCrocodiles(dt);

    const wasGrounded = player.grounded;
    const prevBottom = player.y + player.h;
    const risingAssist = player.vy < 0 && jumpHeld && jumpHoldTime < .18;
    player.vy += GRAVITY * (risingAssist ? .42 : 1) * dt; player.y += player.vy * dt; player.grounded = false;
    const impactVelocity = player.vy;
    const bottom = player.y + player.h;
    let landedPlatform = null;
    for (const p of platforms) {
      const movingY = platformSurfaceY(p);
      if (player.x + player.w > p.x && player.x < p.x + p.w && prevBottom <= movingY + 10 && bottom >= movingY && player.vy >= 0) {
        player.y = movingY - player.h; player.vy = 0; player.grounded = true; player.coyote = .1;
        landedPlatform = p;
        if (p.type === 'croc') reactCrocodile(p, impactVelocity);
      }
    }
    if (player.power === 'water' && bottom >= WATER_Y && player.y < WATER_Y && player.vy >= 0) {
      player.y = WATER_Y - player.h; player.vy = 0; player.grounded = true; player.coyote = .1;
      if (Math.random() < .3) ripples.push({ x: player.x - camera + 15, y: WATER_Y, life: 1 });
    }

    if (player.grounded && !wasGrounded && impactVelocity > 190) {
      registerLanding(landedPlatform, impactVelocity);
      player.landSquash = .13;
      burst(player.x - camera + 17, player.y + player.h - 2, '#d8b56a', Math.min(9, 4 + Math.floor(impactVelocity / 180)));
      tone(105, .035, 'square', .012);
    }

    let hitHazard = null;
    for (const p of platforms) {
      for (const h of p.hazards || []) {
        if (!h.hit && player.x + player.w > h.x && player.x < h.x + h.w && player.y + player.h > h.y + 6 && player.y < h.y + h.h) {
          h.hit = true; hitHazard = h; break;
        }
      }
      if (hitHazard) break;
    }
    if (hitHazard && player.power === 'shield') {
      player.power = ''; player.powerTime = 0; player.invincible = 1;
      stats.score += 150; showCombo('GUARD BREAK +150');
      burst(player.x - camera + player.w / 2, player.y + player.h / 2, '#bca7ff', 18); tone(180, .06, 'square', .04); setTimeout(() => tone(520, .08, 'square', .025), 55);
    } else if (hitHazard) { endGame('obstacle'); updateParticles(dt); updateHud(); return; }
    if (player.grounded && player.dustClock <= 0) {
      player.dustClock = .14;
      particles.push({ x: player.x - camera + 6, y: player.y + player.h - 4, vx: -35 - Math.random() * 30, vy: -18 - Math.random() * 18, life: .24, color: '#b99a61', size: 3 + Math.random() * 3 });
    }

    for (const p of pickups) {
      if (!p.taken && Math.abs((player.x + player.w / 2) - p.x) < 32 && Math.abs((player.y + player.h / 2) - p.y) < 42) {
        const durations = { boots: 10, water: 8, shield: 16, feather: 12, idol: 12 };
        const colors = { boots: '#ffc52c', water: '#4ce8d1', shield: '#bca7ff', feather: '#f6f0c8', idol: '#ff8a38' };
        p.taken = true; player.power = p.type; player.powerTime = durations[p.type] || 10; player.airJumps = p.type === 'feather' ? 1 : 0;
        burst(p.x - camera, p.y, colors[p.type] || '#ffc52c', 14); tone(620, .1, 'square', .04); setTimeout(() => tone(820, .12, 'square', .03), 80);
      }
    }

    if (!player.grounded && player.power !== 'water' && player.y + player.h >= WATER_Y) {
      endGame('water'); updateParticles(dt); updateHud(); return;
    }
    camera = Math.max(0, player.x - 175);
    while (generatedTo < camera + W * 1.6) generateChunk();
    platforms = platforms.filter(p => p.x + p.w > camera - 250);
    pickups = pickups.filter(p => !p.taken && p.x > camera - 100);
    updateParticles(dt); updateHud();
  }

  function updateHud() {
    const d = Math.floor((player.x - 130) / 10);
    UI.distance.textContent = pad(d) + 'm';
    UI.score.textContent = String(stats.score).padStart(6, '0'); UI.comboText.textContent = stats.combo ? `×${stats.combo}` : '—'; UI.seedText.textContent = runSeed;
    if (player.power) {
      const names = { boots: 'HIGH JUMP', water: 'WATER WALK', shield: 'TOTEM GUARD', feather: 'AIR STEP', idol: 'GOLD ×2' };
      UI.power.textContent = names[player.power] + ' ' + Math.ceil(player.powerTime) + 's'; UI.powerSlot.style.opacity = '1';
    } else { UI.power.textContent = '—'; UI.powerSlot.style.opacity = '.55'; }
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) particles.push({ x, y, vx: (Math.random() - .5) * 150, vy: -30 - Math.random() * 130, life: .45 + Math.random() * .35, color, size: 3 + Math.random() * 5 });
  }
  function updateParticles(dt) {
    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; p.life -= dt; });
    particles = particles.filter(p => p.life > 0);
    ripples.forEach(r => r.life -= dt * 1.5); ripples = ripples.filter(r => r.life > 0);
    shake *= Math.pow(.05, dt);
  }

  function draw() {
    ctx.save();
    if (shake > .2) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
    drawBackground(); drawWater(); drawWorld(); drawPickups();
    particles.forEach(p => { ctx.globalAlpha = Math.max(0, p.life * 2); ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); });
    ctx.globalAlpha = 1;
    if (state !== 'menu') drawHero(Math.round(player.x - camera), Math.round(player.y));
    ctx.restore();
  }

  function drawBackground() {
    if (bg.complete && bg.naturalWidth) {
      const scale = Math.max(W / bg.width, H / bg.height), sw = W / scale, sh = H / scale;
      // Smooth ping-pong drift replaces the old modulo crop, which visibly
      // snapped back to its first frame around the 1000 m mark.
      const travelRange = Math.max(1, bg.width - sw);
      const travel = (.5 + Math.sin(camera / 7200 - Math.PI / 2) * .5) * travelRange;
      ctx.drawImage(bg, travel, (bg.height - sh) * .35, sw, sh, 0, 0, W, H);
      ctx.fillStyle = 'rgba(4,21,27,.16)'; ctx.fillRect(0, 0, W, H);
    } else { ctx.fillStyle = '#143744'; ctx.fillRect(0, 0, W, H); }
    // Low-contrast temple fragments share the blue-green haze of the painted
    // background. Their stepped roofs and hanging vines echo its architecture
    // without reading as black posts sliding in front of the scene.
    const parallaxX = camera * .09;
    const tileW = 230, firstTile = Math.floor(parallaxX / tileW) - 1;
    ctx.save(); ctx.globalAlpha = .66;
    for (let i = firstTile; i < firstTile + 7; i++) {
      const noise = Math.abs(Math.sin(i * 91.733) * 43758.5453) % 1;
      const x = Math.round(i * tileW - parallaxX), baseY = 421 + Math.floor(noise * 13);
      const towerTop = 278 + Math.floor(noise * 49);

      ctx.fillStyle = '#12383a';
      ctx.fillRect(x - 48, baseY - 48, 82, 48);
      ctx.fillRect(x - 18, towerTop + 24, 48, baseY - towerTop - 24);
      ctx.fillRect(x - 28, towerTop + 18, 68, 8);
      ctx.fillRect(x - 22, towerTop + 10, 56, 8);
      ctx.fillRect(x - 14, towerTop + 3, 40, 7);
      ctx.fillRect(x - 7, towerTop - 4, 26, 7);

      ctx.fillStyle = '#1b4845';
      ctx.fillRect(x - 43, baseY - 43, 28, 7);
      ctx.fillRect(x + 5, towerTop + 33, 13, 21);
      ctx.fillRect(x - 11, towerTop + 65, 9, 28);
      ctx.fillRect(x - 38, baseY - 24, 17, 5);

      ctx.fillStyle = '#315747';
      for (let m = 0; m < 3; m++) ctx.fillRect(x - 26 + m * 20, towerTop + 13 + (m % 2) * 7, 13, 3);
      ctx.fillRect(x - 46, baseY - 52, 26, 5);

      ctx.fillStyle = '#173b35';
      ctx.fillRect(x + 32, towerTop + 25, 3, 72 + Math.floor(noise * 24));
      ctx.fillRect(x + 35, towerTop + 68, 9, 3);
      if (noise > .5) {
        ctx.fillRect(x - 54, towerTop + 50, 4, baseY - towerTop - 50);
        ctx.fillRect(x - 67, towerTop + 47, 30, 5);
        ctx.fillRect(x - 62, towerTop + 41, 20, 5);
      }
    }
    ctx.restore();
  }

  function drawWater() {
    ctx.fillStyle = 'rgba(7,61,70,.72)'; ctx.fillRect(0, WATER_Y, W, H - WATER_Y);
    for (let y = WATER_Y + 4; y < H; y += 11) {
      ctx.fillStyle = y % 22 ? 'rgba(61,201,180,.22)' : 'rgba(7,24,36,.34)';
      for (let x = -30; x < W; x += 85) {
        const off = ((camera * .35 + elapsed * 22 + y * 2) % 75); ctx.fillRect(Math.round(x + off), y, 36 + (y % 3) * 8, 2);
      }
    }
    ripples.forEach(r => { ctx.globalAlpha = r.life; ctx.strokeStyle = '#7df4d7'; ctx.lineWidth = 2; ctx.strokeRect(r.x - (1-r.life)*30, r.y + 2, (1-r.life)*60, 4); }); ctx.globalAlpha = 1;
  }

  function drawWorld() {
    for (const p of platforms) {
      const x = Math.round(p.x - camera); if (x > W + 50 || x + p.w < -50) continue;
      if (p.type === 'land') drawLand(x, p.y, p.w); else drawCroc(x, platformSurfaceY(p), p);
      if (p.type === 'land') for (const h of p.hazards || []) drawHazard(h.x - camera, h.y, h);
      drawLandingTarget(p, x, platformSurfaceY(p));
    }
  }

  function drawLandingTarget(p, x, y) {
    if (p.landed || x > W || x + p.w < 0) return;
    const ideal = p.type === 'croc' ? p.w * .46 : Math.min(82, p.w * .24);
    const tolerance = p.type === 'croc' ? p.w * .14 : 25;
    const center = Math.round(x + ideal), top = Math.round(y - 5);
    const distance = Math.abs((p.x + ideal) - player.x);
    ctx.save(); ctx.globalAlpha = Math.max(.28, Math.min(.9, 1 - distance / 700));
    ctx.fillStyle = p.type === 'croc' ? '#8ff4d9' : '#ffe06e';
    ctx.fillRect(Math.round(center - tolerance), top, 8, 3); ctx.fillRect(Math.round(center + tolerance - 8), top, 8, 3);
    ctx.fillRect(center - 2, top - 4, 4, 7);
    ctx.restore();
  }

  function drawHazard(x, y, h) {
    x = Math.round(x); y = Math.round(y);
    if (x > W + 30 || x + h.w < -30) return;
    if (h.type === 'spikes') {
      ctx.fillStyle = '#3a2c24'; ctx.fillRect(x, y + h.h - 6, h.w, 6);
      ctx.fillStyle = '#d9b266';
      for (let sx = 2; sx < h.w - 3; sx += 9) {
        ctx.beginPath(); ctx.moveTo(x + sx, y + h.h - 5); ctx.lineTo(x + sx + 4, y); ctx.lineTo(x + sx + 8, y + h.h - 5); ctx.closePath(); ctx.fill();
      }
    } else if (h.type === 'rock') {
      ctx.fillStyle = '#2a2420'; ctx.fillRect(x + 3, y + 3, h.w - 5, h.h - 3);
      ctx.fillStyle = '#64543d'; ctx.fillRect(x, y + 8, h.w - 3, h.h - 8); ctx.fillRect(x + 6, y + 2, h.w - 12, 8);
      ctx.fillStyle = '#a58a59'; ctx.fillRect(x + 7, y + 5, Math.max(5, h.w * .35), 4);
    } else {
      ctx.fillStyle = '#342319'; ctx.fillRect(x + 5, y + 3, h.w - 10, h.h - 3);
      ctx.fillStyle = '#7c4c24'; ctx.fillRect(x + 8, y, 8, h.h); ctx.fillRect(x, y + h.h - 8, h.w, 8);
      ctx.fillStyle = '#b87832'; ctx.fillRect(x + 10, y + 3, 3, h.h - 9);
    }
  }

  function drawLand(x, y, w) {
    // Mossy temple masonry borrows the background's muted teal shadows,
    // olive growth and warm sunset-lit stone instead of forming a flat slab.
    ctx.fillStyle = '#0b2023'; ctx.fillRect(x, y, w, H - y);
    ctx.fillStyle = '#153335'; ctx.fillRect(x, y + 14, w, Math.min(76, H - y - 14));
    ctx.fillStyle = '#10292c'; ctx.fillRect(x, y + 90, w, Math.max(0, H - y - 90));

    // Recessed stone courses fade into the river haze lower down.
    ctx.save(); ctx.globalAlpha = .72;
    for (let row = 0; y + 23 + row * 25 < H; row++) {
      const by = y + 23 + row * 25, offset = row % 2 ? -24 : 0;
      for (let bx = offset; bx < w; bx += 52) {
        const bw = Math.min(46, w - bx - 2); if (bw <= 5) continue;
        ctx.fillStyle = row < 3 ? '#25443d' : '#1a3635';
        ctx.fillRect(Math.round(x + bx + 3), by, Math.round(bw), 3);
        ctx.fillStyle = row < 2 ? '#173734' : '#122b2d';
        ctx.fillRect(Math.round(x + bx + 3), by + 3, Math.round(bw), 15);
      }
    }
    ctx.restore();

    // Broken capstones and moss create the same warm/cool contrast as the ruins.
    ctx.fillStyle = '#334b38'; ctx.fillRect(x, y + 8, w, 9);
    ctx.fillStyle = '#75633b'; ctx.fillRect(x, y, w, 11);
    for (let i = 0; i < w; i += 38) {
      const stoneW = Math.min(34 + (i % 3) * 2, w - i);
      ctx.fillStyle = i % 76 ? '#7d7045' : '#6a6542'; ctx.fillRect(x + i, y + 2, stoneW, 8);
      ctx.fillStyle = '#b78a45'; ctx.fillRect(x + i + 2, y + 2, Math.max(4, stoneW - 7), 3);
      ctx.fillStyle = '#293f32'; ctx.fillRect(x + i + stoneW, y + 2, Math.min(4, w - i - stoneW), 9);
    }

    ctx.fillStyle = '#416b3f';
    for (let i = 5; i < w; i += 27) {
      const tuft = 12 + (i % 4) * 3;
      ctx.fillRect(x + i, y - 4 - (i % 3), Math.min(tuft, w - i), 7);
      if (i % 54 < 20) ctx.fillRect(x + i + 5, y + 8, 4, 19 + (i % 17));
    }
    ctx.fillStyle = '#72904d';
    for (let i = 13; i < w; i += 63) ctx.fillRect(x + i, y - 5, Math.min(13, w - i), 3);
  }

  function drawCroc(x, y, p) {
    const w = p.w;
    const open = Math.max(0, Math.min(10, Math.round(p.jaw * 10)));
    const px = (color, rx, ry, rw, rh) => { ctx.fillStyle = color; ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(rw), Math.round(rh)); };
    const poly = (color, points) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(Math.round(points[0][0]), Math.round(points[0][1]));
      for (let i = 1; i < points.length; i++) ctx.lineTo(Math.round(points[i][0]), Math.round(points[i][1]));
      ctx.closePath(); ctx.fill();
    };
    ctx.save(); ctx.translate(Math.round(x), Math.round(y));

    // Broken turquoise wake separates the low animal from the dark river.
    ctx.globalAlpha = .72;
    px('#2f9c91', -9, 24, 31, 3); px('#64d8c3', 2, 21, 17, 2);
    px('#2f9c91', w - 19, 24 + open * .25, 35, 3); px('#64d8c3', w - 4, 21 + open * .25, 15, 2);
    ctx.globalAlpha = 1;

    // Long muscular tail tapering into the torso—not a short lizard tail.
    poly('#0d251e', [[0,17],[8,12],[29,7],[48,6],[48,27],[25,27],[8,23]]);
    poly('#1d4930', [[3,16],[27,9],[52,8],[53,23],[27,23],[10,20]]);
    poly('#3f7540', [[17,13],[39,7],[57,8],[56,15],[32,15]]);

    // Low, broad armored body. Real crocodilians carry a flatter torso than
    // the previous tall fantasy-lizard sprite.
    const skullX = w - 70;
    px('#0d251e', 38, 5, skullX - 31, 24);
    px('#245533', 40, 2, skullX - 28, 22);
    px('#3d7540', 47, 0, skullX - 34, 14);
    px('#6d9d4e', 53, 1, skullX - 44, 5);

    // Two irregular rows of osteoderms inspired by a crocodile's actual back.
    for (let i = 46; i < skullX - 5; i += 13) {
      const tall = i % 3 === 0 ? 8 : 6;
      poly('#173c29', [[i,-1],[i+4,-tall],[i+9,-1]]);
      px('#89984a', i + 3, -tall + 1, 4, 2);
      if (i + 7 < skullX - 5) px('#295d35', i + 7, 7, 6, 5);
    }

    // Splayed legs and clawed feet visible at the waterline.
    const paddle = Math.sin(elapsed * 7 + p.phase) > 0 ? 2 : -2;
    px('#173b29', 48 + paddle, 20, 18, 7); px('#285d35', 43 + paddle, 24, 17, 5);
    px('#173b29', skullX - 20 - paddle, 20, 18, 7); px('#285d35', skullX - 12 - paddle, 24, 17, 5);
    for (let i = 0; i < 3; i++) { px('#b5a66a', 43 + paddle + i * 5, 27, 3, 2); px('#b5a66a', skullX - 4 - paddle + i * 5, 27, 3, 2); }

    // Broad flat skull, raised orbital ridge, and an intentionally long,
    // narrowing upper jaw occupying almost half the animal's head section.
    px('#173c29', skullX - 5, 4, 36, 21);
    px('#356d3c', skullX, 0, 34, 19);
    px('#5e984a', skullX + 8, -2, 22, 10);
    poly('#4e8644', [[skullX+23,3],[w-5,5],[w,9],[w,14],[skullX+20,14]]);
    poly('#72a655', [[skullX+25,3],[w-8,6],[w-2,9],[skullX+27,9]]);
    px('#315f36', w - 18, 8, 18, 7);

    // Mouth interior becomes visible while the runner is on the back.
    if (open > 1) {
      poly('#2a1716', [[skullX+22,14],[w,14],[w-3,18+open],[skullX+18,18+open]]);
      poly('#8c3d32', [[skullX+31,17+open],[w-5,17+open],[w-13,20+open],[skullX+28,20+open]]);
    }

    // Long lower jaw rotates down, then closes as the runner crosses the head.
    poly('#173c29', [[skullX+18,15+open],[w,15+open],[w-3,21+open],[skullX+15,22+open]]);
    poly('#3c713d', [[skullX+24,17+open],[w-3,17+open],[w-7,21+open],[skullX+20,21+open]]);
    px('#9aa85b', skullX + 28, 20 + open, w - skullX - 36, 2);

    // Interlocking conical teeth extend along the full jaw, not just the tip.
    for (let tx = skullX + 25; tx < w - 3; tx += 8) {
      px('#fff0b2', tx, 12, 3, 4 + (tx % 3));
      if (open > 2) px('#ead69b', tx + 4, 15 + open, 3, 4);
    }

    // High-set eye and bony brow are key crocodilian identifiers.
    px('#163024', skullX + 5, -4, 13, 9);
    px('#6e984a', skullX + 7, -6, 10, 7);
    px('#e2ba3f', skullX + 10, -4, 6, 6);
    px('#160f0d', skullX + 13, -4, 2, 5);
    px('#f6e89e', skullX + 10, -4, 2, 2);
    if (p.rider > .25) px('#ed7131', skullX + 8, -7, 7, 2);

    // Paired nostrils sit at the end of the long snout.
    px('#14281f', w - 12, 7, 4, 3); px('#14281f', w - 5, 9, 3, 3);
    ctx.restore();
  }

  function drawPickups() {
    for (const p of pickups) {
      const x = Math.round(p.x - camera), y = Math.round(p.y + Math.sin(elapsed * 4 + p.phase) * 7); if (x < -40 || x > W+40) continue;
      const glow = { water: 'rgba(63,224,211,.2)', boots: 'rgba(255,188,38,.18)', shield: 'rgba(180,151,255,.2)', feather: 'rgba(255,246,211,.19)', idol: 'rgba(255,107,38,.2)' };
      ctx.fillStyle = glow[p.type] || glow.boots; ctx.fillRect(x-20, y-20, 40, 40);
      if (p.type === 'water') {
        ctx.fillStyle='#8bfff0'; ctx.fillRect(x-5,y-14,10,5); ctx.fillRect(x-10,y-9,20,14); ctx.fillStyle='#24a99e';ctx.fillRect(x-5,y-4,10,8);ctx.fillStyle='#d8fff3';ctx.fillRect(x-5,y-7,4,4);
      } else if (p.type === 'boots') {
        ctx.fillStyle='#ffc12c';ctx.fillRect(x-10,y-13,12,19);ctx.fillRect(x-8,y+3,21,8);ctx.fillStyle='#7d3a1d';ctx.fillRect(x-6,y-10,8,13);ctx.fillRect(x+3,y+5,10,4);
      } else if (p.type === 'shield') {
        ctx.fillStyle='#4a3475'; ctx.fillRect(x-11,y-13,22,18); ctx.fillRect(x-7,y+5,14,7);
        ctx.fillStyle='#c4acff'; ctx.fillRect(x-7,y-9,14,12); ctx.fillRect(x-3,y+3,6,6); ctx.fillStyle='#fff0a8'; ctx.fillRect(x-2,y-6,4,11); ctx.fillRect(x-6,y-2,12,4);
      } else if (p.type === 'feather') {
        ctx.fillStyle='#6f675b'; ctx.fillRect(x-10,y+8,22,3);
        ctx.fillStyle='#fff7d9'; ctx.fillRect(x-9,y-10,8,17); ctx.fillRect(x-1,y-13,8,18); ctx.fillRect(x+7,y-9,6,13);
        ctx.fillStyle='#d8c99d'; ctx.fillRect(x-5,y-5,14,3); ctx.fillRect(x-2,y+1,10,3);
      } else {
        ctx.fillStyle='#7c2e1f'; ctx.fillRect(x-10,y-13,20,24); ctx.fillStyle='#f28a2b'; ctx.fillRect(x-7,y-10,14,18);
        ctx.fillStyle='#ffe16a'; ctx.fillRect(x-5,y-7,4,5); ctx.fillRect(x+2,y-7,4,5); ctx.fillRect(x-2,y+2,5,7); ctx.fillStyle='#4b211a'; ctx.fillRect(x-4,y+7,9,3);
      }
      ctx.fillStyle='#fff2ac';ctx.fillRect(x-2,y-23,4,5);ctx.fillRect(x-2,y+18,4,5);ctx.fillRect(x-24,y-2,5,4);ctx.fillRect(x+19,y-2,5,4);
    }
  }

  function drawHero(x, y) {
    const airborne = !player.grounded;
    const frame = Math.floor(player.runFrame) % 8;
    const stride = [1, .72, .22, -.62, -1, -.62, .22, .72][frame];
    const bob = airborne ? 0 : [0, 1, 2, 1, 0, 1, 2, 1][frame];
    const squash = player.landSquash > 0 ? 2 : 0;
    const px = (color, rx, ry, rw, rh) => { ctx.fillStyle = color; ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(rw), Math.round(rh)); };
    const poly = (color, points) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(Math.round(points[0][0]), Math.round(points[0][1]));
      for (let i = 1; i < points.length; i++) ctx.lineTo(Math.round(points[i][0]), Math.round(points[i][1]));
      ctx.closePath(); ctx.fill();
    };
    const trace = (a, b, color, size) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      ctx.fillStyle = color;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, tx = Math.round(a[0] + dx * t - size / 2), ty = Math.round(a[1] + dy * t - size / 2);
        ctx.fillRect(tx, ty, size, size);
      }
    };
    const limb = (a, b, color, size = 6, outline = '#281b17') => {
      trace(a, b, outline, size + 3); trace(a, b, color, size);
    };

    ctx.save();
    ctx.translate(Math.round(x - 2), Math.round(y + bob + squash));
    if (squash) ctx.scale(1.08, .94);

    if (!airborne) {
      ctx.globalAlpha = .32; px('#061217', 0, 53 - bob, 43, 5); ctx.globalAlpha = 1;
    }
    if (player.power === 'water') {
      ctx.globalAlpha = .24 + .1 * Math.sin(elapsed * 10); px('#48ead3', -5, -6, 49, 65); ctx.globalAlpha = 1;
    } else if (player.power === 'shield') {
      ctx.globalAlpha = .2 + .08 * Math.sin(elapsed * 12); px('#ad93ff', -5, -5, 49, 4); px('#ad93ff', -5, 56, 49, 4); px('#ad93ff', -5, -1, 4, 57); px('#ad93ff', 40, -1, 4, 57); ctx.globalAlpha = 1;
    } else if (player.power === 'feather' && player.airJumps > 0) {
      ctx.globalAlpha = .8; px('#fff4cf', -8, 24, 8, 4); px('#fff4cf', 41, 24, 8, 4); px('#d8ca9e', -5, 28, 7, 3); px('#d8ca9e', 39, 28, 7, 3); ctx.globalAlpha = 1;
    } else if (player.power === 'idol') {
      ctx.globalAlpha = .2 + .08 * Math.sin(elapsed * 14); px('#ff9b31', -4, -4, 47, 62); ctx.globalAlpha = 1;
    }

    // Eight authored joint poses: hips, knees, ankles, shoulders, elbows and
    // hands all travel through space instead of swapping static rectangles.
    let farHip = [15, 38], nearHip = [23, 38];
    let farKnee, farAnkle, farFoot, nearKnee, nearAnkle, nearFoot;
    let farShoulder = [12, 22], farElbow, farHand, nearShoulder = [28, 22], nearElbow, nearHand;
    if (airborne) {
      farKnee = [10, 43]; farAnkle = [7, 48]; farFoot = [3, 50];
      nearKnee = [29, 43]; nearAnkle = [34, 48]; nearFoot = [40, 49];
      farElbow = [8, 24]; farHand = [4, 29]; nearElbow = [33, 20]; nearHand = [38, 16];
    } else {
      const a = Math.abs(stride);
      farKnee = [15 - stride * 7, 45 - a]; farAnkle = [15 - stride * 13, 52 - a * 3];
      farFoot = [farAnkle[0] + (stride < 0 ? 5 : -5), 55 - a * 2];
      nearKnee = [23 + stride * 7, 45 - a]; nearAnkle = [23 + stride * 13, 52 - a * 3];
      nearFoot = [nearAnkle[0] + (stride > 0 ? 6 : -5), 55 - a * 2];
      farElbow = [12 + stride * 6, 29 - a]; farHand = [12 + stride * 12, 34 - a * 2];
      nearElbow = [28 - stride * 6, 29 - a]; nearHand = [28 - stride * 12, 34 - a * 2];
    }

    // Far leg and boot.
    limb(farHip, farKnee, '#3f5633', 7); limb(farKnee, farAnkle, '#516b3a', 7);
    const farBoot = player.power === 'boots' ? '#d8a52d' : '#6b3d25';
    limb(farAnkle, farFoot, farBoot, 8); px(player.power === 'boots' ? '#ffe274' : '#3b251b', farFoot[0] - 4, farFoot[1] - 1, 11, 5);

    // Far arm has a genuine upper-arm / elbow / forearm chain.
    limb(farShoulder, farElbow, '#9f8a59', 7); limb(farElbow, farHand, '#b96943', 6);
    px('#df8c55', farHand[0] - 3, farHand[1] - 3, 7, 7);

    // Headband tails move independently from the body and replace the old hat.
    const ribbon = airborne ? 4 : [0,2,4,2,0,-1,2,4][frame];
    poly('#183d2c', [[13,9],[5,10+ribbon*.25],[-2,14+ribbon*.55],[6,15+ribbon*.55]]);
    poly('#3d7740', [[13,10],[7,15+ribbon*.3],[2,21+ribbon*.5],[10,17+ribbon*.35]]);
    px('#7ca34b', 6, 14 + ribbon * .3, 5, 2);

    // Layered cream expedition shirt with collar, rolled sleeves and satchel.
    poly('#281e19', [[9,19],[29,18],[34,38],[27,43],[10,42],[6,29]]);
    poly('#bca66b', [[11,19],[27,19],[31,37],[25,41],[11,39],[8,27]]);
    poly('#e0cd8b', [[14,19],[25,19],[27,31],[23,37],[12,36],[10,25]]);
    poly('#f1dca0', [[14,19],[19,24],[24,19],[27,21],[23,28],[19,25],[15,29],[10,22]]);
    px('#6a3c24', 7, 34, 9, 10); px('#a96835', 9, 35, 7, 6);
    // Cross-body strap and buckle.
    trace([11,20],[27,39],'#43271c',5); trace([12,20],[27,38],'#8b562d',3);
    px('#e0aa39', 20, 29, 5, 5); px('#5b361f', 21, 30, 3, 3);

    // Belt and separated trouser hips make the leg motion readable.
    px('#38251c', 9, 37, 23, 7); px('#9a612f', 11, 38, 19, 4); px('#d9a23b', 19, 37, 6, 6); px('#56331e', 21, 39, 2, 2);
    px('#58703a', 12, 42, 8, 6); px('#6e8743', 21, 42, 8, 6);

    // Copper hair silhouette, green headband and expressive side profile.
    const headBob = frame === 2 || frame === 6 ? -1 : 0;
    poly('#57251d', [[8,4+headBob],[12,-1+headBob],[28,-2+headBob],[35,4+headBob],[33,16+headBob],[28,21+headBob],[12,19+headBob],[7,12+headBob]]);
    poly('#b33b27', [[8,5+headBob],[5,1+headBob],[13,2+headBob],[11,-3+headBob],[18,0+headBob],[23,-5+headBob],[25,0+headBob],[33,-2+headBob],[30,2+headBob],[38,4+headBob],[32,8+headBob],[12,10+headBob]]);
    px('#e85b31', 14, 0 + headBob, 16, 5); px('#f07a3e', 19, 0 + headBob, 10, 2);
    // Face and ear.
    px('#9f5237', 12, 9 + headBob, 19, 12); px('#e69259', 16, 8 + headBob, 17, 13); px('#f1ad6d', 20, 9 + headBob, 13, 10);
    px('#be6945', 11, 12 + headBob, 6, 7); px('#ef9c61', 13, 13 + headBob, 3, 3);
    px('#4a211b', 30, 11 + headBob, 3, 5); px('#fff2c1', 29, 11 + headBob, 2, 3); px('#dd7d4d', 31, 17 + headBob, 4, 2);
    // Headband wraps clearly around the hairline.
    px('#173c2b', 9, 6 + headBob, 25, 6); px('#3f7941', 11, 6 + headBob, 23, 4); px('#82a94d', 17, 6 + headBob, 14, 2);
    px('#7b2c22', 10, 11 + headBob, 5, 9);

    // Near leg is drawn over the torso for strong depth separation.
    limb(nearHip, nearKnee, '#6d8442', 8); limb(nearKnee, nearAnkle, '#78934b', 8);
    const nearBoot = player.power === 'boots' ? '#f0bb38' : '#86502b';
    limb(nearAnkle, nearFoot, nearBoot, 9); px(player.power === 'boots' ? '#fff09a' : '#4a2c1d', nearFoot[0] - 4, nearFoot[1] - 1, 12, 5);
    px('#c47b35', nearAnkle[0] - 4, nearAnkle[1] - 3, 8, 3);

    // Near arm pumps across the body with independently moving elbow and hand.
    limb(nearShoulder, nearElbow, '#d5be7e', 8); limb(nearElbow, nearHand, '#df8751', 7);
    px('#f1a363', nearHand[0] - 3, nearHand[1] - 3, 8, 8);
    px('#6e3c25', nearHand[0] + 1, nearHand[1] + 1, 3, 3);

    // Small rope coil bounces against the rear hip.
    const ropeY = 34 + (frame % 2);
    px('#5a321f', 5, ropeY, 5, 11); px('#b87635', 3, ropeY + 3, 5, 3); px('#b87635', 5, ropeY + 8, 5, 3);
    ctx.restore();
  }

  function frame(t) {
    const dt = Math.min(.033, (t - last) / 1000 || 0); last = t; update(dt); draw(); requestAnimationFrame(frame);
  }

  UI.startBtn.addEventListener('click', () => startGame(randomSeed()));
  UI.retry.addEventListener('click', () => startGame(randomSeed()));
  UI.replaySeed.addEventListener('click', () => startGame(runSeed));
  UI.daily.addEventListener('click', () => { const seed = dailySeed(); UI.seedInput.value = seed; startGame(seed); });
  UI.useSeed.addEventListener('click', () => startGame(UI.seedInput.value));
  UI.seedInput.addEventListener('input', () => { UI.seedInput.value = cleanSeed(UI.seedInput.value); });
  UI.seedInput.addEventListener('keydown', e => { if (e.code === 'Enter') startGame(UI.seedInput.value); });
  UI.jump.addEventListener('pointerdown', requestJump);
  UI.stage.addEventListener('pointerdown', e => { if (!e.target.closest('button,input')) requestJump(e); });
  window.addEventListener('keydown', e => { if (['Space','ArrowUp','KeyW'].includes(e.code) && !e.repeat) requestJump(e); });
  window.addEventListener('keyup', e => { if (['Space','ArrowUp','KeyW'].includes(e.code)) releaseJump(e); });
  window.addEventListener('pointerup', releaseJump);
  window.addEventListener('pointercancel', releaseJump);
  window.addEventListener('blur', () => { jumpHeld = false; });
  UI.sound.addEventListener('click', e => {
    e.stopPropagation(); audioOn = !audioOn; UI.sound.classList.toggle('muted', !audioOn); UI.sound.textContent = audioOn ? '♪' : '×';
    if (audioOn) { tone(440); if (state === 'playing') startMusic(); } else { stopMusic(); stopDeathJingle(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { last = performance.now(); jumpHeld = false; stopMusic(); stopDeathJingle(); }
    else if (state === 'playing' && audioOn) startMusic();
  });
  resetGame(); requestAnimationFrame(frame);
})();
