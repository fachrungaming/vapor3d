import React, { useEffect, useState } from 'react';
import { Maximize2, RefreshCw } from 'lucide-react';
import type { CameraPreset } from '../lib/types';
import { useCameraStore } from '../store/useVaforStore';

interface CameraWallPanelProps {
  captureSnapshot: (preset: CameraPreset) => string;
}

const WALL_CAMERAS: { id: CameraPreset; title: string; subtitle: string }[] = [
  { id: 'mezanin', title: 'Mezanin Tengah', subtitle: 'Pantau Utama Pelatih (L2)' },
  { id: 'danton', title: 'Lapangan Depan', subtitle: 'Perspektif Danton' },
  { id: 'drone', title: 'Sudut Atas (Drone)', subtitle: 'Evaluasi Saf & Banjar' },
  { id: 'sayapKiri', title: 'Sayap Kiri Mezanin', subtitle: 'Kontrol Kelurusan Kiri' },
  { id: 'sayapKanan', title: 'Sayap Kanan Mezanin', subtitle: 'Kontrol Kelurusan Kanan' },
  { id: 'backstage', title: 'Area Backstage', subtitle: 'Daerah Persiapan Masuk' },
];

export const CameraWallPanel: React.FC<CameraWallPanelProps> = ({ captureSnapshot }) => {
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
