export type AppTab = 'ruang3d' | 'kanvas2d' | 'dotbook' | 'kamera' | 'bagikan';

export type LightingMode = 'siang' | 'malam';

export type CameraPreset =
  | 'mezanin'
  | 'lapangan'
  | 'danton'
  | 'drone'
  | 'sayapKiri'
  | 'sayapKanan'
  | 'backstage'
  | 'juri'
  | 'hologram'
  | 'videotron';

export type MarkerShape = 'circle' | 'square' | 'diamond';

/**
 * Flat / Neutral Roster member — completely free of rank or command hierarchy.
 */
export interface Personnel {
  id: string;
  label: string; // free text label, default sequential "1", "2", ..., "N"
  name: string; // optional friendly display name
  code: string; // compact tag kept in sync with label
  color: string; // hex color, e.g. "#FF2E63"
  shape?: MarkerShape; // optional per-marker shape override
  group: string | null; // optional manual visual tag (no hierarchy logic)
  indexNumber?: number;
}

export interface Point2D {
  x: number; // meters, 0 = center of field, -width/2 .. +width/2
  y: number; // meters, 0 = center of field, -height/2 .. +height/2 (+y = front / AUDIENCE)
}

export type StepActionType =
  | 'MOVE_FORWARD'
  | 'MOVE_BACKWARD'
  | 'MOVE_LEFT'
  | 'MOVE_RIGHT'
  | 'FACE_LEFT'
  | 'FACE_RIGHT'
  | 'FACE_SERONG_KIRI'
  | 'FACE_SERONG_KANAN'
  | 'BALIK_KANAN'
  | 'IN_PLACE_MARCH'
  | 'HOLD';

export interface StepAction {
  type: StepActionType;
  steps?: number;
  counts?: number;
}

export interface PersonnelPose extends Point2D {
  facing: number; // degrees 0 = +Y (front/AUDIENCE), 90 = +X (right), 180 = -Y (BACKSTAGE), 270 = -X (left)
  isBackstage?: boolean;
  // Heading-relative step commands applied in this formation
  actions?: StepAction[];
  isInPlaceMarch?: boolean;
  // Optional 2-point bezier curve control offsets from straight line midpoint
  curveCtrl1?: Point2D;
  curveCtrl2?: Point2D;
  note?: string;
}

export interface SetComment {
  id: string;
  author: string;
  role: 'Owner' | 'Editor' | 'Viewer';
  text: string;
  createdAt: string;
}

export interface FormationSet {
  id: string;
  name: string;
  command: string; // Catatan / Aba-aba
  stepType: 'Langkah Biasa' | 'Langkah Tegap' | 'Jalan di Tempat' | 'Haluan' | 'Melintang' | 'Formasi';
  counts: number; // Number of beats/counts to transition INTO this set from previous
  holdCounts: number; // Optional hold counts
  poses: Record<string, PersonnelPose>; // keyed by personnel.id
  comments: SetComment[];
}

export interface StageProp {
  id: string;
  type: 'flagpole' | 'podium' | 'cone' | 'judgeZone';
  label: string;
  x: number;
  y: number;
  rotation?: number;
  color?: string;
  opacity?: number;
}

export interface FieldConfig {
  width: number; // meters (X axis), default 22
  height: number; // meters (Y/Z axis), default 15
  gridStep: number; // spacing in meters, default 0.6 m
  backstageDepth: number; // meters behind -height/2
  judgeBuffer: number; // meters in front of +height/2
  backgroundImage: string | null;
  backgroundFit: 'fill' | 'fit' | 'stretch';
  showGrid: boolean;
  showCenterLines: boolean;
  showProps: boolean;
  props: StageProp[];
}

export interface MarkerStyleConfig {
  size: number; // 0.7 .. 1.4 scale multiplier
  shape: MarkerShape;
  colorScheme: 'custom' | 'group' | 'uniform';
  labelMode: 'label' | 'number' | 'none';
  showFacingArrow: boolean;
}

export interface AppPreferences {
  snapToGrid: boolean;
  snapToCenterAxis: boolean;
  applyDeltaToNext: boolean;
  autoSave: boolean;
  loopPlayback: boolean;
  collabRole: 'Owner' | 'Editor' | 'Viewer';
}

export interface LayerVisibility {
  personnel: boolean;
  pathways: boolean;
  ghostPrev: boolean;
  ghostNext: boolean;
  boundaries: boolean;
  collisions: boolean;
  labels: boolean;
}

export interface CollisionIssue {
  id: string;
  memberA: string;
  memberB: string;
  codeA: string;
  codeB: string;
  minDistance: number;
  atProgress: number; // 0..1 between prev set and current set
  atCount: number;
  x: number;
  y: number;
}

export interface StepIssue {
  memberId: string;
  code: string;
  distance: number;
  stepSize: number; // meters per count
  recommendedCounts: number;
  from: Point2D;
  to: Point2D;
}

export interface BoundaryIssue {
  memberId: string;
  code: string;
  x: number;
  y: number;
  reason: 'OUT_OF_BOUNDS' | 'JUDGE_ZONE';
}

export interface SetAudit {
  collisions: CollisionIssue[];
  stepIssues: StepIssue[];
  boundaryIssues: BoundaryIssue[];
  maxStepSize: number;
  minSpacing: number;
}

export interface DotBookEntry {
  setIndex: number;
  setId: string;
  setName: string;
  counts: number;
  command: string;
  stepType: string;
  x: number;
  y: number;
  distance: number;
  stepSize: number;
  facing: number;
  isBackstage: boolean;
  note: string;
  actionsSummary?: string;
  actions?: StepAction[];
  countsUsed?: number;
  isInPlaceMarch?: boolean;
  isHolding?: boolean;
  warning?: string;
}

export interface CrewTemplate {
  id: string;
  name: string;
  description: string;
  members: Personnel[];
}

export type PresetFormationType =
  | 'bersaf'
  | 'berbanjar'
  | 'lingkaran'
  | 'diagonal'
  | 'panah'
  | 'bukaBanjar'
  | 'vShape'
  | 'persiapan';

export interface ProjectMeta {
  id: string;
  title: string;
  teamName: string;
  tags: string[];
  bpm: number;
  updatedAt: string;
  minSpacingThreshold: number; // default 0.8 m
  maxStepThreshold: number; // default 0.85 m/count
}

export interface StoredProjectSnapshot {
  meta: ProjectMeta;
  field: FieldConfig;
  members: Personnel[];
  sets: FormationSet[];
}

/**
 * PRD Flat Roster & Keyframe export schema
 */
export interface FlatRosterExport {
  projectId: string;
  stage: {
    widthUnits: number;
    heightUnits: number;
    gridDensity: 'fine' | 'normal';
    showCenterMarker: boolean;
    labels: {
      top: string;
      bottom: string;
    };
  };
  roster: {
    id: string;
    label: string;
    color: string;
    shape: MarkerShape;
    group: string | null;
  }[];
  formations: {
    id: string;
    formationId: string;
    name: string;
    counts: number;
    comment: string;
    positions: Record<string, { x: number; y: number }>;
    steps: Record<
      string,
      {
        actions: StepAction[];
        resolved: { x: number; y: number; facingDeg: number };
      }
    >;
  }[];
}

export type ArrangeToolKey =
  | 'dancers'
  | 'positions'
  | 'actions'
  | 'comment'
  | 'view3d'
  | 'props'
  | 'navigation'
  | 'settings'
  | 'markerStyle'
  | 'stageSettings';

export interface SharePayload {
  title: string;
  teamName: string;
  bpm: number;
  field: Pick<FieldConfig, 'width' | 'height' | 'gridStep' | 'backstageDepth' | 'judgeBuffer'>;
  members: Personnel[];
  sets: FormationSet[];
  createdAt: string;
}
