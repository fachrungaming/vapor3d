import React from 'react';
import { Download, Plus } from 'lucide-react';
import { useCameraStore, useFormationStore } from '../store/useVaforStore';
import type { AppTab } from '../lib/types';

interface TopBarProps {
  onOpenExport: () => void;
  onOpenNewFormation: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'ruang3d', label: 'Ruang 3D' },
  { id: 'kanvas2d', label: 'Kanvas 2D' },
  { id: 'dotbook', label: 'Dot Book' },
  { id: 'kamera', label: 'Kamera' },
  { id: 'bagikan', label: 'Bagikan' },
];

export const TopBar: React.FC<TopBarProps> = ({ onOpenExport, onOpenNewFormation }) => {
  const activeTab = useCameraStore((s) => s.activeTab);
  const setActiveTab = useCameraStore((s) => s.setActiveTab);
  const readOnlyViewer = useFormationStore((s) => s.readOnlyViewer);

  return (
    <header className="fixed top-0 left-0 right-0 z-30 h-14 px-5 flex items-center justify-between gap-6 bg-slate-950/92 border-b border-slate-800/90 text-slate-100">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={() => setActiveTab('ruang3d')}
        className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus:outline-none"
      >
        Vafor3d
      </button>

      {/* Zone 2: 5 clean single-line navigation links */}
      <nav className="flex items-center gap-5 md:gap-7 overflow-x-auto no-scrollbar">
        {NAV_ITEMS.filter((item) => (!readOnlyViewer ? true : item.id !== 'bagikan')).map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative h-14 px-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-sky-500" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Project actions */}
      <div className="flex items-center gap-2 shrink-0">
        {!readOnlyViewer && (
          <button
            type="button"
            onClick={onOpenNewFormation}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Formasi
          </button>
        )}
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Ekspor
        </button>
      </div>
    </header>
  );
};
