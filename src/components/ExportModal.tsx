import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileJson, FileText, Film, Music, Pause, Play, RotateCcw, Square, Trash2, Upload, X } from 'lucide-react';
import { decodeAudioPeaks } from '../lib/metronome';
import { formatAudioTime, musicPlayer, type MusicPlayerState } from '../lib/musicPlayer';
import { exportDotBookPDF, exportFormationSheetsPDF } from '../lib/pdfExport';
import { useFieldStore, useFormationStore } from '../store/useVaforStore';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  onRecordVideo: (
    bpm: number,
    onProgress: (pct: number, elapsedMs: number) => void,
    scope: 'all' | 'active',
    stopSignal?: AbortSignal
  ) => Promise<{ blob: Blob; ext: string }>;
}

const formatMmSs = (ms: number): string => {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const formatDurationDetail = (ms: number): string => {
  const seconds = (Math.max(0, ms) / 1000).toFixed(1).replace('.', ',');
  return `${formatMmSs(ms)} (${seconds} dtk)`;
};

export const ExportModal: React.FC<ExportModalProps> = ({ open, onClose, onRecordVideo }) => {
  const meta = useFormationStore((s) => s.meta);
  const setMeta = useFormationStore((s) => s.setMeta);
  const members = useFormationStore((s) => s.members);
  const sets = useFormationStore((s) => s.sets);
  const activeSetIndex = useFormationStore((s) => s.activeSetIndex);
  const musicUrl = useFormationStore((s) => s.musicUrl);
  const musicName = useFormationStore((s) => s.musicName);
  const musicPeaks = useFormationStore((s) => s.musicPeaks);
  const setMusicTrack = useFormationStore((s) => s.setMusicTrack);
  const setToast = useFormationStore((s) => s.setToast);
  const exportProjectJSON = useFormationStore((s) => s.exportProjectJSON);
  const importProjectJSON = useFormationStore((s) => s.importProjectJSON);
  const resetDemoProject = useFormationStore((s) => s.resetDemoProject);
  const field = useFieldStore((s) => s.field);

  const [videoBpm, setVideoBpm] = useState(meta.bpm);
  const [recordScope, setRecordScope] = useState<'all' | 'active'>('all');
  const [recording, setRecording] = useState(false);
  const [recPct, setRecPct] = useState(0);
  const [recElapsedMs, setRecElapsedMs] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const [playerState, setPlayerState] = useState<MusicPlayerState>(() => musicPlayer.getState());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return musicPlayer.subscribe((next) => setPlayerState(next));
  }, []);

  useEffect(() => {
    if (open) {
      setVideoBpm(meta.bpm);
      setRecError(null);
    }
  }, [open, meta.bpm]);

  const { hasTransitions, effectiveActiveIdx, totalCounts, safeBpm, estimatedDurationMs } = useMemo(() => {
    const transitions = sets.length > 1;
    const effIdx = transitions && activeSetIndex === 0 ? 1 : Math.min(activeSetIndex, Math.max(0, sets.length - 1));
    const counts =
      recordScope === 'active'
        ? Math.max(1, sets[effIdx]?.counts ?? 1)
        : transitions
        ? sets.slice(1).reduce((sum, st) => sum + Math.max(1, st.counts), 0)
        : Math.max(1, sets[0]?.counts ?? 1);
    const clampedBpm = Math.max(40, Math.min(240, Number(videoBpm) || meta.bpm || 96));
    return {
      hasTransitions: transitions,
      effectiveActiveIdx: effIdx,
      totalCounts: counts,
      safeBpm: clampedBpm,
      estimatedDurationMs: Math.round((counts / clampedBpm) * 60_000),
    };
  }, [sets, activeSetIndex, recordScope, videoBpm, meta.bpm]);

  if (!open) return null;

  const handleExportVideo = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setRecording(true);
    setRecPct(0);
    setRecElapsedMs(0);
    setRecError(null);
    try {
      const { blob, ext } = await onRecordVideo(
        safeBpm,
        (pct, elapsedMs) => {
          setRecPct(pct);
          setRecElapsedMs(elapsedMs);
        },
        recordScope,
        controller.signal
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const scopeLabel = recordScope === 'active' ? `Step${effectiveActiveIdx + 1}` : 'SemuaStep';
      a.download = `Vafor3d_${scopeLabel}_${safeBpm}BPM.${ext}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Gagal merekam video simulasi.');
    } finally {
      abortRef.current = null;
      setRecording(false);
    }
  };

  const handleStopRecording = () => {
    abortRef.current?.abort();
  };

  const handleExportJSON = () => {
    const raw = exportProjectJSON();
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Vafor3d_${meta.title.replace(/\s+/g, '_')}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      importProjectJSON(String(reader.result));
      onClose();
    };
    reader.readAsText(file);
  };

  const handleMusicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const url = URL.createObjectURL(file);
    const placeholderPeaks = Array.from({ length: 96 }, (_, i) =>
      Math.min(0.9, 0.25 + 0.35 * Math.abs(Math.sin(i * 0.45)))
    );
    setMusicTrack(url, file.name, placeholderPeaks);

    const store = useFormationStore.getState();
    const playPromise = musicPlayer.loadAndPlay(url, {
      loop: store.preferences.loopPlayback,
      playbackRate: store.playbackSpeed,
    });

    const [{ peaks }, started] = await Promise.all([
      decodeAudioPeaks(file, 96, url),
      playPromise,
    ]);
    if (useFormationStore.getState().musicUrl === url) {
      setMusicTrack(url, file.name, peaks);
    }
    if (started) {
      setToast(`Memutar lagu: ${file.name}`);
    }
  };

  const handleMusicSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!musicUrl || playerState.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    musicPlayer.seek(ratio * playerState.duration);
  };

  const handleRemoveMusic = () => {
    musicPlayer.clear();
    setMusicTrack(null, null, []);
    setToast('Musik iringan dihapus.');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-slate-950 border border-slate-700 rounded-lg shadow-2xl overflow-hidden text-slate-100">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold">Ekspor &amp; Manajemen Proyek</h2>
            <p className="text-xs text-slate-400">Semua proses berjalan 100% lokal (offline-first) di browser Anda.</p>
          </div>
          <button
            type="button"
            disabled={recording}
            onClick={onClose}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          {/* Project Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-slate-400">
              Judul Proyek
              <input
                type="text"
                value={meta.title}
                onChange={(e) => setMeta({ title: e.target.value })}
                className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1 text-slate-400">
              Nama Pasukan / Sekolah
              <input
                type="text"
                value={meta.teamName}
                onChange={(e) => setMeta({ teamName: e.target.value })}
                className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-100"
              />
            </label>
          </div>

          {/* PDF Exports */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => exportFormationSheetsPDF(meta, members, sets, field)}
              className="flex items-start gap-3 p-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-left cursor-pointer"
            >
              <FileText className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-slate-100">Lembar Formasi PDF (A4)</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Plot arena setiap set lengkap dengan audit jarak &amp; batas.</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => exportDotBookPDF(members, meta, sets, field, 'a4-2up')}
              className="flex items-start gap-3 p-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-left cursor-pointer"
            >
              <Download className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-slate-100">Semua Dot Book PDF</div>
                <div className="text-[11px] text-slate-400 mt-0.5">2 kartu per A4 siap potong untuk seluruh {members.length} personel.</div>
              </div>
            </button>
          </div>

          {/* Video + Metronome Export (F-4.2) */}
          <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-semibold text-slate-200">
                <Film className="w-4 h-4 text-amber-400" />
                Rekam Video Simulasi + Metronom (F-4.2)
              </div>
              <label className="flex items-center gap-1.5 font-mono-tabular text-slate-300">
                Tempo
                <input
                  type="number"
                  min={40}
                  max={240}
                  disabled={recording}
                  value={videoBpm}
                  onChange={(e) => setVideoBpm(Number(e.target.value))}
                  onBlur={() => setVideoBpm(safeBpm)}
                  className="w-16 px-2 py-1 bg-slate-950 border border-slate-700 rounded text-right disabled:opacity-50"
                />
                BPM
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-400 mr-1">Rentang:</span>
              <button
                type="button"
                disabled={recording}
                onClick={() => setRecordScope('all')}
                className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                  recordScope === 'all'
                    ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Semua Step ({hasTransitions ? `1→${sets.length}` : '1'})
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={() => setRecordScope('active')}
                className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                  recordScope === 'active'
                    ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Step {effectiveActiveIdx + 1} Saja
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded bg-slate-950/90 border border-slate-800 font-mono-tabular text-[11px]">
              <span className="text-slate-300">
                Total <strong className="text-white">{totalCounts}</strong> hit ·{' '}
                <strong className="text-white">{safeBpm}</strong> BPM
              </span>
              <span className="text-amber-300 font-semibold">
                Durasi {formatDurationDetail(estimatedDurationMs)}
              </span>
            </div>

            <p className="text-[11px] text-slate-400">
              Tanpa batas durasi 6 detik. Hasil rekaman menyesuaikan penuh total jumlah hitungan dan Tempo aktif, lengkap dengan klik metronom yang sinkron 1:1.
            </p>

            {recError && <div className="text-[11px] text-red-400">{recError}</div>}

            <div className="flex flex-wrap items-center gap-3">
              {!recording ? (
                <button
                  type="button"
                  onClick={handleExportVideo}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 rounded font-semibold text-white cursor-pointer"
                >
                  Mulai Rekam Video ({formatMmSs(estimatedDurationMs)})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-500 rounded font-semibold text-white cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Hentikan &amp; Simpan
                  </button>
                  <div className="flex-1 min-w-[160px] space-y-1">
                    <div className="flex justify-between font-mono-tabular text-[10px] text-slate-300">
                      <span>Merekam {formatMmSs(recElapsedMs)} / {formatMmSs(estimatedDurationMs)}</span>
                      <span>{recPct}%</span>
                    </div>
                    <div className="h-2 bg-slate-800 rounded overflow-hidden">
                      <div className="h-full bg-amber-500 transition-all" style={{ width: `${recPct}%` }} />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Music Mode & Waveform (F-4.3) */}
          <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-200">
                <Music className="w-4 h-4 text-sky-400" />
                Music Mode &amp; Waveform (F-4.3)
              </div>
              <label className="px-3 py-1 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer font-medium">
                {musicName ? 'Ganti Audio MP3/WAV' : 'Impor Audio MP3/WAV'}
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
                  onChange={handleMusicUpload}
                  className="hidden"
                />
              </label>
            </div>
            {playerState.error && (
              <div className="px-2.5 py-1.5 rounded bg-red-950/70 border border-red-500/40 text-[11px] text-red-200">
                {playerState.error}
              </div>
            )}
            {musicName ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] text-sky-300 truncate font-medium">
                    {playerState.isPlaying ? 'Memutar: ' : 'Terpasang: '}
                    {musicName}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono-tabular text-slate-400">
                      {formatAudioTime(playerState.currentTime)} / {formatAudioTime(playerState.duration)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void musicPlayer.togglePlay()}
                      className="p-1 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#082F49] cursor-pointer"
                      title={playerState.isPlaying ? 'Jeda lagu' : 'Putar lagu'}
                    >
                      {playerState.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveMusic}
                      className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-red-400 cursor-pointer"
                      title="Hapus lagu"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div
                  onClick={handleMusicSeek}
                  className="h-10 flex items-end gap-0.5 bg-slate-950 p-1.5 rounded cursor-pointer"
                  title="Klik untuk melompat ke posisi lagu"
                >
                  {musicPeaks.map((pk, idx) => {
                    const ratio =
                      playerState.duration > 0
                        ? Math.max(0, Math.min(1, playerState.currentTime / playerState.duration))
                        : 0;
                    const isPlayed = ratio > 0 && (idx + 0.5) / Math.max(1, musicPeaks.length) <= ratio;
                    return (
                      <div
                        key={idx}
                        className={`flex-1 rounded-sm transition-colors ${
                          isPlayed ? 'bg-[#38BDF8]' : 'bg-slate-700/90'
                        }`}
                        style={{ height: `${Math.max(8, Math.round(pk * 100))}%` }}
                      />
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Unggah musik iringan untuk langsung memutar dan melihat gelombang suara sinkronisasi ketukan.
              </p>
            )}
          </div>

          {/* Backup JSON / Reset */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={handleExportJSON}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              Cadangkan JSON
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Pulihkan JSON
              <input type="file" accept="application/json" onChange={handleImportJSON} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => {
                resetDemoProject();
                onClose();
              }}
              className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 text-red-400 hover:text-red-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Data Contoh
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
