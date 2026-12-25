import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrangeUsDock } from './components/ArrangeUsDock';
import { CameraWallPanel } from './components/CameraWallPanel';
import { Canvas2DEditor } from './components/Canvas2DEditor';
import { DotBookPanel } from './components/DotBookPanel';
import { ExportModal } from './components/ExportModal';
import { FloatingAudioPanel } from './components/FloatingAudioPanel';
import { NewFormationModal } from './components/NewFormationModal';
import { ShareViewerPanel } from './components/ShareViewerPanel';
import { TopBar } from './components/TopBar';
import { metronome } from './lib/metronome';
import { decodeShareLinkFromHash } from './lib/shareLink';
import type { CameraPreset } from './lib/types';
import {
  useCameraStore,
  useFieldStore,
  useFormationStore,
  useHologramStore,
} from './store/useVaforStore';
import { VaforSceneManager, type DragHudState } from './three/VaforSceneManager';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<VaforSceneManager | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [newFormationOpen, setNewFormationOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [dragHud, setDragHud] = useState<DragHudState | null>(null);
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
    metronome.setEnabled(metronomeEnabled);
  }, [metronomeEnabled]);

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
      } else if (e.key === 'Escape' && activeTab !== 'ruang3d') {
        setActiveTab('ruang3d');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, setActiveTab, toggleControlsHidden, toggleTour]);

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

      {/* Read-only viewer banner when opened via #viewer=... */}
      {readOnlyViewer && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-1.5 rounded-md bg-amber-600 text-white text-xs font-medium shadow-lg">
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
              : 'bg-slate-950/95 border-rose-500/80 text-slate-100'
          }`}
          style={{
            left: Math.min(window.innerWidth - 230, Math.max(12, dragHud.screenX + 18)),
            top: Math.max(66, dragHud.screenY - 82),
          }}
        >
          <div className="font-sans font-bold text-xs flex items-center gap-1.5">
            <span>{dragHud.code}</span>
            {dragHud.batchCount > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-rose-600/30 border border-rose-400/50 text-[10px]">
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
            <div className="text-rose-300 font-semibold mt-0.5">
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
      {activeTab === 'kamera' && <CameraWallPanel captureSnapshot={captureSnapshot} />}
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
    </div>
  );
}
