import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  Download,
  Footprints,
  LayoutGrid,
  PauseCircle,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  User,
  Wand2,
  X,
} from 'lucide-react';
import {
  auditSetTransition,
  buildMemberDotBook,
  computeSetHitRanges,
  formatFacing,
  formatStepAction,
  getActionCounts,
  sumActionCounts,
} from '../lib/choreography';
import {
  DEFAULT_AUTO_OPTIONS,
  type AutoChoreographyOptions,
  type AutoChoreographyResult,
  type AutoFillerMode,
  type AutoStyleMode,
} from '../lib/autoChoreographer';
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
  const replaceMemberActions = useFormationStore((s) => s.replaceMemberActions);
  const clearMemberActions = useFormationStore((s) => s.clearMemberActions);
  const applyAutoChoreography = useFormationStore((s) => s.applyAutoChoreography);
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
  const [stayCount, setStayCount] = useState<number>(1);
  const [autoOpen, setAutoOpen] = useState(false);
  const [autoOptions, setAutoOptions] = useState<AutoChoreographyOptions>(DEFAULT_AUTO_OPTIONS);
  const [lastAutoResult, setLastAutoResult] = useState<AutoChoreographyResult | null>(null);

  const activeMember = members.find((m) => m.id === selectedMemberIds[0]) ?? members[0];

  const entries = useMemo(() => {
    if (!activeMember) return [];
    return buildMemberDotBook(activeMember.id, sets, field, meta.maxStepThreshold);
  }, [activeMember, sets, field, meta.maxStepThreshold]);

  const stepCollisionCounts = useMemo(
    () =>
      sets.map((st, idx) => {
        if (idx === 0) return 0;
        return auditSetTransition(
          sets[idx - 1],
          st,
          members,
          field,
          meta.minSpacingThreshold,
          meta.maxStepThreshold
        ).collisions.length;
      }),
    [sets, members, field, meta.minSpacingThreshold, meta.maxStepThreshold]
  );

  const totalCollisions = useMemo(
    () => stepCollisionCounts.reduce((acc, n) => acc + n, 0),
    [stepCollisionCounts]
  );

  const hitRanges = useMemo(() => computeSetHitRanges(sets), [sets]);
  const totalCounts = useMemo(
    () => sets.reduce((acc, st) => acc + Math.max(1, st.counts), 0),
    [sets]
  );

  const handleRunAuto = () => {
    if (readOnlyViewer || sets.length < 2) return;
    const effectiveOptions: AutoChoreographyOptions =
      autoOptions.scope === 'active' && activeSetIndex === 0
        ? { ...autoOptions, scope: 'all' }
        : autoOptions;
    const res = applyAutoChoreography(effectiveOptions);
    if (res) {
      setLastAutoResult(res);
      setEditorExpanded(true);
    }
  };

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

  const handleReplaceActions = (setIdx: number, setId: string, nextActions: StepAction[]) => {
    if (readOnlyViewer || !activeMember) return;
    setActiveSetIndex(setIdx);
    const targetIds = applyScope === 'all' ? members.map((m) => m.id) : [activeMember.id];
    replaceMemberActions(setId, targetIds, nextActions);
  };

  const clampStepCount = (val: number) => {
    if (!Number.isFinite(val)) return 1;
    return Math.max(1, Math.min(32, Math.round(val)));
  };

  const clampStayCount = (val: number) => {
    if (!Number.isFinite(val)) return 1;
    return Math.max(1, Math.min(64, Math.round(val)));
  };

  const getActionChipStyle = (type: StepAction['type']) => {
    if (type === 'HOLD') return 'bg-violet-500/20 border-violet-400/50 text-violet-200';
    if (type === 'IN_PLACE_MARCH') return 'bg-sky-500/20 border-sky-400/50 text-sky-200';
    if (type.startsWith('FACE_') || type === 'BALIK_KANAN') {
      return 'bg-amber-500/20 border-amber-400/50 text-amber-200';
    }
    return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
  };

  const getActionBarColor = (type: StepAction['type']) => {
    if (type === 'HOLD') return 'bg-violet-500/75';
    if (type === 'IN_PLACE_MARCH') return 'bg-sky-400/80';
    if (type.startsWith('FACE_') || type === 'BALIK_KANAN') return 'bg-amber-400/80';
    return 'bg-emerald-400/80';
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

          {/* Automatic Movement Planner Card */}
          {!readOnlyViewer && sets.length >= 2 && (
            <section className="rounded-xl border border-sky-400/35 bg-gradient-to-br from-sky-500/[0.12] via-indigo-500/[0.08] to-violet-500/[0.12] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-sky-400 to-violet-500 flex items-center justify-center shrink-0 text-white shadow-sm">
                    <Wand2 className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-white">
                        Pengaturan Gerakan Automatis
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold ${
                          totalCollisions === 0
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                            : 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                        }`}
                      >
                        {totalCollisions === 0 ? (
                          <>
                            <ShieldCheck className="w-3 h-3" /> Semua Step aman
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-3 h-3" /> {totalCollisions} tabrakan terdeteksi
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Mempelajari tiap Step dan menyusun urutan gerakan otomatis (belok kanan/kiri, haluan, hadap, jalur menghindar, serta diam/JDT) agar bebas tabrakan. Hasil tetap bebas diedit manual per peserta.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-white/15 bg-black/30 hover:bg-black/45 text-xs font-medium text-slate-100 cursor-pointer"
                  >
                    {autoOpen ? 'Sembunyikan Opsi' : 'Atur Opsi'}
                    {autoOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleRunAuto}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-gradient-to-r from-sky-500 to-violet-500 hover:from-sky-400 hover:to-violet-400 text-white text-xs font-semibold cursor-pointer shadow-sm"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Atur Otomatis
                  </button>
                </div>
              </div>

              {autoOpen && (
                <div className="pt-3 border-t border-white/10 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
                  {/* Scope */}
                  <div className="md:col-span-3 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold">
                      Cakupan Step
                    </div>
                    <div className="grid grid-cols-2 gap-1 bg-black/30 p-0.5 rounded-md border border-white/10">
                      <button
                        type="button"
                        onClick={() => setAutoOptions((o) => ({ ...o, scope: 'all' }))}
                        className={`py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer ${
                          autoOptions.scope === 'all'
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Semua ({sets.length - 1})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAutoOptions((o) => ({ ...o, scope: 'active' }))}
                        disabled={activeSetIndex === 0}
                        className={`py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          autoOptions.scope === 'active'
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                        title={activeSetIndex === 0 ? 'Pilih Step 2 atau seterusnya' : `Atur hanya Step ${activeSetIndex + 1}`}
                      >
                        Step {activeSetIndex + 1}
                      </button>
                    </div>
                  </div>

                  {/* Style */}
                  <div className="md:col-span-5 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold">
                      Strategi Pergerakan
                    </div>
                    <div className="grid grid-cols-3 gap-1 bg-black/30 p-0.5 rounded-md border border-white/10">
                      {(
                        [
                          { id: 'smart', label: 'Cerdas (Belok & Haluan)' },
                          { id: 'stagger', label: 'Prioritas Tunda (Diam)' },
                          { id: 'strict_pbb', label: 'PBB Ketat (Hadap+Maju)' },
                        ] as { id: AutoStyleMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAutoOptions((o) => ({ ...o, style: opt.id }))}
                          className={`py-1.5 px-2 rounded text-[10px] font-semibold cursor-pointer leading-tight ${
                            autoOptions.style === opt.id
                              ? 'bg-violet-500 text-white'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Filler */}
                  <div className="md:col-span-4 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold">
                      Pengisi Tunggu &amp; Sisa Hitungan
                    </div>
                    <div className="grid grid-cols-2 gap-1 bg-black/30 p-0.5 rounded-md border border-white/10">
                      {(
                        [
                          { id: 'hold', label: 'Diam (HOLD)' },
                          { id: 'jdt', label: 'Jalan di Tempat (JDT)' },
                        ] as { id: AutoFillerMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAutoOptions((o) => ({ ...o, filler: opt.id }))}
                          className={`py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer ${
                            autoOptions.filler === opt.id
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Boolean options */}
                  <div className="md:col-span-12 flex flex-wrap gap-x-5 gap-y-2 pt-1 text-[11px] text-slate-200">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoOptions.autoAdjustCounts}
                        onChange={(ev) =>
                          setAutoOptions((o) => ({ ...o, autoAdjustCounts: ev.target.checked }))
                        }
                        className="accent-sky-400"
                      />
                      Sesuaikan jumlah hitungan otomatis bila kurang
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoOptions.alignFinalFacing}
                        onChange={(ev) =>
                          setAutoOptions((o) => ({ ...o, alignFinalFacing: ev.target.checked }))
                        }
                        className="accent-sky-400"
                      />
                      Samakan hadap akhir sesuai posisi tujuan
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoOptions.fillRemainingCounts}
                        onChange={(ev) =>
                          setAutoOptions((o) => ({ ...o, fillRemainingCounts: ev.target.checked }))
                        }
                        className="accent-sky-400"
                      />
                      Isi sisa hitungan agar 100% sinkron
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoOptions.autoUpdateLabels}
                        onChange={(ev) =>
                          setAutoOptions((o) => ({ ...o, autoUpdateLabels: ev.target.checked }))
                        }
                        className="accent-sky-400"
                      />
                      Isi jenis gerakan &amp; aba-aba otomatis (Haluan/Belok/dll.)
                    </label>
                  </div>
                </div>
              )}

              {/* Result report strip after running auto choreography */}
              {lastAutoResult && (
                <div className="pt-3 border-t border-white/10 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">Hasil Otomatis:</span>
                      <span
                        className={`px-2 py-0.5 rounded border font-mono-tabular text-[11px] font-bold ${
                          lastAutoResult.totalCollisionsAfter === 0
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                            : 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                        }`}
                      >
                        Tabrakan {lastAutoResult.totalCollisionsBefore} → {lastAutoResult.totalCollisionsAfter}
                      </span>
                      {lastAutoResult.totalManeuvers.haluan > 0 && (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-sky-200 text-[10px]">
                          Haluan: {lastAutoResult.totalManeuvers.haluan}
                        </span>
                      )}
                      {lastAutoResult.totalManeuvers.belok > 0 && (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[10px]">
                          Belok: {lastAutoResult.totalManeuvers.belok}
                        </span>
                      )}
                      {lastAutoResult.totalManeuvers.hadap > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[10px]">
                          Hadap/Serong: {lastAutoResult.totalManeuvers.hadap}
                        </span>
                      )}
                      {lastAutoResult.totalManeuvers.detour > 0 && (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 text-[10px]">
                          Hindar jalur: {lastAutoResult.totalManeuvers.detour}
                        </span>
                      )}
                      {lastAutoResult.totalManeuvers.diam > 0 && (
                        <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/35 text-violet-200 text-[10px]">
                          Diam tunda: {lastAutoResult.totalManeuvers.diam}
                        </span>
                      )}
                      {lastAutoResult.totalManeuvers.jdt > 0 && (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-sky-200 text-[10px]">
                          JDT: {lastAutoResult.totalManeuvers.jdt}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          undo();
                          setLastAutoResult(null);
                        }}
                        disabled={!canUndo}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 bg-black/35 hover:bg-white/10 text-[11px] text-slate-200 disabled:opacity-40 cursor-pointer"
                      >
                        <Undo2 className="w-3 h-3" /> Batalkan
                      </button>
                      <button
                        type="button"
                        onClick={() => setLastAutoResult(null)}
                        className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                        title="Tutup ringkasan"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {lastAutoResult.stepSummaries.map((sum) => (
                      <button
                        key={sum.setId}
                        type="button"
                        onClick={() => {
                          setActiveSetIndex(sum.setIndex);
                          setEditorExpanded(true);
                        }}
                        className={`px-2 py-1 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                          sum.collisionsAfter === 0
                            ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/20'
                            : 'bg-amber-500/15 border-amber-400/45 text-amber-200 hover:bg-amber-500/25'
                        }`}
                      >
                        Step {sum.setIndex + 1}: {sum.patternLabel} ·{' '}
                        {sum.countsBefore !== sum.countsAfter
                          ? `${sum.countsBefore}→${sum.countsAfter}h · `
                          : `${sum.countsAfter}h · `}
                        {sum.collisionsAfter === 0 ? 'Aman ✓' : `${sum.collisionsAfter} tabrakan`}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Info hint bar */}
          {!readOnlyViewer && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Klik baris <strong className="text-slate-200">Step</strong> untuk mengedit atau menyempurnakan hasil otomatis (jumlah langkah, arah hadap, balik kanan, serong, JDT, atau Diam). Perubahan otomatis sinkron dengan Kanvas 2D &amp; Ruang 3D.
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
                            {stepCollisionCounts[i] > 0 && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-semibold"
                                title={`${stepCollisionCounts[i]} pasangan berpotensi tabrakan`}
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                {stepCollisionCounts[i]} tabrakan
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

                        <td className="py-3 px-3 text-right font-mono-tabular align-top whitespace-nowrap">
                          {(() => {
                            const used = e.countsUsed ?? sumActionCounts(e.actions);
                            const isExact = used > 0 && used === e.counts;
                            const isOver = used > e.counts;
                            return (
                              <div className="flex flex-col items-end">
                                <span className="text-slate-100 font-semibold">{e.counts}</span>
                                {used > 0 && (
                                  <span
                                    className={`text-[9px] px-1.5 py-0.5 rounded mt-0.5 border ${
                                      isExact
                                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                                        : isOver
                                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                                        : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                                    }`}
                                    title={`${used} gerakan dari ${e.counts} hitungan`}
                                  >
                                    {used}/{e.counts} ger
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular text-sky-300 align-top whitespace-nowrap">
                          ({e.x.toFixed(2)}, {e.y.toFixed(2)})
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular align-top whitespace-nowrap">
                          {e.isInPlaceMarch ? (
                            <span className="text-[#7DD3FC] font-semibold">JDT</span>
                          ) : e.isHolding && e.distance === 0 ? (
                            <span className="text-violet-300 font-semibold">Diam</span>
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

                              {/* Row 1.5: Sync Hitungan <-> Gerakan Timeline Bar */}
                              {(() => {
                                const usedCounts = sumActionCounts(appliedActions);
                                const remaining = st.counts - usedCounts;
                                const barTotal = Math.max(st.counts, usedCounts, 1);
                                const isExact = usedCounts === st.counts;
                                const isOver = usedCounts > st.counts;
                                return (
                                  <div className="bg-[#141414] border border-white/10 rounded-lg p-3 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-[11px] font-semibold text-white">
                                          Sinkronisasi Hitungan ↔ Gerakan
                                        </span>
                                        <span
                                          className={`px-2 py-0.5 rounded font-mono-tabular text-[10px] font-bold border ${
                                            isExact
                                              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                                              : isOver
                                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                                              : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                                          }`}
                                        >
                                          {usedCounts} / {st.counts} hitungan
                                          {isExact
                                            ? ' · Sinkron ✓'
                                            : isOver
                                            ? ` · Lebih ${usedCounts - st.counts}`
                                            : ` · Sisa ${remaining}`}
                                        </span>
                                        <span className="text-[10px] text-slate-400 hidden sm:inline">
                                          1 langkah = 1 hit · 1 hadap = 1 hit · 1 JDT = 1 hit · 1 diam = 1 hit
                                        </span>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {remaining > 0 && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleCommand(i, { type: 'HOLD', counts: remaining })
                                              }
                                              className="px-2 py-1 rounded bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/45 text-violet-200 text-[10px] font-semibold cursor-pointer"
                                            >
                                              + Diam Sisa ({remaining})
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleCommand(i, {
                                                  type: 'IN_PLACE_MARCH',
                                                  counts: remaining,
                                                })
                                              }
                                              className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-sky-200 text-[10px] font-semibold cursor-pointer"
                                            >
                                              + JDT Sisa ({remaining})
                                            </button>
                                          </>
                                        )}
                                        {isOver && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateSetMeta(st.id, { counts: Math.min(64, usedCounts) })
                                            }
                                            className="px-2 py-1 rounded bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/55 text-amber-200 text-[10px] font-semibold cursor-pointer"
                                          >
                                            Samakan Step → {usedCounts} hit
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {/* Visual proportional beat bar */}
                                    <div className="h-5 w-full rounded bg-black/50 border border-white/10 overflow-hidden flex">
                                      {appliedActions.map((act, idx) => {
                                        const c = getActionCounts(act);
                                        const pct = (c / barTotal) * 100;
                                        return (
                                          <div
                                            key={`${act.type}-bar-${idx}`}
                                            style={{ width: `${pct}%` }}
                                            className={`h-full border-r border-black/40 flex items-center justify-center text-[9px] font-mono-tabular font-bold text-white truncate px-0.5 ${getActionBarColor(
                                              act.type
                                            )}`}
                                            title={`${formatStepAction(act)}`}
                                          >
                                            {pct >= 9 ? c : ''}
                                          </div>
                                        );
                                      })}
                                      {remaining > 0 && (
                                        <div
                                          style={{ width: `${(remaining / barTotal) * 100}%` }}
                                          className="h-full bg-white/[0.04] flex items-center justify-center text-[9px] font-mono-tabular text-slate-400"
                                          title={`Sisa ${remaining} hitungan belum terisi`}
                                        >
                                          {(remaining / barTotal) * 100 >= 12 ? `Sisa ${remaining}` : ''}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })()}

                              {/* Row 2: Heading-Relative Step Commands */}
                              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                {/* Translation (Langkah) */}
                                <div className="lg:col-span-4 bg-[#141414] border border-white/10 rounded-lg p-3 space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-white">
                                      Langkah (1 lkh = 1 hit)
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setStepCount((n) => clampStepCount(n - 1))}
                                        className="w-6 h-6 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white text-xs font-bold cursor-pointer"
                                      >
                                        −
                                      </button>
                                      <input
                                        type="number"
                                        min={1}
                                        max={32}
                                        step={1}
                                        value={stepCount}
                                        onChange={(ev) =>
                                          setStepCount(clampStepCount(Number(ev.target.value)))
                                        }
                                        className="w-12 h-6 text-center font-mono-tabular text-xs bg-[#1E1E1E] border border-white/15 rounded text-white focus:outline-none focus:border-[#38BDF8]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setStepCount((n) => clampStepCount(n + 1))}
                                        className="w-6 h-6 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white text-xs font-bold cursor-pointer"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-4 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, {
                                          type: 'MOVE_FORWARD',
                                          steps: stepCount,
                                          counts: stepCount,
                                        })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-emerald-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                      Depan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, {
                                          type: 'MOVE_BACKWARD',
                                          steps: stepCount,
                                          counts: stepCount,
                                        })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-emerald-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                      Belakang
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, {
                                          type: 'MOVE_LEFT',
                                          steps: stepCount,
                                          counts: stepCount,
                                        })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-emerald-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowLeft className="w-3.5 h-3.5" />
                                      Kiri
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, {
                                          type: 'MOVE_RIGHT',
                                          steps: stepCount,
                                          counts: stepCount,
                                        })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-emerald-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[11px] font-medium transition-colors cursor-pointer"
                                    >
                                      <ArrowRight className="w-3.5 h-3.5" />
                                      Kanan
                                    </button>
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono-tabular text-right">
                                    Jarak: {(stepCount * field.gridStep).toFixed(2)}m · +{stepCount} hit
                                  </div>
                                </div>

                                {/* Rotation (Hadap / Serong / Balik) */}
                                <div className="lg:col-span-4 bg-[#141414] border border-white/10 rounded-lg p-3 space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-semibold text-white">
                                      Hadap (1× = 1 hit)
                                    </span>
                                    <span className="text-[10px] font-mono-tabular text-amber-300">
                                      Arah: {e.facing}°
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-5 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'FACE_LEFT', counts: 1 })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-amber-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      H.Kiri
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'FACE_RIGHT', counts: 1 })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-amber-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <RotateCw className="w-3.5 h-3.5" />
                                      H.Kanan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, { type: 'FACE_SERONG_KIRI', counts: 1 })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-amber-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <CornerUpLeft className="w-3.5 h-3.5" />
                                      S.Kiri
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, { type: 'FACE_SERONG_KANAN', counts: 1 })
                                      }
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-amber-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <CornerUpRight className="w-3.5 h-3.5" />
                                      S.Kanan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCommand(i, { type: 'BALIK_KANAN', counts: 1 })}
                                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-md bg-[#262626] hover:bg-amber-500 hover:text-slate-950 border border-white/10 text-slate-100 text-[10px] font-medium transition-colors cursor-pointer"
                                    >
                                      <RotateCw className="w-3.5 h-3.5" />
                                      Balik
                                    </button>
                                  </div>
                                </div>

                                {/* In-Place March (JDT) & Hold (Diam) with explicit count */}
                                <div className="lg:col-span-4 bg-[#141414] border border-white/10 rounded-lg p-3 space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-white">
                                      JDT &amp; Diam (× hit)
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setStayCount((n) => clampStayCount(n - 1))}
                                        className="w-6 h-6 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white text-xs font-bold cursor-pointer"
                                      >
                                        −
                                      </button>
                                      <input
                                        type="number"
                                        min={1}
                                        max={64}
                                        step={1}
                                        value={stayCount}
                                        onChange={(ev) =>
                                          setStayCount(clampStayCount(Number(ev.target.value)))
                                        }
                                        className="w-12 h-6 text-center font-mono-tabular text-xs bg-[#1E1E1E] border border-white/15 rounded text-white focus:outline-none focus:border-[#38BDF8]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setStayCount((n) => clampStayCount(n + 1))}
                                        className="w-6 h-6 rounded bg-[#2A2A2A] hover:bg-[#383838] text-white text-xs font-bold cursor-pointer"
                                      >
                                        +
                                      </button>
                                      <span className="text-[10px] text-slate-400">hit</span>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, {
                                          type: 'IN_PLACE_MARCH',
                                          counts: stayCount,
                                        })
                                      }
                                      className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-md border border-sky-400/45 bg-sky-500/15 hover:bg-[#38BDF8] text-sky-200 hover:text-[#082F49] text-[11px] font-semibold transition-colors cursor-pointer"
                                    >
                                      <Footprints className="w-3.5 h-3.5 shrink-0" />
                                      <span>JDT ({stayCount}h)</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCommand(i, {
                                          type: 'HOLD',
                                          counts: stayCount,
                                        })
                                      }
                                      className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-md border border-violet-400/45 bg-violet-500/15 hover:bg-violet-500 text-violet-200 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                                    >
                                      <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                                      <span>Diam ({stayCount}h)</span>
                                    </button>
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    Gunakan Diam agar peserta menunggu giliran tanpa tabrakan.
                                  </div>
                                </div>
                              </div>

                              {/* Row 3: Aba-aba Input + Interactive Reorderable Action Sequence + Reset */}
                              <div className="space-y-2.5 pt-1">
                                <input
                                  type="text"
                                  value={st.command}
                                  onChange={(ev) => updateSetMeta(st.id, { command: ev.target.value })}
                                  placeholder="Tulis aba-aba atau catatan Step ini..."
                                  className="w-full px-3 py-2 bg-[#121212] border border-white/15 rounded-md text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
                                />

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {appliedActions.length > 0 ? (
                                    <>
                                      {appliedActions.map((act, actIdx) => (
                                        <span
                                          key={`${act.type}-${actIdx}`}
                                          className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded border font-mono-tabular text-[10px] ${getActionChipStyle(
                                            act.type
                                          )}`}
                                        >
                                          <span>{formatStepAction(act)}</span>
                                          {actIdx > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const next = [...appliedActions];
                                                [next[actIdx - 1], next[actIdx]] = [
                                                  next[actIdx],
                                                  next[actIdx - 1],
                                                ];
                                                handleReplaceActions(i, st.id, next);
                                              }}
                                              className="p-0.5 rounded hover:bg-black/25 cursor-pointer"
                                              title="Geser lebih awal"
                                            >
                                              <ChevronLeft className="w-3 h-3" />
                                            </button>
                                          )}
                                          {actIdx < appliedActions.length - 1 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const next = [...appliedActions];
                                                [next[actIdx + 1], next[actIdx]] = [
                                                  next[actIdx],
                                                  next[actIdx + 1],
                                                ];
                                                handleReplaceActions(i, st.id, next);
                                              }}
                                              className="p-0.5 rounded hover:bg-black/25 cursor-pointer"
                                              title="Geser lebih akhir"
                                            >
                                              <ChevronRight className="w-3 h-3" />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const next = appliedActions.filter(
                                                (_, idx) => idx !== actIdx
                                              );
                                              handleReplaceActions(i, st.id, next);
                                            }}
                                            className="p-0.5 rounded hover:bg-red-500/35 hover:text-white cursor-pointer"
                                            title="Hapus gerakan ini"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </span>
                                      ))}
                                      <button
                                        type="button"
                                        onClick={() => handleResetActions(i, st.id)}
                                        className="px-2.5 py-1 rounded bg-white/8 hover:bg-red-500/25 border border-white/15 text-slate-200 hover:text-red-200 text-[10px] font-medium cursor-pointer"
                                      >
                                        Reset semua
                                      </button>
                                    </>
                                  ) : (
                                    <span className="text-[11px] text-slate-500">
                                      Belum ada perintah gerakan pada Step ini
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
