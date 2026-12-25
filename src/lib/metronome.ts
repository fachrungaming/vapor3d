/**
 * Procedural Web Audio Metronome (60–180 BPM) & optional audio waveform analyzer
 * Zero external files / 100% offline-first.
 */
export class MetronomeEngine {
  private ctx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private enabled = true;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.dest = this.ctx.createMediaStreamDestination();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
  }

  public getStream(): MediaStream | null {
    this.ensureContext();
    return this.dest ? this.dest.stream : null;
  }

  public playBeat(isAccent: boolean, forcePlay = false): void {
    if (!this.enabled && !forcePlay) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = isAccent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isAccent ? 1046.5 : 740, now);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 440 : 320, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isAccent ? 0.28 : 0.16, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    if (this.dest) {
      gain.connect(this.dest);
    }

    osc.start(now);
    osc.stop(now + 0.08);
  }
}

export const metronome = new MetronomeEngine();

export async function decodeAudioPeaks(file: File, barCount = 120): Promise<{ peaks: number[]; duration: number; url: string }> {
  const url = URL.createObjectURL(file);
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  const raw = audioBuffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(raw.length / barCount));
  const peaks: number[] = [];
  for (let i = 0; i < barCount; i++) {
    let sum = 0;
    const start = i * blockSize;
    for (let j = 0; j < blockSize; j++) {
      sum += Math.abs(raw[start + j] || 0);
    }
    peaks.push(Math.min(1, (sum / blockSize) * 3.2));
  }
  const duration = audioBuffer.duration;
  ctx.close().catch(() => {});
  return { peaks, duration, url };
}
