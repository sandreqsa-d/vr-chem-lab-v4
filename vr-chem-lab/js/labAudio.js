// js/labAudio.js — Procedural WebAudio lab sound effects (burner roar, fizzing hiss, hydrogen pop)

class LabAudioEngine {
  constructor() {
    this.ctx = null;
    this.roarNode = null;
    this.roarGain = null;
    this.hissNode = null;
    this.hissGain = null;
  }

  _ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    return true;
  }

  _createNoiseBuffer(seconds = 2) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  setRoar(volume) {
    if (volume <= 0.001) {
      if (this.roarGain && this.ctx)
        this.roarGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      return;
    }
    if (!this._ensure()) return;
    if (!this.roarNode) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._createNoiseBuffer(2);
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 260;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start();
      this.roarNode = src;
      this.roarGain = gain;
    }
    this.roarGain.gain.setTargetAtTime(
      volume * 0.25,
      this.ctx.currentTime,
      0.08,
    );
  }

  setHiss(volume) {
    if (volume <= 0.001) {
      if (this.hissGain && this.ctx)
        this.hissGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      return;
    }
    if (!this._ensure()) return;
    if (!this.hissNode) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._createNoiseBuffer(2);
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 2800;
      filter.Q.value = 1.4;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start();
      this.hissNode = src;
      this.hissGain = gain;
    }
    this.hissGain.gain.setTargetAtTime(
      volume * 0.22,
      this.ctx.currentTime,
      0.06,
    );
  }

  playPop(volume = 0.7) {
    if (!this._ensure()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    gain.gain.setValueAtTime(volume * 0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  stopAll() {
    this.setRoar(0);
    this.setHiss(0);
  }
}

export const labAudio = new LabAudioEngine();
