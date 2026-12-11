(() => {
  'use strict';

  const STORAGE_KEY = 'elsa_seafood_boil_best_v1';
  const TAP_COUNT_TRIGGER = 5;
  const TAP_WINDOW_MS = 2000;
  const INK = '#072264';

  const landing = document.getElementById('landing');
  const stampWrap = landing.querySelector('.stamp-wrap');
  const transitionCanvas = document.getElementById('transition-canvas');
  const tCtx = transitionCanvas.getContext('2d');

  const gameView = document.getElementById('game-view');
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const scoreDisplay = document.getElementById('score-display');
  const bestDisplay = document.getElementById('best-display');
  const startPrompt = document.getElementById('start-prompt');
  const gameoverOverlay = document.getElementById('gameover-overlay');
  const goScore = document.getElementById('go-score');
  const goStats = document.getElementById('go-stats');
  const goBadge = document.getElementById('go-badge');
  const btnRetry = document.getElementById('btn-retry');
  const btnExit = document.getElementById('btn-exit');
  const btnGoBack = document.getElementById('btn-go-back');
  const btnMute = document.getElementById('btn-mute');

  const audio = new window.BoilAudio();
  const sprites = window.BoilSprites;

  // ── Shared Sizing ─────────────────────────────────────────────
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let worldScale = 1;

  function resize() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    worldScale = clamp(Math.min(vw / 420, vh / 700), 0.72, 1.12);

    [transitionCanvas, canvas].forEach(c => {
      c.width = Math.floor(vw * dpr);
      c.height = Math.floor(vh * dpr);
    });
    tCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpHex(hexA, hexB, t) {
    const k = clamp(t, 0, 1);
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, k));
    const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k));
    const bl = Math.round(lerp(a & 255, b & 255, k));
    return `rgb(${r},${g},${bl})`;
  }

  function loadBest() {
    try {
      return parseInt(localStorage.getItem(STORAGE_KEY) || '0', 10) || 0;
    } catch {
      return 0;
    }
  }

  function saveBest(val) {
    try {
      localStorage.setItem(STORAGE_KEY, String(val));
    } catch {
      // ignore storage errors
    }
  }

  // ── Secret 5-Tap Fast Trigger ─────────────────────────────────
  let tapTimes = [];
  let inGame = false;
  let transitioning = false;
  let stampTimer = null;

  function triggerStampBounce() {
    stampWrap.classList.add('stamped');
    clearTimeout(stampTimer);
    stampTimer = setTimeout(() => stampWrap.classList.remove('stamped'), 95);
  }

  landing.addEventListener('pointerdown', (e) => {
    if (inGame || transitioning) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const now = performance.now();
    tapTimes.push(now);
    tapTimes = tapTimes.filter(t => now - t <= TAP_WINDOW_MS);

    triggerStampBounce();

    if (tapTimes.length >= TAP_COUNT_TRIGGER) {
      tapTimes = [];
      audio.unlock();
      audio.playReveal();
      runHalftoneTransition(e.clientX, e.clientY, () => {
        enterGame();
      });
    }
  });

  function runHalftoneTransition(originX, originY, onCovered) {
    transitioning = true;
    const ox = Number.isFinite(originX) ? originX : vw / 2;
    const oy = Number.isFinite(originY) ? originY : vh / 2;
    const maxDist = Math.hypot(Math.max(ox, vw - ox), Math.max(oy, vh - oy));
    const spacing = 22;
    const cols = Math.ceil(vw / spacing) + 2;
    const rows = Math.ceil(vh / spacing) + 2;
    const start = performance.now();
    const coverMs = 430;
    const fadeMs = 260;
    let coveredCalled = false;

    function frame(now) {
      const elapsed = now - start;
      tCtx.clearRect(0, 0, vw, vh);

      if (elapsed < coverMs) {
        const p = elapsed / coverMs;
        const radius = (p * 1.38) * maxDist;
        tCtx.fillStyle = '#0e58ea';
        for (let gy = 0; gy < rows; gy++) {
          for (let gx = 0; gx < cols; gx++) {
            const x = gx * spacing + (gy % 2 ? spacing * 0.5 : 0);
            const y = gy * spacing;
            const d = Math.hypot(x - ox, y - oy);
            const local = clamp((radius - d) / (spacing * 5.2), 0, 1);
            if (local > 0.02) {
              const r = local * spacing * 0.78;
              tCtx.beginPath();
              tCtx.arc(x, y, r, 0, Math.PI * 2);
              tCtx.fill();
            }
          }
        }
        requestAnimationFrame(frame);
      } else {
        if (!coveredCalled) {
          coveredCalled = true;
          onCovered();
        }
        const f = clamp((elapsed - coverMs) / fadeMs, 0, 1);
        if (f < 1) {
          tCtx.fillStyle = `rgba(14, 88, 234, ${1 - f})`;
          tCtx.fillRect(0, 0, vw, vh);
          requestAnimationFrame(frame);
        } else {
          tCtx.clearRect(0, 0, vw, vh);
          transitioning = false;
        }
      }
    }
    requestAnimationFrame(frame);
  }

  // ── Game State ────────────────────────────────────────────────
  let bestScore = loadBest();
  let score = 0;
  let itemsStacked = 0;
  let combo = 0;
  let state = 'idle'; // 'idle' | 'playing' | 'dropping' | 'gameover'
  let gameOverTimer = 0;
  let rafId = 0;
  let lastTime = 0;
  let gameTime = 0;

  let stack = [];
  let bag = [];
  let active = null; // swinging or dropping piece
  let fallingPieces = [];
  let particles = [];
  let floaters = [];
  let clouds = [];
  let stars = [];
  let cameraY = 0;
  let targetCameraY = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let swayPhase = 0;
  let leanOffset = 0; // cumulative center offset (in logical px)
  let baseLineY = 0;

  // Build halftone pattern tile once for subtle poster grain in the blue sky
  const skyDotTile = document.createElement('canvas');
  skyDotTile.width = 16;
  skyDotTile.height = 16;
  (() => {
    const s = skyDotTile.getContext('2d');
    s.fillStyle = 'rgba(255, 255, 255, 0.075)';
    s.beginPath();
    s.arc(4, 4, 1.5, 0, Math.PI * 2);
    s.arc(12, 12, 1.5, 0, Math.PI * 2);
    s.fill();
  })();
  const skyDotPattern = ctx.createPattern(skyDotTile, 'repeat');

  function initSkyProps() {
    clouds = [];
    for (let i = 0; i < 12; i++) {
      clouds.push({
        x: Math.random() * 1.4 - 0.2, // normalized viewport width
        y: i * 155 + Math.random() * 70, // world height above base
        scale: 0.65 + Math.random() * 0.9,
        speed: 0.008 + Math.random() * 0.015,
        puffs: 3 + (i % 3),
      });
    }
    stars = [];
    for (let i = 0; i < 55; i++) {
      stars.push({
        x: Math.random(),
        y: 850 + Math.random() * 3400,
        r: 1.5 + Math.random() * 2.8,
        twinkle: Math.random() * Math.PI * 2,
      });
    }
  }

  function nextSprite() {
    if (bag.length === 0) {
      bag = sprites.items.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Make sure the very first piece is nice and wide/iconic (corn or crab or lobster)
      if (itemsStacked === 0) {
        const idx = bag.findIndex(s => s.id === 'corn');
        if (idx > 0) [bag[0], bag[idx]] = [bag[idx], bag[0]];
      }
    }
    return bag.shift();
  }

  function topItem() {
    return stack[stack.length - 1];
  }

  function getTowerSwayAmp() {
    // Gently grows with height and lean offset for exciting sky-high drama
    const heightFactor = clamp((stack.length - 3) * 0.55, 0, 11);
    const leanFactor = Math.min(Math.abs(leanOffset) * 0.075, 11);
    return heightFactor + leanFactor;
  }

  function getItemWorldX(item) {
    if (item.isBase) return item.x;
    const heightRatio = clamp(item.heightIndex / Math.max(stack.length - 1, 1), 0, 1);
    const sway = Math.sin(swayPhase) * getTowerSwayAmp() * heightRatio * heightRatio;
    return item.x + sway;
  }

  function spawnActive() {
    const sp = nextSprite();
    const top = topItem();
    const spawnWorldY = top.topY + 135;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const speed = clamp(1.38 + itemsStacked * 0.068, 1.38, 3.05);
    const range = clamp(118 + Math.min(itemsStacked * 2.5, 42), 118, 158);
    active = {
      sprite: sp,
      x: dir * -range * 0.72,
      y: spawnWorldY,
      vy: 0,
      phase: dir > 0 ? -Math.PI * 0.35 : Math.PI * 0.35,
      speed,
      range,
      dropping: false,
      rot: 0,
      flip: Math.random() < 0.35 && sp.id !== 'boil-pot' ? -1 : 1,
    };
  }

  function resetGame() {
    score = 0;
    itemsStacked = 0;
    combo = 0;
    state = 'idle';
    gameOverTimer = 0;
    bag = [];
    particles = [];
    fallingPieces = [];
    floaters = [];
    leanOffset = 0;
    swayPhase = 0;
    cameraY = 0;
    targetCameraY = 0;
    shakeTime = 0;
    shakeMag = 0;

    const baseSp = sprites.base;
    stack = [{
      sprite: baseSp,
      x: 0,
      centerY: baseSp.stackH * 0.5,
      topY: baseSp.stackH,
      heightIndex: 0,
      tilt: 0,
      squash: 0,
      squashVel: 0,
      flip: 1,
      isBase: true,
    }];

    initSkyProps();
    spawnActive();
    updateHud();
    startPrompt.classList.remove('hidden');
    gameoverOverlay.hidden = true;
    goBadge.hidden = true;
  }

  function updateHud() {
    scoreDisplay.textContent = String(score);
    bestDisplay.textContent = `BEST ${bestScore}`;
  }

  function popScore() {
    scoreDisplay.classList.remove('pop');
    void scoreDisplay.offsetWidth;
    scoreDisplay.classList.add('pop');
    setTimeout(() => scoreDisplay.classList.remove('pop'), 130);
  }

  function enterGame() {
    inGame = true;
    landing.style.visibility = 'hidden';
    gameView.hidden = false;
    resetGame();
    lastTime = performance.now();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function exitGame() {
    inGame = false;
    cancelAnimationFrame(rafId);
    gameView.hidden = true;
    gameoverOverlay.hidden = true;
    landing.style.visibility = 'visible';
    tapTimes = [];
  }

  // ── Particles & Floating Callouts ─────────────────────────────
  function spawnBurst(worldX, worldY, color, count = 14, isPerfect = false) {
    const palette = isPerfect
      ? ['#fff02b', '#ff4d2e', '#ffffff', '#39f0ff', '#ff3ea5']
      : [color, '#fff5b8', '#ff642e', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = (isPerfect ? 140 : 85) + Math.random() * (isPerfect ? 170 : 120);
      particles.push({
        x: worldX,
        y: worldY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + (isPerfect ? 90 : 75),
        r: (isPerfect ? 4.5 : 3.5) + Math.random() * 4.5,
        color: palette[i % palette.length],
        life: 0,
        maxLife: 0.48 + Math.random() * 0.28,
        ring: false,
      });
    }
    if (isPerfect) {
      particles.push({
        x: worldX,
        y: worldY,
        vx: 0,
        vy: 0,
        r: 18,
        color: '#ffe24a',
        life: 0,
        maxLife: 0.42,
        ring: true,
      });
    }
  }

  function spawnFloater(worldX, worldY, text, color = '#ffe24a', size = 28) {
    floaters.push({
      x: worldX,
      y: worldY,
      text,
      color,
      size,
      life: 0,
      maxLife: 0.85,
    });
  }

  // ── Drop & Landing Resolution ─────────────────────────────────
  function handleDropInput() {
    if (!inGame) return;
    audio.unlock();

    if (state === 'gameover') return;
    if (state === 'idle') {
      state = 'playing';
      startPrompt.classList.add('hidden');
    }
    if (active && !active.dropping) {
      active.dropping = true;
      active.vy = -80;
      state = 'dropping';
      audio.playDrop();
    }
  }

  function resolveLanding() {
    const top = topItem();
    const topX = getItemWorldX(top);
    const sp = active.sprite;
    const rawDx = active.x - topX;
    const dx = Math.abs(rawDx);

    const minSupport = Math.min(top.sprite.supportW, sp.supportW);
    const perfectTol = Math.max(10, minSupport * 0.14);
    const safeTol = top.sprite.supportW * 0.5 + sp.supportW * 0.14;
    const maxCatchTol = top.sprite.supportW * 0.5 + sp.supportW * 0.34;

    if (dx > maxCatchTol) {
      // Missed completely — dramatic tumble off edge!
      triggerMiss(rawDx);
      return;
    }

    let placedX = active.x;
    let tilt = 0;
    let sketchy = false;
    let points = 1;

    if (dx <= perfectTol) {
      // Magnetic snap to center + PERFECT bonus!
      placedX = top.x;
      combo += 1;
      points = 1 + Math.min(combo, 5);
      leanOffset *= 0.55;
      audio.playPerfect(combo);
      shakeTime = 0.11;
      shakeMag = 3.2;
      spawnBurst(topX, top.topY + 6, sp.accent, 22, true);
      spawnFloater(topX, top.topY + 34, combo > 1 ? `PERFECT X${combo}` : 'PERFECT!', '#ffe24a', 30);
    } else if (dx <= safeTol) {
      combo = 0;
      tilt = clamp(rawDx / 170, -0.1, 0.1);
      leanOffset = leanOffset * 0.82 + rawDx * 0.52;
      audio.playLand(false);
      shakeTime = 0.08;
      shakeMag = 2.0;
      spawnBurst(active.x, top.topY + 4, sp.accent, 11, false);
    } else {
      // Sketchy edge catch! Exciting tilt & sway
      combo = 0;
      sketchy = true;
      tilt = clamp(rawDx / 110, -0.22, 0.22);
      leanOffset = leanOffset * 0.88 + rawDx * 0.82;
      audio.playLand(true);
      shakeTime = 0.14;
      shakeMag = 4.2;
      spawnBurst(active.x, top.topY + 4, '#70d8ff', 10, false);
      spawnFloater(active.x, top.topY + 32, 'WHOA!', '#ffdf5e', 24);
    }

    // Store placed item relative to stack base center (with small wobble dampening)
    const logicalX = top.x + (placedX - topX) * (dx <= perfectTol ? 0 : 0.92);
    const landed = {
      sprite: sp,
      x: logicalX,
      centerY: top.topY + sp.stackH * 0.5,
      topY: top.topY + sp.stackH,
      heightIndex: stack.length,
      tilt,
      squash: sketchy ? 0.24 : 0.17,
      squashVel: 0,
      flip: active.flip,
      isBase: false,
    };
    stack.push(landed);
    // Squash top item slightly too for juicy weight transfer
    top.squash = Math.max(top.squash, 0.09);

    itemsStacked += 1;
    score += points;
    if (score > bestScore) {
      bestScore = score;
      saveBest(bestScore);
    }
    updateHud();
    popScore();

    // Scroll camera up once tower passes lower third of viewport
    const desiredScreenTowerTop = Math.max(150, vh * 0.44) / worldScale;
    targetCameraY = Math.max(0, landed.topY - desiredScreenTowerTop * 0.62);

    // Check if cumulative overhang finally topples the tip!
    if (Math.abs(leanOffset) > 128 && stack.length > 5) {
      triggerTowerTopple(Math.sign(leanOffset));
      return;
    }

    active = null;
    state = 'playing';
    spawnActive();
  }

  function triggerMiss(rawDx) {
    audio.playFail();
    shakeTime = 0.24;
    shakeMag = 6.5;
    fallingPieces.push({
      sprite: active.sprite,
      x: active.x,
      y: active.y,
      vx: (rawDx >= 0 ? 1 : -1) * (95 + Math.random() * 45),
      vy: 60,
      rot: 0,
      vrot: (rawDx >= 0 ? 1 : -1) * 4.4,
      flip: active.flip,
    });
    active = null;
    enterGameOver();
  }

  function triggerTowerTopple(dir) {
    audio.playFail();
    shakeTime = 0.3;
    shakeMag = 8;
    const dropCount = Math.min(4, Math.max(2, Math.floor(stack.length * 0.3)));
    for (let i = 0; i < dropCount; i++) {
      const piece = stack.pop();
      fallingPieces.push({
        sprite: piece.sprite,
        x: getItemWorldX(piece),
        y: piece.centerY,
        vx: dir * (70 + i * 35),
        vy: 90 + i * 45,
        rot: piece.tilt,
        vrot: dir * (2.6 + i * 0.8),
        flip: piece.flip,
      });
    }
    active = null;
    enterGameOver();
  }

  function enterGameOver() {
    state = 'gameover';
    gameOverTimer = 0.68;
    const isNewBest = score > 0 && score === bestScore;
    goScore.textContent = String(score);
    goStats.textContent = `BEST ${bestScore}  ·  ${itemsStacked} STACKED`;
    goBadge.hidden = !isNewBest;
  }

  // ── Input Bindings ────────────────────────────────────────────
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    handleDropInput();
  });

  window.addEventListener('keydown', (e) => {
    if (!inGame) return;
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowDown') {
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      if (state === 'gameover' && !gameoverOverlay.hidden) {
        resetGame();
      } else {
        handleDropInput();
      }
    } else if (e.code === 'Escape') {
      exitGame();
    }
  });

  btnRetry.addEventListener('click', () => {
    audio.unlock();
    resetGame();
  });

  btnExit.addEventListener('click', exitGame);
  btnGoBack.addEventListener('click', exitGame);

  btnMute.addEventListener('click', () => {
    const muted = audio.toggleMute();
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  });

  // ── Main Loop ─────────────────────────────────────────────────
  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    gameTime += dt;

    update(dt);
    draw();

    if (inGame) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function update(dt) {
    // Camera smooth follow
    cameraY = lerp(cameraY, targetCameraY, 1 - Math.exp(-dt * 6.5));

    // Gentle tower sway oscillator
    const swayFreq = 1.65 + Math.min(stack.length * 0.055, 1.15);
    swayPhase += dt * swayFreq;

    // Spring-back squash & stretch on stacked items
    for (let i = 0; i < stack.length; i++) {
      const it = stack[i];
      if (Math.abs(it.squash) > 0.001 || Math.abs(it.squashVel) > 0.001) {
        const k = 190;
        const damp = 14;
        it.squashVel += (-k * it.squash - damp * it.squashVel) * dt;
        it.squash += it.squashVel * dt;
      } else {
        it.squash = 0;
        it.squashVel = 0;
      }
    }

    // Active swinging / dropping seafood boil item
    if (active) {
      if (!active.dropping) {
        active.phase += dt * active.speed;
        active.x = Math.sin(active.phase) * active.range;
        active.rot = Math.cos(active.phase) * 0.09;
        active.y = topItem().topY + 135 + Math.sin(active.phase * 2) * 5;
      } else {
        active.vy -= 1950 * dt;
        active.y += active.vy * dt;
        active.rot = lerp(active.rot, 0, clamp(dt * 12, 0, 1));
        const targetCenterY = topItem().topY + active.sprite.stackH * 0.5;
        if (active.y <= targetCenterY) {
          active.y = targetCenterY;
          resolveLanding();
        }
      }
    }

    // Falling missed pieces
    for (let i = fallingPieces.length - 1; i >= 0; i--) {
      const p = fallingPieces[i];
      p.vy -= 1400 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.y < cameraY - 260) {
        fallingPieces.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      if (p.ring) {
        p.r += 240 * dt;
      } else {
        p.vy -= 520 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }

    // Floaters
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life += dt;
      f.y += 58 * dt;
      if (f.life >= f.maxLife) floaters.splice(i, 1);
    }

    // Clouds drift
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.x += c.speed * dt;
      if (c.x > 1.25) c.x = -0.25;
      if (c.y < cameraY - 220) {
        c.y = cameraY + vh / worldScale + 140 + Math.random() * 140;
      }
    }

    // Shake decay
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
    }

    // Delayed game-over card reveal
    if (state === 'gameover' && gameOverTimer > 0) {
      gameOverTimer -= dt;
      if (gameOverTimer <= 0) {
        gameoverOverlay.hidden = false;
      }
    }
  }

  // ── Rendering ─────────────────────────────────────────────────
  function drawSky() {
    const alt = clamp(cameraY / 1600, 0, 1);
    const topCol = lerpHex('#0842c7', '#041a66', alt);
    const midCol = lerpHex('#176df2', '#0b38a8', alt);
    const botCol = lerpHex('#4ba4ff', '#1b5ee0', alt);

    const g = ctx.createLinearGradient(0, 0, 0, vh);
    g.addColorStop(0, topCol);
    g.addColorStop(0.55, midCol);
    g.addColorStop(1, botCol);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);

    // Subtle halftone screen texture across the entire sky
    if (skyDotPattern) {
      ctx.fillStyle = skyDotPattern;
      ctx.fillRect(0, 0, vw, vh);
    }

    // Distant diagonal sun rays near low altitude
    if (alt < 0.75) {
      ctx.save();
      ctx.globalAlpha = 0.08 * (1 - alt);
      ctx.fillStyle = '#bff2ff';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        const bx = vw * (0.1 + i * 0.28);
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + 70, 0);
        ctx.lineTo(bx - 160, vh);
        ctx.lineTo(bx - 240, vh);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Stratosphere halftone stars when climbing high
    const starAlpha = clamp((cameraY - 420) / 700, 0, 1);
    if (starAlpha > 0.01) {
      ctx.save();
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const sy = baseLineY - (s.y - cameraY * 0.45) * worldScale;
        if (sy < -20 || sy > vh + 20) continue;
        const tw = 0.55 + 0.45 * Math.sin(gameTime * 2.5 + s.twinkle);
        ctx.fillStyle = `rgba(255, 250, 212, ${starAlpha * tw})`;
        ctx.beginPath();
        ctx.arc(s.x * vw, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Halftone fluffy clouds (parallax)
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      const cy = baseLineY - (c.y - cameraY * 0.42) * worldScale;
      if (cy < -120 || cy > vh + 120) continue;
      const cx = c.x * vw;
      drawHalftoneCloud(cx, cy, c.scale * worldScale, c.puffs);
    }

    // Bold scalloped ocean horizon floor at start altitude
    const floorY = baseLineY + cameraY * worldScale;
    if (floorY < vh + 120) {
      ctx.fillStyle = '#062b85';
      ctx.fillRect(0, floorY - 8 * worldScale, vw, vh - floorY + 140);
      // Bold halftone cyan crest band
      ctx.fillStyle = '#24a8ff';
      ctx.beginPath();
      ctx.moveTo(-20, floorY + 4);
      for (let x = -20; x <= vw + 40; x += 28) {
        const wy = Math.sin(gameTime * 2.2 + x * 0.03) * 2.5;
        ctx.arc(x + 14, floorY - 11 * worldScale + wy, 15, Math.PI, 0, false);
      }
      ctx.lineTo(vw + 40, floorY + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#062b85';
      ctx.fillRect(0, floorY - 1 * worldScale, vw, vh - floorY + 140);
      ctx.fillStyle = 'rgba(195, 240, 255, 0.92)';
      for (let x = 0; x < vw + 30; x += 28) {
        const wy = Math.sin(gameTime * 2.2 + x * 0.03) * 2.5;
        ctx.beginPath();
        ctx.arc(x + 14, floorY - 14 * worldScale + wy, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawHalftoneCloud(cx, cy, s, puffs) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    // Soft blue poster offset shadow
    ctx.fillStyle = 'rgba(7, 34, 100, 0.24)';
    ctx.beginPath();
    ctx.roundRect(-48, -4, 104, 30, 15);
    ctx.fill();

    // Crisp bright cloud silhouette
    ctx.fillStyle = 'rgba(235, 248, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(-28, 8, 17, 0, Math.PI * 2);
    ctx.arc(0, -4, 24, 0, Math.PI * 2);
    if (puffs >= 4) ctx.arc(24, 2, 19, 0, Math.PI * 2);
    ctx.arc(38, 10, 14, 0, Math.PI * 2);
    ctx.roundRect(-38, 6, 86, 18, 9);
    ctx.fill();

    // Cute cyan halftone underside dots
    ctx.fillStyle = 'rgba(56, 156, 255, 0.48)';
    for (let x = -30; x <= 34; x += 10) {
      ctx.beginPath();
      ctx.arc(x, 16, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function worldToScreenX(wx) {
    return vw * 0.5 + wx * worldScale;
  }

  function worldToScreenY(wy) {
    return baseLineY - (wy - cameraY) * worldScale;
  }

  function drawSpriteItem(sprite, wx, wy, opts = {}) {
    const { rot = 0, squash = 0, flip = 1 } = opts;
    const sx = worldToScreenX(wx);
    const sy = worldToScreenY(wy);
    const scaleX = (1 + squash * 0.85) * flip;
    const scaleY = 1 - squash * 0.65;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.scale(scaleX * worldScale, scaleY * worldScale);
    ctx.drawImage(sprite.canvas, -sprite.w * 0.5, -sprite.h * 0.5, sprite.w, sprite.h);
    ctx.restore();
  }

  function drawCraneAndActive() {
    if (!active) return;
    const sx = worldToScreenX(active.x);
    const sy = worldToScreenY(active.y);

    // Subtle vertical target guide line directly under swinging piece
    if (!active.dropping) {
      const topYScreen = worldToScreenY(topItem().topY);
      ctx.save();
      ctx.setLineDash([5, 7]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy + active.sprite.h * 0.35 * worldScale);
      ctx.lineTo(sx, topYScreen);
      ctx.stroke();
      ctx.restore();

      // Dotted fishing line from top of screen to seafood boil item
      ctx.save();
      ctx.strokeStyle = state === 'idle' ? 'rgba(255, 248, 220, 0.35)' : '#fff8dc';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      const lineStartY = state === 'idle' ? Math.max(0, vh * 0.40) : 0;
      ctx.moveTo(sx, lineStartY);
      ctx.lineTo(sx, sy - active.sprite.h * 0.34 * worldScale);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bright red-and-cream bobber clasp at top of item
      const hookY = sy - active.sprite.h * 0.34 * worldScale;
      ctx.fillStyle = '#ff382b';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(sx, hookY, 6.5 * worldScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath();
      ctx.arc(sx - 1.5, hookY - 1.5, 2.2 * worldScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawSpriteItem(active.sprite, active.x, active.y, {
      rot: active.rot,
      flip: active.flip,
    });
  }

  function drawParticles() {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const t = p.life / p.maxLife;
      const alpha = 1 - t;
      const sx = worldToScreenX(p.x);
      const sy = worldToScreenY(p.y);

      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, (1 - t) * 8);
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(sx, sy, p.r * worldScale, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, p.r * (1 - t * 0.35) * worldScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawFloaters() {
    for (let i = 0; i < floaters.length; i++) {
      const f = floaters[i];
      const t = f.life / f.maxLife;
      const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      const sx = worldToScreenX(f.x);
      const sy = worldToScreenY(f.y);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = `900 ${Math.round(f.size * worldScale)}px "Londrina Solid", "Impact", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.strokeText(f.text, sx, sy);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx, sy);
      ctx.restore();
    }
  }

  function draw() {
    baseLineY = vh - Math.max(46, vh * 0.08);
    ctx.save();
    if (shakeTime > 0) {
      const m = shakeMag * (shakeTime / 0.2);
      ctx.translate((Math.random() - 0.5) * 2 * m, (Math.random() - 0.5) * 2 * m);
    }

    drawSky();

    // Stacked tower items (base to top)
    for (let i = 0; i < stack.length; i++) {
      const it = stack[i];
      const wx = getItemWorldX(it);
      drawSpriteItem(it.sprite, wx, it.centerY, {
        rot: it.tilt + (it.isBase ? 0 : Math.sin(swayPhase) * getTowerSwayAmp() * 0.004 * (i / Math.max(stack.length, 1))),
        squash: it.squash,
        flip: it.flip,
      });
    }

    // Falling missed / toppled pieces
    for (let i = 0; i < fallingPieces.length; i++) {
      const p = fallingPieces[i];
      drawSpriteItem(p.sprite, p.x, p.y, {
        rot: p.rot,
        flip: p.flip,
      });
    }

    drawCraneAndActive();
    drawParticles();
    drawFloaters();

    ctx.restore();
  }

  // Expose minimal clean read-only state getter for debugging
  window.__ELSA_BOIL__ = {
    get state() { return state; },
    get score() { return score; },
    get stackHeight() { return stack.length; },
    get inGame() { return inGame; },
    get activeX() { return active ? active.x : null; },
    get topX() { return stack.length ? getItemWorldX(topItem()) : 0; },
    get spriteNames() { return sprites.items.map(s => s.id); },
  };
})();
