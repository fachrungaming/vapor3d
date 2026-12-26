import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Maximize2, RefreshCw, X } from 'lucide-react';
import type { CameraPreset } from '../lib/types';
import type { FloorPovState } from '../three/VaforSceneManager';
import { useCameraStore } from '../store/useVaforStore';

interface CameraWallPanelProps {
  captureSnapshot: (preset: CameraPreset) => string;
  floorPov: FloorPovState | null;
  onEnterFloorPov: (floor: 1 | 2) => void;
  onExitFloorPov: () => void;
}

const WALL_CAMERAS: { id: CameraPreset; title: string; subtitle: string }[] = [
  { id: 'mezanin', title: 'Mezanin Tengah', subtitle: 'Pantau Utama Pelatih (L2)' },
  { id: 'danton', title: 'Lapangan Depan', subtitle: 'Perspektif Danton' },
  { id: 'drone', title: 'Sudut Atas (Drone)', subtitle: 'Evaluasi Saf & Banjar' },
  { id: 'sayapKiri', title: 'Sayap Kiri Mezanin', subtitle: 'Kontrol Kelurusan Kiri' },
  { id: 'sayapKanan', title: 'Sayap Kanan Mezanin', subtitle: 'Kontrol Kelurusan Kanan' },
  { id: 'backstage', title: 'Area Backstage', subtitle: 'Daerah Persiapan Masuk' },
];

export const CameraWallPanel: React.FC<CameraWallPanelProps> = ({
  captureSnapshot,
  floorPov,
  onEnterFloorPov,
  onExitFloorPov,
}) => {
  const [snapshots, setSnapshots] = useState<Record<string, string>>({});
  const flyToPreset = useCameraStore((s) => s.flyToPreset);
  const setActiveTab = useCameraStore((s) => s.setActiveTab);

  // Round-robin throttled snapshot capture (2-5 FPS feel without GPU stall)
  useEffect(() => {
    let idx = 0;
    const captureNext = () => {
      const cam = WALL_CAMERAS[idx % WALL_CAMERAS.length];
      const url = captureSnapshot(cam.id);
      if (url) {
        setSnapshots((prev) => ({ ...prev, [cam.id]: url }));
      }
      idx++;
    };
    // Capture initial batch quickly
    WALL_CAMERAS.forEach((cam) => {
      const url = captureSnapshot(cam.id);
      if (url) setSnapshots((prev) => ({ ...prev, [cam.id]: url }));
    });
    const timer = window.setInterval(captureNext, 850);
    return () => window.clearInterval(timer);
  }, [captureSnapshot]);

  const handleRefreshAll = () => {
    const next: Record<string, string> = {};
    WALL_CAMERAS.forEach((cam) => {
      next[cam.id] = captureSnapshot(cam.id);
    });
    setSnapshots(next);
  };

  const handleSelectFloorPov = (floor: 1 | 2) => {
    setActiveTab('ruang3d');
    onEnterFloorPov(floor);
  };

  return (
    <div className="fixed inset-0 top-14 z-20 bg-slate-950 overflow-y-auto p-6 text-slate-100">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="font-display text-3xl font-bold">Multi-POV Kamera Lapangan</h1>
            <p className="text-sm text-slate-400 mt-0.5">
              Seluruh 6 kamera arena aktif secara bergiliran. Klik kamera mana pun untuk fokus langsung di Ruang 3D.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshAll}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Segarkan Semua
          </button>
        </div>

        {/* Mode POV Lantai 1 & Lantai 2 (Naik / Turun via Lift) */}
        <div className="rounded-xl border border-sky-400/35 bg-gradient-to-r from-sky-950/50 via-slate-900/90 to-indigo-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-sky-200">
              <Eye className="w-4 h-4 text-[#38BDF8]" />
              Mode POV Lantai (via Lift)
              {floorPov?.active && (
                <span className="px-2 py-0.5 rounded-full bg-[#38BDF8]/20 border border-sky-400/40 text-[10px] font-medium text-sky-200">
                  Aktif · Lt. {floorPov.floor}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Saat di dalam POV, klik lantai untuk berpindah sudut pandang. Perpindahan antar lantai otomatis melewati Lift kaca.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={Boolean(floorPov?.riding)}
              onClick={() => handleSelectFloorPov(1)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                floorPov?.active && floorPov.floor === 1
                  ? 'bg-[#38BDF8] text-[#082F49]'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
              }`}
            >
              {floorPov?.active && floorPov.floor === 2 && <ArrowDown className="w-3.5 h-3.5 text-sky-300" />}
              POV Lt. 1
            </button>
            <button
              type="button"
              disabled={Boolean(floorPov?.riding)}
              onClick={() => handleSelectFloorPov(2)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                floorPov?.active && floorPov.floor === 2
                  ? 'bg-[#38BDF8] text-[#082F49]'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
              }`}
            >
              {floorPov?.active && floorPov.floor === 1 && <ArrowUp className="w-3.5 h-3.5 text-sky-300" />}
              POV Lt. 2
            </button>
            {floorPov?.active && (
              <button
                type="button"
                onClick={onExitFloorPov}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                Keluar POV
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {WALL_CAMERAS.map((cam) => {
            const img = snapshots[cam.id];
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => {
                  flyToPreset(cam.id);
                  setActiveTab('ruang3d');
                }}
                className="group text-left rounded-lg overflow-hidden border border-slate-800 hover:border-sky-500/80 bg-slate-900 transition-colors cursor-pointer"
              >
                <div className="relative aspect-video bg-slate-950 overflow-hidden">
                  {img ? (
                    <img src={img} alt={cam.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                      Memuat feed kamera...
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-end justify-between">
                    <div>
                      <div className="text-sm font-semibold text-white">{cam.title}</div>
                      <div className="text-[11px] text-slate-300">{cam.subtitle}</div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-emerald-400">
                      <Maximize2 className="w-3 h-3" />
                      LIVE
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
