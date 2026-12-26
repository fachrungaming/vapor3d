import { create } from 'zustand';
import {
  DEFAULT_FIELD_CONFIG,
  alignPoses,
  applyFollowTheLeader,
  applyHeadingAction,
  applyPinwheel,
  applyShortestPath,
  convertDeltaToStepAction,
  createEmptyFormationSets,
  createInitialSets,
  createPasukan16,
  createPasukanByCount,
  formatStepAction,
  generatePresetPoses,
  getActionCounts,
  normalizeDeg,
  recomputePoseFromActions,
  transformPoses,
} from '../lib/choreography';
import {
  generateAutoChoreography,
  type AutoChoreographyOptions,
  type AutoChoreographyResult,
} from '../lib/autoChoreographer';
import type {
  AppPreferences,
  AppTab,
  ArrangeToolKey,
  CameraPreset,
  FieldConfig,
  FlatRosterExport,
  FormationSet,
  LayerVisibility,
  LightingMode,
  MarkerShape,
  MarkerStyleConfig,
  Personnel,
  PersonnelPose,
  PresetFormationType,
  ProjectMeta,
  SharePayload,
  StageProp,
  StepAction,
  StoredProjectSnapshot,
} from '../lib/types';

const STORAGE_KEY = 'vafor3d_offline_state_v1';
const PROJECTS_KEY = 'vafor3d_projects_library_v1';

// ─── useFieldStore ──────────────────────────────────────────────────────────
interface FieldStoreState {
  field: FieldConfig;
  setDimensions: (width: number, height: number) => void;
  setGridStep: (step: number) => void;
  setBackstageDepth: (depth: number) => void;
  setBackgroundImage: (url: string | null, fit?: FieldConfig['backgroundFit']) => void;
  toggleFieldOption: (key: 'showGrid' | 'showCenterLines' | 'showProps') => void;
  addProp: (type: StageProp['type'], label?: string) => void;
  updateProp: (id: string, partial: Partial<StageProp>) => void;
  deleteProp: (id: string) => void;
  replaceField: (field: FieldConfig) => void;
}

export const useFieldStore = create<FieldStoreState>((set) => ({
  field: DEFAULT_FIELD_CONFIG,
  setDimensions: (width, height) =>
    set((s) => ({
      field: {
        ...s.field,
        width: Math.max(10, Math.min(40, width)),
        height: Math.max(8, Math.min(30, height)),
        props: s.field.props.map((p) => {
          if (p.id === 'flag-1') return { ...p, y: height / 2 + 1.7 };
          if (p.id === 'podium-1') return { ...p, y: height / 2 + 0.8 };
          if (p.id === 'cone-fl') return { ...p, x: -width / 2, y: height / 2 };
          if (p.id === 'cone-fr') return { ...p, x: width / 2, y: height / 2 };
          if (p.id === 'cone-bl') return { ...p, x: -width / 2, y: -height / 2 };
          if (p.id === 'cone-br') return { ...p, x: width / 2, y: -height / 2 };
          return p;
        }),
      },
    })),
  setGridStep: (gridStep) => set((s) => ({ field: { ...s.field, gridStep } })),
  setBackstageDepth: (backstageDepth) =>
    set((s) => ({ field: { ...s.field, backstageDepth: Math.max(1.5, Math.min(8, backstageDepth)) } })),
  setBackgroundImage: (backgroundImage, backgroundFit) =>
    set((s) => ({
      field: {
        ...s.field,
        backgroundImage,
        backgroundFit: backgroundFit ?? s.field.backgroundFit,
      },
    })),
  toggleFieldOption: (key) =>
    set((s) => ({ field: { ...s.field, [key]: !s.field[key] } })),
  addProp: (type, label) =>
    set((s) => {
      const defaults: Record<StageProp['type'], { label: string; color: string; y: number }> = {
        flagpole: { label: 'Tiang Bendera', color: '#dc2626', y: s.field.height / 2 + 1.4 },
        podium: { label: 'Mimbar Pembina', color: '#7c2d12', y: s.field.height / 2 + 0.7 },
        cone: { label: 'Cone Batas', color: '#f97316', y: 0 },
        judgeZone: { label: 'Zona Aman Juri', color: '#ef4444', y: s.field.height / 2 + 1.0 },
      };
      const cfg = defaults[type];
      const next: StageProp = {
        id: `prop-${Date.now()}`,
        type,
        label: label ?? cfg.label,
        x: 0,
        y: cfg.y,
        rotation: 0,
        color: cfg.color,
        opacity: 1,
      };
      return { field: { ...s.field, props: [...s.field.props, next] } };
    }),
  updateProp: (id, partial) =>
    set((s) => ({
      field: {
        ...s.field,
        props: s.field.props.map((p) => (p.id === id ? { ...p, ...partial } : p)),
      },
    })),
  deleteProp: (id) =>
    set((s) => ({
      field: {
        ...s.field,
        props: s.field.props.filter((p) => p.id !== id),
      },
    })),
  replaceField: (field) => set({ field }),
}));

// ─── useCameraStore ─────────────────────────────────────────────────────────
interface CameraStoreState {
  activeTab: AppTab;
  preset: CameraPreset;
  presetTrigger: number;
  lighting: LightingMode;
  tourActive: boolean;
  controlsHidden: boolean;
  videotronMode: 'split' | 'canvas' | 'cameras' | 'audit';
  activeTool: ArrangeToolKey | null;
  audioPanelOpen: boolean;
  setActiveTab: (tab: AppTab) => void;
  flyToPreset: (preset: CameraPreset) => void;
  setLighting: (mode: LightingMode) => void;
  toggleLighting: () => void;
  setTourActive: (val: boolean) => void;
  toggleTour: () => void;
  setControlsHidden: (val: boolean) => void;
  toggleControlsHidden: () => void;
  setVideotronMode: (mode: 'split' | 'canvas' | 'cameras' | 'audit') => void;
  setActiveTool: (tool: ArrangeToolKey | null) => void;
  toggleTool: (tool: ArrangeToolKey) => void;
  setAudioPanelOpen: (val: boolean) => void;
  toggleAudioPanel: () => void;
}

export const useCameraStore = create<CameraStoreState>((set) => ({
  activeTab: 'ruang3d',
  preset: 'mezanin',
  presetTrigger: 0,
  lighting: 'siang',
  tourActive: false,
  controlsHidden: false,
  videotronMode: 'split',
  activeTool: null,
  audioPanelOpen: false,
  setActiveTab: (activeTab) => set({ activeTab }),
  flyToPreset: (preset) =>
    set((s) => ({ preset, presetTrigger: s.presetTrigger + 1, tourActive: false })),
  setLighting: (lighting) => set({ lighting }),
  toggleLighting: () => set((s) => ({ lighting: s.lighting === 'siang' ? 'malam' : 'siang' })),
  setTourActive: (tourActive) => set({ tourActive }),
  toggleTour: () => set((s) => ({ tourActive: !s.tourActive })),
  setControlsHidden: (controlsHidden) => set({ controlsHidden }),
  toggleControlsHidden: () => set((s) => ({ controlsHidden: !s.controlsHidden })),
  setVideotronMode: (videotronMode) => set({ videotronMode }),
  setActiveTool: (activeTool) => set({ activeTool }),
  toggleTool: (tool) => set((s) => ({ activeTool: s.activeTool === tool ? null : tool })),
  setAudioPanelOpen: (audioPanelOpen) => set({ audioPanelOpen }),
  toggleAudioPanel: () => set((s) => ({ audioPanelOpen: !s.audioPanelOpen })),
}));

// ─── useHologramStore ───────────────────────────────────────────────────────
interface HologramStoreState {
  enabled: boolean;
  scale: 0.5 | 1.0 | 1.5;
  autoRotate: boolean;
  showLabels: boolean;
  toggleEnabled: () => void;
  setScale: (scale: 0.5 | 1.0 | 1.5) => void;
  toggleAutoRotate: () => void;
  toggleLabels: () => void;
}

export const useHologramStore = create<HologramStoreState>((set) => ({
  enabled: true,
  scale: 1.0,
  autoRotate: true,
  showLabels: true,
  toggleEnabled: () => set((s) => ({ enabled: !s.enabled })),
  setScale: (scale) => set({ scale }),
  toggleAutoRotate: () => set((s) => ({ autoRotate: !s.autoRotate })),
  toggleLabels: () => set((s) => ({ showLabels: !s.showLabels })),
}));

// ─── useFormationStore ──────────────────────────────────────────────────────
interface HistoryEntry {
  sets: FormationSet[];
  members: Personnel[];
}

interface FormationStoreState {
  meta: ProjectMeta;
  savedProjects: StoredProjectSnapshot[];
  members: Personnel[];
  sets: FormationSet[];
  activeSetIndex: number;
  selectedMemberIds: string[];
  clipboardPoses: Record<string, PersonnelPose> | null;
  layers: LayerVisibility;
  markerStyle: MarkerStyleConfig;
  preferences: AppPreferences;
  isPlaying: boolean;
  playbackSpeed: number;
  transitionProgress: number;
  metronomeEnabled: boolean;
  musicUrl: string | null;
  musicName: string | null;
  musicPeaks: number[];
  readOnlyViewer: boolean;
  highlightMemberId: string | null;
  toastMessage: string | null;
  voiceTranscript: string;
  historyPast: HistoryEntry[];
  historyFuture: HistoryEntry[];
  // Actions
  setMeta: (partial: Partial<ProjectMeta>) => void;
  setMarkerStyle: (partial: Partial<MarkerStyleConfig>) => void;
  setPreferences: (partial: Partial<AppPreferences>) => void;
  setActiveSetIndex: (idx: number) => void;
  setTransitionProgress: (p: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setPlaybackSpeed: (speed: number) => void;
  toggleMetronome: () => void;
  setMusicTrack: (url: string | null, name: string | null, peaks: number[]) => void;
  toggleLayer: (key: keyof LayerVisibility) => void;
  selectMember: (id: string, multi?: boolean) => void;
  selectAllMembers: () => void;
  clearSelection: () => void;
  pushHistory: () => void;
  commitDragHistory: (prevSets: FormationSet[]) => void;
  undo: () => void;
  redo: () => void;
  updatePose: (setId: string, memberId: string, partial: Partial<PersonnelPose>, skipHistory?: boolean) => void;
  applyBatchMove: (
    setId: string,
    targetPositions: Record<string, { x: number; y: number; isBackstage?: boolean }>,
    delta: { dx: number; dy: number },
    propagateToNext: boolean,
    skipHistory?: boolean,
    baseSets?: FormationSet[]
  ) => void;
  applyStepCommand: (action: StepAction, targetMemberIds?: string[]) => void;
  replaceMemberActions: (setId: string, memberIds: string[], actions: StepAction[]) => void;
  convertDeltaToCommand: (setId: string, memberId: string, dx: number, dy: number) => void;
  clearMemberActions: (setId: string, memberIds: string[]) => void;
  applyAutoChoreography: (options: AutoChoreographyOptions) => AutoChoreographyResult | null;
  updateSetMeta: (setId: string, partial: Partial<Pick<FormationSet, 'name' | 'command' | 'stepType' | 'counts' | 'holdCounts'>>) => void;
  addSet: (afterIndex?: number) => void;
  duplicateSet: (index: number) => void;
  deleteSet: (index: number) => void;
  reorderSets: (fromIndex: number, toIndex: number) => void;
  applyPresetToActiveSet: (preset: PresetFormationType) => void;
  transformSelected: (action: Parameters<typeof transformPoses>[2]) => void;
  alignSelected: (mode: Parameters<typeof alignPoses>[2]) => void;
  swapSelectedTwo: () => void;
  copySelectedPoses: () => void;
  pasteCopiedPoses: () => void;
  runShortestPath: () => void;
  runFollowTheLeader: () => void;
  runPinwheel: (deg: 45 | 90 | 180) => void;
  addCommentToActiveSet: (author: string, role: 'Owner' | 'Editor' | 'Viewer', text: string) => void;
  loadCrew: (members: Personnel[]) => void;
  addMember: (label?: string, color?: string, group?: string | null, shape?: MarkerShape) => void;
  updateMember: (id: string, partial: Partial<Personnel>) => void;
  deleteMember: (id: string) => void;
  createNewFormationProject: (title: string, participantCount: number, fieldW?: number, fieldH?: number, bpm?: number) => void;
  createImportedFormationProject: (payload: {
    title: string;
    fieldW: number;
    fieldH: number;
    bpm: number;
    members: Personnel[];
    sets: FormationSet[];
    sourceTag?: string;
  }) => void;
  clearAllFormationsToManual: () => void;
  switchProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  setToast: (msg: string | null) => void;
  setVoiceTranscript: (t: string) => void;
  setHighlightMemberId: (id: string | null) => void;
  enterReadOnlyViewer: (payload: SharePayload) => void;
  exitReadOnlyViewer: () => void;
  importProjectJSON: (raw: string) => boolean;
  exportProjectJSON: () => string;
  resetDemoProject: () => void;
  saveToLocalStorage: () => void;
  loadFromLocalStorage: () => void;
}

const initialMembers = createPasukan16();
const initialSets = createInitialSets(initialMembers, DEFAULT_FIELD_CONFIG);
const initialMeta: ProjectMeta = {
  id: 'vafor-garuda-2026',
  title: 'Formasi Vafor Garuda Nusantara',
  teamName: 'Paskibra SMA Harapan Bangsa',
  tags: ['#Lomba', '#Vafor1', '#LKBB2026'],
  bpm: 108,
  updatedAt: new Date().toISOString(),
  minSpacingThreshold: 0.8,
  maxStepThreshold: 0.85,
};

function cloneSnapshot(sets: FormationSet[], members: Personnel[]): HistoryEntry {
  return {
    sets: JSON.parse(JSON.stringify(sets)),
    members: JSON.parse(JSON.stringify(members)),
  };
}

export const useFormationStore = create<FormationStoreState>((set, get) => ({
  meta: initialMeta,
  savedProjects: [
    { meta: initialMeta, field: DEFAULT_FIELD_CONFIG, members: initialMembers, sets: initialSets },
  ],
  members: initialMembers,
  sets: initialSets,
  activeSetIndex: 1,
  selectedMemberIds: ['p-1'],
  clipboardPoses: null,
  layers: {
    personnel: true,
    pathways: true,
    ghostPrev: true,
    ghostNext: false,
    boundaries: true,
    collisions: true,
    labels: true,
  },
  markerStyle: {
    size: 1.0,
    shape: 'circle',
    colorScheme: 'custom',
    labelMode: 'number',
    showFacingArrow: true,
  },
  preferences: {
    snapToGrid: true,
    snapToCenterAxis: true,
    applyDeltaToNext: false,
    autoSave: true,
    loopPlayback: false,
    collabRole: 'Owner',
  },
  isPlaying: false,
  playbackSpeed: 1,
  transitionProgress: 1,
  metronomeEnabled: true,
  musicUrl: null,
  musicName: null,
  musicPeaks: [],
  readOnlyViewer: false,
  highlightMemberId: null,
  toastMessage: null,
  voiceTranscript: '',
  historyPast: [],
  historyFuture: [],

  setMeta: (partial) => {
    set((s) => ({ meta: { ...s.meta, ...partial, updatedAt: new Date().toISOString() } }));
    if (get().preferences.autoSave) get().saveToLocalStorage();
  },

  setMarkerStyle: (partial) => set((s) => ({ markerStyle: { ...s.markerStyle, ...partial } })),
  setPreferences: (partial) => set((s) => ({ preferences: { ...s.preferences, ...partial } })),

  setActiveSetIndex: (idx) => {
    const sets = get().sets;
    const clamped = Math.max(0, Math.min(sets.length - 1, idx));
    set({ activeSetIndex: clamped, transitionProgress: 1 });
  },

  setTransitionProgress: (transitionProgress) =>
    set({ transitionProgress: Math.max(0, Math.min(1, transitionProgress)) }),

  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlay: () => {
    const s = get();
    if (!s.isPlaying && s.activeSetIndex === 0) {
      set({ activeSetIndex: Math.min(1, s.sets.length - 1), transitionProgress: 0, isPlaying: true });
    } else if (!s.isPlaying && s.transitionProgress >= 0.99) {
      set({ transitionProgress: 0, isPlaying: true });
    } else {
      set({ isPlaying: !s.isPlaying });
    }
  },
  setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),
  toggleMetronome: () => set((s) => ({ metronomeEnabled: !s.metronomeEnabled })),
  setMusicTrack: (musicUrl, musicName, musicPeaks) => set({ musicUrl, musicName, musicPeaks }),

  toggleLayer: (key) => set((s) => ({ layers: { ...s.layers, [key]: !s.layers[key] } })),

  selectMember: (id, multi = false) =>
    set((s) => {
      if (!multi) return { selectedMemberIds: [id] };
      return s.selectedMemberIds.includes(id)
        ? { selectedMemberIds: s.selectedMemberIds.filter((x) => x !== id) }
        : { selectedMemberIds: [...s.selectedMemberIds, id] };
    }),
  selectAllMembers: () => set((s) => ({ selectedMemberIds: s.members.map((m) => m.id) })),
  clearSelection: () => set({ selectedMemberIds: [] }),

  pushHistory: () => {
    const s = get();
    const entry = cloneSnapshot(s.sets, s.members);
    set({ historyPast: [...s.historyPast.slice(-49), entry], historyFuture: [] });
  },

  commitDragHistory: (prevSets) => {
    const s = get();
    const entry: HistoryEntry = {
      sets: JSON.parse(JSON.stringify(prevSets)),
      members: JSON.parse(JSON.stringify(s.members)),
    };
    set({ historyPast: [...s.historyPast.slice(-49), entry], historyFuture: [] });
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  undo: () => {
    const s = get();
    if (s.historyPast.length === 0) {
      s.setToast('Tidak ada riwayat undo.');
      return;
    }
    const prev = s.historyPast[s.historyPast.length - 1];
    const curr = cloneSnapshot(s.sets, s.members);
    set({
      sets: prev.sets,
      members: prev.members,
      historyPast: s.historyPast.slice(0, -1),
      historyFuture: [curr, ...s.historyFuture.slice(0, 49)],
      activeSetIndex: Math.min(s.activeSetIndex, prev.sets.length - 1),
    });
    s.setToast('Undo berhasil.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  redo: () => {
    const s = get();
    if (s.historyFuture.length === 0) {
      s.setToast('Tidak ada riwayat redo.');
      return;
    }
    const next = s.historyFuture[0];
    const curr = cloneSnapshot(s.sets, s.members);
    set({
      sets: next.sets,
      members: next.members,
      historyPast: [...s.historyPast.slice(-49), curr],
      historyFuture: s.historyFuture.slice(1),
      activeSetIndex: Math.min(s.activeSetIndex, next.sets.length - 1),
    });
    s.setToast('Redo berhasil.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  updatePose: (setId, memberId, partial, skipHistory = false) => {
    const s = get();
    if (s.readOnlyViewer) return;
    if (!skipHistory) s.pushHistory();
    set((currState) => ({
      sets: currState.sets.map((st) => {
        if (st.id !== setId) return st;
        const curr = st.poses[memberId] ?? { x: 0, y: 0, facing: 0 };
        return { ...st, poses: { ...st.poses, [memberId]: { ...curr, ...partial } } };
      }),
    }));
    if (!skipHistory && get().preferences.autoSave) get().saveToLocalStorage();
  },

  applyBatchMove: (setId, targetPositions, delta, propagateToNext, skipHistory = false, baseSets) => {
    const s = get();
    if (s.readOnlyViewer) return;
    if (!skipHistory) s.pushHistory();
    const fieldHalfH = useFieldStore.getState().field.height / 2;
    const sourceSets = baseSets ?? s.sets;
    const targetIdx = sourceSets.findIndex((st) => st.id === setId);
    if (targetIdx < 0) return;

    const movedIds = Object.keys(targetPositions);
    if (movedIds.length === 0) return;

    const nextSets = sourceSets.map((st, idx) => {
      if (idx === targetIdx) {
        const nextPoses = { ...st.poses };
        movedIds.forEach((id) => {
          const curr = st.poses[id] ?? { x: 0, y: 0, facing: 0 };
          const tp = targetPositions[id];
          nextPoses[id] = {
            ...curr,
            x: tp.x,
            y: tp.y,
            isBackstage: tp.isBackstage ?? tp.y < -fieldHalfH,
          };
        });
        return { ...st, poses: nextPoses };
      }
      if (propagateToNext && idx > targetIdx) {
        const nextPoses = { ...st.poses };
        movedIds.forEach((id) => {
          const curr = st.poses[id];
          if (!curr) return;
          const nx = Number((curr.x + delta.dx).toFixed(2));
          const ny = Number((curr.y + delta.dy).toFixed(2));
          nextPoses[id] = {
            ...curr,
            x: nx,
            y: ny,
            isBackstage: ny < -fieldHalfH,
          };
        });
        return { ...st, poses: nextPoses };
      }
      return st;
    });

    set({ sets: nextSets });
    if (!skipHistory && get().preferences.autoSave) get().saveToLocalStorage();
  },

  applyStepCommand: (action, targetMemberIds) => {
    const s = get();
    if (s.readOnlyViewer) return;
    const currSet = s.sets[s.activeSetIndex];
    if (!currSet) return;
    const ids = (targetMemberIds && targetMemberIds.length > 0)
      ? targetMemberIds
      : s.selectedMemberIds.length > 0
      ? s.selectedMemberIds
      : [];
    if (ids.length === 0) {
      s.setToast('Pilih minimal 1 peserta terlebih dahulu.');
      return;
    }

    const field = useFieldStore.getState().field;
    const fieldHalfH = field.height / 2;
    const effectiveAction: StepAction = {
      ...action,
      counts: getActionCounts(action),
    };

    s.pushHistory();
    const nextPoses = { ...currSet.poses };
    ids.forEach((id) => {
      const currPose = nextPoses[id] ?? { x: 0, y: 0, facing: 0 };
      nextPoses[id] = applyHeadingAction(currPose, effectiveAction, field.gridStep, fieldHalfH);
    });

    set({
      sets: s.sets.map((st, idx) => (idx === s.activeSetIndex ? { ...st, poses: nextPoses } : st)),
      transitionProgress: 1,
    });
    const label = formatStepAction(effectiveAction);
    s.setToast(
      ids.length > 1
        ? `${label} diterapkan ke ${ids.length} peserta.`
        : `${label} diterapkan.`
    );
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  replaceMemberActions: (setId, memberIds, actions) => {
    const s = get();
    if (s.readOnlyViewer || memberIds.length === 0) return;
    const setIdx = s.sets.findIndex((st) => st.id === setId);
    if (setIdx < 0) return;
    const prevSet = setIdx > 0 ? s.sets[setIdx - 1] : null;
    const field = useFieldStore.getState().field;
    const fieldHalfH = field.height / 2;

    s.pushHistory();
    set({
      sets: s.sets.map((st, idx) => {
        if (idx !== setIdx) return st;
        const nextPoses = { ...st.poses };
        memberIds.forEach((id) => {
          const currPose = nextPoses[id];
          if (!currPose) return;
          if (prevSet && prevSet.poses[id]) {
            nextPoses[id] = recomputePoseFromActions(
              prevSet.poses[id],
              actions,
              field.gridStep,
              fieldHalfH
            );
          } else {
            nextPoses[id] = {
              ...currPose,
              actions: actions.map((a) => ({ ...a, counts: getActionCounts(a) })),
              isInPlaceMarch: actions.some((a) => a.type === 'IN_PLACE_MARCH'),
            };
          }
        });
        return { ...st, poses: nextPoses };
      }),
      transitionProgress: 1,
    });
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  convertDeltaToCommand: (setId, memberId, dx, dy) => {
    const s = get();
    if (s.readOnlyViewer) return;
    const targetSet = s.sets.find((st) => st.id === setId);
    if (!targetSet) return;
    const pose = targetSet.poses[memberId];
    if (!pose) return;
    const field = useFieldStore.getState().field;
    const action = convertDeltaToStepAction(dx, dy, pose.facing, field.gridStep);
    if (!action) return;

    s.pushHistory();
    const nextPose: PersonnelPose = {
      ...pose,
      actions: [...(pose.actions ?? []), action],
      isInPlaceMarch: false,
    };
    set({
      sets: s.sets.map((st) =>
        st.id === setId ? { ...st, poses: { ...st.poses, [memberId]: nextPose } } : st
      ),
    });
    s.setToast(`Dikonversi ke perintah: ${formatStepAction(action)}`);
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  clearMemberActions: (setId, memberIds) => {
    const s = get();
    if (s.readOnlyViewer || memberIds.length === 0) return;
    s.pushHistory();
    set({
      sets: s.sets.map((st) => {
        if (st.id !== setId) return st;
        const nextPoses = { ...st.poses };
        memberIds.forEach((id) => {
          const p = nextPoses[id];
          if (!p) return;
          nextPoses[id] = { ...p, actions: [], isInPlaceMarch: false };
        });
        return { ...st, poses: nextPoses };
      }),
    });
    s.setToast('Riwayat langkah pada step ini dibersihkan.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  applyAutoChoreography: (options) => {
    const s = get();
    if (s.readOnlyViewer || s.sets.length < 2) return null;
    const field = useFieldStore.getState().field;
    const result = generateAutoChoreography(
      s.sets,
      s.members,
      field,
      options,
      s.activeSetIndex,
      s.meta.minSpacingThreshold,
      s.meta.maxStepThreshold
    );

    s.pushHistory();
    set({
      sets: result.nextSets,
      transitionProgress: 1,
    });
    const fixed = result.totalCollisionsBefore - result.totalCollisionsAfter;
    const scopeLabel =
      options.scope === 'active'
        ? `Step ${s.activeSetIndex + 1}`
        : `${result.stepSummaries.length} Step`;
    s.setToast(
      result.totalCollisionsAfter === 0
        ? `Gerakan otomatis selesai (${scopeLabel}): 0 tabrakan!`
        : `Gerakan otomatis diterapkan (${scopeLabel}): tabrakan ${result.totalCollisionsBefore} → ${result.totalCollisionsAfter}${fixed > 0 ? ` (−${fixed})` : ''}.`
    );
    if (s.preferences.autoSave) get().saveToLocalStorage();
    return result;
  },

  updateSetMeta: (setId, partial) => {
    if (get().readOnlyViewer) return;
    set((s) => ({
      sets: s.sets.map((st) => (st.id === setId ? { ...st, ...partial } : st)),
    }));
    if (get().preferences.autoSave) get().saveToLocalStorage();
  },

  addSet: (afterIndex) => {
    const s = get();
    s.pushHistory();
    const insertAt = afterIndex !== undefined ? afterIndex + 1 : s.sets.length;
    const baseSet = s.sets[Math.max(0, insertAt - 1)];
    const clonedPoses: Record<string, PersonnelPose> = {};
    s.members.forEach((m) => {
      const p = baseSet?.poses[m.id] ?? { x: 0, y: 0, facing: 0 };
      clonedPoses[m.id] = { x: p.x, y: p.y, facing: p.facing, isBackstage: p.isBackstage };
    });
    const newSet: FormationSet = {
      id: `set-${Date.now()}`,
      name: `Step ${insertAt + 1}`,
      command: '',
      stepType: 'Formasi',
      counts: 8,
      holdCounts: 0,
      poses: clonedPoses,
      comments: [],
    };
    const nextSets = [...s.sets];
    nextSets.splice(insertAt, 0, newSet);
    set({ sets: nextSets, activeSetIndex: insertAt, transitionProgress: 1 });
    s.setToast(`Step baru ditambahkan (#${insertAt + 1})`);
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  duplicateSet: (index) => {
    const s = get();
    const src = s.sets[index];
    if (!src) return;
    s.pushHistory();
    const copy: FormationSet = JSON.parse(JSON.stringify(src));
    copy.id = `set-${Date.now()}`;
    copy.name = `${src.name} (Salinan)`;
    const nextSets = [...s.sets];
    nextSets.splice(index + 1, 0, copy);
    set({ sets: nextSets, activeSetIndex: index + 1, transitionProgress: 1 });
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  deleteSet: (index) => {
    const s = get();
    if (s.sets.length <= 1) {
      s.setToast('Minimal harus ada 1 step.');
      return;
    }
    s.pushHistory();
    const nextSets = s.sets.filter((_, i) => i !== index);
    set({ sets: nextSets, activeSetIndex: Math.max(0, Math.min(s.activeSetIndex, nextSets.length - 1)) });
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  reorderSets: (fromIndex, toIndex) => {
    const s = get();
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= s.sets.length || toIndex >= s.sets.length) return;
    s.pushHistory();
    const nextSets = [...s.sets];
    const [moved] = nextSets.splice(fromIndex, 1);
    nextSets.splice(toIndex, 0, moved);
    set({ sets: nextSets, activeSetIndex: toIndex });
    s.setToast(`Urutan formasi dipindahkan ke posisi #${toIndex + 1}.`);
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  applyPresetToActiveSet: (preset) => {
    const s = get();
    s.pushHistory();
    const field = useFieldStore.getState().field;
    const target = s.sets[s.activeSetIndex];
    if (!target) return;
    const nextPoses = generatePresetPoses(preset, s.members, field);
    set({
      sets: s.sets.map((st) => (st.id === target.id ? { ...st, poses: nextPoses } : st)),
      transitionProgress: 1,
    });
    s.setToast(`Preset "${preset}" diterapkan ke ${target.name}`);
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  transformSelected: (action) => {
    const s = get();
    const field = useFieldStore.getState().field;
    const target = s.sets[s.activeSetIndex];
    if (!target) return;
    const ids = s.selectedMemberIds.length > 0 ? s.selectedMemberIds : s.members.map((m) => m.id);
    s.pushHistory();
    const nextPoses = transformPoses(target.poses, ids, action, field.gridStep);
    set({
      sets: s.sets.map((st) => (st.id === target.id ? { ...st, poses: nextPoses } : st)),
    });
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  alignSelected: (mode) => {
    const s = get();
    const target = s.sets[s.activeSetIndex];
    if (!target) return;
    const ids = s.selectedMemberIds.length >= 2 ? s.selectedMemberIds : s.members.map((m) => m.id);
    if (ids.length < 2) {
      s.setToast('Minimal 2 peserta untuk meratakan posisi.');
      return;
    }
    s.pushHistory();
    const nextPoses = alignPoses(target.poses, ids, mode);
    set({
      sets: s.sets.map((st) => (st.id === target.id ? { ...st, poses: nextPoses } : st)),
    });
    s.setToast('Perataan posisi berhasil.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  swapSelectedTwo: () => {
    const s = get();
    if (s.selectedMemberIds.length !== 2) {
      s.setToast('Pilih tepat 2 personel untuk menukar posisi.');
      return;
    }
    s.pushHistory();
    const target = s.sets[s.activeSetIndex];
    if (!target) return;
    const [a, b] = s.selectedMemberIds;
    const pa = target.poses[a];
    const pb = target.poses[b];
    if (!pa || !pb) return;
    set({
      sets: s.sets.map((st) =>
        st.id === target.id ? { ...st, poses: { ...st.poses, [a]: { ...pb }, [b]: { ...pa } } } : st
      ),
    });
    s.setToast('Posisi 2 personel ditukar.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  copySelectedPoses: () => {
    const s = get();
    const target = s.sets[s.activeSetIndex];
    if (!target) return;
    const ids = s.selectedMemberIds.length > 0 ? s.selectedMemberIds : s.members.map((m) => m.id);
    const clip: Record<string, PersonnelPose> = {};
    ids.forEach((id) => {
      if (target.poses[id]) clip[id] = JSON.parse(JSON.stringify(target.poses[id]));
    });
    set({ clipboardPoses: clip });
    s.setToast(`${Object.keys(clip).length} koordinat disalin.`);
  },

  pasteCopiedPoses: () => {
    const s = get();
    if (!s.clipboardPoses) {
      s.setToast('Clipboard koordinat masih kosong.');
      return;
    }
    s.pushHistory();
    const target = s.sets[s.activeSetIndex];
    if (!target) return;
    const nextPoses = { ...target.poses };
    Object.entries(s.clipboardPoses).forEach(([id, pose]) => {
      nextPoses[id] = JSON.parse(JSON.stringify(pose));
    });
    set({
      sets: s.sets.map((st) => (st.id === target.id ? { ...st, poses: nextPoses } : st)),
    });
    s.setToast('Koordinat ditempel ke set aktif.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  runShortestPath: () => {
    const s = get();
    if (s.activeSetIndex === 0) {
      s.setToast('Pilih Set ke-2 atau lebih untuk optimasi jalur.');
      return;
    }
    s.pushHistory();
    const prev = s.sets[s.activeSetIndex - 1];
    const curr = s.sets[s.activeSetIndex];
    const nextPoses = applyShortestPath(prev, curr, s.members);
    set({
      sets: s.sets.map((st) => (st.id === curr.id ? { ...st, poses: nextPoses } : st)),
      transitionProgress: 0,
      isPlaying: true,
    });
    s.setToast('Shortest-Path (Hungarian Algorithm) diterapkan.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  runFollowTheLeader: () => {
    const s = get();
    if (s.activeSetIndex === 0) {
      s.setToast('Pilih Set ke-2 atau lebih untuk Follow-the-Leader.');
      return;
    }
    s.pushHistory();
    const prev = s.sets[s.activeSetIndex - 1];
    const curr = s.sets[s.activeSetIndex];
    const nextPoses = applyFollowTheLeader(prev, curr, s.members);
    set({
      sets: s.sets.map((st) => (st.id === curr.id ? { ...st, poses: nextPoses } : st)),
      transitionProgress: 0,
      isPlaying: true,
    });
    s.setToast('Jalur Follow-the-Leader dibentuk.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  runPinwheel: (deg) => {
    const s = get();
    if (s.activeSetIndex === 0) {
      s.setToast('Pilih Set ke-2 atau lebih untuk Pinwheel.');
      return;
    }
    s.pushHistory();
    const prev = s.sets[s.activeSetIndex - 1];
    const curr = s.sets[s.activeSetIndex];
    const nextPoses = applyPinwheel(prev, s.members, deg);
    set({
      sets: s.sets.map((st) => (st.id === curr.id ? { ...st, poses: nextPoses } : st)),
      transitionProgress: 0,
      isPlaying: true,
    });
    s.setToast(`Pinwheel ${deg}° diterapkan dari set sebelumnya.`);
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  addCommentToActiveSet: (author, role, text) => {
    const s = get();
    const target = s.sets[s.activeSetIndex];
    if (!target || !text.trim()) return;
    set({
      sets: s.sets.map((st) =>
        st.id === target.id
          ? {
              ...st,
              comments: [
                ...st.comments,
                {
                  id: `c-${Date.now()}`,
                  author,
                  role,
                  text: text.trim(),
                  createdAt: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }),
                },
              ],
            }
          : st
      ),
    });
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  loadCrew: (members) => {
    const s = get();
    s.pushHistory();
    const field = useFieldStore.getState().field;
    const nextSets = createEmptyFormationSets(members, field);
    set({
      members,
      sets: nextSets,
      activeSetIndex: 0,
      selectedMemberIds: [],
      transitionProgress: 1,
      isPlaying: false,
    });
    s.setToast(`Pleton diperbarui (${members.length} personel) — mulai susun formasi manual.`);
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  addMember: (customLabel, color = '#FF2E63', group = null, shape = 'circle') => {
    const s = get();
    s.pushHistory();
    const nextNum = s.members.length + 1;
    const label = customLabel?.trim() || String(nextNum);
    const id = `p-${Date.now()}-${nextNum}`;
    const nextMember: Personnel = {
      id,
      label,
      name: `Peserta ${label}`,
      code: label,
      color,
      shape,
      group: group?.trim() || null,
      indexNumber: nextNum,
    };
    const field = useFieldStore.getState().field;
    // Place new member cleanly at free center/edge coordinate across all formations without altering existing coordinates (AC-06)
    const offsetX = Number((((nextNum - 1) % 6) * 0.9 - 2.25).toFixed(2));
    const defaultY = Number((0 - Math.floor((nextNum - 1) / 6) * 0.9).toFixed(2));
    set({
      members: [...s.members, nextMember],
      sets: s.sets.map((st) => ({
        ...st,
        poses: {
          ...st.poses,
          [id]: {
            x: Math.max(-field.width / 2 + 1, Math.min(field.width / 2 - 1, offsetX)),
            y: Math.max(-field.height / 2 - field.backstageDepth + 0.8, Math.min(field.height / 2 - 1, defaultY)),
            facing: 0,
          },
        },
      })),
    });
    s.setToast(`Marker "${label}" ditambahkan ke semua formasi.`);
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  updateMember: (id, partial) => {
    const s = get();
    s.pushHistory();
    set({
      members: s.members.map((m) => {
        if (m.id !== id) return m;
        const nextLabel = partial.label !== undefined ? partial.label : m.label;
        return {
          ...m,
          ...partial,
          label: nextLabel,
          code: partial.code !== undefined ? partial.code : nextLabel,
        };
      }),
    });
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  deleteMember: (id) => {
    const s = get();
    if (s.members.length <= 2) {
      s.setToast('Minimal harus ada 2 peserta dalam formasi.');
      return;
    }
    s.pushHistory();
    set({
      members: s.members.filter((m) => m.id !== id),
      selectedMemberIds: s.selectedMemberIds.filter((x) => x !== id),
      sets: s.sets.map((st) => {
        const nextPoses = { ...st.poses };
        delete nextPoses[id];
        return { ...st, poses: nextPoses };
      }),
    });
    s.setToast('Peserta dihapus dari formasi.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  /**
   * Creates a brand new Vafor3d Formation project with custom name & participant count!
   */
  createNewFormationProject: (title, participantCount, fieldW = 22, fieldH = 15, bpm = 108) => {
    const s = get();
    // Save current project into library first
    const currSnap: StoredProjectSnapshot = {
      meta: s.meta,
      field: useFieldStore.getState().field,
      members: s.members,
      sets: s.sets,
    };
    const nextField: FieldConfig = { ...DEFAULT_FIELD_CONFIG, width: fieldW, height: fieldH };
    const nextMembers = createPasukanByCount(participantCount);
    const nextSets = createEmptyFormationSets(nextMembers, nextField);
    const nextMeta: ProjectMeta = {
      id: `vafor-${Date.now()}`,
      title: title.trim() || `Formasi ${participantCount} Peserta`,
      teamName: s.meta.teamName,
      tags: ['#FormasiManual'],
      bpm: Math.max(60, Math.min(180, bpm)),
      updatedAt: new Date().toISOString(),
      minSpacingThreshold: 0.8,
      maxStepThreshold: 0.85,
    };
    const newSnap: StoredProjectSnapshot = {
      meta: nextMeta,
      field: nextField,
      members: nextMembers,
      sets: nextSets,
    };
    const filtered = s.savedProjects.filter((p) => p.meta.id !== currSnap.meta.id);
    const nextLibrary = [newSnap, currSnap, ...filtered].slice(0, 12);

    useFieldStore.getState().replaceField(nextField);
    set({
      meta: nextMeta,
      members: nextMembers,
      sets: nextSets,
      activeSetIndex: 0,
      selectedMemberIds: [],
      transitionProgress: 1,
      isPlaying: false,
      historyPast: [],
      historyFuture: [],
      savedProjects: nextLibrary,
    });
    s.setToast(`Formasi "${nextMeta.title}" siap (${nextMembers.length} peserta) — susun posisi manual.`);
    get().saveToLocalStorage();
  },

  /**
   * Creates a brand new Vafor3d Formation project seeded directly from an imported PDF reference file.
   */
  createImportedFormationProject: ({ title, fieldW, fieldH, bpm, members, sets, sourceTag = '#AcuanPDF' }) => {
    const s = get();
    const currSnap: StoredProjectSnapshot = {
      meta: s.meta,
      field: useFieldStore.getState().field,
      members: s.members,
      sets: s.sets,
    };
    const nextField: FieldConfig = { ...DEFAULT_FIELD_CONFIG, width: fieldW, height: fieldH };
    const nextMeta: ProjectMeta = {
      id: `vafor-import-${Date.now()}`,
      title: title.trim() || `Formasi Acuan (${members.length} Peserta)`,
      teamName: s.meta.teamName,
      tags: [sourceTag],
      bpm: Math.max(60, Math.min(180, bpm)),
      updatedAt: new Date().toISOString(),
      minSpacingThreshold: 0.8,
      maxStepThreshold: 0.85,
    };
    const newSnap: StoredProjectSnapshot = {
      meta: nextMeta,
      field: nextField,
      members,
      sets,
    };
    const filtered = s.savedProjects.filter((p) => p.meta.id !== currSnap.meta.id);
    const nextLibrary = [newSnap, currSnap, ...filtered].slice(0, 12);

    useFieldStore.getState().replaceField(nextField);
    set({
      meta: nextMeta,
      members,
      sets,
      activeSetIndex: 0,
      selectedMemberIds: [],
      transitionProgress: 1,
      isPlaying: false,
      historyPast: [],
      historyFuture: [],
      savedProjects: nextLibrary,
    });
    s.setToast(`Berhasil impor "${nextMeta.title}" — ${members.length} peserta, ${sets.length} step.`);
    get().saveToLocalStorage();
  },

  clearAllFormationsToManual: () => {
    const s = get();
    if (s.readOnlyViewer) return;
    s.pushHistory();
    const field = useFieldStore.getState().field;
    const nextSets = createEmptyFormationSets(s.members, field);
    set({
      sets: nextSets,
      activeSetIndex: 0,
      selectedMemberIds: [],
      transitionProgress: 1,
      isPlaying: false,
    });
    s.setToast('Formasi otomatis dikosongkan. Mulai susun manual dari Step 1.');
    if (s.preferences.autoSave) get().saveToLocalStorage();
  },

  switchProject: (projectId) => {
    const s = get();
    const target = s.savedProjects.find((p) => p.meta.id === projectId);
    if (!target) return;
    useFieldStore.getState().replaceField(target.field);
    set({
      meta: target.meta,
      members: target.members,
      sets: target.sets,
      activeSetIndex: Math.min(0, target.sets.length - 1),
      selectedMemberIds: [],
      transitionProgress: 1,
      isPlaying: false,
      historyPast: [],
      historyFuture: [],
    });
    s.setToast(`Membuka "${target.meta.title}".`);
  },

  deleteProject: (projectId) => {
    const s = get();
    if (s.savedProjects.length <= 1) {
      s.setToast('Minimal harus ada 1 proyek tersimpan.');
      return;
    }
    const nextLib = s.savedProjects.filter((p) => p.meta.id !== projectId);
    set({ savedProjects: nextLib });
    if (s.meta.id === projectId && nextLib[0]) {
      get().switchProject(nextLib[0].meta.id);
    }
    get().saveToLocalStorage();
  },

  setToast: (toastMessage) => set({ toastMessage }),
  setVoiceTranscript: (voiceTranscript) => set({ voiceTranscript }),
  setHighlightMemberId: (highlightMemberId) => set({ highlightMemberId }),

  enterReadOnlyViewer: (payload) => {
    useFieldStore.getState().replaceField({ ...DEFAULT_FIELD_CONFIG, ...payload.field });
    set({
      meta: {
        id: 'shared-viewer',
        title: payload.title,
        teamName: payload.teamName,
        tags: ['#SharedViewer'],
        bpm: payload.bpm,
        updatedAt: payload.createdAt,
        minSpacingThreshold: 0.8,
        maxStepThreshold: 0.85,
      },
      members: payload.members,
      sets: payload.sets,
      activeSetIndex: Math.min(1, payload.sets.length - 1),
      transitionProgress: 1,
      readOnlyViewer: true,
    });
  },

  exitReadOnlyViewer: () => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    set({ readOnlyViewer: false, highlightMemberId: null });
    get().loadFromLocalStorage();
  },

  exportProjectJSON: () => {
    const s = get();
    const field = useFieldStore.getState().field;
    const flatExport: FlatRosterExport & { meta: ProjectMeta; field: FieldConfig } = {
      projectId: s.meta.id,
      stage: {
        widthUnits: field.width,
        heightUnits: field.height,
        gridDensity: field.gridStep <= 0.6 ? 'fine' : 'normal',
        showCenterMarker: field.showCenterLines,
        labels: { top: 'AUDIENCE', bottom: 'BACKSTAGE' },
      },
      roster: s.members.map((m, idx) => ({
        id: m.id,
        label: m.label || String(idx + 1),
        color: m.color || '#FF2E63',
        shape: m.shape ?? 'circle',
        group: m.group ?? null,
      })),
      formations: s.sets.map((st) => {
        const positions: Record<string, { x: number; y: number }> = {};
        const steps: Record<
          string,
          {
            actions: StepAction[];
            resolved: { x: number; y: number; facingDeg: number };
          }
        > = {};
        Object.entries(st.poses).forEach(([id, p]) => {
          positions[id] = { x: p.x, y: p.y };
          steps[id] = {
            actions: p.actions ?? [],
            resolved: {
              x: p.x,
              y: p.y,
              facingDeg: normalizeDeg(p.facing),
            },
          };
        });
        return {
          id: st.id,
          formationId: st.id,
          name: st.name,
          counts: st.counts,
          comment: st.command || '',
          positions,
          steps,
        };
      }),
      meta: s.meta,
      field,
    };
    return JSON.stringify(flatExport, null, 2);
  },

  importProjectJSON: (raw) => {
    try {
      const parsed = JSON.parse(raw);
      // Support both flat PRD schema (roster/formations) and legacy (members/sets)
      const rawMembers = parsed.roster ?? parsed.members;
      const rawSets = parsed.formations ?? parsed.sets;
      if (!rawMembers || !rawSets) return false;

      const normalizedMembers: Personnel[] = rawMembers.map((m: Partial<Personnel> & { id: string }, i: number) => {
        const lbl = m.label ?? m.code ?? String(i + 1);
        return {
          id: m.id,
          label: lbl,
          name: m.name ?? `Peserta ${lbl}`,
          code: lbl,
          color: m.color ?? '#FF2E63',
          shape: m.shape ?? 'circle',
          group: m.group ?? null,
          indexNumber: i + 1,
        };
      });

      const normalizedSets: FormationSet[] = rawSets.map(
        (st: Partial<FormationSet> & { id: string; positions?: Record<string, { x: number; y: number }> }, i: number) => {
          const poses: Record<string, PersonnelPose> = {};
          if (st.poses) {
            Object.assign(poses, st.poses);
          } else if (st.positions) {
            Object.entries(st.positions).forEach(([id, pt]) => {
              poses[id] = { x: pt.x, y: pt.y, facing: 0 };
            });
          }
          return {
            id: st.id ?? `f-${i + 1}`,
            name: st.name ?? `Step ${i + 1}`,
            command: st.command ?? '',
            stepType: st.stepType ?? 'Formasi',
            counts: st.counts ?? 8,
            holdCounts: st.holdCounts ?? 0,
            poses,
            comments: st.comments ?? [],
          };
        }
      );

      if (parsed.field) useFieldStore.getState().replaceField(parsed.field);
      set({
        meta: parsed.meta ?? get().meta,
        members: normalizedMembers,
        sets: normalizedSets,
        activeSetIndex: 0,
        selectedMemberIds: [],
        transitionProgress: 1,
      });
      get().setToast('Proyek JSON berhasil dimuat.');
      get().saveToLocalStorage();
      return true;
    } catch {
      get().setToast('Format JSON tidak valid.');
      return false;
    }
  },

  resetDemoProject: () => {
    const members = createPasukan16();
    const sets = createInitialSets(members, DEFAULT_FIELD_CONFIG);
    useFieldStore.getState().replaceField(DEFAULT_FIELD_CONFIG);
    set({
      meta: initialMeta,
      members,
      sets,
      activeSetIndex: 0,
      selectedMemberIds: [],
      transitionProgress: 1,
      isPlaying: false,
      historyPast: [],
      historyFuture: [],
    });
    localStorage.removeItem(STORAGE_KEY);
    get().setToast('Proyek contoh Vafor3d dimuat ulang.');
  },

  saveToLocalStorage: () => {
    try {
      const s = get();
      if (s.readOnlyViewer) return;
      const field = useFieldStore.getState().field;
      const snap: StoredProjectSnapshot = { meta: s.meta, field, members: s.members, sets: s.sets };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
      const updatedLib = [snap, ...s.savedProjects.filter((p) => p.meta.id !== s.meta.id)].slice(0, 12);
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(updatedLib));
      set({ savedProjects: updatedLib });
    } catch {
      // Ignore quota errors
    }
  },

  loadFromLocalStorage: () => {
    try {
      const libRaw = localStorage.getItem(PROJECTS_KEY);
      if (libRaw) {
        const lib = JSON.parse(libRaw) as StoredProjectSnapshot[];
        if (Array.isArray(lib) && lib.length > 0) set({ savedProjects: lib });
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.members?.length && parsed?.sets?.length) {
        // Safely migrate any legacy role-based roster items into neutral flat roster items
        const normalizedMembers: Personnel[] = parsed.members.map(
          (m: Partial<Personnel> & { id: string }, i: number) => {
            const lbl = m.label ?? String(i + 1);
            return {
              id: m.id,
              label: lbl,
              name: m.name ?? `Peserta ${lbl}`,
              code: m.code ?? lbl,
              color: m.color ?? '#FF2E63',
              shape: m.shape ?? 'circle',
              group: m.group ?? null,
              indexNumber: m.indexNumber ?? i + 1,
            };
          }
        );
        if (parsed.field) useFieldStore.getState().replaceField(parsed.field);
        set({
          meta: parsed.meta ?? get().meta,
          members: normalizedMembers,
          sets: parsed.sets,
        });
      }
    } catch {
      // Ignore corrupted local storage
    }
  },
}));
