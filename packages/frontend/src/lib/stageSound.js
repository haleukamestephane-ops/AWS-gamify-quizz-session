class StageSoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
  }

  enable() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.enabled = true;
    this.playTone(587.33, 0.09, 'sine', 0.12);
    return true;
  }

  disable() {
    this.enabled = false;
  }

  playTone(freq, duration = 0.12, type = 'triangle', volume = 0.12, delay = 0) {
    if (!this.enabled || !this.ctx) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // ignore audio errors
    }
  }

  playPlayerJoin() {
    this.playTone(523.25, 0.08, 'sine', 0.08, 0);
    this.playTone(659.25, 0.11, 'sine', 0.08, 0.06);
  }

  playQuestionStart() {
    this.playTone(440, 0.09, 'triangle', 0.11, 0);
    this.playTone(554.37, 0.09, 'triangle', 0.11, 0.08);
    this.playTone(659.25, 0.16, 'triangle', 0.13, 0.16);
  }

  playTick() {
    this.playTone(880, 0.045, 'sine', 0.05, 0);
  }

  playReveal() {
    this.playTone(523.25, 0.12, 'triangle', 0.12, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.12, 0.09);
    this.playTone(783.99, 0.24, 'triangle', 0.14, 0.18);
  }

  playPodium() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, idx === 3 ? 0.38 : 0.13, 'triangle', 0.14, idx * 0.11);
    });
  }

  playStageReveal(rank) {
    if (rank === 3) {
      this.playTone(392, 0.14, 'triangle', 0.12, 0);
      this.playTone(493.88, 0.2, 'triangle', 0.13, 0.1);
    } else if (rank === 2) {
      this.playTone(440, 0.14, 'triangle', 0.13, 0);
      this.playTone(554.37, 0.14, 'triangle', 0.13, 0.09);
      this.playTone(659.25, 0.24, 'triangle', 0.14, 0.18);
    } else if (rank === 1) {
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      fanfare.forEach((n, idx) => {
        this.playTone(n, idx === 4 ? 0.52 : 0.13, 'triangle', 0.15, idx * 0.1);
      });
      this.playFireworkBurst();
    }
  }

  playFireworkBurst() {
    if (!this.enabled || !this.ctx) return;
    try {
      const bufferSize = this.ctx.sampleRate * 0.22;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1400;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.14, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.22);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start();
    } catch {
      // ignore
    }
  }
}

export const stageSound = new StageSoundEngine();
