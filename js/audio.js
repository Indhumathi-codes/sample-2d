/* Procedural Web Audio sound engine for Rotating Rooms.
 * Produces tactile, warm clockwork and stone acoustics with zero external assets.
 */
(function (root) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
    }

    unlock() {
      if (this.muted) return;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.noiseBuffer = this._createNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) {
        this.unlock();
        this.playClick();
      }
      return this.muted;
    }

    _ready() {
      if (this.muted) return false;
      if (!this.ctx) this.unlock();
      return this.ctx && this.ctx.state === 'running';
    }

    _createNoiseBuffer() {
      const length = Math.floor(this.ctx.sampleRate * 0.5);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    _tone({ freq, freqEnd = null, duration = 0.12, type = 'triangle', gain = 0.12, delay = 0 }) {
      if (!this._ready()) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(gain, now + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(env);
      env.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    _noise({ duration = 0.14, freq = 600, freqEnd = null, q = 1.2, gain = 0.08, delay = 0 }) {
      if (!this._ready() || !this.noiseBuffer) return;
      const now = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, now);
      if (freqEnd !== null) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), now + duration);
      }
      filter.Q.value = q;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(gain, now + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(env);
      env.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.03);
    }

    playRotate(dir) {
      if (!this._ready()) return;
      const base = dir > 0 ? 185 : 162;
      // Soft stone/gear slide
      this._noise({ duration: 0.24, freq: base * 1.6, freqEnd: base * 2.5, q: 1.8, gain: 0.09 });
      // Subtle clockwork ratchet clicks
      this._tone({ freq: base * 2.2, freqEnd: base * 1.5, duration: 0.06, type: 'triangle', gain: 0.045, delay: 0.02 });
      this._tone({ freq: base * 2.6, freqEnd: base * 1.7, duration: 0.05, type: 'triangle', gain: 0.035, delay: 0.11 });
      // Resonant stone settle thud
      this._tone({ freq: dir > 0 ? 132 : 118, freqEnd: 62, duration: 0.15, type: 'sine', gain: 0.13, delay: 0.19 });
    }

    playStep() {
      if (!this._ready()) return;
      const pitch = 210 + Math.random() * 40;
      this._tone({ freq: pitch, freqEnd: pitch * 0.55, duration: 0.06, type: 'triangle', gain: 0.07 });
      this._noise({ duration: 0.05, freq: 900, q: 1.5, gain: 0.035 });
    }

    playPush() {
      if (!this._ready()) return;
      this._noise({ duration: 0.14, freq: 340, freqEnd: 240, q: 1.3, gain: 0.09 });
      this._tone({ freq: 140, freqEnd: 88, duration: 0.11, type: 'triangle', gain: 0.09 });
    }

    playLand(distance) {
      if (!this._ready()) return;
      const strength = Math.min(1, 0.35 + distance * 0.18);
      this._tone({ freq: 120 - strength * 24, freqEnd: 46, duration: 0.14, type: 'sine', gain: 0.14 * strength });
      this._noise({ duration: 0.08, freq: 420, q: 1.1, gain: 0.05 * strength });
    }

    playBlocked() {
      if (!this._ready()) return;
      this._tone({ freq: 125, freqEnd: 88, duration: 0.09, type: 'sine', gain: 0.09 });
      this._tone({ freq: 108, freqEnd: 74, duration: 0.09, type: 'sine', gain: 0.07, delay: 0.055 });
    }

    playKey() {
      if (!this._ready()) return;
      const notes = [587.33, 880, 1174.66]; // D5 - A5 - D6
      notes.forEach((n, idx) => {
        this._tone({ freq: n, duration: 0.32, type: 'sine', gain: 0.09, delay: idx * 0.065 });
      });
    }

    playPlate(active) {
      if (!this._ready()) return;
      if (active) {
        this._tone({ freq: 330, freqEnd: 440, duration: 0.1, type: 'triangle', gain: 0.08 });
        this._tone({ freq: 523.25, duration: 0.18, type: 'sine', gain: 0.06, delay: 0.04 });
      } else {
        this._tone({ freq: 310, freqEnd: 220, duration: 0.1, type: 'triangle', gain: 0.06 });
      }
    }

    playDoorAlign() {
      if (!this._ready()) return;
      this._tone({ freq: 520, duration: 0.16, type: 'sine', gain: 0.04 });
    }

    playClick() {
      if (!this._ready()) return;
      this._tone({ freq: 480, freqEnd: 360, duration: 0.05, type: 'triangle', gain: 0.06 });
    }

    playUndo() {
      if (!this._ready()) return;
      this._tone({ freq: 340, freqEnd: 240, duration: 0.09, type: 'triangle', gain: 0.07 });
    }

    playWin() {
      if (!this._ready()) return;
      // Warm major 9th arpeggio
      const chord = [293.66, 369.99, 440.0, 587.33, 659.25, 880.0];
      chord.forEach((freq, i) => {
        this._tone({
          freq,
          duration: 0.72 - i * 0.05,
          type: i % 2 === 0 ? 'sine' : 'triangle',
          gain: 0.08,
          delay: i * 0.075,
        });
      });
    }
  }

  root.RRAudio = new SoundEngine();
})(typeof window !== 'undefined' ? window : globalThis);
