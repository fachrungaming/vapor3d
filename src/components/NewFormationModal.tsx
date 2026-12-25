import React, { useState } from 'react';
import { FolderOpen, Plus, Trash2, Users, X } from 'lucide-react';
import { useFormationStore } from '../store/useVaforStore';

interface NewFormationModalProps {
  open: boolean;
  onClose: () => void;
}

const PARTICIPANT_PRESETS = [
  { count: 16, label: '16 Peserta', desc: 'Formasi Standar (1–16)' },
  { count: 21, label: '21 Peserta', desc: 'Formasi Menengah (1–21)' },
  { count: 31, label: '31 Peserta', desc: 'Formasi Besar (1–31)' },
];

const FIELD_PRESETS = [
  { w: 22, h: 15, label: '22 × 15 m (Resmi)' },
  { w: 25, h: 18, label: '25 × 18 m (Besar)' },
  { w: 30, h: 20, label: '30 × 20 m (Lap. Upacara)' },
];

export const NewFormationModal: React.FC<NewFormationModalProps> = ({ open, onClose }) => {
  const createNewFormationProject = useFormationStore((s) => s.createNewFormationProject);
  const savedProjects = useFormationStore((s) => s.savedProjects);
  const currentMeta = useFormationStore((s) => s.meta);
  const switchProject = useFormationStore((s) => s.switchProject);
  const deleteProject = useFormationStore((s) => s.deleteProject);

  const [title, setTitle] = useState('');
  const [count, setCount] = useState(16);
  const [fieldPresetIdx, setFieldPresetIdx] = useState(0);
  const [bpm, setBpm] = useState(108);
  const [tab, setTab] = useState<'baru' | 'pustaka'>('baru');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fp = FIELD_PRESETS[fieldPresetIdx] ?? FIELD_PRESETS[0];
    const safeCount = Math.max(2, Math.min(60, Number(count) || 16));
    createNewFormationProject(title.trim() || `Formasi ${safeCount} Peserta`, safeCount, fp.w, fp.h, bpm);
    setTitle('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-slate-950 border border-slate-700 rounded-lg shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold">Formasi &amp; Pustaka Proyek</h2>
            <p className="text-xs text-slate-400">Buat formasi baru dengan nama dan jumlah peserta khusus.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex border-b border-slate-800 px-5 gap-6 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('baru')}
            className={`py-2.5 border-b-2 cursor-pointer transition-colors ${
              tab === 'baru' ? 'border-sky-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Tambah Formasi Baru
          </button>
          <button
            type="button"
            onClick={() => setTab('pustaka')}
            className={`py-2.5 border-b-2 cursor-pointer transition-colors ${
              tab === 'pustaka' ? 'border-sky-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Pustaka Tersimpan ({savedProjects.length})
          </button>
        </div>

        {tab === 'baru' ? (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            <label className="flex flex-col gap-1.5 text-slate-300 font-medium">
              Nama Formasi
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Variasi Pengibaran HUT RI 2026"
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-md text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-slate-300 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  Jumlah Peserta
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={count}
                    onChange={(e) => setCount(Math.max(2, Math.min(60, Number(e.target.value) || 2)))}
                    className="w-16 px-2 py-1 bg-slate-900 border border-slate-700 rounded text-right font-mono-tabular text-sm text-white"
                  />
                  <span className="text-slate-400">orang (2–60)</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PARTICIPANT_PRESETS.map((p) => (
                  <button
                    key={p.count}
                    type="button"
                    onClick={() => setCount(p.count)}
                    className={`p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
                      count === p.count
                        ? 'bg-sky-600/20 border-sky-500 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="font-semibold text-xs">{p.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{p.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex flex-col gap-1.5 text-slate-300 font-medium">
                Ukuran Lapangan Resmi
                <select
                  value={fieldPresetIdx}
                  onChange={(e) => setFieldPresetIdx(Number(e.target.value))}
                  className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-md text-slate-100 cursor-pointer"
                >
                  {FIELD_PRESETS.map((fp, i) => (
                    <option key={fp.label} value={i}>
                      {fp.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-slate-300 font-medium">
                Tempo Awal (BPM)
                <select
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-md text-slate-100 font-mono-tabular cursor-pointer"
                >
                  <option value={96}>96 BPM · Langkah Biasa</option>
                  <option value={108}>108 BPM · Langkah Tegap</option>
                  <option value={120}>120 BPM · Cepat / Variasi</option>
                </select>
              </label>
            </div>

            <p className="text-[11px] text-slate-400 bg-slate-900/70 border border-slate-800 rounded-md px-3 py-2">
              Formasi baru dimulai tanpa formasi otomatis (hanya 1 step awal di area persiapan) agar Anda bebas menyusun setiap posisi dan step secara manual.
            </p>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-500 rounded-md font-semibold text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Buat Formasi ({count} Peserta)
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-2 max-h-80 overflow-y-auto text-xs">
            {savedProjects.map((proj) => {
              const isCurr = proj.meta.id === currentMeta.id;
              return (
                <div
                  key={proj.meta.id}
                  className={`flex items-center justify-between gap-3 p-3 rounded-md border ${
                    isCurr ? 'bg-slate-800 border-sky-500/70' : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      switchProject(proj.meta.id);
                      onClose();
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 font-semibold text-white truncate">
                      <FolderOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      {proj.meta.title}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                      {proj.members.length} peserta · {proj.sets.length} set · {proj.field.width}×{proj.field.height} m · {proj.meta.bpm} BPM
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProject(proj.meta.id)}
                    className="p-1.5 text-slate-500 hover:text-red-400 cursor-pointer"
                    title="Hapus proyek"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
