// One local sample per audio context. Never start a sound from a late fetch.
export class EaveBell {
  private buffer?: AudioBuffer;
  private loading?: AbortController;
  private source?: AudioBufferSourceNode;
  private gain: GainNode;
  private retryAt = 0;
  private level = 0;

  constructor(private ctx: AudioContext, output: AudioNode) {
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(output);
  }

  private async load() {
    const request = new AbortController();
    this.loading = request;
    try {
      const res = await fetch("/audio/eave-bell.mp3", { signal: request.signal });
      if (!res.ok) throw new Error("Bell audio unavailable");
      const buffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
      if (!request.signal.aborted) this.buffer = buffer;
    } catch {
      this.retryAt = this.ctx.currentTime + 30;
    } finally {
      this.loading = undefined;
    }
  }

  update(volume: number, strike: boolean) {
    if (this.ctx.state !== "running") return;
    if (volume > 0 && !this.buffer && !this.loading && this.ctx.currentTime >= this.retryAt) {
      void this.load();
    }
    if (Math.abs(this.level - volume) > 0.003 || (volume === 0 && this.level > 0)) {
      this.level = volume;
      this.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.09);
    }
    if (!strike || !volume || !this.buffer || this.source) return;
    const source = this.ctx.createBufferSource();
    this.source = source;
    source.buffer = this.buffer;
    source.playbackRate.value = 0.96 + Math.random() * 0.06;
    source.connect(this.gain);
    source.onended = () => {
      source.disconnect();
      if (this.source === source) this.source = undefined;
    };
    source.start();
  }

  stop() {
    this.source?.stop();
    this.source = undefined;
  }

  dispose() {
    this.loading?.abort();
    this.stop();
    this.gain.disconnect();
    this.buffer = undefined;
  }
}
