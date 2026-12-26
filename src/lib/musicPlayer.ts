/**
 * Persistent singleton HTMLAudioElement controller for imported background music.
 * Lives outside React panel mounts so playback continues when panels close,
 * controls are hidden, or users switch between 3D / 2D / Dot Book tabs.
 */
export interface MusicPlayerState {
  url: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  loop: boolean;
  error: string | null;
}

type Listener = (state: MusicPlayerState) => void;

class MusicPlayerEngine {
  private audio: HTMLAudioElement | null = null;
  private currentBlobUrl: string | null = null;
  private listeners = new Set<Listener>();
  private state: MusicPlayerState = {
    url: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 0.85,
    muted: false,
    loop: false,
    error: null,
  };

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (this.audio) return this.audio;

    const el = new Audio();
    el.preload = 'auto';
    el.volume = this.state.volume;
    el.muted = this.state.muted;
    el.loop = this.state.loop;

    el.addEventListener('timeupdate', () => {
      this.patch({ currentTime: Number.isFinite(el.currentTime) ? el.currentTime : 0 });
    });

    el.addEventListener('loadedmetadata', () => {
      this.patch({
        duration: Number.isFinite(el.duration) ? el.duration : 0,
        error: null,
      });
    });

    el.addEventListener('durationchange', () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        this.patch({ duration: el.duration });
      }
    });

    el.addEventListener('play', () => {
      this.patch({ isPlaying: true, error: null });
    });

    el.addEventListener('pause', () => {
      this.patch({ isPlaying: false });
    });

    el.addEventListener('ended', () => {
      if (!el.loop) {
        this.patch({ isPlaying: false, currentTime: 0 });
        try {
          el.currentTime = 0;
        } catch {
          // Ignore seek errors on ended streams
        }
      }
    });

    el.addEventListener('error', () => {
      if (!this.state.url) return;
      this.patch({
        isPlaying: false,
        error: 'Format audio tidak didukung browser ini. Gunakan MP3, WAV, M4A, atau OGG.',
      });
    });

    this.audio = el;
    return el;
  }

  private patch(partial: Partial<MusicPlayerState>): void {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((fn) => fn(this.state));
  }

  public getState(): MusicPlayerState {
    return this.state;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private revokePreviousBlob(nextUrl: string | null): void {
    if (this.currentBlobUrl && this.currentBlobUrl !== nextUrl) {
      URL.revokeObjectURL(this.currentBlobUrl);
    }
    this.currentBlobUrl = nextUrl && nextUrl.startsWith('blob:') ? nextUrl : null;
  }

  /**
   * Loads an audio URL (typically a blob URL from <input type="file">) and immediately
   * attempts playback within the same user-gesture tick so browsers allow autoplay.
   */
  public async loadAndPlay(
    url: string,
    opts?: { loop?: boolean; volume?: number; playbackRate?: number }
  ): Promise<boolean> {
    const el = this.ensureAudio();
    if (!el) return false;

    this.revokePreviousBlob(url);
    el.pause();
    el.src = url;
    el.currentTime = 0;
    if (typeof opts?.loop === 'boolean') el.loop = opts.loop;
    if (typeof opts?.volume === 'number') el.volume = Math.max(0, Math.min(1, opts.volume));
    if (typeof opts?.playbackRate === 'number') {
      el.playbackRate = Math.max(0.25, Math.min(4, opts.playbackRate));
    }
    el.load();

    this.patch({
      url,
      currentTime: 0,
      duration: 0,
      loop: el.loop,
      volume: el.volume,
      muted: el.muted,
      error: null,
    });

    try {
      await el.play();
      return true;
    } catch {
      this.patch({
        isPlaying: false,
        error: 'Browser menahan putar otomatis. Tekan tombol Putar pada panel Audio.',
      });
      return false;
    }
  }

  public async play(): Promise<boolean> {
    const el = this.ensureAudio();
    if (!el || !this.state.url) return false;
    try {
      if (el.ended || (Number.isFinite(el.duration) && el.duration > 0 && el.currentTime >= el.duration - 0.05)) {
        el.currentTime = 0;
      }
      await el.play();
      this.patch({ error: null });
      return true;
    } catch {
      this.patch({
        isPlaying: false,
        error: 'Tidak dapat memutar audio. Coba klik tombol Putar sekali lagi.',
      });
      return false;
    }
  }

  public pause(): void {
    if (!this.audio) return;
    this.audio.pause();
  }

  public async togglePlay(): Promise<boolean> {
    if (this.state.isPlaying) {
      this.pause();
      return false;
    }
    return this.play();
  }

  public seek(seconds: number): void {
    const el = this.audio;
    if (!el || !this.state.url) return;
    const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : this.state.duration;
    const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, seconds) : seconds);
    try {
      el.currentTime = clamped;
      this.patch({ currentTime: clamped });
    } catch {
      // Ignore seek errors before metadata is loaded
    }
  }

  public setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    const el = this.ensureAudio();
    if (el) {
      el.volume = clamped;
      if (clamped > 0 && el.muted) {
        el.muted = false;
      }
    }
    this.patch({ volume: clamped, muted: el ? el.muted : clamped === 0 });
  }

  public toggleMute(): void {
    const el = this.ensureAudio();
    const nextMuted = !this.state.muted;
    if (el) el.muted = nextMuted;
    this.patch({ muted: nextMuted });
  }

  public setLoop(loop: boolean): void {
    const el = this.audio;
    if (el) el.loop = loop;
    this.patch({ loop });
  }

  public setPlaybackRate(rate: number): void {
    const el = this.audio;
    const safeRate = Math.max(0.25, Math.min(4, rate));
    if (el) el.playbackRate = safeRate;
  }

  public clear(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.revokePreviousBlob(null);
    this.patch({
      url: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      error: null,
    });
  }
}

export const musicPlayer = new MusicPlayerEngine();

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const totalSec = Math.floor(seconds);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
