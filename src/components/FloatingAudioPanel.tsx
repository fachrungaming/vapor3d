import React from 'react';
import { Music, Pause, Play, Repeat, Upload, Volume2, VolumeX, X } from 'lucide-react';
import { decodeAudioPeaks } from '../lib/metronome';
import { useCameraStore, useFormationStore } from '../store/useVaforStore';

/**
 * Floating Audio Button (right) mapped to AudioSyncModule:
 * waveform, beat marker, tempo change, metronome, and loop sync.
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
  const musicName = useFormationStore((s) => s.musicName);
  const musicPeaks = useFormationStore((s) => s.musicPeaks);
  const setMusicTrack = useFormationStore((s) => s.setMusicTrack);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { peaks, url } = await decodeAudioPeaks(file, 48);
      setMusicTrack(url, file.name, peaks);
    } catch {
      // Ignore unsupported format
    }
  };

  if (controlsHidden) return null;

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
              {isPlaying ? 'Jeda' : 'Putar'}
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
            <label className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer text-slate-200">
              <Upload className="w-3.5 h-3.5" />
              {musicName ? 'Ganti Musik Iringan' : 'Impor Audio (MP3/WAV)'}
              <input type="file" accept="audio/*" onChange={handleUpload} className="hidden" />
            </label>
            {musicName && (
              <>
                <div className="text-[10px] text-emerald-400 truncate">{musicName}</div>
                <div className="h-9 flex items-end gap-0.5 bg-slate-900 p-1 rounded">
                  {musicPeaks.map((pk, i) => (
                    <div
                      key={i}
                      className="flex-1 bg-sky-500/80 rounded-sm"
                      style={{ height: `${Math.max(10, Math.round(pk * 100))}%` }}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Floating Round Audio Button */}
      <button
        type="button"
        onClick={toggleOpen}
        className={`w-12 h-12 rounded-full border shadow-xl flex items-center justify-center cursor-pointer transition-colors ${
          open || metronomeEnabled
            ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
            : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
        }`}
        title="Audio Sync & Metronom (BPM)"
      >
        <Music className="w-5 h-5" />
      </button>
    </div>
  );
};
