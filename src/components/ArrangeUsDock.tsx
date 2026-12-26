import React, { useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronUp,
  Copy,
  FlipHorizontal,
  FlipVertical,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sun,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  CommentFooterIcon,
  DancersFooterIcon,
  DancerSettingsFooterIcon,
  FormationsFooterIcon,
  NavigationFooterIcon,
  PositionsFooterIcon,
  PropsFooterIcon,
  SettingsFooterIcon,
  StageSettingsFooterIcon,
  View3DFooterIcon,
  type FooterIconProps,
} from './FooterIcons';
import {
  CREW_TEMPLATES,
  auditSetTransition,
  computeSetHitRanges,
  formatFacing,
} from '../lib/choreography';
import { createSpeechRecognition, parseVoiceCommand } from '../lib/voiceControl';
import type {
  ArrangeToolKey,
  CameraPreset,
  MarkerShape,
  PresetFormationType,
  StageProp,
} from '../lib/types';
import {
  useCameraStore,
  useFieldStore,
  useFormationStore,
  useHologramStore,
} from '../store/useVaforStore';

interface ArrangeUsDockProps {
  onOpenNewFormation: () => void;
  onOpenExport: () => void;
}

const TOOLBAR_ITEMS: { key: ArrangeToolKey; label: string; icon: React.ComponentType<FooterIconProps>; beta?: boolean }[] = [
  { key: 'dancers', label: 'Dancers', icon: DancersFooterIcon },
  { key: 'positions', label: 'Positions', icon: PositionsFooterIcon },
  { key: 'actions', label: 'Formation actions', icon: FormationsFooterIcon },
  { key: 'comment', label: 'Comment', icon: CommentFooterIcon },
  { key: 'view3d', label: '3D view', icon: View3DFooterIcon },
  { key: 'props', label: 'Props', icon: PropsFooterIcon, beta: true },
  { key: 'navigation', label: 'Navigation', icon: NavigationFooterIcon },
  { key: 'settings', label: 'Settings', icon: SettingsFooterIcon },
  { key: 'markerStyle', label: 'Dancers settings', icon: DancerSettingsFooterIcon },
  { key: 'stageSettings', label: 'Stage settings', icon: StageSettingsFooterIcon },
];

const PRESET_LAYOUTS: { id: PresetFormationType; label: string }[] = [
  { id: 'bersaf', label: 'Bersaf' },
  { id: 'berbanjar', label: 'Berbanjar' },
  { id: 'lingkaran', label: 'Lingkaran' },
  { id: 'diagonal', label: 'Diagonal' },
  { id: 'panah', label: 'Panah' },
  { id: 'bukaBanjar', label: 'Buka Banjar' },
  { id: 'vShape', label: 'Formasi V' },
  { id: 'persiapan', label: 'Persiapan' },
];

const SWATCH_COLORS = ['#FF2E63', '#0EA5E9', '#10B981', '#F59E0B', '#A855F7', '#EC4899', '#64748B'];

export const ArrangeUsDock: React.FC<ArrangeUsDockProps> = ({
  onOpenNewFormation,
  onOpenExport,
}) => {
  const [rosterSearch, setRosterSearch] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [newColor, setNewColor] = useState('#FF2E63');
  const [commentText, setCommentText] = useState('');
  const [dragSetIdx, setDragSetIdx] = useState<number | null>(null);
  const [hitEditorSetId, setHitEditorSetId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [hoveredTool, setHoveredTool] = useState<{ label: string; beta?: boolean; top: number } | null>(null);
  const [listening, setListening] = useState(false);

  // Camera Store
  const activeTab = useCameraStore((s) => s.activeTab);
  const setActiveTab = useCameraStore((s) => s.setActiveTab);
  const controlsHidden = useCameraStore((s) => s.controlsHidden);
  const toggleControlsHidden = useCameraStore((s) => s.toggleControlsHidden);
  const activeTool = useCameraStore((s) => s.activeTool);
  const toggleTool = useCameraStore((s) => s.toggleTool);
  const setActiveTool = useCameraStore((s) => s.setActiveTool);
  const preset = useCameraStore((s) => s.preset);
  const flyToPreset = useCameraStore((s) => s.flyToPreset);
  const lighting = useCameraStore((s) => s.lighting);
  const toggleLighting = useCameraStore((s) => s.toggleLighting);
  const setLighting = useCameraStore((s) => s.setLighting);
  const toggleTour = useCameraStore((s) => s.toggleTour);

  // Field Store
  const field = useFieldStore((s) => s.field);
  const setDimensions = useFieldStore((s) => s.setDimensions);
  const setGridStep = useFieldStore((s) => s.setGridStep);
  const setBackstageDepth = useFieldStore((s) => s.setBackstageDepth);
  const setBackgroundImage = useFieldStore((s) => s.setBackgroundImage);
  const toggleFieldOption = useFieldStore((s) => s.toggleFieldOption);
  const addProp = useFieldStore((s) => s.addProp);
  const updateProp = useFieldStore((s) => s.updateProp);
  const deleteProp = useFieldStore((s) => s.deleteProp);

  // Hologram Store
  const holoEnabled = useHologramStore((s) => s.enabled);
  const toggleHolo = useHologramStore((s) => s.toggleEnabled);

  // Formation Store
  const meta = useFormationStore((s) => s.meta);
  const setMeta = useFormationStore((s) => s.setMeta);
  const members = useFormationStore((s) => s.members);
  const sets = useFormationStore((s) => s.sets);
  const activeSetIndex = useFormationStore((s) => s.activeSetIndex);
  const setActiveSetIndex = useFormationStore((s) => s.setActiveSetIndex);
  const selectedMemberIds = useFormationStore((s) => s.selectedMemberIds);
  const selectMember = useFormationStore((s) => s.selectMember);
  const selectAllMembers = useFormationStore((s) => s.selectAllMembers);
  const layers = useFormationStore((s) => s.layers);
  const toggleLayer = useFormationStore((s) => s.toggleLayer);
  const markerStyle = useFormationStore((s) => s.markerStyle);
  const setMarkerStyle = useFormationStore((s) => s.setMarkerStyle);
  const preferences = useFormationStore((s) => s.preferences);
  const setPreferences = useFormationStore((s) => s.setPreferences);
  const isPlaying = useFormationStore((s) => s.isPlaying);
  const togglePlay = useFormationStore((s) => s.togglePlay);
  const setIsPlaying = useFormationStore((s) => s.setIsPlaying);
  const playbackSpeed = useFormationStore((s) => s.playbackSpeed);
  const setPlaybackSpeed = useFormationStore((s) => s.setPlaybackSpeed);
  const transitionProgress = useFormationStore((s) => s.transitionProgress);
  const setTransitionProgress = useFormationStore((s) => s.setTransitionProgress);
  const undo = useFormationStore((s) => s.undo);
  const redo = useFormationStore((s) => s.redo);
  const canUndo = useFormationStore((s) => s.historyPast.length > 0);
  const canRedo = useFormationStore((s) => s.historyFuture.length > 0);
  const addSet = useFormationStore((s) => s.addSet);
  const duplicateSet = useFormationStore((s) => s.duplicateSet);
  const reorderSets = useFormationStore((s) => s.reorderSets);
  const updateSetMeta = useFormationStore((s) => s.updateSetMeta);
  const updatePose = useFormationStore((s) => s.updatePose);
  const applyStepCommand = useFormationStore((s) => s.applyStepCommand);
  const applyPresetToActiveSet = useFormationStore((s) => s.applyPresetToActiveSet);
  const transformSelected = useFormationStore((s) => s.transformSelected);
  const alignSelected = useFormationStore((s) => s.alignSelected);
  const swapSelectedTwo = useFormationStore((s) => s.swapSelectedTwo);
  const runShortestPath = useFormationStore((s) => s.runShortestPath);
  const runFollowTheLeader = useFormationStore((s) => s.runFollowTheLeader);
  const runPinwheel = useFormationStore((s) => s.runPinwheel);
  const addCommentToActiveSet = useFormationStore((s) => s.addCommentToActiveSet);
  const loadCrew = useFormationStore((s) => s.loadCrew);
  const addMember = useFormationStore((s) => s.addMember);
  const updateMember = useFormationStore((s) => s.updateMember);
  const deleteMember = useFormationStore((s) => s.deleteMember);
  const clearAllFormationsToManual = useFormationStore((s) => s.clearAllFormationsToManual);
  const setToast = useFormationStore((s) => s.setToast);

  const currSet = sets[activeSetIndex];
  const prevSet = activeSetIndex > 0 ? sets[activeSetIndex - 1] : null;
  const primaryMember = members.find((m) => m.id === selectedMemberIds[0]) ?? members[0];
  const primaryPose = currSet?.poses[primaryMember?.id ?? ''];
  const hitRanges = useMemo(() => computeSetHitRanges(sets), [sets]);

  const audit = useMemo(() => {
    if (!currSet) return null;
    return auditSetTransition(prevSet, currSet, members, field, meta.minSpacingThreshold, meta.maxStepThreshold);
  }, [prevSet, currSet, members, field, meta.minSpacingThreshold, meta.maxStepThreshold]);

  const filteredMembers = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        (m.label || '').toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        (m.group || '').toLowerCase().includes(q)
    );
  }, [members, rosterSearch]);

  const handleVoice = () => {
    if (listening) {
      setListening(false);
      return;
    }
    const rec = createSpeechRecognition(
      (txt) => {
        const action = parseVoiceCommand(txt);
        if (action.type === 'lighting') setLighting(action.mode);
        else if (action.type === 'camera') flyToPreset(action.preset);
        else if (action.type === 'playback') setIsPlaying(action.playing);
        else if (action.type === 'toggleCollisions') toggleLayer('collisions');
        else if (action.type === 'toggleGhost') toggleLayer('ghostPrev');
        else if (action.type === 'toggleTour') toggleTour();
        setToast(`Suara: "${txt}"`);
      },
      (err) => {
        setToast(err);
        setListening(false);
      },
      () => setListening(false)
    );
    if (!rec) {
      setToast('Browser belum mendukung sensor suara id-ID.');
      return;
    }
    setListening(true);
    rec.start();
  };

  const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBackgroundImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const stepUnit = field.gridStep || 0.6;
  const issueCount = audit ? audit.collisions.length + audit.boundaryIssues.length + audit.stepIssues.length : 0;

  return (
    <>
      {/* ─── Left Floating Glassy Vertical Sidebar (Blue · White · Purple) ─── */}
      <aside
        aria-label="Sidebar Alat Vafor3d"
        className={`fixed left-3 top-[72px] bottom-[106px] z-30 flex flex-col rounded-2xl vafor-glass-sidebar transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[208px]'
        } ${
          controlsHidden
            ? '-translate-x-[calc(100%+24px)] opacity-0 pointer-events-none'
            : 'translate-x-0 opacity-100'
        }`}
      >
        {/* Subtle crystalline top shimmer streak */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent"
        />

        {/* Sidebar Header */}
        <div
          className={`flex items-center px-3 py-2.5 border-b border-white/12 shrink-0 ${
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-gradient-to-br from-white via-sky-300 to-violet-400 shadow-[0_0_10px_#38BDF8]" />
              <span className="text-[10px] font-semibold tracking-[0.2em] uppercase bg-gradient-to-r from-white via-sky-200 to-violet-200 bg-clip-text text-transparent truncate">
                Vafor Tools
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/12 text-sky-100 hover:text-white transition-all duration-200 cursor-pointer"
            title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* 10 Premium Interactive Glassy Tool Items */}
        <nav
          className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1"
          onMouseLeave={() => setHoveredTool(null)}
        >
          {TOOLBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTool === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleTool(item.key)}
                onMouseEnter={(e) => {
                  if (!sidebarCollapsed) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredTool({
                    label: item.label,
                    beta: item.beta,
                    top: rect.top + rect.height / 2,
                  });
                }}
                className={`group relative w-full flex items-center rounded-xl border text-left cursor-pointer vafor-glass-btn ${
                  sidebarCollapsed ? 'justify-center px-1.5 py-2' : 'gap-2.5 px-2.5 py-2'
                } ${
                  active
                    ? 'vafor-glass-btn-active text-white'
                    : 'bg-transparent border-transparent text-indigo-100/85 hover:text-white'
                }`}
              >
                {/* Left glowing vertical pill accent when active */}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] rounded-full bg-gradient-to-b from-white via-sky-300 to-violet-400 shadow-[0_0_10px_rgba(56,189,248,0.8)] transition-all duration-200 ${
                    active ? 'h-6 opacity-100' : 'h-0 opacity-0 group-hover:h-3 group-hover:opacity-60'
                  }`}
                />

                {/* Luminous icon glass tile */}
                <span
                  className={`relative flex items-center justify-center w-8 h-8 rounded-lg border shrink-0 transition-all duration-200 ${
                    active
                      ? 'bg-gradient-to-br from-sky-400/30 via-white/15 to-violet-500/35 border-white/40 shadow-[0_0_14px_rgba(139,92,246,0.45)]'
                      : 'bg-white/[0.05] border-white/[0.10] group-hover:bg-white/[0.12] group-hover:border-sky-200/35'
                  }`}
                >
                  <Icon
                    active={active}
                    className="w-6 h-6 shrink-0 transition-transform duration-200 group-hover:scale-105"
                  />
                  {item.beta && sidebarCollapsed && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-gradient-to-r from-sky-300 to-violet-400 border border-[#161b36] shadow-[0_0_8px_#a78bfa]"
                    />
                  )}
                </span>

                {!sidebarCollapsed && (
                  <span className="flex-1 flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-[12px] font-medium truncate leading-tight">
                      {item.label}
                    </span>
                    {item.beta && (
                      <span className="shrink-0 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-wider leading-none rounded-full bg-gradient-to-r from-sky-400/25 to-violet-500/35 text-sky-100 border border-sky-200/45 shadow-[0_0_10px_rgba(139,92,246,0.32)]">
                        Beta
                      </span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom luminous accent hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none mx-3 mb-2.5 h-[2px] rounded-full bg-gradient-to-r from-sky-400/60 via-white/50 to-violet-400/60 opacity-70"
        />
      </aside>

      {/* Unclipped glassy tooltip when sidebar is collapsed */}
      {!controlsHidden && sidebarCollapsed && hoveredTool && (
        <div
          style={{ top: hoveredTool.top }}
          className="pointer-events-none fixed left-[92px] -translate-y-1/2 z-50 whitespace-nowrap px-3 py-1.5 rounded-xl vafor-glass-panel text-[11px] font-medium text-white"
        >
          {hoveredTool.label}
          {hoveredTool.beta && (
            <span className="ml-1.5 px-1.5 py-[1px] rounded-full bg-violet-500/30 border border-sky-200/40 text-[9px] uppercase text-sky-100">
              Beta
            </span>
          )}
        </div>
      )}

      {/* ─── Contextual Glassy Flyout Drawer (Beside Sidebar) ─── */}
      {!controlsHidden && activeTool && currSet && (
        <div
          className={`fixed top-[72px] z-30 w-[min(360px,calc(100vw-110px))] max-h-[calc(100vh-192px)] rounded-2xl vafor-glass-panel overflow-hidden flex flex-col text-xs text-slate-100 transition-all duration-300 ${
            sidebarCollapsed ? 'left-[92px]' : 'left-[232px]'
          }`}
        >
          <div className="px-4 py-2.5 border-b border-white/12 flex items-center justify-between bg-gradient-to-r from-sky-400/12 via-white/[0.04] to-violet-500/14 shrink-0">
            <span className="font-display text-base font-bold tracking-wide bg-gradient-to-r from-white via-sky-100 to-violet-200 bg-clip-text text-transparent">
              {activeTool === 'dancers' && `Dancers · Daftar Peserta (${members.length})`}
              {activeTool === 'positions' && 'Positions · Koordinat, Presets & Alignment'}
              {activeTool === 'actions' && 'Formation actions · Transisi, Grup & Audit'}
              {activeTool === 'comment' && `Comment · Catatan & Aba-aba (${currSet.name})`}
              {activeTool === 'view3d' && '3D view · Sudut Pandang & Audit Sightline'}
              {activeTool === 'props' && 'Props (Beta) · Properti Lapangan'}
              {activeTool === 'navigation' && 'Navigation · Pemutaran & Ghost Overlay'}
              {activeTool === 'settings' && 'Settings · Preferensi & Offline Sync'}
              {activeTool === 'markerStyle' && 'Dancers settings · Gaya Marker & Label'}
              {activeTool === 'stageSettings' && 'Stage settings · Ukuran Lapangan & Grid'}
            </span>
            <button
              type="button"
              onClick={() => setActiveTool(null)}
              className="p-1 rounded-lg hover:bg-white/12 text-sky-100/80 hover:text-white transition-colors cursor-pointer"
              title="Tutup panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 flex-1 overflow-y-auto">
            {/* 1. DANCERS (Flat Neutral RosterModule) */}
            {activeTool === 'dancers' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                    <input
                      type="text"
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      placeholder="Cari label, nama, atau tag grup..."
                      className="w-full pl-8 pr-3 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-neutral-100"
                    />
                  </div>
                  {CREW_TEMPLATES.map((ct) => (
                    <button
                      key={ct.id}
                      type="button"
                      onClick={() => loadCrew(ct.members)}
                      className="px-2.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded cursor-pointer"
                    >
                      {ct.members.length} Peserta
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={onOpenNewFormation}
                    className="px-2.5 py-1.5 bg-[#38BDF8] hover:bg-[#7DD3FC] rounded font-semibold text-[#082F49] cursor-pointer"
                  >
                    + Formasi Baru
                  </button>
                </div>

                {/* Add participant inline (auto-adds N+1 to ALL formations) */}
                <div className="flex flex-wrap items-center gap-2 p-2 rounded bg-neutral-900/80 border border-neutral-800">
                  <input
                    type="text"
                    placeholder={`Label (auto: ${members.length + 1})`}
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    className="w-36 px-2 py-1 bg-neutral-950 border border-neutral-700 rounded text-neutral-100"
                  />
                  <input
                    type="text"
                    placeholder="Tag grup (opsional)"
                    value={newGroup}
                    onChange={(e) => setNewGroup(e.target.value)}
                    className="flex-1 min-w-[120px] px-2 py-1 bg-neutral-950 border border-neutral-700 rounded text-neutral-100"
                  />
                  <div className="flex items-center gap-1">
                    {SWATCH_COLORS.slice(0, 5).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewColor(c)}
                        className={`w-4 h-4 rounded-full cursor-pointer border ${newColor === c ? 'border-white scale-110' : 'border-transparent'}`}
                        style={{ backgroundColor: c }}
                        title={c}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      addMember(newLabel.trim() || undefined, newColor, newGroup.trim() || null);
                      setNewLabel('');
                      setNewGroup('');
                    }}
                    className="px-3 py-1 bg-[#38BDF8] hover:bg-[#7DD3FC] rounded font-semibold text-[#082F49] cursor-pointer"
                  >
                    + Tambah
                  </button>
                </div>

                {/* Neutral Roster Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                  {filteredMembers.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => selectMember(m.id)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border cursor-pointer ${
                        selectedMemberIds.includes(m.id)
                          ? 'bg-neutral-800 border-white'
                          : 'bg-neutral-900 border-neutral-800 hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="color"
                          value={m.color}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateMember(m.id, { color: e.target.value })}
                          className="w-4 h-4 rounded-full bg-transparent border-0 cursor-pointer shrink-0 p-0"
                          title="Warna marker"
                        />
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <input
                            type="text"
                            value={m.label || m.code}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => updateMember(m.id, { label: e.target.value, code: e.target.value })}
                            className="w-12 px-1 py-0.5 bg-neutral-950 border border-neutral-700/80 rounded text-[11px] font-bold text-white"
                            title="Label marker"
                          />
                          <input
                            type="text"
                            value={m.group ?? ''}
                            placeholder="Grup"
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => updateMember(m.id, { group: e.target.value || null })}
                            className="flex-1 min-w-0 px-1.5 py-0.5 bg-transparent border border-transparent hover:border-neutral-700 focus:border-neutral-600 rounded text-[10px] text-neutral-300"
                            title="Tag grup opsional (visual saja)"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          value={m.shape ?? markerStyle.shape}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateMember(m.id, { shape: e.target.value as MarkerShape })}
                          className="bg-neutral-950 border border-neutral-800 rounded px-1 py-0.5 text-[10px] text-neutral-300 cursor-pointer"
                          title="Bentuk marker"
                        >
                          <option value="circle">●</option>
                          <option value="square">■</option>
                          <option value="diamond">◆</option>
                        </select>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteMember(m.id);
                          }}
                          className="p-1 text-neutral-500 hover:text-red-400 cursor-pointer"
                          title="Hapus peserta"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2. POSITIONS (CoordinateEditor) */}
            {activeTool === 'positions' && primaryMember && primaryPose && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: primaryMember.color }} />
                    <span>{primaryMember.label || primaryMember.code}</span>
                    {primaryMember.group && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 font-normal">
                        {primaryMember.group}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1 text-slate-400">
                      X ({(primaryPose.x / stepUnit).toFixed(1)} langkah)
                      <input
                        type="number"
                        step={0.1}
                        value={primaryPose.x}
                        onChange={(e) => updatePose(currSet.id, primaryMember.id, { x: Number(e.target.value) })}
                        className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-slate-400">
                      Y ({(primaryPose.y / stepUnit).toFixed(1)} langkah)
                      <input
                        type="number"
                        step={0.1}
                        value={primaryPose.y}
                        onChange={(e) => updatePose(currSet.id, primaryMember.id, { y: Number(e.target.value) })}
                        className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100"
                      />
                    </label>
                  </div>
                  <div className="space-y-1">
                    <div className="text-slate-400">Arah Hadap: <span className="text-white font-mono-tabular">{formatFacing(primaryPose.facing)}</span></div>
                    <div className="grid grid-cols-4 gap-1">
                      {[0, 90, 180, 270].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => updatePose(currSet.id, primaryMember.id, { facing: deg })}
                          className={`py-1 rounded font-mono-tabular cursor-pointer ${
                            primaryPose.facing === deg ? 'bg-[#38BDF8] text-[#082F49] font-semibold' : 'bg-neutral-900 border border-neutral-700 text-neutral-300'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1 pt-1.5 border-t border-white/10">
                    <div className="text-[10px] text-neutral-400 font-semibold">Perintah PBB (1× gerak = 1 hit)</div>
                    <div className="grid grid-cols-4 gap-1 text-[10px]">
                      <button type="button" onClick={() => applyStepCommand({ type: 'MOVE_FORWARD', steps: 1, counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-[#38BDF8] hover:text-[#082F49] border border-neutral-700 cursor-pointer">Depan</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'MOVE_BACKWARD', steps: 1, counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-[#38BDF8] hover:text-[#082F49] border border-neutral-700 cursor-pointer">Blk</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'MOVE_LEFT', steps: 1, counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-[#38BDF8] hover:text-[#082F49] border border-neutral-700 cursor-pointer">Kiri</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'MOVE_RIGHT', steps: 1, counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-[#38BDF8] hover:text-[#082F49] border border-neutral-700 cursor-pointer">Kanan</button>
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-[10px]">
                      <button type="button" onClick={() => applyStepCommand({ type: 'FACE_LEFT', counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 cursor-pointer">H.Kiri</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'FACE_RIGHT', counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 cursor-pointer">H.Kanan</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'BALIK_KANAN', counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 cursor-pointer">Balik</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'FACE_SERONG_KIRI', counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 cursor-pointer">S.Kiri</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'FACE_SERONG_KANAN', counts: 1 })} className="py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 cursor-pointer">S.Kanan</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'IN_PLACE_MARCH', counts: 1 })} className="py-1 rounded bg-[#38BDF8]/20 hover:bg-[#38BDF8] border border-[#38BDF8]/60 text-[#7DD3FC] hover:text-[#082F49] font-semibold cursor-pointer" title="Jalan di tempat (+1 hitungan)">JDT +1</button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[10px]">
                      <button type="button" onClick={() => applyStepCommand({ type: 'HOLD', counts: 1 })} className="py-1 rounded bg-amber-500/15 hover:bg-amber-400 border border-amber-400/50 text-amber-200 hover:text-amber-950 font-semibold cursor-pointer" title="Diam menunggu (+1 hitungan)">Diam +1</button>
                      <button type="button" onClick={() => applyStepCommand({ type: 'HOLD', counts: currSet.counts })} className="py-1 rounded bg-amber-500/10 hover:bg-amber-400 border border-amber-400/35 text-amber-300 hover:text-amber-950 font-semibold cursor-pointer" title={`Diam penuh (${currSet.counts} hitungan)`}>Diam ({currSet.counts}h)</button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Preset Layout Cepat</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PRESET_LAYOUTS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPresetToActiveSet(p.id)}
                        className="px-2 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-left cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Align / Distribute &amp; Swap</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button type="button" onClick={() => alignSelected('alignLeft')} className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded flex items-center justify-center cursor-pointer" title="Rata Kiri"><AlignLeft className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('alignCenterX')} className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded flex items-center justify-center cursor-pointer" title="Tengah Horizontal"><AlignCenterHorizontal className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('alignRight')} className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded flex items-center justify-center cursor-pointer" title="Rata Kanan"><AlignRight className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('alignCenterY')} className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded flex items-center justify-center cursor-pointer" title="Tengah Vertikal"><AlignCenterVertical className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => alignSelected('distributeX')} className="px-1.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-[10px] cursor-pointer">Bagi X</button>
                    <button type="button" onClick={() => alignSelected('distributeY')} className="px-1.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-[10px] cursor-pointer">Bagi Y</button>
                  </div>
                  <button
                    type="button"
                    onClick={swapSelectedTwo}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" /> Tukar Posisi (2 Terpilih)
                  </button>
                  <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                    <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.snapToGrid}
                        onChange={(e) => setPreferences({ snapToGrid: e.target.checked })}
                      />
                      Snap ke grid ({(stepUnit * 100).toFixed(0)} cm)
                    </label>
                    <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.snapToCenterAxis}
                        onChange={(e) => setPreferences({ snapToCenterAxis: e.target.checked })}
                      />
                      Snap ke sumbu tengah (×)
                    </label>
                    <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.applyDeltaToNext}
                        onChange={(e) => setPreferences({ applyDeltaToNext: e.target.checked })}
                      />
                      Terapkan delta ke step berikutnya
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* 3. FORMATION ACTIONS (Transition & BatchActionModule) */}
            {activeTool === 'actions' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Transformasi Grup</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={selectAllMembers} className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer">Pilih Semua</button>
                    <button type="button" onClick={() => duplicateSet(activeSetIndex)} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer"><Copy className="w-3.5 h-3.5" /> Duplikat Set</button>
                    <button type="button" onClick={() => transformSelected('rotate-45')} className="p-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer" title="Putar -45°"><RotateCcw className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => transformSelected('rotate45')} className="p-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer" title="Putar +45°"><RotateCw className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => transformSelected('flipX')} className="p-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer" title="Flip X"><FlipHorizontal className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => transformSelected('flipY')} className="p-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer" title="Flip Y"><FlipVertical className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => transformSelected('stretchOut')} className="p-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer" title="Renggangkan"><Maximize2 className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => transformSelected('stretchIn')} className="p-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer" title="Rapatkan"><Minimize2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Solver Transisi Paskibra</div>
                  <div className="flex flex-col gap-1.5">
                    <button type="button" onClick={runShortestPath} className="px-2.5 py-1.5 bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/60 rounded text-left text-sky-200 cursor-pointer">Shortest-Path Solver (Hungarian)</button>
                    <button type="button" onClick={runFollowTheLeader} className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-left cursor-pointer">Follow-the-Leader (Kurva)</button>
                    <div className="grid grid-cols-3 gap-1">
                      {([45, 90, 180] as const).map((deg) => (
                        <button key={deg} type="button" onClick={() => runPinwheel(deg)} className="py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded font-mono-tabular cursor-pointer">Pin {deg}°</button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Collision / Step-Size Audit</div>
                  <div className="p-2.5 rounded bg-slate-900 border border-slate-800 font-mono-tabular space-y-1">
                    <div>Jarak Minimum: <span className={(audit?.collisions.length ?? 0) > 0 ? 'text-red-400 font-bold' : 'text-emerald-400'}>{audit?.minSpacing.toFixed(2)} m</span></div>
                    <div>Langkah Maks: <span className={(audit?.stepIssues.length ?? 0) > 0 ? 'text-amber-400 font-bold' : 'text-emerald-400'}>{audit?.maxStepSize.toFixed(2)} m/hit</span></div>
                    <div>Tabrakan: <span className="text-red-400">{audit?.collisions.length ?? 0}</span> · Keluar Batas: <span className="text-red-400">{audit?.boundaryIssues.length ?? 0}</span></div>
                  </div>
                  <button
                    type="button"
                    onClick={clearAllFormationsToManual}
                    className="w-full py-1.5 rounded bg-neutral-900 hover:bg-red-950/60 border border-neutral-700 hover:border-red-500/70 text-red-300 font-medium cursor-pointer"
                  >
                    Kosongkan ke Step 1 Manual
                  </button>
                </div>
              </div>
            )}

            {/* 4. COMMENT (Cue & AnnotationModule) */}
            {activeTool === 'comment' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="flex flex-col gap-1 text-slate-400">
                    Aba-aba / Catatan Step
                    <input
                      type="text"
                      value={currSet.command}
                      onChange={(e) => updateSetMeta(currSet.id, { command: e.target.value })}
                      className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-100"
                    />
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex flex-col gap-1 text-slate-400">
                      Hitungan
                      <input
                        type="number"
                        min={1}
                        max={64}
                        value={currSet.counts}
                        onChange={(e) => updateSetMeta(currSet.id, { counts: Math.max(1, Number(e.target.value) || 8) })}
                        className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-slate-400">
                      Tempo (BPM)
                      <input
                        type="number"
                        min={60}
                        max={180}
                        value={meta.bpm}
                        onChange={(e) => setMeta({ bpm: Math.max(60, Math.min(180, Number(e.target.value) || 108)) })}
                        className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-slate-400">
                      Jenis Langkah
                      <select
                        value={currSet.stepType}
                        onChange={(e) => updateSetMeta(currSet.id, { stepType: e.target.value as typeof currSet.stepType })}
                        className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100"
                      >
                        <option value="Langkah Biasa">Biasa</option>
                        <option value="Langkah Tegap">Tegap</option>
                        <option value="Haluan">Haluan</option>
                        <option value="Melintang">Melintang</option>
                        <option value="Formasi">Formasi</option>
                      </select>
                    </label>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Catatan Evaluasi Pelatih ({currSet.comments.length})</div>
                  <div className="max-h-20 overflow-y-auto space-y-1 pr-1">
                    {currSet.comments.map((c) => (
                      <div key={c.id} className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-[11px]">
                        <span className="font-semibold text-slate-200">{c.author}:</span> {c.text}
                      </div>
                    ))}
                    {currSet.comments.length === 0 && <div className="text-slate-500 text-[11px]">Belum ada catatan pada set ini.</div>}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Tambahkan catatan evaluasi..."
                      className="flex-1 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!commentText.trim()) return;
                        addCommentToActiveSet('Coach Hendri', preferences.collabRole, commentText);
                        setCommentText('');
                      }}
                      className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 rounded font-semibold text-white cursor-pointer"
                    >
                      Kirim
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 5. 3D VIEW (Viewport3DModule) */}
            {activeTool === 'view3d' && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'mezanin', label: 'Mezanin Tengah (L2)' },
                      { id: 'juri', label: 'Tribun Juri' },
                      { id: 'danton', label: 'Danton View' },
                      { id: 'sayapKiri', label: 'Samping Kiri' },
                      { id: 'sayapKanan', label: 'Samping Kanan' },
                      { id: 'backstage', label: 'Belakang / Backstage' },
                      { id: 'drone', label: 'Sudut Atas (Drone)' },
                      { id: 'hologram', label: 'Hologram' },
                    ] as { id: CameraPreset; label: string }[]
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('ruang3d');
                        flyToPreset(cam.id);
                      }}
                      className={`px-3 py-1.5 rounded font-medium cursor-pointer ${
                        preset === cam.id && activeTab === 'ruang3d'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-800">
                  <button type="button" onClick={toggleTour} className="px-3 py-1.5 bg-amber-600/25 border border-amber-500/60 text-amber-200 rounded cursor-pointer">
                    Tur Sinematik (C)
                  </button>
                  <button type="button" onClick={toggleHolo} className={`px-3 py-1.5 rounded border cursor-pointer ${holoEnabled ? 'bg-sky-600/25 border-sky-500 text-sky-200' : 'bg-slate-900 border-slate-700 text-slate-400'}`}>
                    Hologram: {holoEnabled ? 'Aktif' : 'Nonaktif'}
                  </button>
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.showProps}
                      onChange={() => toggleFieldOption('showProps')}
                    />
                    Tampilkan Tiang Bendera &amp; Properti
                  </label>
                </div>
              </div>
            )}

            {/* 6. PROPS (FieldPropModule) */}
            {activeTool === 'props' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { type: 'flagpole', label: '+ Tiang Bendera' },
                      { type: 'podium', label: '+ Mimbar Pembina' },
                      { type: 'cone', label: '+ Cone Batas' },
                      { type: 'judgeZone', label: '+ Zona Aman Juri' },
                    ] as { type: StageProp['type']; label: string }[]
                  ).map((btn) => (
                    <button
                      key={btn.type}
                      type="button"
                      onClick={() => addProp(btn.type)}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer"
                    >
                      {btn.label}
                    </button>
                  ))}
                  <label className="ml-auto flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={field.showProps} onChange={() => toggleFieldOption('showProps')} />
                    Tampilkan di 3D
                  </label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {field.props.map((p) => (
                    <div key={p.id} className="p-2.5 rounded bg-slate-900 border border-slate-800 flex items-center gap-2">
                      <input
                        type="color"
                        value={p.color ?? '#f97316'}
                        onChange={(e) => updateProp(p.id, { color: e.target.value })}
                        className="w-6 h-6 bg-transparent border-0 cursor-pointer shrink-0"
                        title="Warna properti"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="font-semibold truncate">{p.label}</div>
                        <div className="flex items-center gap-1.5 font-mono-tabular text-[11px]">
                          <label className="flex items-center gap-1">
                            X<input type="number" step={0.5} value={p.x} onChange={(e) => updateProp(p.id, { x: Number(e.target.value) })} className="w-12 px-1 py-0.5 bg-slate-950 border border-slate-700 rounded" />
                          </label>
                          <label className="flex items-center gap-1">
                            Y<input type="number" step={0.5} value={p.y} onChange={(e) => updateProp(p.id, { y: Number(e.target.value) })} className="w-12 px-1 py-0.5 bg-slate-950 border border-slate-700 rounded" />
                          </label>
                          <label className="flex items-center gap-1">
                            °<input type="number" step={15} value={p.rotation ?? 0} onChange={(e) => updateProp(p.id, { rotation: Number(e.target.value) })} className="w-12 px-1 py-0.5 bg-slate-950 border border-slate-700 rounded" />
                          </label>
                        </div>
                      </div>
                      <button type="button" onClick={() => deleteProp(p.id)} className="p-1 text-slate-500 hover:text-red-400 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 7. NAVIGATION (Playback & TimelineNav) */}
            {activeTool === 'navigation' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => setActiveSetIndex(activeSetIndex - 1)} className="p-2 bg-slate-900 border border-slate-700 rounded cursor-pointer"><SkipBack className="w-4 h-4" /></button>
                  <button type="button" onClick={togglePlay} className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-500 rounded font-semibold text-white cursor-pointer">
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {isPlaying ? 'Jeda' : 'Putar'}
                  </button>
                  <button type="button" onClick={() => setActiveSetIndex(activeSetIndex + 1)} className="p-2 bg-slate-900 border border-slate-700 rounded cursor-pointer"><SkipForward className="w-4 h-4" /></button>
                  <button
                    type="button"
                    onClick={() => setPreferences({ loopPlayback: !preferences.loopPlayback })}
                    className={`inline-flex items-center gap-1 px-3 py-2 rounded border cursor-pointer ${
                      preferences.loopPlayback ? 'bg-sky-600/25 border-sky-500 text-sky-200' : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" /> Loop
                  </button>
                  <select
                    value={playbackSpeed}
                    onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                    className="px-2.5 py-2 bg-slate-900 border border-slate-700 rounded font-mono-tabular cursor-pointer"
                  >
                    <option value={0.5}>0.5×</option>
                    <option value={1}>1×</option>
                    <option value={1.5}>1.5×</option>
                    <option value={2}>2×</option>
                  </select>
                  <button type="button" onClick={onOpenExport} className="ml-auto px-3 py-2 bg-amber-600 hover:bg-amber-500 rounded font-semibold text-white cursor-pointer">
                    Ekspor Video MP4 + Metronom
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => toggleLayer('ghostPrev')} className={`px-2.5 py-1 rounded border cursor-pointer ${layers.ghostPrev ? 'bg-blue-600/25 border-blue-500 text-blue-200' : 'bg-slate-900 border-slate-700 text-slate-400'}`}>Ghost Sebelum (Biru 35%)</button>
                  <button type="button" onClick={() => toggleLayer('ghostNext')} className={`px-2.5 py-1 rounded border cursor-pointer ${layers.ghostNext ? 'bg-emerald-600/25 border-emerald-500 text-emerald-200' : 'bg-slate-900 border-slate-700 text-slate-400'}`}>Ghost Sesudah (Hijau 35%)</button>
                  <button type="button" onClick={() => toggleLayer('pathways')} className={`px-2.5 py-1 rounded border cursor-pointer ${layers.pathways ? 'bg-sky-600/25 border-sky-500 text-sky-200' : 'bg-slate-900 border-slate-700 text-slate-400'}`}>Jalur &amp; Kurva</button>
                  <button type="button" onClick={() => toggleLayer('collisions')} className={`px-2.5 py-1 rounded border cursor-pointer ${layers.collisions ? 'bg-red-600/25 border-red-500 text-red-200' : 'bg-slate-900 border-slate-700 text-slate-400'}`}>Indikator Tabrakan</button>
                </div>
              </div>
            )}

            {/* 8. SETTINGS (AppPreferencesModule) */}
            {activeTool === 'settings' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                <div className="p-3 rounded bg-slate-900 border border-slate-800 space-y-2">
                  <div className="font-semibold text-slate-300">Tampilan &amp; Suara</div>
                  <button type="button" onClick={toggleLighting} className="w-full inline-flex items-center justify-center gap-2 py-1.5 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer">
                    {lighting === 'siang' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-400" />}
                    Tema: {lighting === 'siang' ? 'Siang' : 'Malam'}
                  </button>
                  <button type="button" onClick={handleVoice} className={`w-full inline-flex items-center justify-center gap-2 py-1.5 rounded cursor-pointer ${listening ? 'bg-red-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    Kontrol Suara (id-ID)
                  </button>
                </div>
                <div className="p-3 rounded bg-slate-900 border border-slate-800 space-y-2">
                  <div className="font-semibold text-slate-300">Editor Offline-First</div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={preferences.snapToGrid} onChange={(e) => setPreferences({ snapToGrid: e.target.checked })} />
                    Snap-to-Grid otomatis
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={preferences.autoSave} onChange={(e) => setPreferences({ autoSave: e.target.checked })} />
                    Auto-Save lokal (Offline)
                  </label>
                  <div className="text-[11px] text-emerald-400">Penyimpanan lokal siap tanpa sinyal.</div>
                </div>
                <div className="p-3 rounded bg-slate-900 border border-slate-800 space-y-2">
                  <div className="font-semibold text-slate-300">Hak Akses Kolaborasi</div>
                  <select
                    value={preferences.collabRole}
                    onChange={(e) => setPreferences({ collabRole: e.target.value as typeof preferences.collabRole })}
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded cursor-pointer"
                  >
                    <option value="Owner">Owner (Pelatih Utama)</option>
                    <option value="Editor">Editor (Asisten Pelatih)</option>
                    <option value="Viewer">Viewer (Juri / Komentator)</option>
                  </select>
                </div>
              </div>
            )}

            {/* 9. DANCERS SETTINGS (MarkerStyleModule) */}
            {activeTool === 'markerStyle' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1 text-slate-300">
                  Ukuran Marker ({Math.round(markerStyle.size * 100)}%)
                  <input
                    type="range"
                    min={0.7}
                    max={1.4}
                    step={0.05}
                    value={markerStyle.size}
                    onChange={(e) => setMarkerStyle({ size: Number(e.target.value) })}
                    className="vafor-range w-full mt-1"
                  />
                </label>
                <label className="flex flex-col gap-1 text-slate-300">
                  Bentuk Marker
                  <select
                    value={markerStyle.shape}
                    onChange={(e) => setMarkerStyle({ shape: e.target.value as typeof markerStyle.shape })}
                    className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded cursor-pointer"
                  >
                    <option value="circle">Lingkaran</option>
                    <option value="square">Kotak</option>
                    <option value="diamond">Berlian</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-slate-300">
                  Skema Warna
                  <select
                    value={markerStyle.colorScheme}
                    onChange={(e) => setMarkerStyle({ colorScheme: e.target.value as typeof markerStyle.colorScheme })}
                    className="px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded cursor-pointer"
                  >
                    <option value="custom">Warna Kustom per Peserta</option>
                    <option value="group">Berdasarkan Tag Grup</option>
                    <option value="uniform">Seragam (#38BDF8)</option>
                  </select>
                </label>
                <div className="space-y-2">
                  <label className="flex flex-col gap-1 text-slate-300">
                    Mode Label
                    <select
                      value={markerStyle.labelMode}
                      onChange={(e) => setMarkerStyle({ labelMode: e.target.value as typeof markerStyle.labelMode })}
                      className="px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded cursor-pointer"
                    >
                      <option value="number">Nomor Urut</option>
                      <option value="label">Label Bebas</option>
                      <option value="none">Tanpa Label</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markerStyle.showFacingArrow}
                      onChange={(e) => setMarkerStyle({ showFacingArrow: e.target.checked })}
                    />
                    Panah arah hadap
                  </label>
                </div>
              </div>
            )}

            {/* 10. STAGE SETTINGS (ArenaConfigModule) */}
            {activeTool === 'stageSettings' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Preset Ukuran Resmi</div>
                  <div className="flex flex-col gap-1.5">
                    {[
                      { w: 22, h: 15, label: '22 × 15 m (Standar LKBB)' },
                      { w: 25, h: 18, label: '25 × 18 m (Arena Besar)' },
                      { w: 30, h: 20, label: '30 × 20 m (Lapangan Upacara)' },
                    ].map((fp) => (
                      <button
                        key={fp.label}
                        type="button"
                        onClick={() => setDimensions(fp.w, fp.h)}
                        className={`px-2.5 py-1.5 rounded border text-left cursor-pointer ${
                          field.width === fp.w && field.height === fp.h
                            ? 'bg-sky-600/25 border-sky-500 text-sky-200'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {fp.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Dimensi &amp; Grid Langkah</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1 text-slate-400">
                      Lebar (m)
                      <input type="number" min={10} max={40} value={field.width} onChange={(e) => setDimensions(Number(e.target.value) || 22, field.height)} className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100" />
                    </label>
                    <label className="flex flex-col gap-1 text-slate-400">
                      Panjang (m)
                      <input type="number" min={8} max={30} value={field.height} onChange={(e) => setDimensions(field.width, Number(e.target.value) || 15)} className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100" />
                    </label>
                    <label className="flex flex-col gap-1 text-slate-400">
                      Grid Langkah
                      <select value={field.gridStep} onChange={(e) => setGridStep(Number(e.target.value))} className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100">
                        <option value={0.5}>50 cm</option>
                        <option value={0.6}>60 cm (PBB)</option>
                        <option value={0.75}>75 cm</option>
                        <option value={1.0}>100 cm</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-slate-400">
                      Backstage (m)
                      <input type="number" step={0.5} min={1.5} max={8} value={field.backstageDepth} onChange={(e) => setBackstageDepth(Number(e.target.value) || 3.6)} className="px-2 py-1 bg-slate-900 border border-slate-700 rounded font-mono-tabular text-slate-100" />
                    </label>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-slate-300">Latar Denah Lapangan</div>
                  <label className="block w-full text-center px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded cursor-pointer">
                    Impor Foto Denah
                    <input type="file" accept="image/*" onChange={handleBgUpload} className="hidden" />
                  </label>
                  {field.backgroundImage && (
                    <button type="button" onClick={() => setBackgroundImage(null)} className="w-full py-1.5 text-red-400 hover:underline cursor-pointer">
                      Hapus Foto Denah
                    </button>
                  )}
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer pt-1">
                    <input type="checkbox" checked={field.showGrid} onChange={() => toggleFieldOption('showGrid')} />
                    Tampilkan Grid PBB
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── Bottom Center Compact Glassy Timeline Dock ─── */}
      <div
        className={`fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(920px,94vw)] flex flex-col items-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          controlsHidden ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse Handle */}
        <button
          type="button"
          onClick={toggleControlsHidden}
          className="inline-flex items-center gap-1.5 px-3.5 py-0.5 rounded-t-xl vafor-glass-dock border-b-0 text-[10px] font-medium text-sky-100 hover:text-white cursor-pointer"
          title="Sembunyikan/Tampilkan Sidebar & Timeline (H)"
        >
          {controlsHidden ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {controlsHidden ? 'Tampilkan Toolbar (H)' : 'Sembunyikan (H)'}
        </button>

      {/* Hit Count Editor Popover (opens above timeline dock when clicking Hit button) */}
      {!controlsHidden && hitEditorSetId && (() => {
        const targetIdx = sets.findIndex((st) => st.id === hitEditorSetId);
        const targetSet = targetIdx >= 0 ? sets[targetIdx] : null;
        if (!targetSet) return null;
        const targetRange = hitRanges[targetIdx];
        const applyCount = (nextVal: number) => {
          const clamped = Math.max(1, Math.min(64, Math.round(nextVal) || 1));
          updateSetMeta(targetSet.id, { counts: clamped });
        };
        return (
          <div className="mb-2 px-3.5 py-2.5 rounded-xl bg-[#191919]/97 border border-[#38BDF8]/50 shadow-2xl text-xs text-neutral-100 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">
                Step {targetIdx + 1}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#38BDF8]/20 border border-[#38BDF8]/40 text-[#7DD3FC] font-mono-tabular text-[10px]">
                {targetRange?.label ?? `${targetSet.counts} hit`}
              </span>
            </div>

            <div className="flex items-center rounded-lg bg-neutral-900 border border-white/15 overflow-hidden">
              <button
                type="button"
                onClick={() => applyCount(targetSet.counts - 1)}
                className="px-2 py-1 text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
                title="Kurangi 1 hitungan"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                min={1}
                max={64}
                value={targetSet.counts}
                onChange={(e) => applyCount(Number(e.target.value))}
                className="w-11 text-center bg-transparent font-mono-tabular font-bold text-white text-xs focus:outline-none"
                aria-label="Jumlah hitungan"
              />
              <button
                type="button"
                onClick={() => applyCount(targetSet.counts + 1)}
                className="px-2 py-1 text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
                title="Tambah 1 hitungan"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              {[4, 8, 12, 16, 24, 32].map((presetVal) => (
                <button
                  key={presetVal}
                  type="button"
                  onClick={() => applyCount(presetVal)}
                  className={`px-2 py-1 rounded-md font-mono-tabular text-[11px] cursor-pointer border transition-colors ${
                    targetSet.counts === presetVal
                      ? 'bg-[#38BDF8] border-[#38BDF8] text-[#082F49] font-semibold'
                      : 'bg-neutral-900 border-white/10 text-neutral-300 hover:text-white hover:border-white/25'
                  }`}
                >
                  {presetVal}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setHitEditorSetId(null)}
              className="ml-auto p-1 rounded hover:bg-white/10 text-neutral-400 hover:text-white cursor-pointer"
              title="Tutup pengaturan hitungan"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Main Dock Frame: Compact Glassy Timeline Strip */}
      <div className="w-full vafor-glass-dock rounded-2xl overflow-hidden text-neutral-100">
        {/* Timeline Row: Play + Undo/Redo + Luminous Blue-Purple Keyframe Step Tabs + Scrubber */}
        <div className="flex items-center gap-2 px-3 py-2 text-[11px]">
          <button
            type="button"
            onClick={togglePlay}
            className="p-1.5 rounded-full bg-gradient-to-br from-sky-300 via-sky-400 to-violet-500 hover:from-white hover:to-violet-400 text-[#082F49] shadow-[0_0_14px_rgba(56,189,248,0.45)] cursor-pointer shrink-0 transition-all duration-200"
            title="Putar / Jeda (Spasi)"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          <div className="flex items-center gap-0.5 rounded-full bg-neutral-900 border border-white/10 px-1 py-0.5 shrink-0">
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              className="p-1 rounded-full hover:bg-neutral-800 text-neutral-200 disabled:opacity-30 cursor-pointer"
              title="Undo (Ctrl+Z · 50 langkah)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              className="p-1 rounded-full hover:bg-neutral-800 text-neutral-200 disabled:opacity-30 cursor-pointer"
              title="Redo (Ctrl+Y · 50 langkah)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Draggable Keyframe Step Tabs (ArrangeUs style with Hit X–Y) */}
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto py-0.5">
            {sets.map((st, idx) => {
              const active = idx === activeSetIndex;
              const range = hitRanges[idx];
              const editingHit = hitEditorSetId === st.id;
              return (
                <div
                  key={st.id}
                  draggable
                  onDragStart={() => setDragSetIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragSetIdx !== null) reorderSets(dragSetIdx, idx);
                    setDragSetIdx(null);
                  }}
                  onClick={() => setActiveSetIndex(idx)}
                  className={`inline-flex items-center gap-1.5 pl-3.5 pr-1.5 py-1 rounded-full whitespace-nowrap shrink-0 cursor-pointer transition-colors border text-xs ${
                    active
                      ? 'bg-[#38BDF8] border-[#38BDF8] text-[#082F49] font-semibold shadow-sm'
                      : 'bg-[#0C4A6E]/75 border-[#38BDF8]/25 text-sky-100/90 hover:bg-[#0369A1] hover:text-white'
                  }`}
                  title={`${st.name} · Klik untuk edit step · Seret untuk urutkan ulang`}
                >
                  <span>Step {idx + 1}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveSetIndex(idx);
                      setHitEditorSetId((prev) => (prev === st.id ? null : st.id));
                    }}
                    className={`px-2 py-0.5 rounded-full font-mono-tabular text-[10px] font-semibold cursor-pointer transition-colors border ${
                      editingHit
                        ? 'bg-white text-[#0284C7] border-white'
                        : active
                        ? 'bg-[#082F49]/18 hover:bg-[#082F49]/28 text-[#082F49] border-[#082F49]/25'
                        : 'bg-black/25 hover:bg-black/40 text-sky-100 border-white/10'
                    }`}
                    title="Klik untuk mengatur jumlah hitungan"
                  >
                    {range?.label ?? `${st.counts}h`}
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => addSet(activeSetIndex)}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-transparent hover:bg-[#38BDF8]/15 border border-[#38BDF8]/80 text-white whitespace-nowrap shrink-0 cursor-pointer text-xs font-medium"
              title="Duplikasi step aktif sebagai keyframe baru"
            >
              <Plus className="w-3.5 h-3.5 text-[#38BDF8]" /> Add step
            </button>
          </div>

          {/* Compact Scrubber + Audit Readout */}
          <div className="hidden md:flex items-center gap-2 shrink-0 pl-2 border-l border-white/10">
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={transitionProgress}
              onChange={(e) => {
                setIsPlaying(false);
                setTransitionProgress(parseFloat(e.target.value));
              }}
              className="vafor-range w-24"
            />
            <span className={`font-mono-tabular text-[11px] whitespace-nowrap ${issueCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {issueCount > 0 ? `${issueCount} cek` : 'Aman'}
            </span>
          </div>
        </div>
      </div>
      </div>
    </>
  );
};
