(() => {
  'use strict';

  // 4x4 Bayer ordered dithering matrix (normalized 0..1)
  const BAYER_4X4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ].map(row => row.map(v => (v + 0.5) / 16));

  const INK = '#0a1638';
  const SPRITE_SCALE = 2; // Paint at 2x for crisp tactile halftone dots

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function applyHalftoneDither(canvas, opts = {}) {
    const {
      dotSpacing = 7.8,
      ditherStep = 2,
      levels = 5,
      shadowTint = [28, 12, 68],
      highlightTint = [255, 252, 224],
      dotStrength = 0.56,
      satBoost = 1.28,
    } = opts;

    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;

    // 45-degree rotated screen coordinates for classic Ben-Day halftone dots
    const angle = Math.PI / 4.2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    for (let y = 0; y < h; y++) {
      const by = (Math.floor(y / ditherStep)) & 3;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = d[i + 3];
        if (a < 24) {
          d[i + 3] = 0;
          continue;
        }
        // Keep alpha crisp (no muddy semi-transparent halos)
        d[i + 3] = a > 120 ? 255 : 0;
        if (d[i + 3] === 0) continue;

        let r = d[i];
        let g = d[i + 1];
        let b = d[i + 2];

        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

        // Preserve solid dark ink outlines cleanly
        if (lum < 0.14) {
          d[i] = 10;
          d[i + 1] = 22;
          d[i + 2] = 56;
          continue;
        }

        // Boost saturation for vibrant risograph pop
        const avg = (r + g + b) / 3;
        r = clamp(avg + (r - avg) * satBoost, 0, 255);
        g = clamp(avg + (g - avg) * satBoost, 0, 255);
        b = clamp(avg + (b - avg) * satBoost, 0, 255);

        // Ordered Bayer 4x4 color dithering (posterized vibrant ink steps)
        const bx = (Math.floor(x / ditherStep)) & 3;
        const bayer = BAYER_4X4[by][bx] - 0.5;
        const step = 255 / (levels - 1);
        const spread = step * 0.88;

        r = clamp(Math.round((r + bayer * spread) / step) * step, 0, 255);
        g = clamp(Math.round((g + bayer * spread) / step) * step, 0, 255);
        b = clamp(Math.round((b + bayer * spread) / step) * step, 0, 255);

        // Rotated Ben-Day halftone dot screen (darker dots in shadows, cream sparkle in highlights)
        const rx = x * cosA - y * sinA;
        const ry = x * sinA + y * cosA;
        const cx = ((rx % dotSpacing) + dotSpacing) % dotSpacing - dotSpacing * 0.5;
        const cy = ((ry % dotSpacing) + dotSpacing) % dotSpacing - dotSpacing * 0.5;
        const dist = Math.hypot(cx, cy) / (dotSpacing * 0.5);

        const shadowAmount = clamp((0.68 - lum) / 0.52, 0, 1);
        const shadowRadius = shadowAmount * 0.78;
        if (shadowAmount > 0.08 && dist < shadowRadius) {
          r = clamp(r * (1 - dotStrength) + shadowTint[0] * dotStrength, 0, 255);
          g = clamp(g * (1 - dotStrength) + shadowTint[1] * dotStrength, 0, 255);
          b = clamp(b * (1 - dotStrength) + shadowTint[2] * dotStrength, 0, 255);
        }

        // Highlight inverse halftone sparkle dots
        const hiAmount = clamp((lum - 0.78) / 0.22, 0, 1);
        if (hiAmount > 0.15) {
          const hx = ((x * cosA + y * sinA) % (dotSpacing * 1.15) + dotSpacing * 1.15) % (dotSpacing * 1.15) - dotSpacing * 0.575;
          const hy = ((-x * sinA + y * cosA) % (dotSpacing * 1.15) + dotSpacing * 1.15) % (dotSpacing * 1.15) - dotSpacing * 0.575;
          const hdist = Math.hypot(hx, hy) / (dotSpacing * 0.575);
          if (hdist < hiAmount * 0.55) {
            r = Math.round(r * 0.45 + highlightTint[0] * 0.55);
            g = Math.round(g * 0.45 + highlightTint[1] * 0.55);
            b = Math.round(b * 0.45 + highlightTint[2] * 0.55);
          }
        }

        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
      }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  function makeRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function makeSprite(def) {
    const c = document.createElement('canvas');
    c.width = Math.round(def.w * SPRITE_SCALE);
    c.height = Math.round(def.h * SPRITE_SCALE);
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    def.draw(ctx, def.w, def.h);
    ctx.restore();

    applyHalftoneDither(c, def.halftone || {});
    return {
      ...def,
      canvas: c,
    };
  }

  // ── Item Definitions ──────────────────────────────────────────

  const BASE_DEF = {
    id: 'boil-pot',
    name: 'Boil Pot',
    w: 220,
    h: 112,
    stackH: 62,
    supportW: 184,
    accent: '#ff422e',
    halftone: { dotSpacing: 7, shadowTint: [55, 10, 58], levels: 5, dotStrength: 0.42 },
    draw(ctx, w, h) {
      // Butcher paper overhanging ruffled liner
      ctx.fillStyle = '#fff5db';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(16, 42);
      ctx.lineTo(36, 12);
      ctx.lineTo(184, 12);
      ctx.lineTo(204, 42);
      ctx.lineTo(192, 66);
      ctx.lineTo(170, 56);
      ctx.lineTo(152, 70);
      ctx.lineTo(128, 56);
      ctx.lineTo(110, 72);
      ctx.lineTo(88, 56);
      ctx.lineTo(66, 70);
      ctx.lineTo(44, 56);
      ctx.lineTo(24, 68);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Checkered coral picnic stripes on butcher paper
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(22, 42);
      ctx.lineTo(40, 16);
      ctx.lineTo(180, 16);
      ctx.lineTo(198, 42);
      ctx.lineTo(188, 60);
      ctx.lineTo(28, 60);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#ff4b36';
      const cell = 14;
      for (let ix = 0; ix < 16; ix++) {
        for (let iy = 0; iy < 5; iy++) {
          if ((ix + iy) % 2 === 0) {
            ctx.fillRect(14 + ix * cell, 12 + iy * cell, cell, cell);
          }
        }
      }
      ctx.restore();

      // Side handles
      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(24, 66, 14, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w - 24, 66, 14, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.strokeStyle = '#ffda38';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(24, 66, 14, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w - 24, 66, 14, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      // Enamel pot body
      const grad = ctx.createLinearGradient(28, 38, w - 28, h);
      grad.addColorStop(0, '#ff6a33');
      grad.addColorStop(0.35, '#ff3529');
      grad.addColorStop(0.75, '#d1173b');
      grad.addColorStop(1, '#8c0c38');
      ctx.fillStyle = grad;
      makeRoundedRect(ctx, 26, 38, w - 52, 68, [8, 8, 28, 28]);
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = INK;
      ctx.stroke();

      // Glossy reflection bar
      ctx.fillStyle = '#ffbf80';
      makeRoundedRect(ctx, 44, 52, 24, 34, 8);
      ctx.fill();
      ctx.fillStyle = '#fff5d4';
      makeRoundedRect(ctx, 48, 56, 9, 24, 4);
      ctx.fill();

      // Gold enamel pot rim
      const rim = ctx.createLinearGradient(0, 30, 0, 50);
      rim.addColorStop(0, '#fff26b');
      rim.addColorStop(0.55, '#ffb700');
      rim.addColorStop(1, '#d95b00');
      ctx.fillStyle = rim;
      makeRoundedRect(ctx, 18, 30, w - 36, 18, 9);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.stroke();

      // Cute label strip
      ctx.fillStyle = '#fff5db';
      makeRoundedRect(ctx, 76, 60, 68, 28, 6);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = '#e62429';
      ctx.font = '900 13px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BOIL!', w / 2, 75);
    },
  };

  const ITEM_DEFS = [
    {
      id: 'corn',
      name: 'Corn Cob',
      w: 164,
      h: 70,
      stackH: 48,
      supportW: 132,
      accent: '#ffe230',
      halftone: { dotSpacing: 7.4, shadowTint: [186, 52, 0], levels: 5, dotStrength: 0.52 },
      draw(ctx, w, h) {
        // Green husk tips
        ctx.fillStyle = '#2ad454';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(22, 34);
        ctx.quadraticCurveTo(6, 14, 34, 16);
        ctx.quadraticCurveTo(22, 34, 36, 54);
        ctx.quadraticCurveTo(6, 52, 22, 34);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(w - 22, 34);
        ctx.quadraticCurveTo(w - 6, 14, w - 34, 16);
        ctx.quadraticCurveTo(w - 22, 34, w - 36, 54);
        ctx.quadraticCurveTo(w - 6, 52, w - 22, 34);
        ctx.fill();
        ctx.stroke();

        // Main cob cylinder
        const grad = ctx.createLinearGradient(0, 10, 0, h - 10);
        grad.addColorStop(0, '#fff770');
        grad.addColorStop(0.38, '#ffd400');
        grad.addColorStop(0.75, '#ff9900');
        grad.addColorStop(1, '#d95400');
        ctx.fillStyle = grad;
        makeRoundedRect(ctx, 20, 12, w - 40, 46, 22);
        ctx.fill();
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = INK;
        ctx.stroke();

        // Kernel grid
        ctx.save();
        makeRoundedRect(ctx, 22, 14, w - 44, 42, 20);
        ctx.clip();
        ctx.strokeStyle = '#c45b00';
        ctx.lineWidth = 2.2;
        for (let x = 32; x < w - 24; x += 12) {
          ctx.beginPath();
          ctx.moveTo(x, 12);
          ctx.lineTo(x, 60);
          ctx.stroke();
        }
        for (let y = 24; y < 56; y += 11) {
          ctx.beginPath();
          ctx.moveTo(18, y);
          ctx.lineTo(w - 18, y);
          ctx.stroke();
        }
        // Melted butter gloss + red cayenne specks
        ctx.fillStyle = '#fffee0';
        for (let x = 34; x < w - 32; x += 12) {
          ctx.fillRect(x, 19, 6, 4);
        }
        ctx.fillStyle = '#ff3814';
        [[46, 28], [68, 39], [95, 25], [112, 42], [82, 33], [126, 29], [58, 44]].forEach(([px, py]) => {
          ctx.beginPath();
          ctx.arc(px, py, 2.3, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
      },
    },
    {
      id: 'crab-legs',
      name: 'King Crab',
      w: 184,
      h: 84,
      stackH: 46,
      supportW: 122,
      accent: '#ff4838',
      halftone: { dotSpacing: 7.6, shadowTint: [108, 10, 68], levels: 5, dotStrength: 0.56 },
      draw(ctx, w, h) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;

        // Upper angled spiny king crab leg + joint
        const g1 = ctx.createLinearGradient(16, 8, 152, 42);
        g1.addColorStop(0, '#ffae4d');
        g1.addColorStop(0.42, '#ff3b2e');
        g1.addColorStop(1, '#c40f42');
        ctx.fillStyle = g1;
        ctx.beginPath();
        ctx.moveTo(20, 52);
        ctx.lineTo(54, 18);
        ctx.lineTo(96, 22);
        ctx.lineTo(132, 10);
        ctx.lineTo(164, 24);
        ctx.lineTo(156, 38);
        ctx.lineTo(126, 28);
        ctx.lineTo(94, 38);
        ctx.lineTo(60, 32);
        ctx.lineTo(36, 58);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Main sweeping crab leg merus segment
        const g2 = ctx.createLinearGradient(0, 30, 0, 74);
        g2.addColorStop(0, '#ffbe66');
        g2.addColorStop(0.35, '#ff4530');
        g2.addColorStop(0.75, '#e01438');
        g2.addColorStop(1, '#940838');
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.moveTo(14, 56);
        ctx.quadraticCurveTo(64, 34, 128, 42);
        ctx.quadraticCurveTo(152, 44, 168, 34);
        ctx.quadraticCurveTo(176, 52, 154, 62);
        ctx.quadraticCurveTo(100, 68, 28, 70);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Open big toothed pincer claw on right
        ctx.fillStyle = '#ff4f38';
        ctx.beginPath();
        ctx.moveTo(138, 40);
        ctx.quadraticCurveTo(168, 18, 178, 36);
        ctx.lineTo(156, 44);
        ctx.lineTo(178, 52);
        ctx.quadraticCurveTo(166, 72, 138, 58);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // White spiky shell knuckles
        ctx.fillStyle = '#fff5d8';
        [[56, 22], [95, 28], [130, 18], [58, 46], [96, 48], [122, 50]].forEach(([px, py]) => {
          ctx.beginPath();
          ctx.moveTo(px - 4, py + 4);
          ctx.lineTo(px, py - 5);
          ctx.lineTo(px + 4, py + 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });

        // White meat cross-section at cracked left tip
        ctx.fillStyle = '#fff9eb';
        ctx.beginPath();
        ctx.ellipse(22, 60, 10, 12, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      },
    },
    {
      id: 'shrimp',
      name: 'Cajun Shrimp',
      w: 136,
      h: 82,
      stackH: 50,
      supportW: 102,
      accent: '#ff7048',
      halftone: { dotSpacing: 7.4, shadowTint: [120, 12, 82], levels: 5, dotStrength: 0.54 },
      draw(ctx, w, h) {
        // Teal-coral tail fan
        ctx.fillStyle = '#ff3668';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(98, 52);
        ctx.lineTo(126, 38);
        ctx.quadraticCurveTo(128, 54, 116, 66);
        ctx.lineTo(94, 58);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Outer plump C-curve body
        const grad = ctx.createLinearGradient(18, 12, 108, 70);
        grad.addColorStop(0, '#ffd4b8');
        grad.addColorStop(0.28, '#ff7d52');
        grad.addColorStop(0.65, '#ff3f5e');
        grad.addColorStop(1, '#d61e52');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(22, 54);
        ctx.bezierCurveTo(6, 14, 78, 2, 112, 32);
        ctx.bezierCurveTo(122, 42, 112, 62, 92, 62);
        ctx.bezierCurveTo(96, 44, 74, 34, 54, 42);
        ctx.bezierCurveTo(42, 48, 48, 66, 36, 68);
        ctx.quadraticCurveTo(24, 68, 22, 54);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Segment stripes
        ctx.strokeStyle = '#a80f42';
        ctx.lineWidth = 3;
        [[46, 20, 56, 38], [68, 14, 68, 36], [88, 18, 80, 40], [104, 30, 90, 48]].forEach(([x1, y1, x2, y2]) => {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo((x1 + x2) / 2 + 5, (y1 + y2) / 2, x2, y2);
          ctx.stroke();
        });

        // Pink-white belly highlight + cute eye
        ctx.strokeStyle = '#fff5dc';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(38, 28);
        ctx.quadraticCurveTo(66, 16, 94, 28);
        ctx.stroke();

        // Whisker antennae
        ctx.strokeStyle = '#ff9c38';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(28, 52);
        ctx.quadraticCurveTo(8, 60, 12, 72);
        ctx.stroke();

        // Cute dot eye
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(34, 46, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(33, 44.5, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Old Bay speckles
        ctx.fillStyle = '#ffdf29';
        [[54, 26], [76, 22], [86, 32], [60, 32]].forEach(([px, py]) => {
          ctx.beginPath();
          ctx.arc(px, py, 1.9, 0, Math.PI * 2);
          ctx.fill();
        });
      },
    },
    {
      id: 'sausage',
      name: 'Andouille',
      w: 146,
      h: 64,
      stackH: 42,
      supportW: 118,
      accent: '#ff3870',
      halftone: { dotSpacing: 7.4, shadowTint: [64, 8, 52], levels: 5, dotStrength: 0.54 },
      draw(ctx, w, h) {
        // Two overlapping juicy sausage medallions
        const drawSlice = (cx, cy, tilt) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(tilt);

          // Side casing depth
          ctx.fillStyle = '#8c1736';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(0, 9, 34, 19, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Cut face
          const g = ctx.createRadialGradient(-8, -4, 4, 0, 0, 34);
          g.addColorStop(0, '#ff8e66');
          g.addColorStop(0.5, '#e82e52');
          g.addColorStop(1, '#9e1138');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(0, 0, 34, 19, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Marble fat & golden spice flecks
          ctx.fillStyle = '#ffdfb8';
          [[-14, -4, 4.2], [8, -7, 3.6], [16, 4, 4.0], [-4, 6, 3.4], [2, 0, 2.8]].forEach(([fx, fy, r]) => {
            ctx.beginPath();
            ctx.arc(fx, fy, r, 0, Math.PI * 2);
            ctx.fill();
          });
          // Charred grill stripes
          ctx.strokeStyle = '#5c0c24';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-20, -10);
          ctx.lineTo(-10, 12);
          ctx.moveTo(4, -12);
          ctx.lineTo(14, 10);
          ctx.stroke();
          ctx.restore();
        };
        drawSlice(52, 30, -0.14);
        drawSlice(96, 28, 0.12);
      },
    },
    {
      id: 'potato',
      name: 'Red Potato',
      w: 112,
      h: 72,
      stackH: 50,
      supportW: 88,
      accent: '#ff4298',
      halftone: { dotSpacing: 7.4, shadowTint: [108, 12, 82], levels: 5, dotStrength: 0.54 },
      draw(ctx, w, h) {
        // Vibrant rosy-magenta red skin dome
        const g = ctx.createLinearGradient(0, 8, 0, 62);
        g.addColorStop(0, '#ff73a8');
        g.addColorStop(0.45, '#e61f68');
        g.addColorStop(1, '#94094e');
        ctx.fillStyle = g;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.ellipse(w / 2, 38, 44, 28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Halved creamy butter-gold top face
        const fg = ctx.createRadialGradient(w / 2 - 8, 22, 6, w / 2, 28, 40);
        fg.addColorStop(0, '#fffce0');
        fg.addColorStop(0.65, '#ffe680');
        fg.addColorStop(1, '#ffb838');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(w / 2, 28, 37, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Bright green herb / parsley flecks + melted butter pool
        ctx.fillStyle = '#24d158';
        [[42, 24], [58, 30], [72, 24], [48, 34], [64, 20]].forEach(([px, py]) => {
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.fillStyle = '#fffef0';
        ctx.beginPath();
        ctx.ellipse(w / 2 + 12, 29, 7, 3.2, 0.2, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      id: 'lobster',
      name: 'Lobster Tail',
      w: 158,
      h: 74,
      stackH: 48,
      supportW: 118,
      accent: '#ff3045',
      halftone: { dotSpacing: 7.6, shadowTint: [78, 6, 68], levels: 5, dotStrength: 0.56 },
      draw(ctx, w, h) {
        // Fan tail flippers (vibrant crimson + aqua highlight tip)
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        [
          [124, 38, 148, 20, 146, 40],
          [126, 40, 152, 42, 138, 60],
          [122, 38, 148, 16, 128, 18],
        ].forEach(pts => {
          ctx.fillStyle = '#ff2e55';
          ctx.beginPath();
          ctx.moveTo(pts[0], pts[1]);
          ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });

        // Ribbed segmented lobster shell
        const segs = [
          { x: 24, y: 18, w: 38, h: 40, c1: '#ff9648', c2: '#ff2838' },
          { x: 50, y: 20, w: 34, h: 37, c1: '#ff7048', c2: '#e81340' },
          { x: 74, y: 22, w: 32, h: 34, c1: '#ff5248', c2: '#c90d4a' },
          { x: 96, y: 25, w: 28, h: 28, c1: '#ff4252', c2: '#a60c4c' },
        ];
        segs.forEach(s => {
          const g = ctx.createLinearGradient(0, s.y, 0, s.y + s.h);
          g.addColorStop(0, s.c1);
          g.addColorStop(0.55, s.c2);
          g.addColorStop(1, '#750738');
          ctx.fillStyle = g;
          makeRoundedRect(ctx, s.x, s.y, s.w, s.h, 14);
          ctx.fill();
          ctx.stroke();

          // Turquoise-white accent stripe on shell ridge
          ctx.fillStyle = '#bafffa';
          makeRoundedRect(ctx, s.x + 8, s.y + 6, s.w - 16, 6, 3);
          ctx.fill();
        });

        // Buttered creamy lobster meat bursting out front
        ctx.fillStyle = '#fff5d9';
        ctx.beginPath();
        ctx.ellipse(24, 38, 14, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffaa28';
        ctx.beginPath();
        ctx.arc(22, 34, 5, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      id: 'lemon',
      name: 'Lemon Wedge',
      w: 118,
      h: 72,
      stackH: 48,
      supportW: 94,
      accent: '#fff02b',
      halftone: { dotSpacing: 7.2, shadowTint: [204, 96, 0], levels: 5, dotStrength: 0.48 },
      draw(ctx, w, h) {
        const cx = w / 2;
        const cy = 22;

        // Bright rind arc
        ctx.fillStyle = '#ffe900';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 48, 0.02 * Math.PI, 0.98 * Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crisp white pith
        ctx.fillStyle = '#fffef2';
        ctx.beginPath();
        ctx.arc(cx, cy, 39, 0.05 * Math.PI, 0.95 * Math.PI);
        ctx.closePath();
        ctx.fill();

        // Juicy glowing segments
        const segColors = ['#ffbe00', '#ffdc00', '#ffae00', '#ffe626', '#ffcb00'];
        const count = 5;
        for (let i = 0; i < count; i++) {
          const a0 = 0.09 * Math.PI + (i * (0.82 * Math.PI)) / count;
          const a1 = a0 + (0.82 * Math.PI) / count - 0.07;
          ctx.fillStyle = segColors[i % segColors.length];
          ctx.beginPath();
          ctx.moveTo(cx, cy + 3);
          ctx.arc(cx, cy + 3, 34, a0, a1);
          ctx.closePath();
          ctx.fill();
        }

        // White top flat highlight + cute pip seeds
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(cx - 48, cy + 2);
        ctx.lineTo(cx + 48, cy + 2);
        ctx.stroke();
        ctx.fillStyle = '#fff6cf';
        ctx.beginPath();
        ctx.ellipse(cx - 12, cy + 18, 2.5, 4.5, 0.4, 0, Math.PI * 2);
        ctx.ellipse(cx + 12, cy + 18, 2.5, 4.5, -0.4, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      id: 'garlic',
      name: 'Garlic Bulb',
      w: 110,
      h: 76,
      stackH: 52,
      supportW: 84,
      accent: '#e08cff',
      halftone: { dotSpacing: 7.4, shadowTint: [108, 38, 178], levels: 5, dotStrength: 0.52 },
      draw(ctx, w, h) {
        const cx = w / 2;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;

        // Top stem
        ctx.fillStyle = '#d4a3ff';
        makeRoundedRect(ctx, cx - 7, 6, 14, 18, 4);
        ctx.fill();
        ctx.stroke();

        // Outer cloves
        const cloves = [
          { dx: -22, r: 22, c1: '#fff8ff', c2: '#e2a3ff' },
          { dx: 22, r: 22, c1: '#fff8ff', c2: '#ff9ee6' },
          { dx: 0, r: 26, c1: '#fffcf2', c2: '#ffd0f4' },
        ];
        cloves.forEach(cl => {
          const g = ctx.createRadialGradient(cx + cl.dx - 5, 34, 4, cx + cl.dx, 46, cl.r + 6);
          g.addColorStop(0, cl.c1);
          g.addColorStop(0.62, cl.c2);
          g.addColorStop(1, '#9c40d9');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(cx + cl.dx, 14);
          ctx.bezierCurveTo(cx + cl.dx - cl.r - 8, 34, cx + cl.dx - cl.r, 66, cx + cl.dx, 66);
          ctx.bezierCurveTo(cx + cl.dx + cl.r, 66, cx + cl.dx + cl.r + 8, 34, cx + cl.dx, 14);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });

        // Root tuft
        ctx.fillStyle = '#ff9c38';
        makeRoundedRect(ctx, cx - 12, 60, 24, 9, 4);
        ctx.fill();
        ctx.stroke();
      },
    },
    {
      id: 'mussels',
      name: 'Black Mussels',
      w: 132,
      h: 72,
      stackH: 48,
      supportW: 100,
      accent: '#ff8a24',
      halftone: { dotSpacing: 7.4, shadowTint: [18, 12, 68], levels: 5, dotStrength: 0.56 },
      draw(ctx, w, h) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;

        // Upper open violet-indigo shell
        const sg = ctx.createLinearGradient(20, 6, 112, 48);
        sg.addColorStop(0, '#8566ff');
        sg.addColorStop(0.45, '#4626a8');
        sg.addColorStop(1, '#20105c');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(66, 26, 48, 19, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner cyan-lavender nacre lining
        ctx.fillStyle = '#a8e6ff';
        ctx.beginPath();
        ctx.ellipse(66, 36, 46, 17, 0.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Bright tangerine-orange mussel meat!
        const mg = ctx.createRadialGradient(60, 32, 4, 66, 37, 30);
        mg.addColorStop(0, '#ffe470');
        mg.addColorStop(0.55, '#ff881a');
        mg.addColorStop(1, '#e83d14');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.ellipse(66, 37, 29, 13, 0.04, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Glossy bottom shell lip
        ctx.fillStyle = '#33248c';
        ctx.beginPath();
        ctx.ellipse(66, 52, 44, 12, 0.04, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      },
    },
    {
      id: 'scallion',
      name: 'Herb Bundle',
      w: 152,
      h: 62,
      stackH: 40,
      supportW: 122,
      accent: '#42ff6e',
      halftone: { dotSpacing: 7.4, shadowTint: [10, 92, 48], levels: 5, dotStrength: 0.54 },
      draw(ctx, w, h) {
        // Fresh bright emerald-chartreuse scallion stalks for killer color contrast!
        const stalks = [
          { y: 14, rot: -0.05, c1: '#b8ff42', c2: '#19bf4d' },
          { y: 28, rot: 0.03, c1: '#8cff38', c2: '#089e47' },
          { y: 40, rot: -0.02, c1: '#5eff69', c2: '#0b8544' },
        ];
        stalks.forEach(st => {
          ctx.save();
          ctx.translate(w / 2, st.y + 6);
          ctx.rotate(st.rot);
          const g = ctx.createLinearGradient(-64, 0, 64, 0);
          g.addColorStop(0, '#fffce8');
          g.addColorStop(0.24, st.c1);
          g.addColorStop(1, st.c2);
          ctx.fillStyle = g;
          ctx.strokeStyle = INK;
          ctx.lineWidth = 3.8;
          makeRoundedRect(ctx, -64, -7, 128, 14, 7);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });

        // Cute hot-pink twine tie in center!
        ctx.fillStyle = '#ff388b';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.8;
        makeRoundedRect(ctx, w / 2 - 11, 10, 22, 44, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff06b';
        ctx.fillRect(w / 2 - 4, 16, 8, 32);
      },
    },
    {
      id: 'crawfish',
      name: 'Crawfish',
      w: 148,
      h: 72,
      stackH: 46,
      supportW: 108,
      accent: '#ff2442',
      halftone: { dotSpacing: 7.4, shadowTint: [92, 6, 42], levels: 5, dotStrength: 0.56 },
      draw(ctx, w, h) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;

        // Antennae swoops
        ctx.strokeStyle = '#ffbe2b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(28, 28);
        ctx.quadraticCurveTo(4, 10, 12, 50);
        ctx.moveTo(28, 36);
        ctx.quadraticCurveTo(8, 28, 10, 60);
        ctx.stroke();

        // Big front claw pincers
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.fillStyle = '#ff2640';
        ctx.beginPath();
        ctx.ellipse(26, 20, 16, 9, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(26, 54, 16, 9, 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Torso & ribbed tail
        const g = ctx.createLinearGradient(34, 16, 134, 58);
        g.addColorStop(0, '#ff8e30');
        g.addColorStop(0.32, '#ff2638');
        g.addColorStop(0.75, '#d40e39');
        g.addColorStop(1, '#9c0940');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(66, 37, 36, 21, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        [92, 108, 122].forEach((tx, idx) => {
          makeRoundedRect(ctx, tx - 8, 24 + idx * 3, 20, 26 - idx * 6, 9);
          ctx.fill();
          ctx.stroke();
        });

        // Tail flipper
        ctx.fillStyle = '#ff546e';
        ctx.beginPath();
        ctx.moveTo(132, 37);
        ctx.lineTo(144, 24);
        ctx.lineTo(142, 50);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Shiny shell highlight + dot eyes
        ctx.fillStyle = '#ffe18f';
        makeRoundedRect(ctx, 48, 22, 26, 7, 3.5);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(42, 30, 3.8, 0, Math.PI * 2);
        ctx.arc(42, 44, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(41, 29, 1.3, 0, Math.PI * 2);
        ctx.arc(41, 43, 1.3, 0, Math.PI * 2);
        ctx.fill();
      },
    },
  ];

  window.BoilSprites = {
    base: makeSprite(BASE_DEF),
    items: ITEM_DEFS.map(makeSprite),
  };
})();
