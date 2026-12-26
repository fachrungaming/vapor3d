import {
  applyHeadingAction,
  auditSetTransition,
  evaluateMemberPoseAtProgress,
  getActionCounts,
  normalizeDeg,
  recomputePoseFromActions,
  sumActionCounts,
} from './choreography';
import type {
  FieldConfig,
  FormationSet,
  Personnel,
  PersonnelPose,
  StepAction,
  StepActionType,
} from './types';

export type AutoStyleMode = 'smart' | 'stagger' | 'strict_pbb';
export type AutoFillerMode = 'hold' | 'jdt';

export interface AutoChoreographyOptions {
  scope: 'active' | 'all';
  style: AutoStyleMode;
  filler: AutoFillerMode;
  autoAdjustCounts: boolean;
  alignFinalFacing: boolean;
  fillRemainingCounts: boolean;
  autoUpdateLabels: boolean;
}

export interface AutoStepSummary {
  setIndex: number;
  setId: string;
  setName: string;
  detectedPattern: FormationSet['stepType'];
  patternLabel: string;
  collisionsBefore: number;
  collisionsAfter: number;
  countsBefore: number;
  countsAfter: number;
  membersUpdated: number;
  stats: {
    haluan: number;
    belok: number;
    hadap: number;
    detour: number;
    diam: number;
    jdt: number;
  };
}

export interface AutoChoreographyResult {
  nextSets: FormationSet[];
  stepSummaries: AutoStepSummary[];
  totalCollisionsBefore: number;
  totalCollisionsAfter: number;
  totalManeuvers: {
    haluan: number;
    belok: number;
    hadap: number;
    detour: number;
    diam: number;
    jdt: number;
  };
}

export const DEFAULT_AUTO_OPTIONS: AutoChoreographyOptions = {
  scope: 'all',
  style: 'smart',
  filler: 'hold',
  autoAdjustCounts: true,
  alignFinalFacing: true,
  fillRemainingCounts: true,
  autoUpdateLabels: true,
};

/** Returns exact PBB turn actions to rotate from `fromDeg` to the nearest 45° heading of `toDeg`. */
function turnActionsBetween(fromDeg: number, toDeg: number): { actions: StepAction[]; finalFacing: number } {
  const fromNorm = normalizeDeg(fromDeg);
  const toNorm = normalizeDeg(toDeg);
  const rawDelta = ((toNorm - fromNorm) + 360) % 360;
  const snapped = (Math.round(rawDelta / 45) * 45) % 360;

  let actions: StepAction[] = [];
  switch (snapped) {
    case 45:
      actions = [{ type: 'FACE_SERONG_KANAN', counts: 1 }];
      break;
    case 90:
      actions = [{ type: 'FACE_RIGHT', counts: 1 }];
      break;
    case 135:
      actions = [
        { type: 'FACE_RIGHT', counts: 1 },
        { type: 'FACE_SERONG_KANAN', counts: 1 },
      ];
      break;
    case 180:
      actions = [{ type: 'BALIK_KANAN', counts: 1 }];
      break;
    case 225:
      actions = [
        { type: 'FACE_LEFT', counts: 1 },
        { type: 'FACE_SERONG_KIRI', counts: 1 },
      ];
      break;
    case 270:
      actions = [{ type: 'FACE_LEFT', counts: 1 }];
      break;
    case 315:
      actions = [{ type: 'FACE_SERONG_KIRI', counts: 1 }];
      break;
    default:
      actions = [];
  }

  return {
    actions,
    finalFacing: normalizeDeg(fromNorm + snapped),
  };
}

function makeMoveAction(
  type: 'MOVE_FORWARD' | 'MOVE_BACKWARD' | 'MOVE_LEFT' | 'MOVE_RIGHT',
  distance: number,
  stepLength: number
): StepAction | null {
  const safeStep = Math.max(0.1, stepLength);
  if (distance < 0.14) return null;
  const rawSteps = distance / safeStep;
  const clampedSteps = Math.max(0.5, Number(rawSteps.toFixed(2)));
  const counts = Math.max(1, Math.round(rawSteps));
  return { type, steps: clampedSteps, counts };
}

/**
 * Generates an action list for a straight axis-aligned segment in world coordinates,
 * rotating to face the direction of travel (Belok / Hadap + Maju).
 */
function appendWorldAxisSegment(
  currentX: number,
  currentY: number,
  currentFacing: number,
  axis: 'x' | 'y',
  delta: number,
  stepLength: number
): { actions: StepAction[]; x: number; y: number; facing: number } {
  if (Math.abs(delta) < 0.14) {
    return { actions: [], x: currentX, y: currentY, facing: currentFacing };
  }

  const targetHeading = axis === 'x' ? (delta > 0 ? 90 : 270) : delta > 0 ? 0 : 180;
  const turn = turnActionsBetween(currentFacing, targetHeading);
  const move = makeMoveAction('MOVE_FORWARD', Math.abs(delta), stepLength);
  if (!move) {
    return { actions: [], x: currentX, y: currentY, facing: currentFacing };
  }

  const actions: StepAction[] = [...turn.actions, move];
  return {
    actions,
    x: axis === 'x' ? currentX + delta : currentX,
    y: axis === 'y' ? currentY + delta : currentY,
    facing: turn.finalFacing,
  };
}

/**
 * Generates a heading-relative straight shift without turning (for short Melintang / Mundur).
 */
function buildDirectRelativeCandidate(
  from: PersonnelPose,
  to: PersonnelPose,
  stepLength: number,
  alignFinalFacing: boolean,
  filler: AutoFillerMode
): RouteCandidate | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.14) return null;

  const startFacing = normalizeDeg(from.facing);
  const rad = (startFacing * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = -Math.sin(rad);

  const projF = dx * fx + dy * fy;
  const projR = dx * rx + dy * ry;

  // Only valid as a clean direct relative command when predominantly along one body axis
  const absF = Math.abs(projF);
  const absR = Math.abs(projR);
  const isPureForward = projF > 0 && absR < 0.22;
  const isPureBack = projF < 0 && absR < 0.22;
  const isPureRight = projR > 0 && absF < 0.22;
  const isPureLeft = projR < 0 && absF < 0.22;

  if (!isPureForward && !isPureBack && !isPureRight && !isPureLeft) return null;

  let moveType: 'MOVE_FORWARD' | 'MOVE_BACKWARD' | 'MOVE_LEFT' | 'MOVE_RIGHT' = 'MOVE_FORWARD';
  let moveDist = absF;
  if (isPureBack) {
    moveType = 'MOVE_BACKWARD';
    moveDist = absF;
  } else if (isPureRight) {
    moveType = 'MOVE_RIGHT';
    moveDist = absR;
  } else if (isPureLeft) {
    moveType = 'MOVE_LEFT';
    moveDist = absR;
  }

  const move = makeMoveAction(moveType, moveDist, stepLength);
  if (!move) return null;

  const actions: StepAction[] = [move];
  let endFacing = startFacing;
  if (alignFinalFacing) {
    const turnEnd = turnActionsBetween(endFacing, to.facing);
    actions.push(...turnEnd.actions);
    endFacing = turnEnd.finalFacing;
  }

  return {
    actions,
    kind: isPureLeft || isPureRight ? 'melintang' : 'direct',
    label:
      isPureForward
        ? 'Maju lurus'
        : isPureBack
        ? 'Mundur rapi'
        : isPureRight
        ? 'Geser kanan'
        : 'Geser kiri',
    complexityPenalty: isPureBack ? 1.8 : isPureLeft || isPureRight ? 1.2 : 0.2,
    filler,
    endFacing,
  };
}

/**
 * Generates an orthogonal L-route: turn & move along first axis, then turn & move along second axis.
 * Produces clear PBB commands such as H.Kanan -> Maju -> H.Kiri -> Maju (Belok Kanan/Kiri).
 */
function buildOrthogonalCandidate(
  from: PersonnelPose,
  to: PersonnelPose,
  firstAxis: 'x' | 'y',
  stepLength: number,
  alignFinalFacing: boolean,
  filler: AutoFillerMode,
  isStrictPbb: boolean
): RouteCandidate | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) < 0.14 && Math.abs(dy) < 0.14) return null;

  const secondAxis: 'x' | 'y' = firstAxis === 'x' ? 'y' : 'x';
  const seg1 = appendWorldAxisSegment(
    from.x,
    from.y,
    normalizeDeg(from.facing),
    firstAxis,
    firstAxis === 'x' ? dx : dy,
    stepLength
  );
  const seg2 = appendWorldAxisSegment(
    seg1.x,
    seg1.y,
    seg1.facing,
    secondAxis,
    secondAxis === 'x' ? dx : dy,
    stepLength
  );

  const actions: StepAction[] = [...seg1.actions, ...seg2.actions];
  let endFacing = seg2.facing;

  if (actions.length === 0) return null;

  if (alignFinalFacing) {
    const turnEnd = turnActionsBetween(endFacing, to.facing);
    actions.push(...turnEnd.actions);
    endFacing = turnEnd.finalFacing;
  }

  const hasBothAxes = seg1.actions.length > 0 && seg2.actions.length > 0;
  const hasTurn = actions.some(
    (a) => a.type.startsWith('FACE_') || a.type === 'BALIK_KANAN'
  );

  let label = 'Maju lurus';
  if (hasBothAxes) {
    label = firstAxis === 'x'
      ? dx > 0 ? 'Belok Kanan → Lurus' : 'Belok Kiri → Lurus'
      : dy > 0 ? 'Maju → Belok' : 'Balik → Belok';
  } else if (hasTurn) {
    label =
      actions[0].type === 'FACE_RIGHT'
        ? 'Hadap Kanan → Maju'
        : actions[0].type === 'FACE_LEFT'
        ? 'Hadap Kiri → Maju'
        : actions[0].type === 'BALIK_KANAN'
        ? 'Balik Kanan → Maju'
        : 'Serong → Maju';
  }

  return {
    actions,
    kind: hasBothAxes ? 'belok' : hasTurn ? 'hadap' : 'direct',
    label,
    complexityPenalty: (hasBothAxes ? 1.5 : 0.6) + (isStrictPbb ? -0.4 : 0),
    filler,
    endFacing,
  };
}

/**
 * Generates a 3-segment detour around obstacles (sidestep perpendicular -> pass -> return).
 * Ideal for head-on swaps or crossing traffic lanes.
 */
function buildDetourCandidate(
  from: PersonnelPose,
  to: PersonnelPose,
  sideSign: 1 | -1,
  laneOffsetSteps: number,
  primaryAxis: 'x' | 'y',
  stepLength: number,
  alignFinalFacing: boolean,
  filler: AutoFillerMode
): RouteCandidate | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const offsetDist = sideSign * laneOffsetSteps * Math.max(0.45, stepLength);
  const perpAxis: 'x' | 'y' = primaryAxis === 'x' ? 'y' : 'x';

  const actions: StepAction[] = [];
  let cx = from.x;
  let cy = from.y;
  let cf = normalizeDeg(from.facing);

  const s1 = appendWorldAxisSegment(cx, cy, cf, perpAxis, offsetDist, stepLength);
  actions.push(...s1.actions);
  cx = s1.x;
  cy = s1.y;
  cf = s1.facing;

  const mainDelta = primaryAxis === 'x' ? dx : dy;
  const s2 = appendWorldAxisSegment(cx, cy, cf, primaryAxis, mainDelta, stepLength);
  actions.push(...s2.actions);
  cx = s2.x;
  cy = s2.y;
  cf = s2.facing;

  const remainingPerp = (perpAxis === 'x' ? to.x - cx : to.y - cy);
  const s3 = appendWorldAxisSegment(cx, cy, cf, perpAxis, remainingPerp, stepLength);
  actions.push(...s3.actions);
  cx = s3.x;
  cy = s3.y;
  cf = s3.facing;

  if (alignFinalFacing) {
    const turnEnd = turnActionsBetween(cf, to.facing);
    actions.push(...turnEnd.actions);
    cf = turnEnd.finalFacing;
  }

  if (actions.length === 0) return null;

  return {
    actions,
    kind: 'detour',
    label: sideSign > 0 ? `Menghindar jalur +${laneOffsetSteps} lkh` : `Menghindar jalur -${laneOffsetSteps} lkh`,
    complexityPenalty: 3.4 + laneOffsetSteps * 1.1,
    filler,
    endFacing: cf,
  };
}

/**
 * Generates a diagonal-style PBB movement (Serong + Maju) when both axes are similar.
 */
function buildSerongCandidate(
  from: PersonnelPose,
  to: PersonnelPose,
  stepLength: number,
  alignFinalFacing: boolean,
  filler: AutoFillerMode
): RouteCandidate | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.35 || Math.abs(dx) < 0.25 || Math.abs(dy) < 0.25) return null;

  const travelHeading = normalizeDeg((Math.atan2(dx, dy) * 180) / Math.PI);
  const snappedTravel = Math.round(travelHeading / 45) * 45;
  // Only offer clean Serong when travel angle is close to a 45° diagonal
  const angleErr = Math.abs((((travelHeading - snappedTravel) + 540) % 360) - 180);
  if (angleErr > 12 || snappedTravel % 90 === 0) return null;

  const turn = turnActionsBetween(from.facing, snappedTravel);
  const move = makeMoveAction('MOVE_FORWARD', dist, stepLength);
  if (!move) return null;

  const actions: StepAction[] = [...turn.actions, move];
  let endFacing = turn.finalFacing;

  if (alignFinalFacing) {
    const turnEnd = turnActionsBetween(endFacing, to.facing);
    actions.push(...turnEnd.actions);
    endFacing = turnEnd.finalFacing;
  }

  return {
    actions,
    kind: 'hadap',
    label: 'Serong → Maju',
    complexityPenalty: 0.9,
    filler,
    endFacing,
  };
}

interface RouteCandidate {
  actions: StepAction[];
  kind: 'direct' | 'melintang' | 'hadap' | 'belok' | 'detour' | 'haluan' | 'stay';
  label: string;
  complexityPenalty: number;
  filler: AutoFillerMode;
  endFacing: number;
}

interface PatternAnalysis {
  stepType: FormationSet['stepType'];
  label: string;
  command: string;
  isHaluan: boolean;
  haluanDir: 'Kanan' | 'Kiri' | null;
  pivotMemberId: string | null;
}

/**
 * Inspects a transition `prevSet -> currSet` to detect authentic PBB formation patterns:
 * Haluan Kanan/Kiri (coherent wheel rotation around a pivot), Melintang (pure lateral shift),
 * Jalan di Tempat (mostly stationary), or Formasi / Belok transitions.
 */
function analyzeTransitionPattern(
  prevSet: FormationSet,
  currSet: FormationSet,
  members: Personnel[]
): PatternAnalysis {
  if (members.length < 2) {
    return {
      stepType: 'Formasi',
      label: 'Transisi Individu',
      command: currSet.command || 'Sesuaikan Posisi, Jalan!',
      isHaluan: false,
      haluanDir: null,
      pivotMemberId: null,
    };
  }

  let totalDist = 0;
  let movedCount = 0;
  let maxDist = 0;
  let minDist = Infinity;
  let minDistId: string | null = null;
  let pureHorizontalCount = 0;
  let facingDeltaSum = 0;

  let prevCx = 0;
  let prevCy = 0;
  let currCx = 0;
  let currCy = 0;
  let validCount = 0;

  for (const m of members) {
    const a = prevSet.poses[m.id];
    const b = currSet.poses[m.id];
    if (!a || !b) continue;
    validCount++;
    prevCx += a.x;
    prevCy += a.y;
    currCx += b.x;
    currCy += b.y;

    const d = Math.hypot(b.x - a.x, b.y - a.y);
    totalDist += d;
    if (d > 0.2) movedCount++;
    if (d > maxDist) maxDist = d;
    if (d < minDist) {
      minDist = d;
      minDistId = m.id;
    }
    if (Math.abs(b.x - a.x) > 0.3 && Math.abs(b.y - a.y) < 0.25) {
      pureHorizontalCount++;
    }
    const rawF = ((normalizeDeg(b.facing) - normalizeDeg(a.facing)) + 540) % 360 - 180;
    facingDeltaSum += rawF;
  }

  if (validCount === 0) {
    return {
      stepType: currSet.stepType,
      label: 'Formasi',
      command: currSet.command,
      isHaluan: false,
      haluanDir: null,
      pivotMemberId: null,
    };
  }

  prevCx /= validCount;
  prevCy /= validCount;
  currCx /= validCount;
  currCy /= validCount;

  const avgDist = totalDist / validCount;
  const avgFacingDelta = facingDeltaSum / validCount;

  // All stationary -> JDT / Diam
  if (movedCount === 0 || avgDist < 0.12) {
    return {
      stepType: 'Jalan di Tempat',
      label: 'Jalan di Tempat / Hadap',
      command: currSet.command || (Math.abs(avgFacingDelta) >= 40 ? 'Hadap / Balik, Gerak!' : 'Jalan di Tempat, Gerak!'),
      isHaluan: false,
      haluanDir: null,
      pivotMemberId: null,
    };
  }

  // Coherent rotation check for Haluan Kanan / Haluan Kiri
  let rotAngleSum = 0;
  let rotConsistent = 0;
  let rotMeasured = 0;
  if (members.length >= 3 && maxDist >= 0.8 && minDist <= Math.max(0.9, maxDist * 0.45)) {
    const pivotFrom = minDistId ? prevSet.poses[minDistId] : null;
    const ox = pivotFrom ? pivotFrom.x : prevCx;
    const oy = pivotFrom ? pivotFrom.y : prevCy;

    for (const m of members) {
      const a = prevSet.poses[m.id];
      const b = currSet.poses[m.id];
      if (!a || !b) continue;
      const r1 = Math.hypot(a.x - ox, a.y - oy);
      const r2 = Math.hypot(b.x - ox, b.y - oy);
      if (r1 < 0.8 || r2 < 0.8) continue;
      // Preserve approximate radius to qualify as a wheel/pivot maneuver
      if (Math.abs(r2 - r1) > Math.max(0.9, r1 * 0.35)) continue;
      const ang1 = Math.atan2(a.x - ox, a.y - oy);
      const ang2 = Math.atan2(b.x - ox, b.y - oy);
      const dAng = ((ang2 - ang1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(dAng) > 0.35) {
        rotAngleSum += dAng;
        rotMeasured++;
        if (Math.sign(dAng) === Math.sign(rotAngleSum || dAng)) rotConsistent++;
      }
    }

    if (rotMeasured >= Math.max(2, Math.floor(validCount * 0.5)) && rotConsistent / rotMeasured >= 0.78) {
      const avgRot = rotAngleSum / rotMeasured;
      const haluanDir: 'Kanan' | 'Kiri' = avgRot > 0 ? 'Kanan' : 'Kiri';
      return {
        stepType: 'Haluan',
        label: `Haluan ${haluanDir}`,
        command: `Haluan ${haluanDir}, Jalan!`,
        isHaluan: true,
        haluanDir,
        pivotMemberId: minDistId,
      };
    }
  }

  // Mostly horizontal shift -> Melintang
  if (pureHorizontalCount >= Math.max(1, Math.floor(validCount * 0.65))) {
    const dir = currCx >= prevCx ? 'Kanan' : 'Kiri';
    return {
      stepType: 'Melintang',
      label: `Melintang ${dir}`,
      command: `Melintang ${dir}, Jalan!`,
      isHaluan: false,
      haluanDir: null,
      pivotMemberId: null,
    };
  }

  // Detect radial expansion / contraction (Buka / Tutup formasi)
  let spreadPrev = 0;
  let spreadCurr = 0;
  for (const m of members) {
    const a = prevSet.poses[m.id];
    const b = currSet.poses[m.id];
    if (!a || !b) continue;
    spreadPrev += Math.hypot(a.x - prevCx, a.y - prevCy);
    spreadCurr += Math.hypot(b.x - currCx, b.y - currCy);
  }
  spreadPrev /= validCount;
  spreadCurr /= validCount;

  if (spreadCurr - spreadPrev > 0.75) {
    return {
      stepType: 'Formasi',
      label: 'Buka Formasi (Belok & Menyebar)',
      command: 'Buka Formasi, Jalan!',
      isHaluan: false,
      haluanDir: null,
      pivotMemberId: null,
    };
  }
  if (spreadPrev - spreadCurr > 0.75) {
    return {
      stepType: 'Formasi',
      label: 'Tutup Formasi (Kembali Rapat)',
      command: 'Tutup Formasi, Jalan!',
      isHaluan: false,
      haluanDir: null,
      pivotMemberId: null,
    };
  }

  return {
    stepType: 'Langkah Biasa',
    label: 'Transisi Formasi',
    command: 'Langkah Biasa, Jalan!',
    isHaluan: false,
    haluanDir: null,
    pivotMemberId: null,
  };
}

function wrapWithTiming(
  baseActions: StepAction[],
  delayBeats: number,
  targetSetCounts: number,
  filler: AutoFillerMode,
  fillRemaining: boolean
): StepAction[] {
  const fillerType: StepActionType = filler === 'jdt' ? 'IN_PLACE_MARCH' : 'HOLD';
  const result: StepAction[] = [];

  if (delayBeats > 0) {
    result.push({ type: fillerType, counts: delayBeats });
  }
  result.push(...baseActions);

  if (fillRemaining) {
    const used = sumActionCounts(result);
    const rem = targetSetCounts - used;
    if (rem > 0) {
      // Merge with trailing same filler type for cleaner chips
      const last = result[result.length - 1];
      if (last && last.type === fillerType) {
        result[result.length - 1] = { ...last, counts: getActionCounts(last) + rem };
      } else {
        result.push({ type: fillerType, counts: rem });
      }
    }
  }

  return result;
}

const SAMPLES_PER_BEAT = 4;

/**
 * Evaluates a candidate action plan against all already-scheduled trajectories at exact beat intervals.
 * Each trajectory stores (x, y) at beat = i / SAMPLES_PER_BEAT and stays at its final pose once finished.
 */
function scoreTrajectory(
  from: PersonnelPose,
  to: PersonnelPose,
  actions: StepAction[],
  spanCounts: number,
  stepLength: number,
  scheduledTrajs: { x: number; y: number }[][],
  field: FieldConfig,
  minSpacing: number,
  currSetCounts: number,
  complexityPenalty: number,
  autoAdjustCounts: boolean,
  delayBeats: number
): { cost: number; collisions: number; outOfBounds: boolean; minClearance: number; traj: { x: number; y: number }[] } {
  const used = sumActionCounts(actions);
  const simSpan = Math.max(spanCounts, used, 1);
  const totalSamples = Math.min(256, Math.max(4, Math.round(simSpan * SAMPLES_PER_BEAT)));
  const halfW = field.width / 2;
  const halfH = field.height / 2;

  const candidatePose: PersonnelPose = {
    ...to,
    actions,
    isInPlaceMarch: actions.some((a) => a.type === 'IN_PLACE_MARCH'),
  };

  // Pre-verify that actions genuinely match `to` position (so evaluateMemberPoseAtProgress uses them)
  const simEnd = recomputePoseFromActions(from, actions, stepLength, halfH);
  const endErr = Math.hypot(simEnd.x - to.x, simEnd.y - to.y);
  const endMismatchPenalty = endErr >= 0.24 ? 5000 + endErr * 1000 : 0;

  const traj: { x: number; y: number }[] = [];
  let collisions = 0;
  let minClearance = Infinity;
  let outOfBounds = false;

  for (let s = 0; s <= totalSamples; s++) {
    const beat = (s / totalSamples) * simSpan;
    const t = Math.min(1, beat / Math.max(1, used > 0 ? used : simSpan));
    const pt =
      used > 0 && beat >= used
        ? { x: simEnd.x, y: simEnd.y }
        : evaluateMemberPoseAtProgress(from, candidatePose, t, Math.max(1, used || simSpan), stepLength);
    traj.push({ x: pt.x, y: pt.y });

    if (!to.isBackstage && (Math.abs(pt.x) > halfW + 0.08 || Math.abs(pt.y) > halfH + 0.08)) {
      outOfBounds = true;
    }

    const beatSampleIdx = Math.round(beat * SAMPLES_PER_BEAT);
    for (let k = 0; k < scheduledTrajs.length; k++) {
      const otherTraj = scheduledTrajs[k];
      // Once another member finishes, it holds its final position on subsequent beats
      const opt = otherTraj[Math.min(otherTraj.length - 1, beatSampleIdx)];
      const d = Math.hypot(pt.x - opt.x, pt.y - opt.y);
      if (d < minClearance) minClearance = d;
      if (d < minSpacing) {
        collisions++;
      }
    }
  }

  const overBudget = Math.max(0, used - currSetCounts);
  const budgetPenalty = autoAdjustCounts ? overBudget * 14 : overBudget * 180;
  const oobPenalty = outOfBounds ? 450 : 0;
  const clearanceBonus = Number.isFinite(minClearance)
    ? Math.max(0, (minSpacing + 0.5) - minClearance) * 18
    : 0;

  const cost =
    collisions * 12000 +
    endMismatchPenalty +
    oobPenalty +
    budgetPenalty +
    clearanceBonus +
    delayBeats * 2.2 +
    complexityPenalty;

  return { cost, collisions, outOfBounds, minClearance, traj };
}

/**
 * Main entry point: analyzes selected step(s), computes collision-free beat-synchronized PBB
 * action sequences (Belok Kanan/Kiri, Hadap, Balik, Serong, Haluan, Melintang, Detour, Diam/JDT),
 * and returns fully editable FormationSets plus before/after audit statistics.
 */
export function generateAutoChoreography(
  sets: FormationSet[],
  members: Personnel[],
  field: FieldConfig,
  options: AutoChoreographyOptions,
  activeSetIndex: number,
  minSpacingThreshold = 0.8,
  maxStepThreshold = 0.85
): AutoChoreographyResult {
  const nextSets: FormationSet[] = sets.map((st) => ({
    ...st,
    poses: Object.fromEntries(
      Object.entries(st.poses).map(([id, pose]) => [id, { ...pose, actions: pose.actions ? [...pose.actions] : undefined }])
    ),
  }));

  const targetIndices: number[] =
    options.scope === 'active'
      ? activeSetIndex > 0 && activeSetIndex < sets.length
        ? [activeSetIndex]
        : []
      : Array.from({ length: Math.max(0, sets.length - 1) }, (_, idx) => idx + 1);

  const stepSummaries: AutoStepSummary[] = [];
  const totalManeuvers = { haluan: 0, belok: 0, hadap: 0, detour: 0, diam: 0, jdt: 0 };
  let totalCollisionsBefore = 0;
  let totalCollisionsAfter = 0;

  const safeStep = Math.max(0.1, field.gridStep);
  const halfH = field.height / 2;

  for (const idx of targetIndices) {
    const prevSet = nextSets[idx - 1];
    const currSet = nextSets[idx];
    if (!prevSet || !currSet) continue;

    const beforeAudit = auditSetTransition(
      prevSet,
      currSet,
      members,
      field,
      minSpacingThreshold,
      maxStepThreshold
    );
    const pattern = analyzeTransitionPattern(prevSet, currSet, members);

    // Order members: longest path moves first (outer wing in Haluan moves uninterrupted)
    const orderedMembers = [...members].sort((a, b) => {
      const af = prevSet.poses[a.id];
      const at = currSet.poses[a.id];
      const bf = prevSet.poses[b.id];
      const bt = currSet.poses[b.id];
      const ad = af && at ? Math.hypot(at.x - af.x, at.y - af.y) : 0;
      const bd = bf && bt ? Math.hypot(bt.x - bf.x, bt.y - bf.y) : 0;
      if (Math.abs(bd - ad) > 0.05) return bd - ad;
      return (a.indexNumber ?? 0) - (b.indexNumber ?? 0);
    });

    const stats = { haluan: 0, belok: 0, hadap: 0, detour: 0, diam: 0, jdt: 0 };
    const countsBefore = Math.max(1, currSet.counts);
    const plannedRaw = new Map<string, { candidate: RouteCandidate; delay: number; rawActions: StepAction[]; endFacing: number }>();

    // Determine initial working span (may grow if autoAdjustCounts is enabled)
    let workingMaxSpan = countsBefore;
    for (const m of orderedMembers) {
      const from = prevSet.poses[m.id];
      const to = currSet.poses[m.id];
      if (!from || !to) continue;
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const estBeats = Math.ceil(dist / safeStep) + (options.alignFinalFacing ? 2 : 1);
      if (options.autoAdjustCounts && estBeats > workingMaxSpan) {
        workingMaxSpan = Math.min(64, estBeats);
      }
    }

    const scheduledTrajs: { x: number; y: number }[][] = [];
    const maxDelayAllowed = options.style === 'stagger' ? Math.min(12, Math.max(4, Math.floor(workingMaxSpan * 0.6))) : Math.min(8, Math.max(3, Math.floor(workingMaxSpan * 0.45)));

    for (const m of orderedMembers) {
      const from = prevSet.poses[m.id];
      const to = currSet.poses[m.id];
      if (!from || !to) continue;

      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy);

      const candidates: RouteCandidate[] = [];

      if (dist < 0.14) {
        const turnOnly = options.alignFinalFacing ? turnActionsBetween(from.facing, to.facing) : { actions: [], finalFacing: normalizeDeg(from.facing) };
        candidates.push({
          actions: turnOnly.actions,
          kind: pattern.isHaluan ? 'haluan' : turnOnly.actions.length > 0 ? 'hadap' : 'stay',
          label:
            pattern.isHaluan && m.id === pattern.pivotMemberId
              ? `Haluan ${pattern.haluanDir} (Poros)`
              : turnOnly.actions.length > 0
              ? 'Putar / Hadap di tempat'
              : options.filler === 'jdt'
              ? 'Jalan di tempat'
              : 'Diam tahan posisi',
          complexityPenalty: 0,
          filler: options.filler,
          endFacing: turnOnly.finalFacing,
        });
      } else {
        const isStrict = options.style === 'strict_pbb';
        const primaryAxis: 'x' | 'y' = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';

        // 1. Direct body-relative move (short Melintang / Mundur / Maju lurus)
        if (!isStrict) {
          const direct = buildDirectRelativeCandidate(from, to, safeStep, options.alignFinalFacing, options.filler);
          if (direct) candidates.push(direct);
        }

        // 2. Diagonal Serong + Maju when near 45°
        if (options.style === 'smart') {
          const serong = buildSerongCandidate(from, to, safeStep, options.alignFinalFacing, options.filler);
          if (serong) candidates.push(serong);
        }

        // 3. Orthogonal L-routes (Belok Kanan/Kiri: X-first and Y-first)
        const orthoPrimary = buildOrthogonalCandidate(from, to, primaryAxis, safeStep, options.alignFinalFacing, options.filler, isStrict);
        const orthoSecondary = buildOrthogonalCandidate(from, to, primaryAxis === 'x' ? 'y' : 'x', safeStep, options.alignFinalFacing, options.filler, isStrict);
        if (orthoPrimary) candidates.push(orthoPrimary);
        if (orthoSecondary) candidates.push(orthoSecondary);

        // 4. Detour side channels (±1 and ±2 steps) for head-on swaps & crossing avoidance
        if (options.style !== 'stagger') {
          for (const lane of [1, 2]) {
            const dPos = buildDetourCandidate(from, to, 1, lane, primaryAxis, safeStep, options.alignFinalFacing, options.filler);
            const dNeg = buildDetourCandidate(from, to, -1, lane, primaryAxis, safeStep, options.alignFinalFacing, options.filler);
            if (dPos) candidates.push(dPos);
            if (dNeg) candidates.push(dNeg);
          }
        }
      }

      // Fallback safety candidate if somehow none generated
      if (candidates.length === 0) {
        candidates.push({
          actions: [],
          kind: 'stay',
          label: 'Tahan posisi',
          complexityPenalty: 100,
          filler: options.filler,
          endFacing: normalizeDeg(to.facing),
        });
      }

      let best: {
        candidate: RouteCandidate;
        delay: number;
        actions: StepAction[];
        score: ReturnType<typeof scoreTrajectory>;
      } | null = null;

      // In Haluan, stagger inner members slightly so the wheel rotates cleanly like a line
      const delaysToTry = dist < 0.14 ? [0] : Array.from({ length: maxDelayAllowed + 1 }, (_, d) => d);

      for (const cand of candidates) {
        const baseCounts = sumActionCounts(cand.actions);
        for (const delay of delaysToTry) {
          // Skip excessive delays unless we're still searching for a zero-collision solution
          if (best && best.score.collisions === 0 && delay > 0 && best.delay < delay && cand.kind === 'detour') {
            continue;
          }
          const timed = wrapWithTiming(cand.actions, delay, workingMaxSpan, options.filler, false);
          const spanForSim = Math.max(workingMaxSpan, delay + baseCounts);
          const score = scoreTrajectory(
            from,
            to,
            timed,
            spanForSim,
            safeStep,
            scheduledTrajs,
            field,
            minSpacingThreshold,
            workingMaxSpan,
            cand.complexityPenalty,
            options.autoAdjustCounts,
            delay
          );
          if (!best || score.cost < best.score.cost) {
            best = { candidate: cand, delay, actions: timed, score };
          }
          // Fast early exit when we find a spotless direct/simple move with zero delay
          if (delay === 0 && score.collisions === 0 && !score.outOfBounds && cand.complexityPenalty <= 0.9 && delay + baseCounts <= workingMaxSpan) {
            break;
          }
        }
      }

      if (best) {
        scheduledTrajs.push(best.score.traj);
        plannedRaw.set(m.id, {
          candidate: best.candidate,
          delay: best.delay,
          rawActions: best.actions,
          endFacing: best.candidate.endFacing,
        });
        const totalForMember = sumActionCounts(best.actions);
        if (options.autoAdjustCounts && totalForMember > workingMaxSpan) {
          workingMaxSpan = Math.min(64, totalForMember);
        }
      }
    }

    const finalCounts = options.autoAdjustCounts
      ? Math.max(countsBefore, Math.min(64, workingMaxSpan))
      : countsBefore;

    // Second pass: finalize actions with exact beat synchronization (fill remaining with HOLD/JDT)
    const nextPoses: Record<string, PersonnelPose> = { ...currSet.poses };
    let membersUpdated = 0;

    for (const m of members) {
      const plan = plannedRaw.get(m.id);
      const from = prevSet.poses[m.id];
      const to = currSet.poses[m.id];
      if (!plan || !from || !to) continue;

      let finalActions = plan.rawActions.map((a) => ({ ...a, counts: getActionCounts(a) }));
      if (options.fillRemainingCounts) {
        const used = sumActionCounts(finalActions);
        const rem = finalCounts - used;
        const fillerType: StepActionType = options.filler === 'jdt' ? 'IN_PLACE_MARCH' : 'HOLD';
        if (rem > 0) {
          const last = finalActions[finalActions.length - 1];
          if (last && last.type === fillerType) {
            finalActions[finalActions.length - 1] = {
              ...last,
              counts: getActionCounts(last) + rem,
            };
          } else {
            finalActions.push({ type: fillerType, counts: rem });
          }
        }
      }

      // Compute final pose from actions; keep exact coach target (x, y) if drift < 0.24m
      const simPose = recomputePoseFromActions(from, finalActions, safeStep, halfH);
      const drift = Math.hypot(simPose.x - to.x, simPose.y - to.y);
      const useTargetCoords = drift < 0.24;

      const hasHold = finalActions.some((a) => a.type === 'HOLD');
      const hasJdt = finalActions.some((a) => a.type === 'IN_PLACE_MARCH');
      const isPureJdt = hasJdt && !finalActions.some((a) => a.type.startsWith('MOVE_'));

      // Classify maneuver counts for coach report
      if (pattern.isHaluan) stats.haluan++;
      else if (plan.candidate.kind === 'belok') stats.belok++;
      else if (plan.candidate.kind === 'detour') stats.detour++;
      else if (plan.candidate.kind === 'hadap') stats.hadap++;
      if (hasHold && plan.delay > 0) stats.diam++;
      if (hasJdt && (isPureJdt || plan.delay > 0)) stats.jdt++;

      const autoNoteParts: string[] = [];
      if (pattern.isHaluan) {
        autoNoteParts.push(
          m.id === pattern.pivotMemberId ? `Haluan ${pattern.haluanDir} (Poros)` : `Haluan ${pattern.haluanDir}`
        );
      } else {
        autoNoteParts.push(plan.candidate.label);
      }
      if (plan.delay > 0) {
        autoNoteParts.push(
          options.filler === 'jdt' ? `JDT tunggu ${plan.delay}h` : `Diam tunggu ${plan.delay}h`
        );
      }

      nextPoses[m.id] = {
        ...to,
        x: useTargetCoords ? to.x : simPose.x,
        y: useTargetCoords ? to.y : simPose.y,
        facing: options.alignFinalFacing ? normalizeDeg(to.facing) : plan.endFacing,
        actions: finalActions,
        isInPlaceMarch: isPureJdt,
        note: `Auto: ${autoNoteParts.join(' · ')}`,
      };
      membersUpdated++;
    }

    const updatedSet: FormationSet = {
      ...currSet,
      counts: finalCounts,
      stepType: options.autoUpdateLabels ? pattern.stepType : currSet.stepType,
      command:
        options.autoUpdateLabels && (!currSet.command || currSet.command.trim() === '' || currSet.command.startsWith('Auto:'))
          ? pattern.command
          : currSet.command,
      poses: nextPoses,
    };
    nextSets[idx] = updatedSet;

    const afterAudit = auditSetTransition(
      prevSet,
      updatedSet,
      members,
      field,
      minSpacingThreshold,
      maxStepThreshold
    );

    totalCollisionsBefore += beforeAudit.collisions.length;
    totalCollisionsAfter += afterAudit.collisions.length;
    totalManeuvers.haluan += stats.haluan;
    totalManeuvers.belok += stats.belok;
    totalManeuvers.hadap += stats.hadap;
    totalManeuvers.detour += stats.detour;
    totalManeuvers.diam += stats.diam;
    totalManeuvers.jdt += stats.jdt;

    stepSummaries.push({
      setIndex: idx,
      setId: currSet.id,
      setName: currSet.name,
      detectedPattern: pattern.stepType,
      patternLabel: pattern.label,
      collisionsBefore: beforeAudit.collisions.length,
      collisionsAfter: afterAudit.collisions.length,
      countsBefore,
      countsAfter: finalCounts,
      membersUpdated,
      stats,
    });
  }

  return {
    nextSets,
    stepSummaries,
    totalCollisionsBefore,
    totalCollisionsAfter,
    totalManeuvers,
  };
}
