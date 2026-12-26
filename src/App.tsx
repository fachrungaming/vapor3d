import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Armchair, ArrowDown, ArrowUp, Eye, X } from 'lucide-react';
import { ArrangeUsDock } from './components/ArrangeUsDock';
import { CameraWallPanel } from './components/CameraWallPanel';
import { Canvas2DEditor } from './components/Canvas2DEditor';
import { DotBookPanel } from './components/DotBookPanel';
import { ExportModal } from './components/ExportModal';
import { FloatingAudioPanel } from './components/FloatingAudioPanel';
import { LaptopScreenOverlay } from './components/LaptopScreenOverlay';
import { NewFormationModal } from './components/NewFormationModal';
import { ShareViewerPanel } from './components/ShareViewerPanel';
import { TopBar } from './components/TopBar';
import { metronome } from './lib/metronome';
import { musicPlayer } from './lib/musicPlayer';
import { decodeShareLinkFromHash } from './lib/shareLink';
import type { CameraPreset } from './lib/types';
import {
  useCameraStore,
  useFieldStore,
  useFormationStore,
  useHologramStore,
} from './store/useVaforStore';
import {
  VaforSceneManager,
  type DragHudState,
  type FloorPovState,
  type LaptopPopoutPayload,
} from './three/VaforSceneManager';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<VaforSceneManager | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [newFormationOpen, setNewFormationOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [dragHud, setDragHud] = useState<DragHudState | null>(null);
  const [floorPov, setFloorPov] = useState<FloorPovState | null>(null);
  const [laptopPopout, setLaptopPopout] = useState<LaptopPopoutPayload | null>(null);
  const [laptopCloseReqId, setLaptopCloseReqId] = useState(0);
  const recordingRef = useRef<{ active: boolean; stopAfterCurrentStep: boolean }>({
    active: false,
    stopAfterCurrentStep: false,
  });

  const activeTab = useCameraStore((s) => s.activeTab);
  const preset = useCameraStore((s) => s.preset);
  const presetTrigger = useCameraStore((s) => s.presetTrigger);
  const lighting = useCameraStore((s) => s.lighting);
  const tourActive = useCameraStore((s) => s.tourActive);
  const videotronMode = useCameraStore((s) => s.videotronMode);
  const setActiveTab = useCameraStore((s) => s.setActiveTab);
  const toggleControlsHidden = useCameraStore((s) => s.toggleControlsHidden);
  const toggleTour = useCameraStore((s) => s.toggleTour);

  const field = useFieldStore((s) => s.field);

  const meta = useFormationStore((s) => s.meta);
  const members = useFormationStore((s) => s.members);
  const sets = useFormationStore((s) => s.sets);
  const activeSetIndex = useFormationStore((s) => s.activeSetIndex);
  const selectedMemberIds = useFormationStore((s) => s.selectedMemberIds);
  const highlightMemberId = useFormationStore((s) => s.highlightMemberId);
  const layers = useFormationStore((s) => s.layers);
  const transitionProgress = useFormationStore((s) => s.transitionProgress);
  const isPlaying = useFormationStore((s) => s.isPlaying);
  const metronomeEnabled = useFormationStore((s) => s.metronomeEnabled);
  const readOnlyViewer = useFormationStore((s) => s.readOnlyViewer);
  const preferences = useFormationStore((s) => s.preferences);
  const toastMessage = useFormationStore((s) => s.toastMessage);
  const setToast = useFormationStore((s) => s.setToast);
  const exitReadOnlyViewer = useFormationStore((s) => s.exitReadOnlyViewer);

  const holoEnabled = useHologramStore((s) => s.enabled);
  const holoScale = useHologramStore((s) => s.scale);
  const holoAutoRotate = useHologramStore((s) => s.autoRotate);
  const holoShowLabels = useHologramStore((s) => s.showLabels);

  useEffect(() => {
    const shared = decodeShareLinkFromHash();
    if (shared) {
      useFormationStore.getState().enterReadOnlyViewer(shared);
      useFormationStore.getState().setToast('Mode Browser Link Viewer (read-only) aktif.');
    } else {
      useFormationStore.getState().loadFromLocalStorage();
    }
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;
    const manager = new VaforSceneManager(mountRef.current, {
      onSelectMember: (memberId, multi) => {
        useFormationStore.getState().selectMember(memberId, multi);
        const m = useFormationStore.getState().members.find((x) => x.id === memberId);
        if (m) {
          useFormationStore
            .getState()
            .setToast(`Terpilih: ${m.label || m.code}${m.name ? ` — ${m.name}` : ''} · Tahan untuk geser`);
        }
      },
      onVideotronClick: () => {
        const curr = useCameraStore.getState().videotronMode;
        const order = ['split', 'canvas', 'cameras', 'audit'] as const;
        const next = order[(order.indexOf(curr) + 1) % order.length];
        useCameraStore.getState().setVideotronMode(next);
        useFormationStore.getState().setToast(`Videotron fokus: ${next.toUpperCase()}`);
      },
      onLaptopScreenClick: (payload) => setLaptopPopout(payload),
      onFloorPovChange: (pov) => setFloorPov(pov),
      onDragHud: (hud) => setDragHud(hud),
      onDragMove: (setId, targetPositions, delta, baseSets) => {
        const store = useFormationStore.getState();
        store.applyBatchMove(setId, targetPositions, delta, store.preferences.applyDeltaToNext, true, baseSets);
      },
      onDragCommit: (setId, targetPositions, delta, baseSets, batchCount) => {
        const store = useFormationStore.getState();
        const propagate = store.preferences.applyDeltaToNext;
        store.applyBatchMove(setId, targetPositions, delta, propagate, true, baseSets);
        store.commitDragHistory(baseSets);
        store.setToast(
          batchCount > 1
            ? `${batchCount} peserta digeser${propagate ? ' (+step berikutnya)' : ''}.`
            : `Posisi diperbarui${propagate ? ' (+step berikutnya)' : ''}.`
        );
      },
      onContextLost: () => setContextLost(true),
    });
    managerRef.current = manager;
    return () => {
      manager.dispose();
      managerRef.current = null;
    };
  }, []);

  useEffect(() => {
    managerRef.current?.sync({
      meta,
      field,
      members,
      sets,
      activeSetIndex,
      selectedMemberIds,
      highlightMemberId,
      layers,
      progress: transitionProgress,
      isPlaying,
      lighting,
      hologramEnabled: holoEnabled,
      hologramScale: holoScale,
      hologramAutoRotate: holoAutoRotate,
      hologramShowLabels: holoShowLabels,
      videotronMode,
      snapToGrid: preferences.snapToGrid,
      snapToCenterAxis: preferences.snapToCenterAxis,
      applyDeltaToNext: preferences.applyDeltaToNext,
      readOnlyViewer,
    });
  }, [
    meta,
    field,
    members,
    sets,
    activeSetIndex,
    selectedMemberIds,
    highlightMemberId,
    layers,
    transitionProgress,
    isPlaying,
    lighting,
    holoEnabled,
    holoScale,
    holoAutoRotate,
    holoShowLabels,
    videotronMode,
    preferences.snapToGrid,
    preferences.snapToCenterAxis,
    preferences.applyDeltaToNext,
    readOnlyViewer,
  ]);

  useEffect(() => {
    if (presetTrigger > 0) {
      managerRef.current?.flyToPreset(preset);
    }
  }, [preset, presetTrigger]);

  useEffect(() => {
    managerRef.current?.setTourActive(tourActive);
  }, [tourActive]);

  useEffect(() => {
    if (activeTab !== 'ruang3d' && activeTab !== 'kamera' && floorPov) {
      managerRef.current?.exitFloorPov(false);
    }
  }, [activeTab, floorPov]);

  const playbackSpeed = useFormationStore((s) => s.playbackSpeed);
  const musicUrl = useFormationStore((s) => s.musicUrl);
  const prevIsPlayingRef = useRef(isPlaying);

  useEffect(() => {
    metronome.setEnabled(metronomeEnabled);
  }, [metronomeEnabled]);

  useEffect(() => {
    musicPlayer.setLoop(preferences.loopPlayback);
  }, [preferences.loopPlayback]);

  useEffect(() => {
    musicPlayer.setPlaybackRate(playbackSpeed);
  }, [playbackSpeed]);

  useEffect(() => {
    const wasPlaying = prevIsPlayingRef.current;
    prevIsPlayingRef.current = isPlaying;
    if (recordingRef.current.active || !musicUrl) return;
    if (isPlaying && !wasPlaying) {
      void musicPlayer.play();
    } else if (!isPlaying && wasPlaying) {
      musicPlayer.pause();
    }
  }, [isPlaying, musicUrl]);

  useEffect(() => {
    if (!isPlaying) return;
    let lastTs = performance.now();
    let lastBeatInt = -1;
    let raf = 0;
    const step = (ts: number) => {
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;
      const store = useFormationStore.getState();
      const curr = store.sets[store.activeSetIndex];
      if (!curr) return;
      const beatsPerSec = (store.meta.bpm / 60) * store.playbackSpeed;
      const totalCounts = Math.max(1, curr.counts);
      const nextP = store.transitionProgress + (dt * beatsPerSec) / totalCounts;

      const currBeat = Math.floor(Math.min(0.999, nextP) * totalCounts);
      if (currBeat !== lastBeatInt) {
        lastBeatInt = currBeat;
        metronome.playBeat(currBeat % 4 === 0, recordingRef.current.active);
      }

      if (nextP >= 1) {
        if (recordingRef.current.active && recordingRef.current.stopAfterCurrentStep) {
          store.setTransitionProgress(1);
          store.setIsPlaying(false);
          return;
        }
        if (store.activeSetIndex < store.sets.length - 1) {
          store.setActiveSetIndex(store.activeSetIndex + 1);
          store.setTransitionProgress(0);
          lastBeatInt = -1;
        } else if (!recordingRef.current.active && store.preferences.loopPlayback) {
          store.setActiveSetIndex(Math.min(1, store.sets.length - 1));
          store.setTransitionProgress(0);
          lastBeatInt = -1;
        } else {
          store.setTransitionProgress(1);
          store.setIsPlaying(false);
          return;
        }
      } else {
        store.setTransitionProgress(nextP);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        useFormationStore.getState().undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        useFormationStore.getState().redo();
      } else if (e.key === 'h' || e.key === 'H') {
        toggleControlsHidden();
      } else if (e.key === 'c' || e.key === 'C') {
        toggleTour();
      } else if (e.code === 'Space') {
        e.preventDefault();
        useFormationStore.getState().togglePlay();
      } else if (e.key === 'Escape') {
        if (laptopPopout) {
          setLaptopCloseReqId((id) => id + 1);
        } else if (floorPov?.seated && activeTab === 'ruang3d') {
          managerRef.current?.standUpFromChair();
        } else if (floorPov && activeTab === 'ruang3d') {
          managerRef.current?.exitFloorPov(true);
        } else if (activeTab !== 'ruang3d') {
          setActiveTab('ruang3d');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, floorPov, laptopPopout, setActiveTab, toggleControlsHidden, toggleTour]);

  useEffect(() => {
    managerRef.current?.setLaptopOverlayOpen(Boolean(laptopPopout));
  }, [laptopPopout]);

  useEffect(() => {
    if (laptopPopout && (activeTab !== 'ruang3d' || !floorPov?.active || floorPov.floor !== 2)) {
      setLaptopPopout(null);
    }
  }, [activeTab, floorPov, laptopPopout]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage, setToast]);

  const captureSnapshot = useCallback((camPreset: CameraPreset) => {
    return managerRef.current?.captureCameraSnapshot(camPreset, 384, 216) ?? '';
  }, []);

  const handleRecordVideo = useCallback(
    async (
      bpm: number,
      onProgress: (pct: number, elapsedMs: number) => void,
      scope: 'all' | 'active',
      stopSignal?: AbortSignal
    ) => {
      if (!managerRef.current) throw new Error('3D scene belum siap.');
      setActiveTab('ruang3d');

      const store = useFormationStore.getState();
      const safeBpm = Math.max(40, Math.min(240, bpm));
      const prevBpm = store.meta.bpm;
      const prevSpeed = store.playbackSpeed;
      const prevLoop = store.preferences.loopPlayback;
      const prevSetIndex = store.activeSetIndex;
      const hasTransitions = store.sets.length > 1;

      const startSetIndex =
        scope === 'active'
          ? hasTransitions && prevSetIndex === 0
            ? 1
            : prevSetIndex
          : hasTransitions
          ? 1
          : 0;

      const totalCounts =
        scope === 'active'
          ? Math.max(1, store.sets[startSetIndex]?.counts ?? 1)
          : hasTransitions
          ? store.sets.slice(1).reduce((sum, st) => sum + Math.max(1, st.counts), 0)
          : Math.max(1, store.sets[0]?.counts ?? 1);

      const durationMs = Math.round((totalCounts / safeBpm) * 60_000);

      // Sync temporary playback tempo to recording BPM without persisting over project metadata
      useFormationStore.setState((s) => ({
        meta: { ...s.meta, bpm: safeBpm },
        playbackSpeed: 1,
        preferences: { ...s.preferences, loopPlayback: false },
        activeSetIndex: startSetIndex,
        transitionProgress: 0,
        isPlaying: false,
      }));

      recordingRef.current = {
        active: true,
        stopAfterCurrentStep: scope === 'active',
      };

      try {
        return await managerRef.current.recordVideoWithMetronome(
          safeBpm,
          () => {
            if (hasTransitions) {
              useFormationStore.getState().setIsPlaying(true);
            }
          },
          onProgress,
          durationMs,
          {
            stopSignal,
            manageMetronome: !hasTransitions,
          }
        );
      } finally {
        recordingRef.current = { active: false, stopAfterCurrentStep: false };
        useFormationStore.setState((s) => ({
          isPlaying: false,
          meta: { ...s.meta, bpm: prevBpm },
          playbackSpeed: prevSpeed,
          preferences: { ...s.preferences, loopPlayback: prevLoop },
        }));
      }
    },
    [setActiveTab]
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Persistent isolated 3D WebGL Mount */}
      <div ref={mountRef} className="fixed inset-0 top-14 bg-slate-950" />

      {contextLost && (
        <div className="fixed inset-0 top-14 z-40 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center">
          <h2 className="font-display text-2xl font-bold text-white">Koneksi WebGL Terputus</h2>
          <p className="text-sm text-slate-400 mt-2 max-w-md">
            Silakan gunakan tab Kanvas 2D atau muat ulang halaman untuk memulihkan simulasi 3D.
          </p>
        </div>
      )}

      {/* Minimal Top Bar */}
      <TopBar
        onOpenExport={() => setExportOpen(true)}
        onOpenNewFormation={() => setNewFormationOpen(true)}
      />

      {/* Top-center overlays: Read-only banner & Floor 1 / 2 POV via Lift switcher */}
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 pointer-events-none">
        {readOnlyViewer && (
          <div className="pointer-events-auto flex items-center gap-3 px-4 py-1.5 rounded-md bg-amber-600 text-white text-xs font-medium shadow-lg">
            <span>Mode Browser Link Viewer (Read-Only)</span>
            <button
              type="button"
              onClick={exitReadOnlyViewer}
              className="underline font-semibold cursor-pointer"
            >
              Keluar
            </button>
          </div>
        )}

        {activeTab === 'ruang3d' && floorPov?.active && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-slate-950/88 border border-sky-400/45 shadow-xl text-xs text-slate-100">
            <span className="inline-flex items-center gap-1.5 px-1.5 text-[11px] font-semibold text-sky-300">
              <Eye className="w-3.5 h-3.5" />
              POV
            </span>

            <button
              type="button"
              disabled={Boolean(floorPov?.riding)}
              onClick={() => managerRef.current?.goToFloorPov(1)}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                floorPov?.active && floorPov.floor === 1 && !floorPov.riding
                  ? 'bg-[#38BDF8] text-[#082F49]'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80'
              }`}
              title={floorPov?.active && floorPov.floor === 2 ? 'Turun ke Lantai 1 lewat Lift' : 'Masuk POV Lantai 1'}
            >
              {floorPov?.active && floorPov.floor === 2 && !floorPov.riding && (
                <ArrowDown className="w-3 h-3 text-sky-300" />
              )}
              Lt. 1
            </button>

            <button
              type="button"
              disabled={Boolean(floorPov?.riding)}
              onClick={() => managerRef.current?.goToFloorPov(2)}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                floorPov?.active && floorPov.floor === 2 && !floorPov.riding
                  ? 'bg-[#38BDF8] text-[#082F49]'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80'
              }`}
              title={floorPov?.active && floorPov.floor === 1 ? 'Naik ke Lantai 2 lewat Lift' : 'Masuk POV Lantai 2 (Mezanin)'}
            >
              {floorPov?.active && floorPov.floor === 1 && !floorPov.riding && (
                <ArrowUp className="w-3 h-3 text-sky-300" />
              )}
              Lt. 2
            </button>

            {floorPov?.riding && (
              <span className="px-2 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-[10px] font-medium text-sky-200 animate-pulse">
                {floorPov.phase === 'to_lift' && 'Menuju Lift...'}
                {floorPov.phase === 'wait_doors' && 'Membuka pintu Lift...'}
                {floorPov.phase === 'enter_lift' && 'Masuk ke dalam Lift...'}
                {floorPov.phase === 'close_doors' && 'Menutup pintu Lift...'}
                {floorPov.phase === 'ride_vertical' &&
                  (floorPov.targetFloor === 2 ? 'Naik Lift ke Lantai 2...' : 'Turun Lift ke Lantai 1...')}
                {floorPov.phase === 'open_doors' && 'Tiba! Membuka pintu Lift...'}
                {floorPov.phase === 'exit_lift' && 'Keluar dari Lift...'}
                {floorPov.phase === 'to_vantage' && `Menuju sudut pandang Lt. ${floorPov.targetFloor}...`}
              </span>
            )}

            {floorPov?.active && !floorPov.riding && (
              <>
                {floorPov.seated && (
                  <button
                    type="button"
                    onClick={() => managerRef.current?.standUpFromChair()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-200 text-[11px] font-semibold cursor-pointer transition-colors"
                    title="Berdiri dari kursi (Esc atau WASD)"
                  >
                    <Armchair className="w-3 h-3 text-sky-300" />
                    <span>{floorPov.seatLabel ?? 'Duduk'}</span>
                    <span className="ml-1 pl-1.5 border-l border-sky-400/30 text-white">
                      Berdiri
                    </span>
                  </button>
                )}
                <span className="hidden md:inline text-[10px] text-slate-400 pl-1.5 border-l border-slate-700/80">
                  {floorPov.floor === 2
                    ? 'Klik kursi duduk · Klik layar laptop · Klik lantai pindah'
                    : 'Klik lantai pindah · Seret menoleh · WASD jalan'}
                </span>
                <button
                  type="button"
                  onClick={() => managerRef.current?.exitFloorPov(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer transition-colors"
                  title="Keluar dari mode POV (Esc)"
                >
                  <X className="w-3 h-3" />
                  Keluar
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Quiet Toast Notification */}
      {toastMessage && (
        <div className="fixed top-18 right-4 z-40 px-3.5 py-2 rounded-md bg-slate-900/95 border border-slate-700 text-xs text-slate-100 shadow-lg">
          {toastMessage}
        </div>
      )}

      {/* Live 3D Press-and-Hold Drag Coordinate HUD */}
      {dragHud && activeTab === 'ruang3d' && (
        <div
          className={`fixed z-40 pointer-events-none px-3 py-2 rounded-lg border shadow-xl text-[11px] font-mono-tabular ${
            dragHud.warning === 'collision' || dragHud.warning === 'boundary'
              ? 'bg-red-950/95 border-red-500 text-red-100'
              : dragHud.warning === 'step'
              ? 'bg-amber-950/95 border-amber-500 text-amber-100'
              : 'bg-slate-950/95 border-sky-400/80 text-slate-100'
          }`}
          style={{
            left: Math.min(window.innerWidth - 230, Math.max(12, dragHud.screenX + 18)),
            top: Math.max(66, dragHud.screenY - 82),
          }}
        >
          <div className="font-sans font-bold text-xs flex items-center gap-1.5">
            <span>{dragHud.code}</span>
            {dragHud.batchCount > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-400/50 text-sky-200 text-[10px]">
                +{dragHud.batchCount - 1} grup
              </span>
            )}
            {dragHud.isHolding && (
              <span className="text-[10px] font-normal text-slate-300">Tahan...</span>
            )}
          </div>
          <div className="mt-0.5">
            X: {dragHud.x.toFixed(2)} m · Y: {dragHud.y.toFixed(2)} m
          </div>
          <div className="text-slate-300">
            {(dragHud.x / Math.max(0.1, field.gridStep)).toFixed(1)}, {(dragHud.y / Math.max(0.1, field.gridStep)).toFixed(1)} lkh
            {dragHud.distFromPrev > 0.04 && ` · Δ ${dragHud.stepsFromPrev.toFixed(1)} lkh`}
          </div>
          {(dragHud.snappedAxisX || dragHud.snappedAxisY) && (
            <div className="text-sky-300 font-semibold mt-0.5">
              Snap sumbu tengah ({dragHud.snappedAxisX && dragHud.snappedAxisY ? '×' : dragHud.snappedAxisX ? 'X=0' : 'Y=0'})
            </div>
          )}
          {dragHud.propagateToNext && dragHud.isDragging && (
            <div className="text-sky-300 font-semibold mt-0.5">Propagasi ke step berikutnya aktif</div>
          )}
          {dragHud.warning === 'collision' && (
            <div className="text-red-300 font-semibold mt-0.5">! Peringatan tabrakan</div>
          )}
          {dragHud.warning === 'boundary' && (
            <div className="text-red-300 font-semibold mt-0.5">! Melewati batas arena</div>
          )}
          {dragHud.warning === 'step' && (
            <div className="text-amber-300 font-semibold mt-0.5">Langkah terlalu lebar</div>
          )}
        </div>
      )}

      {/* Tabbed Functional Workspaces */}
      {activeTab === 'kanvas2d' && (
        <Canvas2DEditor
          onOpenProjects={() => setNewFormationOpen(true)}
          onOpenExport={() => setExportOpen(true)}
        />
      )}
      {activeTab === 'dotbook' && <DotBookPanel />}
      {activeTab === 'kamera' && (
        <CameraWallPanel
          captureSnapshot={captureSnapshot}
          floorPov={floorPov}
          onEnterFloorPov={(floor) => managerRef.current?.goToFloorPov(floor)}
          onExitFloorPov={() => managerRef.current?.exitFloorPov(true)}
        />
      )}
      {activeTab === 'bagikan' && <ShareViewerPanel />}

      {/* 10-Control ArrangeUs-Mapped Bottom Toolbar + Draggable Timeline & Undo/Redo */}
      {(activeTab === 'ruang3d' || activeTab === 'kanvas2d') && (
        <ArrangeUsDock
          onOpenNewFormation={() => setNewFormationOpen(true)}
          onOpenExport={() => setExportOpen(true)}
        />
      )}

      {/* Floating Audio Sync & Metronome Button (Right) */}
      {(activeTab === 'ruang3d' || activeTab === 'kanvas2d') && <FloatingAudioPanel />}

      {/* Modals */}
      <NewFormationModal
        open={newFormationOpen}
        onClose={() => setNewFormationOpen(false)}
      />
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onRecordVideo={handleRecordVideo}
      />

      {/* Animated Laptop Screen Pop-out Overlay (POV Lt. 2) */}
      <LaptopScreenOverlay
        popout={laptopPopout}
        getSourceCanvas={() => managerRef.current?.getVideotronCanvas() ?? null}
        forceRefreshSource={() => managerRef.current?.forceRefreshVideotron()}
        videotronMode={videotronMode}
        onChangeMode={(mode) => useCameraStore.getState().setVideotronMode(mode)}
        isPlaying={isPlaying}
        onTogglePlay={() => useFormationStore.getState().togglePlay()}
        onCloseComplete={() => setLaptopPopout(null)}
        closeRequestId={laptopCloseReqId}
      />
    </div>
  );
}
