(() => {
  'use strict';

  class BoilAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    unlock() {
      this.ensure();
    }

    playReveal() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Rubber-stamp thump
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);

      // Rising sparkle chord
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const o = ctx.createOscillator();
        const gn = ctx.createGain();
        o.type = 'sine';
        const t = now + 0.05 + i * 0.055;
        o.frequency.setValueAtTime(freq, t);
        gn.gain.setValueAtTime(0.001, t);
        gn.gain.linearRampToValueAtTime(0.085, t + 0.015);
        gn.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        o.connect(gn).connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.3);
      });
    }

    playDrop() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.12);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    playLand(sketchy = false) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = sketchy ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(sketchy ? 190 : 210, now);
      osc.frequency.exponentialRampToValueAtTime(sketchy ? 74 : 88, now + 0.11);
      g.gain.setValueAtTime(sketchy ? 0.14 : 0.19, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    }

    playPerfect(combo = 1) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
      const base = scale[Math.min(combo - 1, scale.length - 1)];

      [base, base * 1.25].forEach((freq, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        const t = now + idx * 0.055;
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.16, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.36);
      });
    }

    playFail() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.42);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);
    }
  }

  window.BoilAudio = BoilAudio;
})();
