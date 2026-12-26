import React, { useEffect, useState } from 'react';
import { Music, Pause, Play, Repeat, Trash2, Upload, Volume2, VolumeX, X } from 'lucide-react';
import { decodeAudioPeaks } from '../lib/metronome';
import { formatAudioTime, musicPlayer, type MusicPlayerState } from '../lib/musicPlayer';
import { useCameraStore, useFormationStore } from '../store/useVaforStore';

/**
 * Floating Audio Button (right) mapped to AudioSyncModule:
 * immediate playback on import, seekable waveform, tempo change, metronome, and loop sync.
 */
export const FloatingAudioPanel: React.FC = () => {
  const open = useCameraStore((s) => s.audioPanelOpen);
  const toggleOpen = useCameraStore((s) => s.toggleAudioPanel);
  const controlsHidden = useCameraStore((s) => s.controlsHidden);

  const meta = useFormationStore((s) => s.meta);
  const setMeta = useFormationStore((s) => s.setMeta);
  const isPlaying = useFormationStore((s) => s.isPlaying);
  const togglePlay = useFormationStore((s) => s.togglePlay);
  const metronomeEnabled = useFormationStore((s) => s.metronomeEnabled);
  const toggleMetronome = useFormationStore((s) => s.toggleMetronome);
  const preferences = useFormationStore((s) => s.preferences);
  const setPreferences = useFormationStore((s) => s.setPreferences);
  const musicUrl = useFormationStore((s) => s.musicUrl);
  const musicName = useFormationStore((s) => s.musicName);
  const musicPeaks = useFormationStore((s) => s.musicPeaks);
  const setMusicTrack = useFormationStore((s) => s.setMusicTrack);
  const setToast = useFormationStore((s) => s.setToast);

  const [playerState, setPlayerState] = useState<MusicPlayerState>(() => musicPlayer.getState());
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [decoding, setDecoding] = useState(false);

  useEffect(() => {
    return musicPlayer.subscribe((next) => setPlayerState(next));
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-importing the same file always triggers onChange
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    const url = URL.createObjectURL(file);

    // Register placeholder bars immediately so the track UI appears right away
    const placeholderPeaks = Array.from({ length: 48 }, (_, i) =>
      Math.min(0.9, 0.25 + 0.35 * Math.abs(Math.sin(i * 0.45)))
    );
    setMusicTrack(url, file.name, placeholderPeaks);

    // Start playback synchronously inside the file selection user gesture
    const playbackRate = useFormationStore.getState().playbackSpeed;
    const playPromise = musicPlayer.loadAndPlay(url, {
      loop: preferences.loopPlayback,
      playbackRate,
    });

    setDecoding(true);
    try {
      const [{ peaks }, started] = await Promise.all([
        decodeAudioPeaks(file, 48, url),
        playPromise,
      ]);
      // Only update peaks if this track is still the active one
      if (useFormationStore.getState().musicUrl === url) {
        setMusicTrack(url, file.name, peaks);
      }
      if (started) {
        setToast(`Memutar lagu: ${file.name}`);
      }
    } catch {
      setUploadError('Gagal memuat file audio. Pastikan format file valid.');
    } finally {
      setDecoding(false);
    }
  };

  const handleRemoveMusic = () => {
    musicPlayer.clear();
    setMusicTrack(null, null, []);
    setUploadError(null);
    setToast('Musik iringan dihapus.');
  };

  const handleWaveformSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!musicUrl || playerState.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    musicPlayer.seek(ratio * playerState.duration);
  };

  if (controlsHidden) return null;

  const progressRatio =
    playerState.duration > 0 ? Math.max(0, Math.min(1, playerState.currentTime / playerState.duration)) : 0;
  const activeError = uploadError || playerState.error;

  return (
    <div className="fixed right-4 bottom-28 z-30 flex flex-col items-end gap-2">
      {open && (
        <div className="w-72 bg-slate-950/96 border border-slate-700 rounded-lg shadow-2xl p-4 space-y-3 text-xs text-slate-100">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-display text-base font-bold flex items-center gap-1.5">
              <Music className="w-4 h-4 text-sky-400" />
              Audio &amp; Metronom
            </span>
            <button
              type="button"
              onClick={toggleOpen}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 bg-sky-600 hover:bg-sky-500 rounded font-semibold cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Jeda Formasi' : 'Putar Formasi'}
            </button>
            <button
              type="button"
              onClick={toggleMetronome}
              className={`p-1.5 rounded border cursor-pointer ${
                metronomeEnabled
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
              title="Aktifkan/Matikan klik metronom"
            >
              {metronomeEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPreferences({ loopPlayback: !preferences.loopPlayback })}
              className={`p-1.5 rounded border cursor-pointer ${
                preferences.loopPlayback
                  ? 'bg-sky-600/20 border-sky-500 text-sky-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
              title="Ulang otomatis (Loop)"
            >
              <Repeat className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-slate-300">
              <span>Tempo Metronom</span>
              <span className="font-mono-tabular font-semibold text-sky-400">{meta.bpm} BPM</span>
            </div>
            <input
              type="range"
              min={60}
              max={180}
              value={meta.bpm}
              onChange={(e) => setMeta({ bpm: Number(e.target.value) })}
              className="vafor-range w-full"
            />
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              {[
                { bpm: 96, lbl: '96 Biasa' },
                { bpm: 108, lbl: '108 Tegap' },
                { bpm: 120, lbl: '120 Cepat' },
              ].map((p) => (
                <button
                  key={p.bpm}
                  type="button"
                  onClick={() => setMeta({ bpm: p.bpm })}
                  className={`py-1 rounded font-mono-tabular text-[10px] cursor-pointer ${
                    meta.bpm === p.bpm ? 'bg-slate-700 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {p.lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-2">
            <label className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer text-slate-200 transition-colors">
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              {musicName ? 'Ganti Musik Iringan' : 'Impor Audio (MP3/WAV)'}
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
                onChange={handleUpload}
                className="hidden"
              />
            </label>

            {activeError && (
              <div className="px-2 py-1.5 rounded bg-red-950/70 border border-red-500/40 text-[10px] text-red-200">
                {activeError}
              </div>
            )}

            {musicName && (
              <div className="space-y-2 bg-slate-900/70 border border-slate-800 rounded p-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        playerState.isPlaying ? 'bg-sky-400 animate-pulse' : 'bg-slate-500'
                      }`}
                    />
                    <span className="text-[10px] text-sky-300 truncate font-medium" title={musicName}>
                      {musicName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveMusic}
                    className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-slate-800 cursor-pointer shrink-0"
                    title="Hapus lagu"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                {/* Clickable waveform progress bar */}
                <div
                  onClick={handleWaveformSeek}
                  className="h-9 flex items-end gap-0.5 bg-slate-950 p-1 rounded cursor-pointer"
                  title="Klik untuk melompat ke posisi lagu"
                >
                  {musicPeaks.map((pk, i) => {
                    const barPos = (i + 0.5) / Math.max(1, musicPeaks.length);
                    const isPlayed = progressRatio > 0 && barPos <= progressRatio;
                    return (
                      <div
                        key={i}
                        className={`flex-1 rounded-sm transition-colors ${
                          isPlayed ? 'bg-[#38BDF8]' : 'bg-slate-700/90'
                        }`}
                        style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
                  <span>{decoding ? 'Memuat gelombang...' : playerState.isPlaying ? 'Memutar' : 'Dijeda'}</span>
                  <span>
                    {formatAudioTime(playerState.currentTime)} / {formatAudioTime(playerState.duration)}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void musicPlayer.togglePlay()}
                    className="p-1.5 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#082F49] cursor-pointer shrink-0"
                    title={playerState.isPlaying ? 'Jeda lagu' : 'Putar lagu'}
                  >
                    {playerState.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => musicPlayer.toggleMute()}
                    className="p-1 text-slate-300 hover:text-white cursor-pointer shrink-0"
                    title={playerState.muted ? 'Bunyikan lagu' : 'Bisukan lagu'}
                  >
                    {playerState.muted || playerState.volume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={playerState.muted ? 0 : Math.round(playerState.volume * 100)}
                    onChange={(e) => musicPlayer.setVolume(Number(e.target.value) / 100)}
                    className="vafor-range flex-1"
                    title="Volume lagu"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Round Audio Button */}
      <button
        type="button"
        onClick={toggleOpen}
        className={`relative w-12 h-12 rounded-full border shadow-xl flex items-center justify-center cursor-pointer transition-colors ${
          open || metronomeEnabled || playerState.isPlaying || Boolean(musicUrl)
            ? 'bg-[#38BDF8] hover:bg-[#7DD3FC] border-sky-200 text-[#082F49]'
            : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
        }`}
        title="Audio Sync & Metronom (BPM)"
      >
        <Music className="w-5 h-5" />
        {playerState.isPlaying && (
          <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-950 animate-pulse" />
        )}
      </button>
    </div>
  );
};
