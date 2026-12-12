export class TableAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;
  private voices = 0;
  private last = 0;

  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.7;
  }

  private burst(freq: number, q: number, dur: number, gain: number): void {
    if (!this.ctx || !this.master || this.muted || this.voices > 7) return;
    const ctx = this.ctx;
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const env = 1 - i / n;
      data[i] = (Math.random() * 2 - 1) * env * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start();
    this.voices++;
    src.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
    };
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = "sine"): void {
    if (!this.ctx || !this.master || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(this.master);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  clack(speed: number): void {
    const now = performance.now();
    if (now - this.last < 28 && speed < 3) return;
    this.last = now;
    const g = Math.min(0.45, 0.05 + speed * 0.06);
    this.burst(1600 + Math.min(speed, 8) * 90, 0.8, 0.045, g);
    this.tone(900 + speed * 40, 0.03, g * 0.25, "triangle");
  }

  thud(speed: number): void {
    const g = Math.min(0.4, 0.04 + speed * 0.05);
    this.burst(280 + Math.min(speed, 6) * 30, 0.6, 0.07, g);
  }

  cue(): void {
    this.tone(1800, 0.04, 0.12, "triangle");
    this.burst(2200, 1.4, 0.03, 0.12);
  }

  pocket(speed: number): void {
    const g = Math.min(0.4, 0.12 + speed * 0.04);
    this.burst(420, 0.5, 0.12, g);
    this.tone(180, 0.09, g * 0.4, "sine");
    window.setTimeout(() => this.burst(260, 0.7, 0.08, g * 0.6), 70);
  }
}
