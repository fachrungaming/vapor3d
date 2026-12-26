import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  Download,
  Footprints,
  LayoutGrid,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  User,
} from 'lucide-react';
import {
  buildMemberDotBook,
  computeSetHitRanges,
  formatFacing,
  formatStepAction,
} from '../lib/choreography';
import { exportDotBookPDF } from '../lib/pdfExport';
import type { FormationSet, StepAction } from '../lib/types';
import { useCameraStore, useFieldStore, useFormationStore } from '../store/useVaforStore';

const HIT_PRESETS = [4, 8, 12, 16, 24];

const STEP_TYPES: FormationSet['stepType'][] = [
  'Formasi',
  'Langkah Biasa',
  'Langkah Tegap',
  'Jalan di Tempat',
  'Haluan',
  'Melintang',
];

const CompassMini: React.FC<{ deg: number }> = ({ deg }) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  const ex = 14 + Math.cos(rad) * 10;
  const ey = 14 + Math.sin(rad) * 10;
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" className="shrink-0">
      <circle cx="14" cy="14" r="11" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />
      <line x1="14" y1="14" x2={ex} y2={ey} stroke="#ef4444" strokeWidth="2" />
      <circle cx={ex} cy={ey} r="2.2" fill="#ef4444" />
    </svg>
  );
};

function getDisplayStepTitle(rawName: string, idx: number): { main: string; subtitle: string | null } {
  const main = `Step ${idx + 1}`;
  const trimmed = rawName.trim();
  if (!trimmed) return { main, subtitle: null };
  const lower = trimmed.toLowerCase();
  if (
    lower === `step ${idx + 1}` ||
    lower === `set ${idx + 1}` ||
    lower === `formation ${idx + 1}`
  ) {
    return { main, subtitle: null };
  }
  const stripped = trimmed.replace(/^(step|set|formation)\s*\d+\s*[·\-:]\s*/i, '').trim();
  return { main, subtitle: stripped && stripped !== trimmed ? stripped : trimmed };
}

export const DotBookPanel: React.FC = () => {
  const meta = useFormationStore((s) => s.meta);
  const members = useFormationStore((s) => s.members);
  const sets = useFormationStore((s) => s.sets);
  const activeSetIndex = useFormationStore((s) => s.activeSetIndex);
  const selectedMemberIds = useFormationStore((s) => s.selectedMemberIds);
  const selectMember = useFormationStore((s) => s.selectMember);
  const addMember = useFormationStore((s) => s.addMember);
  const setActiveSetIndex = useFormationStore((s) => s.setActiveSetIndex);
  const setHighlightMemberId = useFormationStore((s) => s.setHighlightMemberId);
  const applyStepCommand = useFormationStore((s) => s.applyStepCommand);
  const clearMemberActions = useFormationStore((s) => s.clearMemberActions);
  const updateSetMeta = useFormationStore((s) => s.updateSetMeta);
  const addSet = useFormationStore((s) => s.addSet);
  const deleteSet = useFormationStore((s) => s.deleteSet);
  const undo = useFormationStore((s) => s.undo);
  const redo = useFormationStore((s) => s.redo);
  const canUndo = useFormationStore((s) => s.historyPast.length > 0);
  const canRedo = useFormationStore((s) => s.historyFuture.length > 0);
  const readOnlyViewer = useFormationStore((s) => s.readOnlyViewer);
  const field = useFieldStore((s) => s.field);
  const setActiveTab = useCameraStore((s) => s.setActiveTab);

  const [newLabel, setNewLabel] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [layout, setLayout] = useState<'a4-2up' | 'a5'>('a4-2up');
  const [editorExpanded, setEditorExpanded] = useState(true);
  const [applyScope, setApplyScope] = useState<'single' | 'all'>('single');
  const [stepCount, setStepCount] = useState<number>(1);

  const activeMember = members.find((m) => m.id === selectedMemberIds[0]) ?? members[0];

  const entries = useMemo(() => {
    if (!activeMember) return [];
    return buildMemberDotBook(activeMember.id, sets, field, meta.maxStepThreshold);
  }, [activeMember, sets, field, meta.maxStepThreshold]);

  const hitRanges = useMemo(() => computeSetHitRanges(sets), [sets]);
  const totalCounts = useMemo(
    () => sets.reduce((acc, st) => acc + Math.max(1, st.counts), 0),
    [sets]
  );

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    addMember(newLabel.trim() || undefined, undefined, newGroup.trim() || null);
    setNewLabel('');
    setNewGroup('');
  };

  const handleCommand = (setIdx: number, action: StepAction) => {
    if (readOnlyViewer || !activeMember) return;
    setActiveSetIndex(setIdx);
    const targetIds = applyScope === 'all' ? members.map((m) => m.id) : [activeMember.id];
    applyStepCommand(action, targetIds);
  };

  const handleResetActions = (setIdx: number, setId: string) => {
    if (readOnlyViewer || !activeMember) return;
    setActiveSetIndex(setIdx);
    const targetIds = applyScope === 'all' ? members.map((m) => m.id) : [activeMember.id];
    clearMemberActions(setId, targetIds);
  };

  const clampStepCount = (val: number) => {
    if (!Number.isFinite(val)) return 1;
    return Math.max(0.5, Math.min(20, Math.round(val * 2) / 2));
  };

  if (!activeMember) return null;

  return (
    <div className="fixed inset-0 top-14 z-20 bg-[#161616] flex flex-col md:flex-row overflow-hidden text-slate-100">
      {/* Left: Flat Roster List */}
      <aside className="w-full md:w-72 border-b md:border-b-0 md:border-r border-white/10 bg-[#161616] flex flex-col shrink-0 overflow-hidden max-h-56 md:max-h-none">
        <div className="p-4 border-b border-white/10">
          <h2 className="font-display text-xl font-bold text-white">
            Daftar Peserta ({members.length})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Pilih peserta untuk melihat &amp; mengedit pergerakan tiap Step.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {members.map((m) => {
            const active = m.id === activeMember.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  selectMember(m.id);
                  setHighlightMemberId(m.id);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#38BDF8]/18 border border-[#38BDF8]/50 text-white'
                    : 'border border-transparent hover:bg-white/5 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: m.color }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{m.label || m.code}</div>
                    <div className="text-[11px] text-slate-400 truncate">{m.name}</div>
                  </div>
                </div>
                {m.group && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-200 shrink-0">
                    {m.group}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {!readOnlyViewer && (
          <form onSubmit={handleAddMember} className="p-3 border-t border-white/10 space-y-2 text-xs">
            <div className="font-semibold text-slate-300 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-[#38BDF8]" /> Tambah Peserta
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder={`Label (${members.length + 1})`}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-[#222222] border border-white/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
              />
              <input
                type="text"
                placeholder="Grup"
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
                className="w-20 px-2 py-1.5 bg-[#222222] border border-white/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md font-semibold text-[#082F49] cursor-pointer"
                title="Tambah peserta baru"
              >
                +
              </button>
            </div>
          </form>
        )}
      </aside>

      {/* Right: Editable Step-by-Step Dot Book Table & PDF Export */}
      <main className="flex-1 overflow-y-auto p-4 md:p-6 bg-[#1E1E1E]">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* Header Card */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <p className="text-xs text-slate-400">
                {meta.teamName} · {meta.title} · {meta.bpm} BPM · {sets.length} Step · {totalCounts} Hit
              </p>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                Dot Book: {activeMember.label || activeMember.code} — {activeMember.name}
              </h1>
              <p className="text-xs md:text-sm text-slate-400 mt-0.5">
                {activeMember.group ? `Grup: ${activeMember.group} · ` : ''}
                Lapangan {field.width}×{field.height} m · 1 langkah = {(field.gridStep * 100).toFixed(0)} cm
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {!readOnlyViewer && (
                <div className="inline-flex items-center rounded-md border border-white/15 bg-[#141414] overflow-hidden">
                  <button
                    type="button"
                    onClick={undo}
                    disabled={!canUndo}
                    title="Undo"
                    className="px-2.5 py-2 text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-px h-5 bg-white/10" />
                  <button
                    type="button"
                    onClick={redo}
                    disabled={!canRedo}
                    title="Redo"
                    className="px-2.5 py-2 text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('kanvas2d')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#2A2A2A] hover:bg-[#353535] border border-white/10 rounded-md font-medium text-slate-100 cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-[#38BDF8]" />
                Kanvas 2D
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ruang3d')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#2A2A2A] hover:bg-[#353535] border border-white/10 rounded-md font-medium text-slate-100 cursor-pointer"
              >
                <Box className="w-3.5 h-3.5 text-sky-400" />
                Ruang 3D
              </button>

              <select
                value={layout}
                onChange={(e) => setLayout(e.target.value as 'a4-2up' | 'a5')}
                className="px-3 py-2 bg-[#141414] border border-white/15 rounded-md text-slate-200 cursor-pointer"
              >
                <option value="a4-2up">2 Kartu / Lembar A4</option>
                <option value="a5">Ukuran A5 / Saku</option>
              </select>
              <button
                type="button"
                onClick={() => exportDotBookPDF([activeMember], meta, sets, field, layout)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-500 rounded-md font-semibold text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                PDF Peserta Ini
              </button>
              <button
                type="button"
                onClick={() => exportDotBookPDF(members, meta, sets, field, layout)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2A2A2A] hover:bg-[#353535] border border-white/15 rounded-md font-semibold text-slate-100 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                PDF Semua ({members.length})
              </button>
            </div>
          </div>

          {/* Info hint bar */}
          {!readOnlyViewer && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Klik baris <strong className="text-slate-200">Step</strong> untuk mengedit jumlah langkah, arah hadap, balik kanan, serong, atau jalan di tempat (JDT). Perubahan otomatis sinkron dengan Kanvas 2D &amp; Ruang 3D.
              </span>
              <button
                type="button"
                onClick={() => {
                  addSet(sets.length - 1);
                  setEditorExpanded(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#38BDF8]/50 bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 text-[#7DD3FC] font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add step
              </button>
            </div>
          )}

          {/* Chronological Step Table */}
          <div className="overflow-x-auto border border-white/10 rounded-xl bg-[#161616]">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#121212] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-3 px-4 font-semibold">Step</th>
                  <th className="py-3 px-3 font-semibold text-right">Hit</th>
                  <th className="py-3 px-3 font-semibold text-right">Koordinat (X, Y)</th>
                  <th className="py-3 px-3 font-semibold text-right">Jarak / Langkah</th>
                  <th className="py-3 px-3 font-semibold">Arah Hadap</th>
                  <th className="py-3 px-4 font-semibold">Aba-aba / Catatan</th>
                  {!readOnlyViewer && <th className="py-3 px-3 font-semibold text-right w-20">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {entries.map((e, i) => {
                  const st = sets[i];
                  if (!st) return null;
                  const isActiveRow = i === activeSetIndex;
                  const isOpen = isActiveRow && editorExpanded && !readOnlyViewer;
                  const range = hitRanges[i];
                  const { main, subtitle } = getDisplayStepTitle(e.setName, i);
                  const pose = st.poses[activeMember.id];
                  const appliedActions = pose?.actions ?? [];

                  return (
                    <React.Fragment key={e.setId}>
                      <tr
                        onClick={() => {
                          if (i === activeSetIndex && !readOnlyViewer) {
                            setEditorExpanded((v) => !v);
                          } else {
                            setActiveSetIndex(i);
                            setEditorExpanded(true);
                          }
                        }}
                        className={`cursor-pointer transition-colors ${
                          isActiveRow
                            ? 'bg-[#38BDF8]/10 hover:bg-[#38BDF8]/14'
                            : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="py-3 px-4 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`font-semibold ${
                                isActiveRow ? 'text-[#7DD3FC]' : 'text-white'
                              }`}
                            >
                              {main}
                            </span>
                            {range && (
                              <span className="px-1.5 py-0.5 rounded bg-white/8 text-slate-300 font-mono-tabular text-[10px]">
                                {range.label}
                              </span>
                            )}
                            {e.isInPlaceMarch && (
                              <span className="px-1.5 py-0.5 rounded bg-[#38BDF8]/20 border border-[#38BDF8]/50 text-[#7DD3FC] text-[10px] font-bold">
                                JDT
                              </span>
                            )}
                          </div>
                          {subtitle && (
                            <div className="text-[11px] text-slate-300 mt-0.5">{subtitle}</div>
                          )}
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {e.stepType} {e.isBackstage ? '· BACKSTAGE' : ''}
                          </div>
                          {e.actionsSummary && (
                            <div className="text-[10px] font-mono-tabular text-sky-300 mt-1">
                              {e.actionsSummary}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular text-slate-200 align-top">
                          {e.counts}
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular text-sky-300 align-top whitespace-nowrap">
                          ({e.x.toFixed(2)}, {e.y.toFixed(2)})
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular align-top whitespace-nowrap">
                          {e.isInPlaceMarch ? (
                            <span className="text-[#7DD3FC] font-semibold">JDT ({e.counts}h)</span>
                          ) : e.setIndex === 1 ? (
                            <span className="text-slate-500">Awal</span>
                          ) : (
                            <span
                              className={
                                e.stepSize > meta.maxStepThreshold
                                  ? 'text-amber-400 font-semibold'
                                  : 'text-slate-200'
                              }
                            >
                              {e.distance.toFixed(2)}m · {e.stepSize.toFixed(2)}m/hit
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <CompassMini deg={e.facing} />
                            <span className="font-mono-tabular text-[11px] text-slate-300">
                              {formatFacing(e.facing)}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top">
                          <div className="text-slate-200">
                            {e.command ? `“${e.command}”` : <span className="text-slate-500">—</span>}
                          </div>
                          {e.note && <div className="text-[11px] text-slate-400 mt-0.5">{e.note}</div>}
                          {e.warning && (
                            <div className="text-[11px] text-amber-400 mt-0.5">{e.warning}</div>
                          )}
                        </td>

                        {!readOnlyViewer && (
                          <td className="py-3 px-3 text-right align-top">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium ${
                                isOpen
                                  ? 'bg-[#38BDF8] text-[#082F49] font-semibold'
                                  : 'bg-white/8 text-slate-300 hover:bg-white/15'
                              }`}
                            >
                              {isOpen ? (
                                <>
                                  Tutup <ChevronUp className="w-3 h-3" />
                                </>
                              ) : (
                                <>
                                  Edit <ChevronDown className="w-3 h-3" />
                                </>
                              )}
                            </span>
                          </td>
                        )}
                      </tr>

                      {/* Expandable Inline Step Movement Editor */}
                      {isOpen && (
                        <tr className="bg-[#1A1A1A]">
                          <td colSpan={7} className="p-4 border-t border-[#38BDF8]/30">
                            <div className="space-y-4">
                              {/* Row 1: Target Scope + Hit Count + Step Type + Name + Delete */}
                              <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-white/10">
                                <div className="flex flex-wrap items-end gap-3">
                                  {/* Scope Toggle */}
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                                      Terapkan Pergerakan Ke
                                    </div>
                                    <div className="inline-flex rounded-md border border-white/15 bg-[#121212] p-0.5">
                                      <button
                                        type="button"
                                        onClick={() => setApplyScope('single')}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                          applyScope === 'single'
                                            ? 'bg-[#38BDF8] text-[#082F49] font-semibold'
                                            : 'text-slate-300 hover:text-white'
                                        }`}
                                      >
                                        <User className="w-3 h-3" />
                                        Peserta #{activeMember.label || activeMember.code}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setApplyScope('all')}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                          applyScope === 'all'
                                            ? 'bg-[#38BDF8] text-[#082F49] font-semibold'
                                            : 'text-slate-300 hover:text-white'
                                        }`}
                                      >
                                        <Users className="w-3 h-3" />
                                        Semua ({members.length})
                                      </button>
                                    </div>
                                  </div>

                                  {/* Hit Count Control */}
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                                      Jumlah Hitungan (Hit)
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateSetMeta(st.id, { counts: Math.max(1, st.counts - 1) })
                                        }
                                        className="w-7 h-7 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white font-bold cursor-pointer"
                                      >
                                        −
                                      </button>
                                      <input
                                        type="number"
                                        min={1}
                                        max={64}
                                        value={st.counts}
                                        onChange={(ev) => {
                                          const v = Math.max(1, Math.min(64, Number(ev.target.value) || 1));
                                          updateSetMeta(st.id, { counts: v });
                                        }}
                                        className="w-12 h-7 text-center font-mono-tabular bg-[#121212] border border-white/15 rounded text-white focus:outline-none focus:border-[#38BDF8]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateSetMeta(st.id, { counts: Math.min(64, st.counts + 1) })
                                        }
                                        className="w-7 h-7 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white font-bold cursor-pointer"
                                      >
                                        +
                                      </button>
                                      <div className="hidden sm:flex items-center gap-1 ml-1">
                                        {HIT_PRESETS.map((preset) => (
                                          <button
                                            key={preset}
                                            type="button"
                                            onClick={() => updateSetMeta(st.id, { counts: preset })}
                                            className={`px-2 py-1 rounded text-[10px] font-mono-tabular cursor-pointer border ${
                                              st.counts === preset
                                                ? 'bg-[#38BDF8]/25 border-[#38BDF8] text-[#7DD3FC]'
                                                : 'bg-[#121212] border-white/10 text-slate-400 hover:text-white'
                                            }`}
                                          >
                                            {preset}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Step Type */}
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                                      Jenis Gerakan
                                    </div>
                                    <select
                                      value={st.stepType}
                                      onChange={(ev) =>
                                        updateSetMeta(st.id, {
                                          stepType: ev.target.value as FormationSet['stepType'],
                                        })
                                      }
                                      className="h-7 px-2 bg-[#121212] border border-white/15 rounded text-slate-200 focus:outline-none focus:border-[#38BDF8] cursor-pointer"
                                    >
                                      {STEP_TYPES.map((t) => (
                                        <option key={t} value={t}>
                                          {t}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  {/* Optional Label */}
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                                      Nama Step
                                    </div>
                                    <input
                                      type="text"
                                      value={st.name}
                                      onChange={(ev) => updateSetMeta(st.id, { name: ev.target.value })}
                                      placeholder={`Step ${i + 1}`}
                                      className="h-7 w-40 px-2 bg-[#121212] border border-white/15 rounded text-slate-100 focus:outline-none focus:border-[#38BDF8]"
                                    />
                                  </div>
                                </div>

                                {sets.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => deleteSet(i)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-[11px] font-medium cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Hapus Step
                                  </button>
                                )}
                              </div>

                              {/* Row 2: Heading-Relative Step Commands */}
                              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                {/* Translation (Langkah) */}
                                <div className="lg:col-span-5 bg-[#141414] border border-white/10 rounded-lg p-3 space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-white">
                                      Pergerakan Langkah (Relatif Arah Hadap)
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setStepCount((n) => clampStepCount(n - 0.5))}
                                        className="w-6 h-6 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white text-xs font-bold cursor-pointer"
                                      >
                                        −
                                      </button>
                                      <input
                                        type="number"
                                        min={0.5}
                                        max={20}
                                        step={0.5}
                                        value={stepCount}
                                        onChange={(ev) =>
                                          setStepCount(clampStepCount(Number(ev.target.value)))
                                        }
                                        className="w-12 h-6 text-center font-mono-tabular text-xs bg-[#1E1E1E] border border-white/15 rounded text-white focus:outline-none focus:border-[#38BDF8]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setStepCount((n) => clampStepCount(n + 0.5))}
                                        className="w-6 h-6 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white text-xs font-bold cursor-pointer"
                                      >
                                        +
                                      </button>
                                      <span className="text-[10px] text-slate-400 font-mono-tabular ml-1">
                                        ({(stepCount * field.gridStep).toFixed(2)}m)
                                      </span>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-4 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, { type: 'MOVE_FORWARD', steps: stepCount })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-[#38BDF8] hover:text-[#082F49] border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                      Depan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, { type: 'MOVE_BACKWARD', steps: stepCount })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-[#38BDF8] hover:text-[#082F49] border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                      Belakang
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, { type: 'MOVE_LEFT', steps: stepCount })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-[#38BDF8] hover:text-[#082F49] border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowLeft className="w-3.5 h-3.5" />
                                      Kiri
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, { type: 'MOVE_RIGHT', steps: stepCount })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-[#38BDF8] hover:text-[#082F49] border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowRight className="w-3.5 h-3.5" />
                                      Kanan
                                    </button>
                                  </div>
                                </div>

                                {/* Rotation (Hadap / Serong / Balik) */}
                                <div className="lg:col-span-5 bg-[#141414] border border-white/10 rounded-lg p-3 space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-semibold text-white">
                                      Hadap, Serong &amp; Balik Kanan
                                    </span>
                                    <span className="text-[10px] font-mono-tabular text-sky-300">
                                      Saat ini: {e.facing}°
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-5 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'FACE_LEFT' })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-sky-600 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      H.Kiri
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'FACE_RIGHT' })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-sky-600 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <RotateCw className="w-3.5 h-3.5" />
                                      H.Kanan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'FACE_SERONG_KIRI' })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-sky-600 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <CornerUpLeft className="w-3.5 h-3.5" />
                                      S.Kiri
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'FACE_SERONG_KANAN' })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-sky-600 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <CornerUpRight className="w-3.5 h-3.5" />
                                      S.Kanan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'BALIK_KANAN' })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-amber-600 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <RotateCw className="w-3.5 h-3.5" />
                                      Balik
                                    </button>
                                  </div>
                                </div>

                                {/* In-Place March (JDT) */}
                                <div className="lg:col-span-2 bg-[#141414] border border-white/10 rounded-lg p-3 flex flex-col justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-white">
                                    Di Tempat
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCommand(i, { type: 'IN_PLACE_MARCH', counts: st.counts })
                                    }
                                    className={`w-full flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                                      e.isInPlaceMarch
                                        ? 'bg-[#38BDF8] border-[#38BDF8] text-[#082F49] font-semibold'
                                        : 'bg-[#262626] hover:bg-[#38BDF8]/80 border-white/10 text-slate-100'
                                    }`}
                                  >
                                    <Footprints className="w-4 h-4" />
                                    <span>Jalan di Tempat</span>
                                    <span className="text-[10px] opacity-85 font-mono-tabular">
                                      JDT · {st.counts} hit
                                    </span>
                                  </button>
                                </div>
                              </div>

                              {/* Row 3: Aba-aba Input + Applied Action Chips + Reset */}
                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div className="flex-1 min-w-[220px]">
                                  <input
                                    type="text"
                                    value={st.command}
                                    onChange={(ev) => updateSetMeta(st.id, { command: ev.target.value })}
                                    placeholder="Tulis aba-aba atau catatan Step ini..."
                                    className="w-full px-3 py-2 bg-[#121212] border border-white/15 rounded-md text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
                                  />
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {appliedActions.length > 0 ? (
                                    <>
                                      {appliedActions.map((act, actIdx) => (
                                        <span
                                          key={`${act.type}-${actIdx}`}
                                          className="px-2 py-1 rounded bg-sky-500/15 border border-sky-400/40 text-sky-200 font-mono-tabular text-[10px]"
                                        >
                                          {formatStepAction(act)}
                                        </span>
                                      ))}
                                      <button
                                        type="button"
                                        onClick={() => handleResetActions(i, st.id)}
                                        className="px-2.5 py-1 rounded bg-white/8 hover:bg-red-500/25 border border-white/15 text-slate-200 hover:text-red-200 text-[10px] font-medium cursor-pointer"
                                      >
                                        Reset aksi
                                      </button>
                                    </>
                                  ) : (
                                    <span className="text-[11px] text-slate-500">
                                      Belum ada perintah langkah pada Step ini
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
};
