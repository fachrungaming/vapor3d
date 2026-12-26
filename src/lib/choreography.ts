import type {
  BoundaryIssue,
  CollisionIssue,
  CrewTemplate,
  DotBookEntry,
  FieldConfig,
  FormationSet,
  Personnel,
  PersonnelPose,
  Point2D,
  PresetFormationType,
  SetAudit,
  StepAction,
  StepActionType,
  StepIssue,
} from './types';

export const DEFAULT_FIELD_CONFIG: FieldConfig = {
  width: 22,
  height: 15,
  gridStep: 0.6,
  backstageDepth: 3.6,
  judgeBuffer: 2.2,
  backgroundImage: null,
  backgroundFit: 'fit',
  showGrid: true,
  showCenterLines: true,
  showProps: true,
  props: [
    { id: 'flag-1', type: 'flagpole', label: 'Tiang Bendera Utama', x: 0, y: 9.2, rotation: 0 },
    { id: 'podium-1', type: 'podium', label: 'Mimbar Pembina / Juri', x: 0, y: 8.1, rotation: 180 },
    { id: 'cone-fl', type: 'cone', label: 'Cone Depan Kiri', x: -11, y: 7.5 },
    { id: 'cone-fr', type: 'cone', label: 'Cone Depan Kanan', x: 11, y: 7.5 },
    { id: 'cone-bl', type: 'cone', label: 'Cone Belakang Kiri', x: -11, y: -7.5 },
    { id: 'cone-br', type: 'cone', label: 'Cone Belakang Kanan', x: 11, y: -7.5 },
  ],
};

const DEFAULT_MARKER_COLOR = '#FF2E63';

export function createFlatRoster(totalCount: number, color = DEFAULT_MARKER_COLOR): Personnel[] {
  const safeCount = Math.max(1, Math.min(60, Math.round(totalCount)));
  const members: Personnel[] = [];
  for (let i = 0; i < safeCount; i++) {
    const num = String(i + 1);
    members.push({
      id: `p-${i + 1}`,
      label: num,
      name: `Peserta ${num}`,
      code: num,
      color,
      shape: 'circle',
      group: null,
      indexNumber: i + 1,
    });
  }
  return members;
}

export function createPasukan16(): Personnel[] {
  return createFlatRoster(16);
}

export function createPasukan21(): Personnel[] {
  return createFlatRoster(21);
}

export function createPasukan31(): Personnel[] {
  return createFlatRoster(31);
}

export function createPasukanByCount(totalCount: number): Personnel[] {
  return createFlatRoster(totalCount);
}

export const CREW_TEMPLATES: CrewTemplate[] = [
  {
    id: 'roster-12',
    name: '12 Peserta',
    description: 'Roster datar 1–12 tanpa hirarki peran.',
    members: createFlatRoster(12),
  },
  {
    id: 'roster-16',
    name: '16 Peserta',
    description: 'Roster datar 1–16 tanpa hirarki peran.',
    members: createFlatRoster(16),
  },
  {
    id: 'roster-21',
    name: '21 Peserta',
    description: 'Roster datar 1–21 tanpa hirarki peran.',
    members: createFlatRoster(21),
  },
  {
    id: 'roster-31',
    name: '31 Peserta',
    description: 'Roster datar 1–31 tanpa hirarki peran.',
    members: createFlatRoster(31),
  },
];

export function alignPoses(
  poses: Record<string, PersonnelPose>,
  ids: string[],
  mode: 'alignLeft' | 'alignRight' | 'alignTop' | 'alignBottom' | 'alignCenterX' | 'alignCenterY' | 'distributeX' | 'distributeY'
): Record<string, PersonnelPose> {
  const next = { ...poses };
  const active = ids.filter((id) => Boolean(next[id]));
  if (active.length < 2) return next;

  const xs = active.map((id) => next[id].x);
  const ys = active.map((id) => next[id].y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  if (mode === 'alignLeft') active.forEach((id) => (next[id] = { ...next[id], x: minX }));
  else if (mode === 'alignRight') active.forEach((id) => (next[id] = { ...next[id], x: maxX }));
  else if (mode === 'alignTop') active.forEach((id) => (next[id] = { ...next[id], y: maxY }));
  else if (mode === 'alignBottom') active.forEach((id) => (next[id] = { ...next[id], y: minY }));
  else if (mode === 'alignCenterX') {
    const cx = Number(((minX + maxX) / 2).toFixed(2));
    active.forEach((id) => (next[id] = { ...next[id], x: cx }));
  } else if (mode === 'alignCenterY') {
    const cy = Number(((minY + maxY) / 2).toFixed(2));
    active.forEach((id) => (next[id] = { ...next[id], y: cy }));
  } else if (mode === 'distributeX' && active.length >= 3) {
    const sorted = [...active].sort((a, b) => next[a].x - next[b].x);
    const step = (maxX - minX) / (sorted.length - 1);
    sorted.forEach((id, i) => (next[id] = { ...next[id], x: Number((minX + i * step).toFixed(2)) }));
  } else if (mode === 'distributeY' && active.length >= 3) {
    const sorted = [...active].sort((a, b) => next[a].y - next[b].y);
    const step = (maxY - minY) / (sorted.length - 1);
    sorted.forEach((id, i) => (next[id] = { ...next[id], y: Number((minY + i * step).toFixed(2)) }));
  }
  return next;
}

export function computeSetHitRanges(sets: FormationSet[]): { start: number; end: number; label: string }[] {
  let cursor = 1;
  return sets.map((st) => {
    const start = cursor;
    const end = cursor + Math.max(1, st.counts) - 1;
    cursor = end + 1;
    return { start, end, label: `Hit ${start}–${end}` };
  });
}

export function snapToGrid(val: number, gridStep: number): number {
  if (gridStep <= 0) return Number(val.toFixed(2));
  return Number((Math.round(val / gridStep) * gridStep).toFixed(2));
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function normalizeDeg(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360;
}

export function formatFacing(deg: number): string {
  const norm = normalizeDeg(deg);
  const dirs = ['Depan', 'Depan-Kanan', 'Kanan', 'Belakang-Kanan', 'Belakang', 'Belakang-Kiri', 'Kiri', 'Depan-Kiri'];
  const idx = Math.round(norm / 45) % 8;
  return `${norm}° (${dirs[idx]})`;
}

/**
 * Computes unit vectors for forward & right in arena coordinates (0° = +Y AUDIENCE, clockwise).
 * At 90°, forward = (+1, 0) (+X) and right = (0, -1).
 */
export function headingVectors(facingDeg: number): { forward: Point2D; right: Point2D } {
  const rad = (facingDeg * Math.PI) / 180;
  return {
    forward: { x: Math.sin(rad), y: Math.cos(rad) },
    right: { x: Math.cos(rad), y: -Math.sin(rad) },
  };
}

/**
 * Returns the exact number of hitungan (beats/movements) consumed by a single StepAction.
 * Rule: 1x jalan di tempat = 1 hitungan, 1x hadap = 1 hitungan, 1x diam = 1 hitungan, 1x langkah = 1 hitungan.
 */
export function getActionCounts(action: StepAction): number {
  if (action.counts !== undefined && Number.isFinite(action.counts)) {
    return Math.max(1, Math.round(action.counts));
  }
  switch (action.type) {
    case 'MOVE_FORWARD':
    case 'MOVE_BACKWARD':
    case 'MOVE_LEFT':
    case 'MOVE_RIGHT':
      return Math.max(1, Math.round(action.steps ?? 1));
    case 'FACE_LEFT':
    case 'FACE_RIGHT':
    case 'FACE_SERONG_KIRI':
    case 'FACE_SERONG_KANAN':
    case 'BALIK_KANAN':
      return 1;
    case 'IN_PLACE_MARCH':
    case 'HOLD':
      return 1;
  }
}

export function sumActionCounts(actions?: StepAction[]): number {
  if (!actions || actions.length === 0) return 0;
  return actions.reduce((acc, a) => acc + getActionCounts(a), 0);
}

export function applyHeadingAction(
  pose: PersonnelPose,
  action: StepAction,
  stepLength: number,
  fieldHalfH: number
): PersonnelPose {
  const safeStep = Math.max(0.1, stepLength);
  const n = Math.max(0.5, Number(action.steps ?? 1));
  const dist = n * safeStep;
  const currFacing = normalizeDeg(pose.facing);
  const { forward, right } = headingVectors(currFacing);

  let nextX = pose.x;
  let nextY = pose.y;
  let nextFacing = currFacing;
  let isInPlaceMarch = Boolean(pose.isInPlaceMarch);

  const normalizedAction: StepAction = {
    ...action,
    counts: getActionCounts(action),
  };

  switch (action.type) {
    case 'MOVE_FORWARD':
      nextX += forward.x * dist;
      nextY += forward.y * dist;
      isInPlaceMarch = false;
      break;
    case 'MOVE_BACKWARD':
      nextX -= forward.x * dist;
      nextY -= forward.y * dist;
      isInPlaceMarch = false;
      break;
    case 'MOVE_LEFT':
      nextX -= right.x * dist;
      nextY -= right.y * dist;
      isInPlaceMarch = false;
      break;
    case 'MOVE_RIGHT':
      nextX += right.x * dist;
      nextY += right.y * dist;
      isInPlaceMarch = false;
      break;
    case 'FACE_LEFT':
      nextFacing = normalizeDeg(currFacing - 90);
      break;
    case 'FACE_RIGHT':
      nextFacing = normalizeDeg(currFacing + 90);
      break;
    case 'FACE_SERONG_KIRI':
      nextFacing = normalizeDeg(currFacing - 45);
      break;
    case 'FACE_SERONG_KANAN':
      nextFacing = normalizeDeg(currFacing + 45);
      break;
    case 'BALIK_KANAN':
      nextFacing = normalizeDeg(currFacing + 180);
      break;
    case 'IN_PLACE_MARCH':
      isInPlaceMarch = true;
      break;
    case 'HOLD':
      isInPlaceMarch = false;
      break;
  }

  const rx = Number(nextX.toFixed(2));
  const ry = Number(nextY.toFixed(2));
  const prevActions = pose.actions ?? [];
  const nextActions = [...prevActions, normalizedAction];

  return {
    ...pose,
    x: rx,
    y: ry,
    facing: nextFacing,
    isBackstage: ry < -fieldHalfH,
    isInPlaceMarch,
    actions: nextActions,
  };
}

/**
 * Re-simulates a participant's final pose starting from a clean base pose and ordered action list.
 */
export function recomputePoseFromActions(
  basePose: PersonnelPose,
  actions: StepAction[],
  stepLength: number,
  fieldHalfH: number
): PersonnelPose {
  let curr: PersonnelPose = {
    ...basePose,
    actions: [],
    isInPlaceMarch: false,
  };
  for (const act of actions) {
    curr = applyHeadingAction(curr, act, stepLength, fieldHalfH);
  }
  return curr;
}

export interface EvaluatedBeatPose extends Point2D {
  facing: number;
  activeAction: StepActionType | null;
  activeActionIndex: number;
  isMarching: boolean;
  isHolding: boolean;
  currentBeat: number;
}

/**
 * Evaluates a participant's exact position, facing, and movement state at progress t (0..1)
 * honoring ordered action durations (HOLD/Diam, JDT, Hadap, Maju/Mundur/Kiri/Kanan).
 * Falls back cleanly to bezier/linear path if no action timeline is defined.
 */
export function evaluateMemberPoseAtProgress(
  from: PersonnelPose,
  to: PersonnelPose,
  t: number,
  setCounts: number,
  stepLength = 0.6
): EvaluatedBeatPose {
  const tc = clamp(t, 0, 1);
  const safeSetCounts = Math.max(1, setCounts);
  const currentBeat = tc * safeSetCounts;
  const actions = to.actions;

  if (!actions || actions.length === 0) {
    const pt = evaluatePathPoint(from, to, tc);
    const hasMotion = Math.hypot(to.x - from.x, to.y - from.y) > 0.02;
    const isJdt = Boolean(to.isInPlaceMarch);
    return {
      x: pt.x,
      y: pt.y,
      facing: lerpAngle(from.facing, to.facing, tc),
      activeAction: isJdt ? 'IN_PLACE_MARCH' : null,
      activeActionIndex: -1,
      isMarching: isJdt || hasMotion,
      isHolding: !isJdt && !hasMotion,
      currentBeat,
    };
  }

  // Step sequentially through each action segment using its exact beat cost
  const totalActionCounts = sumActionCounts(actions);
  const safeStep = Math.max(0.1, stepLength);
  // Check whether actions explain the full transition from `from` -> `to`
  const simEnd = recomputePoseFromActions(from, actions, safeStep, 999);
  const matchesEnd = Math.hypot(simEnd.x - to.x, simEnd.y - to.y) < 0.25;

  if (!matchesEnd) {
    // Fallback if user manually dragged marker after applying action chips:
    // preserve HOLD/JDT timing on start/end while still reaching final dragged `to`
    const pt = evaluatePathPoint(from, to, tc);
    return {
      x: pt.x,
      y: pt.y,
      facing: lerpAngle(from.facing, to.facing, tc),
      activeAction: to.isInPlaceMarch ? 'IN_PLACE_MARCH' : null,
      activeActionIndex: -1,
      isMarching: Boolean(to.isInPlaceMarch) || Math.hypot(to.x - from.x, to.y - from.y) > 0.02,
      isHolding: false,
      currentBeat,
    };
  }

  let cursorBeat = 0;
  let curX = from.x;
  let curY = from.y;
  let curFacing = normalizeDeg(from.facing);
  const timelineSpan = Math.max(safeSetCounts, totalActionCounts);
  const beatPos = tc * timelineSpan;

  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    const dur = getActionCounts(act);
    const segStart = cursorBeat;
    const segEnd = cursorBeat + dur;
    const nextPose = applyHeadingAction(
      { x: curX, y: curY, facing: curFacing, actions: [] },
      act,
      safeStep,
      999
    );

    if (beatPos <= segEnd || i === actions.length - 1) {
      const localT = clamp((beatPos - segStart) / Math.max(0.0001, dur), 0, 1);
      // If finished all actions before end of step counts, hold final pose
      if (beatPos > segEnd) {
        return {
          x: nextPose.x,
          y: nextPose.y,
          facing: nextPose.facing,
          activeAction: 'HOLD',
          activeActionIndex: -1,
          isMarching: false,
          isHolding: true,
          currentBeat,
        };
      }
      const isMove =
        act.type === 'MOVE_FORWARD' ||
        act.type === 'MOVE_BACKWARD' ||
        act.type === 'MOVE_LEFT' ||
        act.type === 'MOVE_RIGHT';
      const isJdt = act.type === 'IN_PLACE_MARCH';
      const isHold = act.type === 'HOLD';
      return {
        x: curX + (nextPose.x - curX) * localT,
        y: curY + (nextPose.y - curY) * localT,
        facing: lerpAngle(curFacing, nextPose.facing, localT),
        activeAction: act.type,
        activeActionIndex: i,
        isMarching: isMove || isJdt,
        isHolding: isHold,
        currentBeat,
      };
    }

    curX = nextPose.x;
    curY = nextPose.y;
    curFacing = nextPose.facing;
    cursorBeat = segEnd;
  }

  return {
    x: to.x,
    y: to.y,
    facing: normalizeDeg(to.facing),
    activeAction: 'HOLD',
    activeActionIndex: -1,
    isMarching: false,
    isHolding: true,
    currentBeat,
  };
}

export function formatStepAction(action: StepAction): string {
  const s = action.steps ?? 1;
  const c = getActionCounts(action);
  switch (action.type) {
    case 'MOVE_FORWARD':
      return `Maju ${s} (${c}h)`;
    case 'MOVE_BACKWARD':
      return `Mundur ${s} (${c}h)`;
    case 'MOVE_LEFT':
      return `Kiri ${s} (${c}h)`;
    case 'MOVE_RIGHT':
      return `Kanan ${s} (${c}h)`;
    case 'FACE_LEFT':
      return `H.Kiri (${c}h)`;
    case 'FACE_RIGHT':
      return `H.Kanan (${c}h)`;
    case 'FACE_SERONG_KIRI':
      return `S.Kiri (${c}h)`;
    case 'FACE_SERONG_KANAN':
      return `S.Kanan (${c}h)`;
    case 'BALIK_KANAN':
      return `Balik (${c}h)`;
    case 'IN_PLACE_MARCH':
      return `JDT (${c}h)`;
    case 'HOLD':
      return `Diam (${c}h)`;
  }
}

export function formatActionsSummary(actions?: StepAction[]): string {
  if (!actions || actions.length === 0) return '';
  return actions.map(formatStepAction).join(' → ');
}

/**
 * Converts a manual (dx, dy) drag delta into the nearest heading-relative step command.
 */
export function convertDeltaToStepAction(
  dx: number,
  dy: number,
  facingDeg: number,
  stepLength: number
): StepAction | null {
  const dist = Math.hypot(dx, dy);
  if (dist < 0.08) return null;
  const { forward, right } = headingVectors(facingDeg);
  const fComp = dx * forward.x + dy * forward.y;
  const rComp = dx * right.x + dy * right.y;
  const safeStep = Math.max(0.1, stepLength);

  if (Math.abs(fComp) >= Math.abs(rComp)) {
    const steps = Math.max(1, Math.round(Math.abs(fComp) / safeStep));
    return { type: fComp >= 0 ? 'MOVE_FORWARD' : 'MOVE_BACKWARD', steps };
  }
  const steps = Math.max(1, Math.round(Math.abs(rComp) / safeStep));
  return { type: rComp >= 0 ? 'MOVE_RIGHT' : 'MOVE_LEFT', steps };
}

/**
 * Cubic bezier evaluation for curved pathways (F-3.6) between pose A and pose B.
 */
export function evaluatePathPoint(from: PersonnelPose, to: PersonnelPose, t: number): Point2D {
  const tc = clamp(t, 0, 1);
  if (!to.curveCtrl1 && !to.curveCtrl2) {
    return {
      x: from.x + (to.x - from.x) * tc,
      y: from.y + (to.y - from.y) * tc,
    };
  }
  const c1 = to.curveCtrl1 ?? {
    x: from.x + (to.x - from.x) * 0.33,
    y: from.y + (to.y - from.y) * 0.33,
  };
  const c2 = to.curveCtrl2 ?? {
    x: from.x + (to.x - from.x) * 0.67,
    y: from.y + (to.y - from.y) * 0.67,
  };
  const mt = 1 - tc;
  return {
    x:
      mt * mt * mt * from.x +
      3 * mt * mt * tc * c1.x +
      3 * mt * tc * tc * c2.x +
      tc * tc * tc * to.x,
    y:
      mt * mt * mt * from.y +
      3 * mt * mt * tc * c1.y +
      3 * mt * tc * tc * c2.y +
      tc * tc * tc * to.y,
  };
}

export function estimateCurveLength(from: PersonnelPose, to: PersonnelPose, segments = 16): number {
  let len = 0;
  let prev = { x: from.x, y: from.y };
  for (let i = 1; i <= segments; i++) {
    const pt = evaluatePathPoint(from, to, i / segments);
    len += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    prev = pt;
  }
  return len;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  return a + diff * t;
}

export function generatePresetPoses(
  type: PresetFormationType,
  members: Personnel[],
  field: FieldConfig
): Record<string, PersonnelPose> {
  const poses: Record<string, PersonnelPose> = {};
  const step = Math.max(field.gridStep, 0.6);

  if (type === 'persiapan') {
    const cols = Math.min(8, Math.max(2, Math.ceil(Math.sqrt(members.length * 2))));
    members.forEach((m, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const colsInRow = Math.min(cols, members.length - row * cols);
      poses[m.id] = {
        x: Number(((col - (colsInRow - 1) / 2) * 1.3).toFixed(2)),
        y: Number((-field.height / 2 - 1.1 - row * 1.0).toFixed(2)),
        facing: 0,
        isBackstage: true,
      };
    });
    return poses;
  }

  if (type === 'bersaf') {
    const cols = members.length <= 16 ? 4 : 6;
    const rows = Math.ceil(members.length / cols);
    const sx = 1.6;
    const sy = 1.5;
    members.forEach((m, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      poses[m.id] = {
        x: Number(((col - (cols - 1) / 2) * sx).toFixed(2)),
        y: Number((((rows - 1) / 2 - row) * sy).toFixed(2)),
        facing: 0,
      };
    });
    return poses;
  }

  if (type === 'berbanjar') {
    const cols = members.length <= 16 ? 4 : 5;
    const rows = Math.ceil(members.length / cols);
    const sx = 1.5;
    const sy = 1.5;
    members.forEach((m, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      poses[m.id] = {
        x: Number(((col - (cols - 1) / 2) * sx).toFixed(2)),
        y: Number((((rows - 1) / 2 - row) * sy).toFixed(2)),
        facing: 0,
      };
    });
    return poses;
  }

  if (type === 'lingkaran') {
    const radius = Math.min(field.width, field.height) * 0.33;
    members.forEach((m, i) => {
      const angle = (i / Math.max(1, members.length)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      const facing = ((Math.atan2(-x, -y) * 180) / Math.PI + 360) % 360;
      poses[m.id] = {
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        facing: Math.round(facing),
      };
    });
    return poses;
  }

  if (type === 'diagonal') {
    const half = Math.max(1, members.length - 1);
    members.forEach((m, i) => {
      const u = i / half - 0.5;
      const x = u * (field.width * 0.68);
      const y = -u * (field.height * 0.62);
      const laneOffset = (i % 2 === 0 ? 1 : -1) * step * 1.1;
      poses[m.id] = {
        x: Number((x + laneOffset * 0.5).toFixed(2)),
        y: Number((y + laneOffset * 0.7).toFixed(2)),
        facing: 45,
      };
    });
    return poses;
  }

  if (type === 'panah') {
    const headCount = Math.min(9, Math.max(5, Math.floor(members.length * 0.6)));
    const shaftCount = members.length - headCount;
    members.forEach((m, i) => {
      if (i === 0) {
        poses[m.id] = { x: 0, y: 3.4, facing: 0 };
      } else if (i < headCount) {
        const side = i % 2 === 1 ? -1 : 1;
        const rank = Math.ceil(i / 2);
        poses[m.id] = {
          x: Number((side * rank * 1.55).toFixed(2)),
          y: Number((3.4 - rank * 1.35).toFixed(2)),
          facing: 0,
        };
      } else {
        const sIdx = i - headCount;
        const denom = Math.max(1, shaftCount - 1);
        const y = 1.6 - (sIdx / denom) * 6.0;
        poses[m.id] = {
          x: Number(((sIdx % 2 === 0 ? -0.75 : 0.75) * (shaftCount > 4 ? 1 : 0)).toFixed(2)),
          y: Number(y.toFixed(2)),
          facing: 0,
        };
      }
    });
    return poses;
  }

  if (type === 'bukaBanjar') {
    const cols = members.length <= 16 ? 4 : 5;
    const rows = Math.ceil(members.length / cols);
    members.forEach((m, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const centerCol = (cols - 1) / 2;
      const spread = (col - centerCol) * 3.4;
      poses[m.id] = {
        x: Number(spread.toFixed(2)),
        y: Number((((rows - 1) / 2 - row) * 1.6).toFixed(2)),
        facing: col < centerCol ? 270 : col > centerCol ? 90 : 0,
      };
    });
    return poses;
  }

  // vShape
  members.forEach((m, i) => {
    if (i === 0) {
      poses[m.id] = { x: 0, y: -3.2, facing: 0 };
    } else {
      const side = i % 2 === 1 ? -1 : 1;
      const rank = Math.ceil(i / 2);
      poses[m.id] = {
        x: Number((side * rank * 1.25).toFixed(2)),
        y: Number((-3.2 + rank * 0.95).toFixed(2)),
        facing: side < 0 ? 30 : 330,
      };
    }
  });
  return poses;
}

/**
 * Creates a clean single-set starting formation (zero auto-choreographed transitions or sample comments)
 * so coaches can arrange every participant and step manually from scratch.
 */
export function createEmptyFormationSets(members: Personnel[], field: FieldConfig): FormationSet[] {
  const poses: Record<string, PersonnelPose> = {};
  const cols = Math.min(8, Math.max(3, Math.ceil(Math.sqrt(members.length * 1.8))));
  const spacingX = Math.max(field.gridStep * 2, 1.2);
  const spacingY = Math.max(field.gridStep * 1.8, 1.1);
  const startY = -field.height / 2 - 1.1;

  members.forEach((m, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const colsInRow = Math.min(cols, members.length - row * cols);
    const x = (col - (colsInRow - 1) / 2) * spacingX;
    const y = Math.max(-field.height / 2 - field.backstageDepth + 0.6, startY - row * spacingY);
    poses[m.id] = {
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      facing: 0,
      isBackstage: true,
    };
  });

  return [
    {
      id: `set-${Date.now()}`,
      name: 'Step 1',
      command: '',
      stepType: 'Formasi',
      counts: 8,
      holdCounts: 0,
      poses,
      comments: [],
    },
  ];
}

export function createInitialSets(members: Personnel[], field: FieldConfig): FormationSet[] {
  const s1 = generatePresetPoses('persiapan', members, field);
  const s2 = generatePresetPoses('berbanjar', members, field);
  const s3 = generatePresetPoses('panah', members, field);
  const s4 = generatePresetPoses('lingkaran', members, field);
  const s5 = generatePresetPoses('bukaBanjar', members, field);
  const s6 = generatePresetPoses('bersaf', members, field);

  // Add graceful bezier curved pathways on Formasi 4 (lingkaran)
  members.forEach((m) => {
    const from = s3[m.id];
    const to = s4[m.id];
    if (from && to) {
      const mx = (from.x + to.x) * 0.5;
      const my = (from.y + to.y) * 0.5;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const nx = -dy * 0.25;
      const ny = dx * 0.25;
      to.curveCtrl1 = { x: Number((mx + nx).toFixed(2)), y: Number((my + ny).toFixed(2)) };
      to.curveCtrl2 = { x: Number((to.x + nx * 0.4).toFixed(2)), y: Number((to.y + ny * 0.4).toFixed(2)) };
    }
  });

  return [
    {
      id: 'set-1',
      name: 'Step 1',
      command: '',
      stepType: 'Langkah Tegap',
      counts: 4,
      holdCounts: 4,
      poses: s1,
      comments: [],
    },
    {
      id: 'set-2',
      name: 'Step 2 · Banjar Pembuka',
      command: 'Langkah Tegap, Maju — Jalan!',
      stepType: 'Langkah Tegap',
      counts: 16,
      holdCounts: 4,
      poses: s2,
      comments: [],
    },
    {
      id: 'set-3',
      name: 'Step 3 · Formasi Panah',
      command: 'Variasi Satu — Buka Panah!',
      stepType: 'Formasi',
      counts: 12,
      holdCounts: 4,
      poses: s3,
      comments: [
        {
          id: 'c-2',
          author: 'Asisten Dini',
          role: 'Editor',
          text: 'Cek jarak saf depan saat membentuk ujung panah di hitungan ke-6.',
          createdAt: '25 Des 2026',
        },
      ],
    },
    {
      id: 'set-4',
      name: 'Step 4 · Lingkaran Garuda',
      command: 'Haluan Lingkaran — Mulai!',
      stepType: 'Haluan',
      counts: 16,
      holdCounts: 4,
      poses: s4,
      comments: [],
    },
    {
      id: 'set-5',
      name: 'Step 5 · Buka Banjar',
      command: 'Buka Banjar Tiga Sayap!',
      stepType: 'Melintang',
      counts: 12,
      holdCounts: 4,
      poses: s5,
      comments: [],
    },
    {
      id: 'set-6',
      name: 'Step 6 · Bersaf Penutup',
      command: 'Berkumpul Bersaf — Hormat!',
      stepType: 'Langkah Biasa',
      counts: 14,
      holdCounts: 8,
      poses: s6,
      comments: [],
    },
  ];
}

/**
 * Audit F-3.3 (Collision, Spacing & Step-Size) + F-1.6 (Arena Boundary Compliance)
 * Interpolates every 0.1 count along straight or bezier curved path.
 */
export function auditSetTransition(
  prevSet: FormationSet | null,
  currSet: FormationSet,
  members: Personnel[],
  field: FieldConfig,
  minSpacingThreshold = 0.8,
  maxStepThreshold = 0.85
): SetAudit {
  const collisions: CollisionIssue[] = [];
  const stepIssues: StepIssue[] = [];
  const boundaryIssues: BoundaryIssue[] = [];

  const halfW = field.width / 2;
  const halfH = field.height / 2;

  let maxStepSize = 0;
  let minSpacing = Infinity;

  // Boundary audit (F-1.6)
  for (const m of members) {
    const pose = currSet.poses[m.id];
    if (!pose) continue;
    if (pose.isBackstage) continue;

    if (pose.y > halfH && pose.y <= halfH + field.judgeBuffer + 10) {
      boundaryIssues.push({
        memberId: m.id,
        code: m.code,
        x: pose.x,
        y: pose.y,
        reason: 'JUDGE_ZONE',
      });
    } else if (Math.abs(pose.x) > halfW + 0.01 || Math.abs(pose.y) > halfH + 0.01) {
      boundaryIssues.push({
        memberId: m.id,
        code: m.code,
        x: pose.x,
        y: pose.y,
        reason: 'OUT_OF_BOUNDS',
      });
    }
  }

  if (!prevSet) {
    // Check static spacing inside single set
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = currSet.poses[members[i].id];
        const b = currSet.poses[members[j].id];
        if (!a || !b) continue;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < minSpacing) minSpacing = dist;
        if (dist < minSpacingThreshold) {
          collisions.push({
            id: `${members[i].id}-${members[j].id}-static`,
            memberA: members[i].id,
            memberB: members[j].id,
            codeA: members[i].code,
            codeB: members[j].code,
            minDistance: Number(dist.toFixed(2)),
            atProgress: 1,
            atCount: currSet.counts,
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
          });
        }
      }
    }
    return {
      collisions,
      stepIssues,
      boundaryIssues,
      maxStepSize: 0,
      minSpacing: Number.isFinite(minSpacing) ? Number(minSpacing.toFixed(2)) : 9.99,
    };
  }

  const counts = Math.max(1, currSet.counts);

  // Step-size checker (F-3.3)
  for (const m of members) {
    const from = prevSet.poses[m.id];
    const to = currSet.poses[m.id];
    if (!from || !to) continue;
    const dist = estimateCurveLength(from, to);
    const stepSize = dist / counts;
    if (stepSize > maxStepSize) maxStepSize = stepSize;
    if (stepSize > maxStepThreshold) {
      stepIssues.push({
        memberId: m.id,
        code: m.code,
        distance: Number(dist.toFixed(2)),
        stepSize: Number(stepSize.toFixed(2)),
        recommendedCounts: Math.ceil(dist / maxStepThreshold),
        from: { x: from.x, y: from.y },
        to: { x: to.x, y: to.y },
      });
    }
  }

  // Collision checker every 0.1 count (capped to max 160 samples for 60fps responsiveness)
  const samples = Math.min(160, Math.max(10, Math.round(counts * 10)));
  const pairWorst = new Map<string, CollisionIssue>();

  for (let s = 0; s <= samples; s++) {
    const t = s / samples;
    const pts: Point2D[] = members.map((m) => {
      const from = prevSet.poses[m.id] ?? currSet.poses[m.id] ?? { x: 0, y: 0, facing: 0 };
      const to = currSet.poses[m.id] ?? from;
      return evaluateMemberPoseAtProgress(from, to, t, counts, field.gridStep);
    });

    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const dist = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        if (dist < minSpacing) minSpacing = dist;
        if (dist < minSpacingThreshold) {
          const key = `${members[i].id}|${members[j].id}`;
          const existing = pairWorst.get(key);
          if (!existing || dist < existing.minDistance) {
            pairWorst.set(key, {
              id: `${members[i].id}-${members[j].id}`,
              memberA: members[i].id,
              memberB: members[j].id,
              codeA: members[i].code,
              codeB: members[j].code,
              minDistance: Number(dist.toFixed(2)),
              atProgress: Number(t.toFixed(2)),
              atCount: Number((t * counts).toFixed(1)),
              x: (pts[i].x + pts[j].x) / 2,
              y: (pts[i].y + pts[j].y) / 2,
            });
          }
        }
      }
    }
  }

  pairWorst.forEach((v) => collisions.push(v));

  return {
    collisions,
    stepIssues,
    boundaryIssues,
    maxStepSize: Number(maxStepSize.toFixed(2)),
    minSpacing: Number.isFinite(minSpacing) ? Number(minSpacing.toFixed(2)) : 9.99,
  };
}

/**
 * Individual Dot Book builder (F-2.6)
 */
export function buildMemberDotBook(
  memberId: string,
  sets: FormationSet[],
  field: FieldConfig,
  maxStepThreshold = 0.85
): DotBookEntry[] {
  const halfW = field.width / 2;
  const halfH = field.height / 2;

  return sets.map((set, idx) => {
    const pose = set.poses[memberId] ?? { x: 0, y: 0, facing: 0, isBackstage: false };
    const prev = idx > 0 ? sets[idx - 1].poses[memberId] : null;
    const distance = prev ? estimateCurveLength(prev, pose) : 0;
    const stepSize = prev && set.counts > 0 ? distance / set.counts : 0;

    let warning: string | undefined;
    if (stepSize > maxStepThreshold) {
      warning = `Langkah lebar (${stepSize.toFixed(2)} m/hit) · disarankan ≥ ${Math.ceil(distance / maxStepThreshold)} hitungan`;
    } else if (!pose.isBackstage && pose.y > halfH) {
      warning = 'Masuk zona aman juri';
    } else if (!pose.isBackstage && (Math.abs(pose.x) > halfW || Math.abs(pose.y) > halfH)) {
      warning = 'Keluar batas lapangan';
    }

    const isJdt = Boolean(pose.isInPlaceMarch || pose.actions?.some((a) => a.type === 'IN_PLACE_MARCH'));
    const isHolding = Boolean(pose.actions?.some((a) => a.type === 'HOLD'));
    const countsUsed = sumActionCounts(pose.actions);
    const actionsSummary = formatActionsSummary(pose.actions);

    return {
      setIndex: idx + 1,
      setId: set.id,
      setName: set.name,
      counts: set.counts,
      command: set.command,
      stepType: isJdt ? 'Jalan di Tempat (JDT)' : set.stepType,
      x: Number(pose.x.toFixed(2)),
      y: Number(pose.y.toFixed(2)),
      distance: Number(distance.toFixed(2)),
      stepSize: Number(stepSize.toFixed(2)),
      facing: normalizeDeg(pose.facing),
      isBackstage: Boolean(pose.isBackstage),
      note: pose.note ?? '',
      actionsSummary,
      actions: pose.actions ?? [],
      countsUsed,
      isInPlaceMarch: isJdt,
      isHolding,
      warning,
    };
  });
}

/**
 * Group transform tools (F-2.3)
 */
export function transformPoses(
  poses: Record<string, PersonnelPose>,
  ids: string[],
  action: 'rotate45' | 'rotate-45' | 'rotate90' | 'rotate180' | 'flipX' | 'flipY' | 'stretchOut' | 'stretchIn' | 'moveN' | 'moveS' | 'moveE' | 'moveW',
  gridStep = 0.6
): Record<string, PersonnelPose> {
  const next = { ...poses };
  const active = ids.filter((id) => Boolean(next[id]));
  if (active.length === 0) return next;

  let cx = 0;
  let cy = 0;
  active.forEach((id) => {
    cx += next[id].x;
    cy += next[id].y;
  });
  cx /= active.length;
  cy /= active.length;

  const rotateBy = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    active.forEach((id) => {
      const p = next[id];
      const dx = p.x - cx;
      const dy = p.y - cy;
      next[id] = {
        ...p,
        x: Number((cx + dx * cos - dy * sin).toFixed(2)),
        y: Number((cy + dx * sin + dy * cos).toFixed(2)),
        facing: ((Math.round(p.facing - deg) % 360) + 360) % 360,
      };
    });
  };

  switch (action) {
    case 'rotate45':
      rotateBy(45);
      break;
    case 'rotate-45':
      rotateBy(-45);
      break;
    case 'rotate90':
      rotateBy(90);
      break;
    case 'rotate180':
      rotateBy(180);
      break;
    case 'flipX':
      active.forEach((id) => {
        const p = next[id];
        next[id] = { ...p, x: Number((2 * cx - p.x).toFixed(2)), facing: ((360 - p.facing) % 360) };
      });
      break;
    case 'flipY':
      active.forEach((id) => {
        const p = next[id];
        next[id] = { ...p, y: Number((2 * cy - p.y).toFixed(2)), facing: ((180 - p.facing + 360) % 360) };
      });
      break;
    case 'stretchOut':
      active.forEach((id) => {
        const p = next[id];
        next[id] = {
          ...p,
          x: Number((cx + (p.x - cx) * 1.15).toFixed(2)),
          y: Number((cy + (p.y - cy) * 1.15).toFixed(2)),
        };
      });
      break;
    case 'stretchIn':
      active.forEach((id) => {
        const p = next[id];
        next[id] = {
          ...p,
          x: Number((cx + (p.x - cx) * 0.87).toFixed(2)),
          y: Number((cy + (p.y - cy) * 0.87).toFixed(2)),
        };
      });
      break;
    case 'moveN':
      active.forEach((id) => (next[id] = { ...next[id], y: Number((next[id].y + gridStep).toFixed(2)) }));
      break;
    case 'moveS':
      active.forEach((id) => (next[id] = { ...next[id], y: Number((next[id].y - gridStep).toFixed(2)) }));
      break;
    case 'moveE':
      active.forEach((id) => (next[id] = { ...next[id], x: Number((next[id].x + gridStep).toFixed(2)) }));
      break;
    case 'moveW':
      active.forEach((id) => (next[id] = { ...next[id], x: Number((next[id].x - gridStep).toFixed(2)) }));
      break;
  }
  return next;
}

/**
 * Hungarian Algorithm (Kuhn-Munkres) for minimum-cost bipartite matching (F-3.5 Shortest-Path)
 */
function hungarianMinAssignment(cost: number[][]): number[] {
  const n = cost.length;
  if (n === 0) return [];
  const u = new Float64Array(n + 1);
  const v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1);
  const way = new Int32Array(n + 1);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(Infinity);
    const used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (!used[j]) {
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const assignment = new Array<number>(n).fill(0);
  for (let j = 1; j <= n; j++) {
    if (p[j] > 0) {
      assignment[p[j] - 1] = j - 1;
    }
  }
  return assignment;
}

/**
 * Shortest-Path generator (F-3.5) reassigns target slots among troop members using Hungarian Algorithm.
 */
export function applyShortestPath(
  prevSet: FormationSet,
  currSet: FormationSet,
  members: Personnel[]
): Record<string, PersonnelPose> {
  const troop = members.filter((m) => prevSet.poses[m.id] && currSet.poses[m.id]);
  if (troop.length < 2) return currSet.poses;

  const targets = troop.map((m) => ({ ...currSet.poses[m.id] }));
  const cost = troop.map((m) => {
    const from = prevSet.poses[m.id];
    return targets.map((t) => Math.hypot(t.x - from.x, t.y - from.y));
  });

  const assignment = hungarianMinAssignment(cost);
  const nextPoses = { ...currSet.poses };
  troop.forEach((m, i) => {
    const chosen = targets[assignment[i]];
    nextPoses[m.id] = {
      ...chosen,
      curveCtrl1: undefined,
      curveCtrl2: undefined,
    };
  });
  return nextPoses;
}

/**
 * Follow-the-Leader generator adds staggered arc control points along the leader trajectory.
 */
export function applyFollowTheLeader(
  prevSet: FormationSet,
  currSet: FormationSet,
  members: Personnel[],
  arcStrength = 0.55
): Record<string, PersonnelPose> {
  const nextPoses = { ...currSet.poses };
  const troop = members.filter((m) => prevSet.poses[m.id] && currSet.poses[m.id]);
  if (troop.length === 0) return nextPoses;

  const leaderFrom = prevSet.poses[troop[0].id];
  const leaderTo = currSet.poses[troop[0].id];

  troop.forEach((m, idx) => {
    const from = prevSet.poses[m.id];
    const to = currSet.poses[m.id];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const perpX = -dy * arcStrength * 0.4;
    const perpY = dx * arcStrength * 0.4;
    const blend = Math.min(0.65, idx * 0.045);

    nextPoses[m.id] = {
      ...to,
      curveCtrl1: {
        x: Number((from.x + (leaderFrom.x - from.x) * blend + perpX).toFixed(2)),
        y: Number((from.y + (leaderFrom.y - from.y) * blend + perpY).toFixed(2)),
      },
      curveCtrl2: {
        x: Number((to.x + (leaderTo.x - to.x) * blend * 0.6 + perpX * 0.6).toFixed(2)),
        y: Number((to.y + (leaderTo.y - to.y) * blend * 0.6 + perpY * 0.6).toFixed(2)),
      },
    };
  });
  return nextPoses;
}

/**
 * Pinwheel generator rotates poses around centroid by angleDeg with curved bezier arcs.
 */
export function applyPinwheel(
  prevSet: FormationSet,
  members: Personnel[],
  angleDeg: 45 | 90 | 180
): Record<string, PersonnelPose> {
  const nextPoses = { ...prevSet.poses };
  const troop = members.filter((m) => prevSet.poses[m.id]);
  if (troop.length === 0) return nextPoses;

  let cx = 0;
  let cy = 0;
  troop.forEach((m) => {
    cx += prevSet.poses[m.id].x;
    cy += prevSet.poses[m.id].y;
  });
  cx /= troop.length;
  cy /= troop.length;

  const rad = (angleDeg * Math.PI) / 180;
  const midRad = rad * 0.5;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const midCos = Math.cos(midRad);
  const midSin = Math.sin(midRad);

  troop.forEach((m) => {
    const p = prevSet.poses[m.id];
    const dx = p.x - cx;
    const dy = p.y - cy;
    const tx = cx + dx * cos - dy * sin;
    const ty = cy + dx * sin + dy * cos;
    // Bulge control point outward along midpoint arc radius
    const mx = cx + (dx * midCos - dy * midSin) * 1.1;
    const my = cy + (dx * midSin + dy * midCos) * 1.1;

    nextPoses[m.id] = {
      ...p,
      x: Number(tx.toFixed(2)),
      y: Number(ty.toFixed(2)),
      facing: ((Math.round(p.facing - angleDeg) % 360) + 360) % 360,
      curveCtrl1: { x: Number(mx.toFixed(2)), y: Number(my.toFixed(2)) },
      curveCtrl2: { x: Number(mx.toFixed(2)), y: Number(my.toFixed(2)) },
    };
  });
  return nextPoses;
}
