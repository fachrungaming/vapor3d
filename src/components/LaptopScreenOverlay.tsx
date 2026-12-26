import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Monitor, Pause, Play, X } from 'lucide-react';
import type { LaptopPopoutPayload } from '../three/VaforSceneManager';

interface LaptopScreenOverlayProps {
  popout: LaptopPopoutPayload | null;
  getSourceCanvas: () => HTMLCanvasElement | null;
  forceRefreshSource: () => void;
  videotronMode: 'split' | 'canvas' | 'cameras' | 'audit';
  onChangeMode: (mode: 'split' | 'canvas' | 'cameras' | 'audit') => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onCloseComplete: () => void;
  closeRequestId: number;
}

const MODE_OPTIONS: Array<{ id: 'split' | 'canvas' | 'cameras' | 'audit'; label: string }> = [
  { id: 'split', label: 'Split' },
  { id: 'canvas', label: 'Kanvas' },
  { id: 'cameras', label: 'Kamera' },
  { id: 'audit', label: 'Audit' },
];

export const LaptopScreenOverlay: React.FC<LaptopScreenOverlayProps> = ({
  popout,
  getSourceCanvas,
  forceRefreshSource,
  videotronMode,
  onChangeMode,
  isPlaying,
  onTogglePlay,
  onCloseComplete,
  closeRequestId,
}) => {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const raf2Ref = useRef<number>(0);
  const [phase, setPhase] = useState<'collapsed' | 'expanded' | 'closing'>('collapsed');
  const [originTransform, setOriginTransform] = useState<string>('translate3d(0px, 0px, 0px) scale(0.2)');
  const closeTimerRef = useRef<number | null>(null);
  const lastCloseReqRef = useRef(closeRequestId);

  const computeOriginTransform = useCallback((origin: LaptopPopoutPayload['originRect']) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetW = Math.min(vw * 0.86, 1024);
    const targetH = Math.min(targetW * 0.56 + 78, vh * 0.82);

    const originCx = origin.x + origin.width / 2;
    const originCy = origin.y + origin.height / 2;
    const targetCx = vw / 2;
    const targetCy = vh / 2;

    const dx = originCx - targetCx;
    const dy = originCy - targetCy;
    const sx = Math.max(0.06, Math.min(0.85, origin.width / Math.max(1, targetW)));
    const sy = Math.max(0.06, Math.min(0.85, origin.height / Math.max(1, targetH)));
    const scale = Math.min(sx, sy);

    return `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) perspective(1200px) rotateX(14deg) scale(${scale.toFixed(3)})`;
  }, []);

  // Open pop-out animation from the exact 3D laptop screen rect
  useLayoutEffect(() => {
    if (!popout) return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    const startT = computeOriginTransform(popout.originRect);
    setOriginTransform(startT);
    setPhase('collapsed');

    const raf1 = requestAnimationFrame(() => {
      raf2Ref.current = requestAnimationFrame(() => {
        setPhase('expanded');
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2Ref.current) {
        cancelAnimationFrame(raf2Ref.current);
        raf2Ref.current = 0;
      }
    };
  }, [popout, computeOriginTransform]);

  const handleClose = useCallback(() => {
    if (phase === 'closing' || !popout) return;
    setOriginTransform(computeOriginTransform(popout.originRect));
    setPhase('closing');
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onCloseComplete();
    }, 340);
  }, [phase, popout, computeOriginTransform, onCloseComplete]);

  // Trigger animated close when parent presses Escape
  useEffect(() => {
    if (closeRequestId !== lastCloseReqRef.current) {
      lastCloseReqRef.current = closeRequestId;
      if (popout) {
        handleClose();
      }
    }
  }, [closeRequestId, popout, handleClose]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Mirror the live Videotron canvas continuously while the laptop overlay is open
  useEffect(() => {
    if (!popout) return;
    let raf = 0;
    const draw = () => {
      const dst = displayCanvasRef.current;
      const src = getSourceCanvas();
      if (dst && src) {
        const ctx = dst.getContext('2d');
        if (ctx) {
          if (isPlaying) {
            forceRefreshSource();
          }
          ctx.clearRect(0, 0, dst.width, dst.height);
          ctx.drawImage(src, 0, 0, dst.width, dst.height);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    forceRefreshSource();
    draw();
    return () => cancelAnimationFrame(raf);
  }, [popout, getSourceCanvas, forceRefreshSource, isPlaying]);

  if (!popout) return null;

  const isExpanded = phase === 'expanded';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Tampilan ${popout.laptopLabel}`}
    >
      {/* Dimmed backdrop */}
      <div
        onClick={handleClose}
        className="absolute inset-0 bg-slate-950/72 transition-opacity duration-300 ease-out cursor-pointer"
        style={{ opacity: isExpanded ? 1 : 0 }}
      />

      {/* Pop-out Laptop Display Frame */}
      <div
        ref={frameRef}
        className="relative z-10 w-full max-w-[1024px] will-change-transform select-none"
        style={{
          transform: isExpanded
            ? 'translate3d(0px, 0px, 0px) perspective(1200px) rotateX(0deg) scale(1)'
            : originTransform,
          opacity: phase === 'collapsed' ? 0.35 : phase === 'closing' ? 0 : 1,
          transition:
            phase === 'collapsed'
              ? 'none'
              : phase === 'closing'
              ? 'transform 320ms cubic-bezier(0.4, 0, 0.2, 1), opacity 260ms ease-in'
              : 'transform 460ms cubic-bezier(0.16, 1, 0.3, 1), opacity 260ms ease-out',
        }}
      >
        {/* Soft luminous blue-purple aura around expanded screen */}
        <div
          className="pointer-events-none absolute -inset-3 rounded-3xl transition-opacity duration-500"
          style={{
            opacity: isExpanded ? 1 : 0,
            background:
              'radial-gradient(60% 55% at 20% 10%, rgba(56,189,248,0.28), transparent 70%), radial-gradient(60% 55% at 85% 95%, rgba(139,92,246,0.28), transparent 70%)',
          }}
        />

        {/* Metallic ASUS TUF-inspired Display Lid */}
        <div className="relative rounded-2xl bg-gradient-to-b from-[#1e2430] via-[#131720] to-[#0b0e14] p-2.5 sm:p-3 border border-sky-200/25 shadow-[0_32px_90px_rgba(0,0,0,0.75),0_0_42px_rgba(56,189,248,0.2)]">
          {/* Webcam notch bar */}
          <div className="flex items-center justify-between gap-3 px-2 pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-sky-500/20 border border-sky-400/35 text-sky-300 shrink-0">
                <Monitor className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white leading-tight truncate">
                  {popout.laptopLabel} · <span className="text-sky-300 font-medium">{popout.deskLabel}</span>
                </div>
                <div className="text-[10px] text-slate-400 leading-tight">
                  Sinkron langsung dengan Videotron · Mode {videotronMode.toUpperCase()}
                </div>
              </div>
            </div>

            {/* Subtle webcam eye dot centered on wide screens */}
            <div className="hidden md:flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-slate-900/90 border border-white/10">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.9)]" />
              <span className="text-[9px] font-medium tracking-wider uppercase text-slate-400">
                LIVE DISPLAY
              </span>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-white/10 text-[11px] font-medium cursor-pointer transition-colors shrink-0"
              title="Tutup layar laptop (Esc)"
            >
              <X className="w-3.5 h-3.5" />
              Tutup
            </button>
          </div>

          {/* Live 16:8 Videotron Screen Mirror */}
          <div className="relative w-full aspect-[2/1] rounded-xl overflow-hidden bg-slate-950 border border-sky-400/25 shadow-inner">
            <canvas
              ref={displayCanvasRef}
              width={1024}
              height={512}
              className="w-full h-full block object-contain"
            />
          </div>

          {/* Bottom Bezel Chin: ASUS TUF brand & Live Controls */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold tracking-[0.26em] text-slate-300/90">
                ASUS
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-sky-400/30 text-[9px] font-semibold tracking-wider text-sky-300">
                TUF · 144Hz
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onTogglePlay}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/10 text-[11px] font-medium cursor-pointer transition-colors"
              >
                {isPlaying ? <Pause className="w-3 h-3 text-sky-300" /> : <Play className="w-3 h-3 text-sky-300" />}
                {isPlaying ? 'Jeda' : 'Putar'}
              </button>

              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900/90 border border-white/10">
                {MODE_OPTIONS.map((m) => {
                  const active = videotronMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeMode(m.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#38BDF8] text-[#082F49] shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
