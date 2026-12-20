// Procedural cockpit audio. The star is the variometer: every glider
// pilot flies by ear, so rising air sings as beeps that quicken and
// climb in pitch, sinking air sighs as a low steady tone. Wind rush
// follows airspeed, the stall buffets, objectives chime. No samples.

export class CockpitAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.nextBeep = 0;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    // Wind: looped filtered noise, gain and brightness follow speed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = last * 0.72 + w * 0.28; data[i] = last * 1.6; }
    this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.windSrc.start();
    // Sink tone: a soft low oscillator, only audible in sinking air.
    this.sinkOsc = ctx.createOscillator(); this.sinkOsc.type = 'sine'; this.sinkOsc.frequency.value = 196;
    this.sinkGain = ctx.createGain(); this.sinkGain.gain.value = 0;
    this.sinkOsc.connect(this.sinkGain).connect(this.master);
    this.sinkOsc.start();
  }
  beep(freq, dur, gain = 0.12) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  chime() { this.beep(880, 0.35, 0.1); setTimeout(() => this.beep(1318, 0.5, 0.1), 140); }
  thud(hard) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(hard ? 90 : 130, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.35);
    g.gain.setValueAtTime(hard ? 0.4 : 0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    osc.connect(g).connect(this.master); osc.start(t); osc.stop(t + 0.45);
  }
  // Called every frame with the flight state.
  update(f) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const flying = f.state === 'flying';
    const speedFrac = Math.max(0, Math.min(1, (f.speed - 14) / 34));
    this.windGain.gain.setTargetAtTime(this.muted || !flying ? 0 : 0.03 + speedFrac * 0.22, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(380 + speedFrac * 1150, t, 0.2);
    const v = f.varioSmooth;
    if (flying && !this.muted && v > 0.15 && t >= this.nextBeep) {
      // Classic audio vario: rate and pitch both rise with the climb.
      const rate = 1.6 + v * 1.5;
      this.beep(620 + v * 130, Math.min(0.32, 0.55 / rate), 0.09);
      this.nextBeep = t + 1 / rate;
    }
    const sinkAudible = flying && !this.muted && v < -1.1;
    this.sinkGain.gain.setTargetAtTime(sinkAudible ? 0.028 : 0, t, 0.2);
    if (sinkAudible) this.sinkOsc.frequency.setTargetAtTime(210 + v * 14, t, 0.2);
    if (flying && f.stall && !this.muted && t >= (this.nextBuffet || 0)) {
      this.beep(95, 0.09, 0.14); this.nextBuffet = t + 0.16;
    }
  }
  toggleMute() { this.muted = !this.muted; return this.muted; }
}
