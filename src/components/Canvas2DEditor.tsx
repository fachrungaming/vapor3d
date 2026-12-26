import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Box,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  Eye,
  Footprints,
  Grid,
  Link2,
  Maximize2,
  Minus,
  PauseCircle,
  Plus,
  RotateCw,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  auditSetTransition,
  convertDeltaToStepAction,
  evaluateMemberPoseAtProgress,
  evaluatePathPoint,
  formatStepAction,
  normalizeDeg,
} from '../lib/choreography';
import type { FormationSet, MarkerShape, Personnel } from '../lib/types';
import { useCameraStore, useFieldStore, useFormationStore } from '../store/useVaforStore';

interface Canvas2DEditorProps {
  onOpenProjects: () => void;
  onOpenExport: () => void;
}

const GROUP_PALETTE = ['#FF2E63', '#0EA5E9', '#10B981', '#F59E0B', '#A855F7', '#F97316', '#14B8A6'];
const COLOR_SWATCHES = ['#FF2E63', '#0EA5E9', '#10B981', '#F59E0B', '#A855F7', '#F8FAFC', '#64748B'];

function hashGroupColor(group: string): string {
  let h = 0;
  for (let i = 0; i < group.length; i++) {
    h = (h * 31 + group.charCodeAt(i)) >>> 0;
  }
  return GROUP_PALETTE[h % GROUP_PALETTE.length];
}

function resolveMarkerColor(
  member: Personnel,
  scheme: 'custom' | 'group' | 'uniform'
): string {
  if (scheme === 'uniform') return '#38BDF8';
  if (scheme === 'group' && member.group) return hashGroupColor(member.group);
  return member.color || '#38BDF8';
}

function renderMarkerShape(
  shape: MarkerShape,
  cx: number,
  cy: number,
  r: number,
  props: React.SVGProps<SVGCircleElement | SVGRectElement | SVGPolygonElement>
) {
  if (shape === 'square') {
    const s = r * 1.72;
    return (
      <rect
        x={cx - s / 2}
        y={cy - s / 2}
        width={s}
        height={s}
        rx={r * 0.3}
        {...(props as React.SVGProps<SVGRectElement>)}
      />
    );
  }
  if (shape === 'diamond') {
    const d = r * 1.18;
    return (
      <polygon
        points={`${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`}
        {...(props as React.SVGProps<SVGPolygonElement>)}
      />
    );
  }
  return <circle cx={cx} cy={cy} r={r} {...(props as React.SVGProps<SVGCircleElement>)} />;
}

export const Canvas2DEditor: React.FC<Canvas2DEditorProps> = ({
  onOpenProjects,
  onOpenExport,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const meta = useFormationStore((s) => s.meta);
  const members = useFormationStore((s) => s.members);
  const sets = useFormationStore((s) => s.sets);
  const activeSetIndex = useFormationStore((s) => s.activeSetIndex);
  const selectedMemberIds = useFormationStore((s) => s.selectedMemberIds);
  const selectMember = useFormationStore((s) => s.selectMember);
  const clearSelection = useFormationStore((s) => s.clearSelection);
  const updatePose = useFormationStore((s) => s.updatePose);
  const updateMember = useFormationStore((s) => s.updateMember);
  const deleteMember = useFormationStore((s) => s.deleteMember);
  const applyBatchMove = useFormationStore((s) => s.applyBatchMove);
  const applyStepCommand = useFormationStore((s) => s.applyStepCommand);
  const convertDeltaToCommand = useFormationStore((s) => s.convertDeltaToCommand);
  const clearMemberActions = useFormationStore((s) => s.clearMemberActions);
  const commitDragHistory = useFormationStore((s) => s.commitDragHistory);
  const layers = useFormationStore((s) => s.layers);
  const toggleLayer = useFormationStore((s) => s.toggleLayer);
  const markerStyle = useFormationStore((s) => s.markerStyle);
  const preferences = useFormationStore((s) => s.preferences);
  const setPreferences = useFormationStore((s) => s.setPreferences);
  const transitionProgress = useFormationStore((s) => s.transitionProgress);
  const isPlaying = useFormationStore((s) => s.isPlaying);
  const readOnlyViewer = useFormationStore((s) => s.readOnlyViewer);
  const setToast = useFormationStore((s) => s.setToast);

  const field = useFieldStore((s) => s.field);
  const setActiveTab = useCameraStore((s) => s.setActiveTab);

  // Camera pan/zoom state (in stage meter coordinates)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [popoverMemberId, setPopoverMemberId] = useState<string | null>(null);
  const [stepCount, setStepCount] = useState(1);
  const [lastDragConvert, setLastDragConvert] = useState<{
    setId: string;
    memberId: string;
    dx: number;
    dy: number;
    preview: string;
  } | null>(null);

  // Press-and-hold drag state (visual feedback)
  const [holdingId, setHoldingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [snapAxis, setSnapAxis] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [dragBadge, setDragBadge] = useState<{
    x: number;
    y: number;
    label: string;
    batchCount: number;
    distPrev: number;
    warning?: 'collision' | 'boundary' | 'step';
  } | null>(null);

  // Imperative interaction refs for smooth 60fps pointer tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const holdTimerRef = useRef<number | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    leadId: string;
    batchIds: string[];
    downClientX: number;
    downClientY: number;
    downFieldX: number;
    downFieldY: number;
    shiftKey: boolean;
    active: boolean;
    baseSets: FormationSet[];
    startPoses: Record<string, { x: number; y: number }>;
    lastPositions: Record<string, { x: number; y: number; isBackstage?: boolean }>;
    lastDelta: { dx: number; dy: number };
  } | null>(null);

  const currSet = sets[activeSetIndex];
  const prevSet = activeSetIndex > 0 ? sets[activeSetIndex - 1] : null;
  const nextSet = activeSetIndex < sets.length - 1 ? sets[activeSetIndex + 1] : null;

  const audit = useMemo(() => {
    if (!currSet) return null;
    return auditSetTransition(
      prevSet,
      currSet,
      members,
      field,
      meta.minSpacingThreshold,
      meta.maxStepThreshold
    );
  }, [prevSet, currSet, members, field, meta.minSpacingThreshold, meta.maxStepThreshold]);

  const warningMemberIds = useMemo(() => {
    const s = new Set<string>();
    audit?.collisions.forEach((c) => {
      s.add(c.memberA);
      s.add(c.memberB);
    });
    audit?.boundaryIssues.forEach((b) => s.add(b.memberId));
    return s;
  }, [audit]);

  // Stage geometry & camera viewBox
  const hw = field.width / 2;
  const hh = field.height / 2;
  const padX = 2.6;
  const padTop = 2.4;
  const padBottom = 2.4;
  const baseW = field.width + padX * 2;
  const baseH = field.height + padTop + padBottom;
  const viewW = baseW / zoom;
  const viewH = baseH / zoom;
  const viewX = -viewW / 2 + pan.x;
  const viewY = -viewH / 2 + pan.y;

  // Fine uniform grid lines matching ArrangeUs aesthetic (1.0m or gridStep based)
  const gridStep = Math.max(0.5, field.gridStep);
  const gridCols = useMemo(() => {
    const arr: number[] = [];
    const step = gridStep < 0.7 ? gridStep * 2 : gridStep; // clean readable square cells
    for (let x = Math.ceil(-hw / step) * step; x <= hw - 0.01; x += step) {
      if (Math.abs(x - -hw) < 0.05 || Math.abs(x - hw) < 0.05) continue;
      arr.push(Number(x.toFixed(3)));
    }
    return arr;
  }, [hw, gridStep]);

  const gridRows = useMemo(() => {
    const arr: number[] = [];
    const step = gridStep < 0.7 ? gridStep * 2 : gridStep;
    for (let y = Math.ceil(-hh / step) * step; y <= hh - 0.01; y += step) {
      if (Math.abs(y - -hh) < 0.05 || Math.abs(y - hh) < 0.05) continue;
      arr.push(Number(y.toFixed(3)));
    }
    return arr;
  }, [hh, gridStep]);

  const wingWidth = Math.min(field.width * 0.14, 2.4);

  // Convert client screen coordinates -> field meter coordinates (y up)
  const clientToField = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / viewW, rect.height / viewH);
    const drawnW = viewW * scale;
    const drawnH = viewH * scale;
    const offsetX = rect.left + (rect.width - drawnW) / 2;
    const offsetY = rect.top + (rect.height - drawnH) / 2;
    const sx = viewX + (clientX - offsetX) / scale;
    const sy = viewY + (clientY - offsetY) / scale;
    return { x: sx, y: -sy };
  };

  // Convert field meter coordinates -> viewport pixel position for floating popover
  const fieldToLocalPx = (fx: number, fy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / viewW, rect.height / viewH);
    const drawnW = viewW * scale;
    const drawnH = viewH * scale;
    const offsetX = (rect.width - drawnW) / 2;
    const offsetY = (rect.height - drawnH) / 2;
    return {
      x: offsetX + (fx - viewX) * scale,
      y: offsetY + (-fy - viewY) * scale,
    };
  };

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const cancelDragState = () => {
    clearHoldTimer();
    dragRef.current = null;
    panStartRef.current = null;
    setHoldingId(null);
    setDraggingId(null);
    setSnapAxis({ x: false, y: false });
    setDragBadge(null);
  };

  const handleStagePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);

    // 2-finger pinch zoom always overrides dragging/panning
    if (activePointersRef.current.size >= 2) {
      cancelDragState();
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist, zoom };
      return;
    }

    // Ignore if target is a marker (handled by handleMarkerPointerDown)
    if ((e.target as HTMLElement).closest?.('[data-marker="true"]')) return;

    // Start empty-space pan
    setPopoverMemberId(null);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMarkerPointerDown = (e: React.PointerEvent, member: Personnel) => {
    e.stopPropagation();
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svgRef.current?.setPointerCapture?.(e.pointerId);

    if (activePointersRef.current.size >= 2) {
      cancelDragState();
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist, zoom };
      return;
    }

    if (!currSet || readOnlyViewer || isPlaying) {
      selectMember(member.id, e.shiftKey);
      setPopoverMemberId(member.id);
      return;
    }

    const pt = clientToField(e.clientX, e.clientY);
    const startPoses: Record<string, { x: number; y: number }> = {};
    Object.entries(currSet.poses).forEach(([id, p]) => {
      startPoses[id] = { x: p.x, y: p.y };
    });

    const batchIds =
      selectedMemberIds.includes(member.id) && selectedMemberIds.length > 1
        ? [...selectedMemberIds]
        : [member.id];

    dragRef.current = {
      pointerId: e.pointerId,
      leadId: member.id,
      batchIds,
      downClientX: e.clientX,
      downClientY: e.clientY,
      downFieldX: pt.x,
      downFieldY: pt.y,
      shiftKey: e.shiftKey,
      active: false,
      baseSets: JSON.parse(JSON.stringify(sets)),
      startPoses,
      lastPositions: {},
      lastDelta: { dx: 0, dy: 0 },
    };

    setHoldingId(member.id);
    const holdMs = e.pointerType === 'touch' ? 180 : 145;
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      const d = dragRef.current;
      if (!d || d.leadId !== member.id || activePointersRef.current.size !== 1) return;

      d.active = true;
      setHoldingId(null);
      setDraggingId(member.id);
      setPopoverMemberId(null);
      navigator.vibrate?.(18);

      if (!selectedMemberIds.includes(member.id)) {
        selectMember(member.id, false);
        d.batchIds = [member.id];
      }

      const sp = d.startPoses[member.id];
      if (sp) {
        const prevPose = prevSet?.poses[member.id];
        const distPrev = prevPose ? Math.hypot(sp.x - prevPose.x, sp.y - prevPose.y) : 0;
        setDragBadge({
          x: sp.x,
          y: sp.y,
          label: member.label || member.code,
          batchCount: d.batchIds.length,
          distPrev,
        });
      }
    }, holdMs);
  };

  const handleStagePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Pinch-to-zoom with 2 fingers
    if (activePointersRef.current.size >= 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchStartRef.current.dist > 10) {
        const nextZoom = Math.max(0.65, Math.min(3.5, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist)));
        setZoom(nextZoom);
      }
      return;
    }

    // Pan empty background with 1 finger/mouse
    if (panStartRef.current && !dragRef.current) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const scale = Math.min(rect.width / viewW, rect.height / viewH);
      const dxPx = e.clientX - panStartRef.current.clientX;
      const dyPx = e.clientY - panStartRef.current.clientY;
      setPan({
        x: panStartRef.current.panX - dxPx / scale,
        y: panStartRef.current.panY - dyPx / scale,
      });
      return;
    }

    // Active participant drag
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId || !currSet) return;

    // Allow immediate mouse drag if moved slightly while holding, or cancel hold on touch scroll?
    // Per PRD press-and-hold: mouse moves > 8px after pointerdown quickly engage drag; touch waits for hold timer.
    if (!d.active) {
      const movePx = Math.hypot(e.clientX - d.downClientX, e.clientY - d.downClientY);
      if (e.pointerType !== 'touch' && movePx > 6) {
        clearHoldTimer();
        d.active = true;
        setHoldingId(null);
        setDraggingId(d.leadId);
        setPopoverMemberId(null);
        if (!selectedMemberIds.includes(d.leadId)) {
          selectMember(d.leadId, false);
          d.batchIds = [d.leadId];
        }
      } else if (e.pointerType === 'touch' && movePx > 14) {
        // User swiped away before hold fired -> pan instead
        cancelDragState();
        panStartRef.current = {
          clientX: e.clientX,
          clientY: e.clientY,
          panX: pan.x,
          panY: pan.y,
        };
      }
      if (!d.active) return;
    }

    const pt = clientToField(e.clientX, e.clientY);
    const leadStart = d.startPoses[d.leadId];
    if (!leadStart) return;

    let rawX = leadStart.x + (pt.x - d.downFieldX);
    let rawY = leadStart.y + (pt.y - d.downFieldY);

    let sx = false;
    let sy = false;
    if (preferences.snapToCenterAxis && Math.abs(rawX) < 0.24) {
      rawX = 0;
      sx = true;
    } else if (preferences.snapToGrid) {
      rawX = Math.round(rawX / field.gridStep) * field.gridStep;
    }

    if (preferences.snapToCenterAxis && Math.abs(rawY) < 0.24) {
      rawY = 0;
      sy = true;
    } else if (preferences.snapToGrid) {
      rawY = Math.round(rawY / field.gridStep) * field.gridStep;
    }

    // Clamp slightly outside boundary so users can visibly notice out-of-bounds warning if pushed too far
    rawX = Math.max(-hw - 1.5, Math.min(hw + 1.5, rawX));
    rawY = Math.max(-hh - 2.0, Math.min(hh + 1.5, rawY));

    const dx = Number((rawX - leadStart.x).toFixed(3));
    const dy = Number((rawY - leadStart.y).toFixed(3));
    d.lastDelta = { dx, dy };
    setSnapAxis({ x: sx, y: sy });

    const targetPositions: Record<string, { x: number; y: number; isBackstage?: boolean }> = {};
    d.batchIds.forEach((id) => {
      const sp = d.startPoses[id];
      if (!sp) return;
      const nx = Number((sp.x + dx).toFixed(2));
      const ny = Number((sp.y + dy).toFixed(2));
      targetPositions[id] = { x: nx, y: ny, isBackstage: ny < -hh };
    });
    d.lastPositions = targetPositions;

    // Live apply without pushing history on every frame
    applyBatchMove(currSet.id, targetPositions, { dx, dy }, preferences.applyDeltaToNext, true, d.baseSets);

    // Quick badge feedback
    const leadPos = targetPositions[d.leadId];
    const leadMember = members.find((m) => m.id === d.leadId);
    if (leadPos && leadMember) {
      const prevPose = prevSet?.poses[d.leadId];
      const distPrev = prevPose ? Math.hypot(leadPos.x - prevPose.x, leadPos.y - prevPose.y) : 0;
      let warning: 'collision' | 'boundary' | 'step' | undefined;
      if (Math.abs(leadPos.x) > hw || Math.abs(leadPos.y) > hh) {
        warning = 'boundary';
      } else {
        for (const other of members) {
          if (other.id === d.leadId) continue;
          const op = targetPositions[other.id] ?? currSet.poses[other.id];
          if (op && Math.hypot(leadPos.x - op.x, leadPos.y - op.y) < meta.minSpacingThreshold) {
            warning = 'collision';
            break;
          }
        }
        if (!warning && prevPose && distPrev / Math.max(1, currSet.counts) > meta.maxStepThreshold) {
          warning = 'step';
        }
      }
      setDragBadge({
        x: leadPos.x,
        y: leadPos.y,
        label: leadMember.label || leadMember.code,
        batchCount: d.batchIds.length,
        distPrev,
        warning,
      });
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    const d = dragRef.current;
    if (d && e.pointerId === d.pointerId && currSet) {
      clearHoldTimer();
      if (d.active && (Math.abs(d.lastDelta.dx) > 0.001 || Math.abs(d.lastDelta.dy) > 0.001)) {
        applyBatchMove(currSet.id, d.lastPositions, d.lastDelta, preferences.applyDeltaToNext, true, d.baseSets);
        commitDragHistory(d.baseSets);
        const leadPose = d.baseSets[activeSetIndex]?.poses[d.leadId];
        if (leadPose && d.batchIds.length === 1) {
          const suggested = convertDeltaToStepAction(
            d.lastDelta.dx,
            d.lastDelta.dy,
            leadPose.facing,
            field.gridStep
          );
          if (suggested) {
            setLastDragConvert({
              setId: currSet.id,
              memberId: d.leadId,
              dx: d.lastDelta.dx,
              dy: d.lastDelta.dy,
              preview: formatStepAction(suggested),
            });
          } else {
            setLastDragConvert(null);
          }
        } else {
          setLastDragConvert(null);
        }
        setToast(
          d.batchIds.length > 1
            ? `${d.batchIds.length} peserta dipindahkan${preferences.applyDeltaToNext ? ' (+step berikutnya)' : ''}.`
            : `Posisi diperbarui${preferences.applyDeltaToNext ? ' (+step berikutnya)' : ''}.`
        );
      } else if (!d.active) {
        // Short tap -> select & toggle compact floating popover
        selectMember(d.leadId, d.shiftKey);
        setPopoverMemberId((prev) => (prev === d.leadId && !d.shiftKey ? null : d.leadId));
      }
      cancelDragState();
      return;
    }

    // Short click on empty background clears selection
    if (panStartRef.current) {
      const moved = Math.hypot(e.clientX - panStartRef.current.clientX, e.clientY - panStartRef.current.clientY);
      if (moved < 5) {
        clearSelection();
        setPopoverMemberId(null);
      }
      panStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.65, Math.min(3.5, z * factor)));
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const popoverMember = popoverMemberId ? members.find((m) => m.id === popoverMemberId) ?? null : null;
  const popoverPose = popoverMember && currSet ? currSet.poses[popoverMember.id] : null;
  const popoverPx = popoverPose ? fieldToLocalPx(popoverPose.x, popoverPose.y) : null;
  const firstSelectedMember = selectedMemberIds.length > 0 ? members.find((m) => m.id === selectedMemberIds[0]) ?? null : null;
  const firstSelectedPose = firstSelectedMember && currSet ? currSet.poses[firstSelectedMember.id] : null;

  if (!currSet) return null;

  return (
    <div className="fixed inset-0 z-20 bg-[#1E1E1E] text-neutral-100 flex flex-col overflow-hidden select-none">
      {/* Minimal Dark Top Bar (PRD 2.1: Back arrow <-, Project Title/ID, Right settings/export) */}
      <header className="h-12 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-3 bg-[#191919] border-b border-white/8 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenProjects}
            className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title="Kembali ke Pustaka Proyek / Buat Formasi"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-white truncate leading-tight">
              {meta.title}
            </h1>
            <p className="text-[10px] font-mono-tabular text-neutral-400 truncate leading-tight">
              {meta.id} · {members.length} peserta · {field.width}×{field.height} m
            </p>
          </div>
        </div>

        {/* Quiet Right Utilities */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPreferences({ snapToGrid: !preferences.snapToGrid })}
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
              preferences.snapToGrid
                ? 'bg-[#38BDF8]/18 border-[#38BDF8]/50 text-[#38BDF8]'
                : 'bg-transparent border-white/10 text-neutral-400 hover:text-white'
            }`}
            title="Snap ke grid"
          >
            <Grid className="w-3.5 h-3.5" />
            Snap
          </button>
          <button
            type="button"
            onClick={() => setPreferences({ snapToCenterAxis: !preferences.snapToCenterAxis })}
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
              preferences.snapToCenterAxis
                ? 'bg-[#38BDF8]/18 border-[#38BDF8]/50 text-[#38BDF8]'
                : 'bg-transparent border-white/10 text-neutral-400 hover:text-white'
            }`}
            title="Snap sumbu tengah (×)"
          >
            <Crosshair className="w-3.5 h-3.5" />
            ×
          </button>
          <button
            type="button"
            onClick={() => toggleLayer('ghostPrev')}
            className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
              layers.ghostPrev
                ? 'bg-white/12 border-white/25 text-white'
                : 'bg-transparent border-white/10 text-neutral-400 hover:text-white'
            }`}
            title="Ghost & jalur dari step sebelumnya"
          >
            <Eye className="w-3.5 h-3.5" />
            Ghost
          </button>
          <button
            type="button"
            onClick={() => setPreferences({ applyDeltaToNext: !preferences.applyDeltaToNext })}
            className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
              preferences.applyDeltaToNext
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                : 'bg-transparent border-white/10 text-neutral-400 hover:text-white'
            }`}
            title="Terapkan pergeseran delta ke step berikutnya"
          >
            <Link2 className="w-3.5 h-3.5" />
            Propagasi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ruang3d')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white/8 hover:bg-white/15 border border-white/12 text-white cursor-pointer"
            title="Buka tampilan 3D"
          >
            <Box className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">3D</span>
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
            title="Pengaturan & Ekspor Proyek"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Full-Viewport Dark Stage Canvas (Zero permanent sidebars) */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden pb-28 sm:pb-32">
        {/* Heading-Relative Quick Command Bar (appears when 1 or more markers selected) */}
        {!readOnlyViewer && !isPlaying && selectedMemberIds.length > 0 && (
          <div
            className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 max-w-[96vw] flex flex-wrap items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#161616]/96 border border-white/14 shadow-2xl text-[11px] text-neutral-100"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Selection + Heading readout */}
            <div className="flex items-center gap-1.5 pr-2 mr-0.5 border-r border-white/12 font-mono-tabular">
              <span className="px-1.5 py-0.5 rounded bg-[#38BDF8]/20 text-[#38BDF8] font-bold">
                {selectedMemberIds.length === 1
                  ? `#${firstSelectedMember?.label || firstSelectedMember?.code || '?'}`
                  : `${selectedMemberIds.length} dipilih`}
              </span>
              {firstSelectedPose && (
                <span className="text-neutral-300 text-[10px]">
                  {normalizeDeg(firstSelectedPose.facing)}°
                </span>
              )}
            </div>

            {/* Step count n */}
            <div className="flex items-center rounded-md bg-neutral-900 border border-white/12 overflow-hidden mr-0.5">
              <button
                type="button"
                onClick={() => setStepCount((n) => Math.max(1, n - 1))}
                className="px-1.5 py-1 text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
                title="Kurangi langkah"
              >
                -
              </button>
              <input
                type="number"
                min={1}
                max={20}
                value={stepCount}
                onChange={(e) => setStepCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                className="w-7 text-center bg-transparent font-mono-tabular text-[11px] text-white focus:outline-none"
                title="Jumlah langkah (n)"
              />
              <button
                type="button"
                onClick={() => setStepCount((n) => Math.min(20, n + 1))}
                className="px-1.5 py-1 text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
                title="Tambah langkah"
              >
                +
              </button>
            </div>

            {/* Relative Step Translations */}
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'MOVE_FORWARD', steps: stepCount, counts: Math.max(1, Math.round(stepCount)) })}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-white/8 hover:bg-[#38BDF8] hover:text-[#082F49] text-white cursor-pointer transition-colors"
              title={`Langkah ke depan (${stepCount} langkah = ${Math.max(1, Math.round(stepCount))} hitungan)`}
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Depan</span>
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'MOVE_BACKWARD', steps: stepCount, counts: Math.max(1, Math.round(stepCount)) })}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-white/8 hover:bg-[#38BDF8] hover:text-[#082F49] text-white cursor-pointer transition-colors"
              title={`Langkah ke belakang (${stepCount} langkah = ${Math.max(1, Math.round(stepCount))} hitungan)`}
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Blk</span>
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'MOVE_LEFT', steps: stepCount, counts: Math.max(1, Math.round(stepCount)) })}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-white/8 hover:bg-[#38BDF8] hover:text-[#082F49] text-white cursor-pointer transition-colors"
              title={`Langkah ke kiri (${stepCount} langkah = ${Math.max(1, Math.round(stepCount))} hitungan)`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kiri</span>
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'MOVE_RIGHT', steps: stepCount, counts: Math.max(1, Math.round(stepCount)) })}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-white/8 hover:bg-[#38BDF8] hover:text-[#082F49] text-white cursor-pointer transition-colors"
              title={`Langkah ke kanan (${stepCount} langkah = ${Math.max(1, Math.round(stepCount))} hitungan)`}
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kanan</span>
            </button>

            <span className="w-px h-4 bg-white/12 mx-0.5" />

            {/* Rotations (1x hadap = 1 hitungan) */}
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'FACE_LEFT', counts: 1 })}
              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-700 border border-white/10 text-neutral-100 cursor-pointer"
              title="Hadap kiri (-90° = 1 hitungan)"
            >
              <CornerUpLeft className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">H.Kiri</span>
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'FACE_RIGHT', counts: 1 })}
              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-700 border border-white/10 text-neutral-100 cursor-pointer"
              title="Hadap kanan (+90° = 1 hitungan)"
            >
              <CornerUpRight className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">H.Kanan</span>
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'FACE_SERONG_KIRI', counts: 1 })}
              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-700 border border-white/10 text-neutral-100 cursor-pointer"
              title="Hadap serong kiri (-45° = 1 hitungan)"
            >
              <ArrowUpLeft className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">S.Kiri</span>
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'FACE_SERONG_KANAN', counts: 1 })}
              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-700 border border-white/10 text-neutral-100 cursor-pointer"
              title="Hadap serong kanan (+45° = 1 hitungan)"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">S.Kanan</span>
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'BALIK_KANAN', counts: 1 })}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-neutral-900 hover:bg-neutral-700 border border-white/10 text-neutral-100 cursor-pointer"
              title="Balik kanan (+180° = 1 hitungan)"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Balik</span>
            </button>

            <span className="w-px h-4 bg-white/12 mx-0.5" />

            {/* Jalan di Tempat & Diam (gunakan jumlah langkah sebagai hitungan) */}
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'IN_PLACE_MARCH', counts: Math.max(1, Math.round(stepCount)) })}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer font-semibold ${
                firstSelectedPose?.isInPlaceMarch
                  ? 'bg-[#38BDF8] border-[#38BDF8] text-[#082F49]'
                  : 'bg-neutral-900 hover:bg-[#38BDF8]/20 border-[#38BDF8]/45 text-[#38BDF8]'
              }`}
              title={`Jalan di tempat (${Math.max(1, Math.round(stepCount))} hitungan, tidak mengubah koordinat)`}
            >
              <Footprints className="w-3.5 h-3.5" />
              JDT
            </button>
            <button
              type="button"
              onClick={() => applyStepCommand({ type: 'HOLD', counts: Math.max(1, Math.round(stepCount)) })}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer font-semibold ${
                firstSelectedPose?.actions?.some((a) => a.type === 'HOLD')
                  ? 'bg-amber-400 border-amber-400 text-amber-950'
                  : 'bg-neutral-900 hover:bg-amber-400/20 border-amber-400/45 text-amber-300'
              }`}
              title={`Diam menunggu (${Math.max(1, Math.round(stepCount))} hitungan, tahan posisi agar tidak tabrakan)`}
            >
              <PauseCircle className="w-3.5 h-3.5" />
              Diam
            </button>
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
          preserveAspectRatio="xMidYMid meet"
          className={`w-full h-full touch-none ${draggingId ? 'cursor-grabbing' : 'cursor-default'}`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onWheel={handleWheel}
          onDoubleClick={resetView}
        >
          <defs>
            <clipPath id="vafor-stage-clip">
              <rect x={-hw} y={-hh} width={field.width} height={field.height} rx={0.95} ry={0.95} />
            </clipPath>
            <marker
              id="vafor-arrow-rose"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0.6 L5.2,3 L0,5.4 Z" fill="rgba(255,46,99,0.55)" />
            </marker>
            <marker
              id="vafor-arrow-ghost"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0.6 L5.2,3 L0,5.4 Z" fill="rgba(255,255,255,0.45)" />
            </marker>
          </defs>

          {/* Outer dark background */}
          <rect x={viewX - 20} y={viewY - 20} width={viewW + 40} height={viewH + 40} fill="#1E1E1E" />

          {/* Layer 1: Stage Surface + Optional Custom Photo + Side Wing Shading */}
          <g clipPath="url(#vafor-stage-clip)">
            <rect x={-hw} y={-hh} width={field.width} height={field.height} fill="#262626" />
            {field.backgroundImage && (
              <image
                href={field.backgroundImage}
                x={-hw}
                y={-hh}
                width={field.width}
                height={field.height}
                preserveAspectRatio={field.backgroundFit === 'stretch' ? 'none' : field.backgroundFit === 'fill' ? 'xMidYMid slice' : 'xMidYMid meet'}
                opacity={0.42}
              />
            )}
            {/* Subtle left & right wing zones (ArrangeUs reference look) */}
            <rect x={-hw} y={-hh} width={wingWidth} height={field.height} fill="#FFFFFF" opacity={0.045} />
            <rect x={hw - wingWidth} y={-hh} width={wingWidth} height={field.height} fill="#FFFFFF" opacity={0.045} />

            {/* Layer 2: Fine Uniform Grid */}
            {field.showGrid && (
              <g stroke="rgba(255,255,255,0.085)" strokeWidth={0.032}>
                {gridCols.map((x) => (
                  <line
                    key={`gx-${x}`}
                    x1={x}
                    y1={-hh}
                    x2={x}
                    y2={hh}
                    stroke={Math.abs(x) < 0.01 ? 'rgba(255,255,255,0.16)' : undefined}
                  />
                ))}
                {gridRows.map((y) => (
                  <line
                    key={`gy-${y}`}
                    x1={-hw}
                    y1={-y}
                    x2={hw}
                    y2={-y}
                    stroke={Math.abs(y) < 0.01 ? 'rgba(255,255,255,0.16)' : undefined}
                  />
                ))}
              </g>
            )}

            {/* Dynamic snap axis guide lines while dragging */}
            {draggingId && snapAxis.x && (
              <line x1={0} y1={-hh} x2={0} y2={hh} stroke="#38BDF8" strokeWidth={0.06} strokeDasharray="0.28 0.2" opacity={0.85} />
            )}
            {draggingId && snapAxis.y && (
              <line x1={-hw} y1={0} x2={hw} y2={0} stroke="#38BDF8" strokeWidth={0.06} strokeDasharray="0.28 0.2" opacity={0.85} />
            )}
          </g>

          {/* Rounded #38BDF8 Stage Boundary Line */}
          <rect
            x={-hw}
            y={-hh}
            width={field.width}
            height={field.height}
            rx={0.95}
            ry={0.95}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={0.075}
          />

          {/* 4 Midpoint Edge Tick Marks (Exact ArrangeUs reference match) */}
          <g stroke="#38BDF8" strokeWidth={0.11} strokeLinecap="round">
            <line x1={0} y1={-hh} x2={0} y2={-hh + 0.34} />
            <line x1={0} y1={hh} x2={0} y2={hh - 0.34} />
            <line x1={-hw} y1={0} x2={-hw + 0.34} y2={0} />
            <line x1={hw} y1={0} x2={hw - 0.34} y2={0} />
          </g>

          {/* Center Cross Marker (×) */}
          <g stroke="#38BDF8" strokeWidth={0.115} strokeLinecap="round">
            <line x1={-0.28} y1={-0.28} x2={0.28} y2={0.28} />
            <line x1={-0.28} y1={0.28} x2={0.28} y2={-0.28} />
          </g>

          {/* Orientation Labels Outside Boundary */}
          <text
            x={0}
            y={-hh - 0.85}
            textAnchor="middle"
            fill="#A3A3A3"
            fontSize={0.58}
            fontWeight={600}
            letterSpacing="0.08em"
          >
            AUDIENCE
          </text>
          <text
            x={0}
            y={hh + 1.25}
            textAnchor="middle"
            fill="#A3A3A3"
            fontSize={0.58}
            fontWeight={600}
            letterSpacing="0.08em"
          >
            BACKSTAGE
          </text>

          {/* Layer 4: Stage Props (Non-personnel markers) */}
          {field.showProps &&
            field.props.map((p) => {
              const py = -p.y;
              if (p.type === 'judgeZone') {
                return (
                  <rect
                    key={p.id}
                    x={p.x - 1.4}
                    y={py - 0.45}
                    width={2.8}
                    height={0.9}
                    rx={0.15}
                    fill={p.color ?? '#38BDF8'}
                    fillOpacity={0.18}
                    stroke={p.color ?? '#38BDF8'}
                    strokeOpacity={0.55}
                    strokeWidth={0.05}
                    strokeDasharray="0.2 0.14"
                  />
                );
              }
              if (p.type === 'podium') {
                return (
                  <g key={p.id} transform={`translate(${p.x}, ${py})`}>
                    <rect x={-0.42} y={-0.28} width={0.84} height={0.56} rx={0.08} fill="#404040" stroke="#737373" strokeWidth={0.05} />
                    <text x={0} y={0.1} textAnchor="middle" fontSize={0.22} fill="#D4D4D4">M</text>
                  </g>
                );
              }
              if (p.type === 'flagpole') {
                return (
                  <g key={p.id} transform={`translate(${p.x}, ${py})`}>
                    <circle r={0.28} fill="#333333" stroke="#E5E5E5" strokeWidth={0.05} />
                    <circle r={0.09} fill="#38BDF8" />
                  </g>
                );
              }
              return (
                <g key={p.id} transform={`translate(${p.x}, ${py})`}>
                  <polygon points="0,-0.24 0.22,0.18 -0.22,0.18" fill={p.color ?? '#F97316'} opacity={0.85} />
                </g>
              );
            })}

          {/* Layer 3: Ghost Positions & Transition Arrows from Previous Formation */}
          {prevSet && (layers.ghostPrev || layers.pathways) && (
            <g className="pointer-events-none">
              {members.map((m) => {
                const a = prevSet.poses[m.id];
                const b = currSet.poses[m.id];
                if (!a || !b) return null;
                const dist = Math.hypot(b.x - a.x, b.y - a.y);
                const moved = dist > 0.12;
                return (
                  <g key={`ghost-${m.id}`}>
                    {moved && layers.pathways && (
                      <line
                        x1={a.x}
                        y1={-a.y}
                        x2={b.x}
                        y2={-b.y}
                        stroke="rgba(255,255,255,0.28)"
                        strokeWidth={0.055}
                        strokeDasharray="0.22 0.16"
                        markerEnd="url(#vafor-arrow-ghost)"
                      />
                    )}
                    {moved && layers.ghostPrev && (
                      <circle
                        cx={a.x}
                        cy={-a.y}
                        r={0.34 * markerStyle.size}
                        fill="rgba(255,255,255,0.08)"
                        stroke="rgba(255,255,255,0.26)"
                        strokeWidth={0.05}
                        strokeDasharray="0.14 0.12"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* Optional Ghost Next */}
          {nextSet && layers.ghostNext && (
            <g className="pointer-events-none">
              {members.map((m) => {
                const n = nextSet.poses[m.id];
                if (!n) return null;
                return (
                  <circle
                    key={`next-${m.id}`}
                    cx={n.x}
                    cy={-n.y}
                    r={0.32 * markerStyle.size}
                    fill="rgba(16,185,129,0.14)"
                    stroke="rgba(16,185,129,0.45)"
                    strokeWidth={0.05}
                  />
                );
              })}
            </g>
          )}

          {/* Layer 5: Flat Neutral Personnel Markers (Glowing circles matching ArrangeUs screenshot) */}
          {layers.personnel &&
            members.map((m, idx) => {
              const target = currSet.poses[m.id];
              const origin = prevSet?.poses[m.id] ?? target;
              if (!target || !origin) return null;
              const isAnimating = Boolean(
                prevSet && (isPlaying || (transitionProgress > 0 && transitionProgress < 1 && !draggingId))
              );
              const beatPose = isAnimating
                ? evaluateMemberPoseAtProgress(origin, target, transitionProgress, currSet.counts, field.gridStep)
                : null;
              const pose = beatPose ?? target;
              const px = pose.x;
              const py = -pose.y;
              const fill = resolveMarkerColor(m, markerStyle.colorScheme);
              const shape = m.shape ?? markerStyle.shape;
              const isSelected = selectedMemberIds.includes(m.id);
              const isHolding = holdingId === m.id;
              const isDragging = draggingId === m.id;
              const hasWarning = layers.collisions && warningMemberIds.has(m.id);
              const baseR = 0.44 * markerStyle.size;
              const displayText =
                markerStyle.labelMode === 'none'
                  ? ''
                  : markerStyle.labelMode === 'number'
                  ? String(idx + 1)
                  : (m.label || m.code).slice(0, 4);

              const hasJdtAction = Boolean(
                target.isInPlaceMarch || target.actions?.some((a) => a.type === 'IN_PLACE_MARCH')
              );
              const hasHoldAction = Boolean(target.actions?.some((a) => a.type === 'HOLD'));
              const isJdtActive = beatPose ? beatPose.activeAction === 'IN_PLACE_MARCH' : hasJdtAction;
              const isBeatHold = beatPose ? beatPose.isHolding : false;
              const beatWave =
                isPlaying && isJdtActive && !isBeatHold
                  ? Math.abs(Math.sin(transitionProgress * Math.max(1, currSet.counts) * Math.PI))
                  : 0;
              const jdtOffsetY = beatWave * 0.22;
              const markerPy = py - jdtOffsetY;
              const displayDeg = normalizeDeg(beatPose ? beatPose.facing : target.facing);
              const headingRad = (displayDeg * Math.PI) / 180;
              const tipDist = baseR * 1.66;
              const sideDist = baseR * 1.18;
              const spread = 0.34;
              const tx = px + Math.sin(headingRad) * tipDist;
              const ty = markerPy - Math.cos(headingRad) * tipDist;
              const lx = px + Math.sin(headingRad - spread) * sideDist;
              const ly = markerPy - Math.cos(headingRad - spread) * sideDist;
              const rx = px + Math.sin(headingRad + spread) * sideDist;
              const ry = markerPy - Math.cos(headingRad + spread) * sideDist;

              return (
                <g
                  key={m.id}
                  data-marker="true"
                  className={isDragging ? 'cursor-grabbing' : 'cursor-grab'}
                  onPointerDown={(e) => handleMarkerPointerDown(e, m)}
                >
                  {/* Generous invisible hit area for effortless touch press-and-hold */}
                  <circle cx={px} cy={markerPy} r={Math.max(0.75, baseR * 1.75)} fill="transparent" />

                  {/* Collision / Out-of-bounds Warning Ring */}
                  {hasWarning && (
                    <circle
                      cx={px}
                      cy={markerPy}
                      r={baseR * 1.56}
                      fill="none"
                      stroke="#EF4444"
                      strokeWidth={0.09}
                      opacity={0.9}
                    />
                  )}

                  {/* Selected Solid White Halo Ring (Exact ArrangeUs dot #6 style) */}
                  {isSelected ? (
                    renderMarkerShape(shape, px, markerPy, baseR * 1.32, {
                      fill: '#FFFFFF',
                      opacity: isDragging ? 0.98 : 0.96,
                    })
                  ) : (
                    /* Soft Translucent Rose/Color Outer Glow */
                    renderMarkerShape(shape, px, markerPy, baseR * (1.34 + beatWave * 0.24), {
                      fill: isBeatHold ? '#F59E0B' : fill,
                      opacity: isHolding ? 0.52 : isJdtActive && isPlaying ? 0.48 : isBeatHold && isPlaying ? 0.42 : 0.28,
                    })
                  )}

                  {/* Main Solid Marker Body */}
                  {renderMarkerShape(shape, px, markerPy, baseR, {
                    fill,
                    opacity: 1,
                  })}

                  {/* Crisp Heading-Relative Direction Arrow Indicator (AC-08) */}
                  {markerStyle.showFacingArrow && (
                    <polygon
                      points={`${tx.toFixed(3)},${ty.toFixed(3)} ${lx.toFixed(3)},${ly.toFixed(3)} ${rx.toFixed(3)},${ry.toFixed(3)}`}
                      fill={isSelected ? '#FFFFFF' : '#F8FAFC'}
                      stroke="#181818"
                      strokeWidth={0.055}
                      strokeLinejoin="round"
                      className="pointer-events-none"
                    />
                  )}

                  {/* Crisp White Centered Label */}
                  {displayText && (
                    <text
                      x={px}
                      y={markerPy + 0.145 * markerStyle.size}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={(displayText.length > 2 ? 0.34 : 0.42) * markerStyle.size}
                      fontWeight={700}
                      className="pointer-events-none select-none font-sans"
                    >
                      {displayText}
                    </text>
                  )}

                  {/* JDT (Jalan di Tempat) / Diam Badge */}
                  {(isBeatHold && isPlaying) || (!isPlaying && !hasJdtAction && hasHoldAction) ? (
                    <g className="pointer-events-none" transform={`translate(${px}, ${markerPy + baseR + 0.36})`}>
                      <rect x={-0.52} y={-0.19} width={1.04} height={0.34} rx={0.12} fill="#181818" stroke="#F59E0B" strokeWidth={0.045} />
                      <text x={0} y={0.06} textAnchor="middle" fill="#FCD34D" fontSize={0.2} fontWeight={800}>
                        DIAM
                      </text>
                    </g>
                  ) : (isJdtActive || (!isPlaying && hasJdtAction)) && (
                    <g className="pointer-events-none" transform={`translate(${px}, ${markerPy + baseR + 0.36})`}>
                      <rect x={-0.46} y={-0.19} width={0.92} height={0.34} rx={0.12} fill="#181818" stroke="#38BDF8" strokeWidth={0.045} />
                      <text x={0} y={0.06} textAnchor="middle" fill="#38BDF8" fontSize={0.21} fontWeight={800}>
                        JDT
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

          {/* Live SVG Coordinate Tooltip During Press-and-Hold Drag */}
          {draggingId && dragBadge && (
            <g className="pointer-events-none" transform={`translate(${dragBadge.x}, ${-dragBadge.y - 1.18})`}>
              <rect
                x={-1.85}
                y={-0.68}
                width={3.7}
                height={1.08}
                rx={0.2}
                fill={
                  dragBadge.warning === 'collision' || dragBadge.warning === 'boundary'
                    ? '#7F1D1D'
                    : dragBadge.warning === 'step'
                    ? '#78350F'
                    : '#141414'
                }
                stroke={
                  dragBadge.warning === 'collision' || dragBadge.warning === 'boundary'
                    ? '#EF4444'
                    : '#38BDF8'
                }
                strokeWidth={0.055}
              />
              <text
                x={0}
                y={-0.25}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize={0.32}
                fontWeight={700}
              >
                {dragBadge.label}
                {dragBadge.batchCount > 1 ? ` (+${dragBadge.batchCount - 1})` : ''}
                {dragBadge.warning === 'collision'
                  ? ' · ! TABRAKAN'
                  : dragBadge.warning === 'boundary'
                  ? ' · ! BATAS'
                  : ''}
              </text>
              <text
                x={0}
                y={0.18}
                textAnchor="middle"
                fill="#D4D4D4"
                fontSize={0.27}
                fontFamily="monospace"
              >
                {dragBadge.x.toFixed(1)}, {dragBadge.y.toFixed(1)}m · {dragBadge.distPrev.toFixed(1)}m
              </text>
            </g>
          )}
        </svg>

        {/* Compact Floating Selection Popover (Neutral: label, x/y, color, shape, group — NO roles/locks) */}
        {popoverMember && popoverPose && popoverPx && !draggingId && (
          <div
            className="absolute z-30 w-56 p-3 rounded-xl bg-[#181818]/97 border border-white/15 shadow-2xl text-xs text-neutral-100 space-y-2.5"
            style={{
              left: Math.min(
                (svgRef.current?.clientWidth ?? 600) - 236,
                Math.max(12, popoverPx.x + 22)
              ),
              top: Math.max(10, Math.min((svgRef.current?.clientHeight ?? 500) - 240, popoverPx.y - 40)),
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: popoverMember.color }}
                />
                <input
                  type="text"
                  value={popoverMember.label || popoverMember.code}
                  onChange={(e) =>
                    updateMember(popoverMember.id, {
                      label: e.target.value,
                      code: e.target.value,
                    })
                  }
                  className="w-16 px-1.5 py-0.5 bg-neutral-900 border border-white/15 rounded font-bold text-white text-xs"
                  title="Ubah label"
                />
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    deleteMember(popoverMember.id);
                    setPopoverMemberId(null);
                  }}
                  className="p-1 text-neutral-500 hover:text-red-400 cursor-pointer"
                  title="Hapus peserta"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPopoverMemberId(null)}
                  className="p-1 text-neutral-500 hover:text-white cursor-pointer"
                  title="Tutup"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Coordinates (X, Y) */}
            <div className="grid grid-cols-2 gap-1.5 font-mono-tabular">
              <label className="flex items-center gap-1 px-1.5 py-1 bg-neutral-900 border border-white/10 rounded">
                <span className="text-neutral-500 text-[10px]">X</span>
                <input
                  type="number"
                  step={0.1}
                  value={popoverPose.x}
                  onChange={(e) =>
                    updatePose(currSet.id, popoverMember.id, { x: Number(e.target.value) || 0 })
                  }
                  className="w-full bg-transparent text-right text-neutral-100 focus:outline-none text-[11px]"
                />
              </label>
              <label className="flex items-center gap-1 px-1.5 py-1 bg-neutral-900 border border-white/10 rounded">
                <span className="text-neutral-500 text-[10px]">Y</span>
                <input
                  type="number"
                  step={0.1}
                  value={popoverPose.y}
                  onChange={(e) =>
                    updatePose(currSet.id, popoverMember.id, { y: Number(e.target.value) || 0 })
                  }
                  className="w-full bg-transparent text-right text-neutral-100 focus:outline-none text-[11px]"
                />
              </label>
            </div>

            {/* Color Swatches */}
            <div className="flex items-center justify-between gap-1">
              {COLOR_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateMember(popoverMember.id, { color: c })}
                  className={`w-5 h-5 rounded-full cursor-pointer border-2 transition-transform ${
                    popoverMember.color.toLowerCase() === c.toLowerCase()
                      ? 'border-white scale-110'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            {/* Shape & Optional Group Tag */}
            <div className="flex items-center gap-1.5">
              <div className="flex items-center rounded bg-neutral-900 border border-white/10 p-0.5 shrink-0">
                {([
                  { id: 'circle', sym: '●' },
                  { id: 'square', sym: '■' },
                  { id: 'diamond', sym: '◆' },
                ] as { id: MarkerShape; sym: string }[]).map((sh) => {
                  const active = (popoverMember.shape ?? markerStyle.shape) === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => updateMember(popoverMember.id, { shape: sh.id })}
                      className={`w-6 h-5 rounded text-[11px] cursor-pointer ${
                        active ? 'bg-[#38BDF8] text-[#082F49]' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      {sh.sym}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={popoverMember.group ?? ''}
                placeholder="Tag grup"
                onChange={(e) =>
                  updateMember(popoverMember.id, { group: e.target.value || null })
                }
                className="flex-1 min-w-0 px-2 py-1 bg-neutral-900 border border-white/10 rounded text-[11px] text-neutral-100 placeholder:text-neutral-500"
              />
            </div>

            {/* Heading & Applied Actions Summary */}
            <div className="pt-1.5 border-t border-white/10 space-y-1">
              <div className="flex items-center justify-between text-[10px] text-neutral-400">
                <span>Hadap: <strong className="text-white font-mono-tabular">{normalizeDeg(popoverPose.facing)}°</strong></span>
                {popoverPose.actions && popoverPose.actions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearMemberActions(currSet.id, [popoverMember.id])}
                    className="text-red-400 hover:underline cursor-pointer"
                  >
                    Reset aksi
                  </button>
                )}
              </div>
              {popoverPose.actions && popoverPose.actions.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {popoverPose.actions.slice(-5).map((act, i) => (
                    <span
                      key={`${act.type}-${i}`}
                      className="px-1.5 py-0.5 rounded bg-white/8 text-[10px] font-mono-tabular text-neutral-200"
                    >
                      {formatStepAction(act)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Optional Fallback Prompt: Convert Manual Drag Delta to Nearest PBB Step Command */}
        {lastDragConvert && !draggingId && (
          <div className="absolute bottom-32 sm:bottom-36 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#181818]/96 border border-[#38BDF8]/50 shadow-xl text-[11px] text-neutral-100">
            <span>Catat geseran sebagai <strong>{lastDragConvert.preview}</strong>?</span>
            <button
              type="button"
              onClick={() => {
                convertDeltaToCommand(
                  lastDragConvert.setId,
                  lastDragConvert.memberId,
                  lastDragConvert.dx,
                  lastDragConvert.dy
                );
                setLastDragConvert(null);
              }}
              className="px-2.5 py-0.5 rounded-full bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#082F49] font-semibold cursor-pointer"
            >
              Konversi
            </button>
            <button
              type="button"
              onClick={() => setLastDragConvert(null)}
              className="p-0.5 text-neutral-400 hover:text-white cursor-pointer"
              title="Tutup"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quiet Zoom Controls (Right Edge clear of Glassy Left Sidebar) */}
        <div className="absolute right-4 bottom-28 sm:bottom-32 z-20 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.5, z * 1.2))}
            className="w-8 h-8 rounded-lg bg-[#181818]/90 border border-white/12 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
            title="Perbesar"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, z * 0.84))}
            className="w-8 h-8 rounded-lg bg-[#181818]/90 border border-white/12 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
            title="Perkecil"
          >
            <Minus className="w-4 h-4" />
          </button>
          {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={resetView}
              className="w-8 h-8 rounded-lg bg-[#181818]/90 border border-white/12 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer"
              title="Reset tampilan"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
