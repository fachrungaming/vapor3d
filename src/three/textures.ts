import * as THREE from 'three';
import { auditSetTransition, evaluateMemberPoseAtProgress } from '../lib/choreography';
import type { FieldConfig, FormationSet, LightingMode, Personnel, ProjectMeta } from '../lib/types';

export function createFieldCanvasTexture(
  field: FieldConfig,
  lighting: LightingMode,
  maxAniso: number
): THREE.CanvasTexture {
  const totalW = field.width + 6;
  const totalH = field.height + field.backstageDepth + field.judgeBuffer + 4;
  const pxPerMeter = 42;
  const cw = Math.min(2048, Math.round(totalW * pxPerMeter));
  const ch = Math.min(2048, Math.round(totalH * pxPerMeter));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  const isDay = lighting === 'siang';
  // Outer hall floor apron (warm sunlit concrete matching courtyard reference)
  ctx.fillStyle = isDay ? '#dfddd8' : '#1e293b';
  ctx.fillRect(0, 0, cw, ch);

  // Subtle sport-court micro texture
  ctx.fillStyle = isDay ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 1600; i++) {
    const rx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const ry = (Math.sin(i * 78.233) * 43758.5453) % 1;
    ctx.fillRect(Math.abs(rx) * cw, Math.abs(ry) * ch, 3, 3);
  }

  const toCanvas = (x: number, y: number) => {
    const cx = cw / 2 + (x / totalW) * cw;
    // +Y is front/judge (top of canvas / -Z in Three.js)
    const offsetY = (field.judgeBuffer - field.backstageDepth) * 0.5;
    const cy = ch / 2 - ((y - offsetY) / totalH) * ch;
    return { x: cx, y: cy };
  };

  const scaleX = cw / totalW;
  const scaleY = ch / totalH;

  // Backstage / Persiapan Zone (y < -field.height/2)
  const bsTL = toCanvas(-field.width / 2, -field.height / 2);
  ctx.fillStyle = isDay ? '#94a3b8' : '#334155';
  ctx.fillRect(bsTL.x, bsTL.y, field.width * scaleX, field.backstageDepth * scaleY);
  // Diagonal stripes for backstage
  ctx.save();
  ctx.beginPath();
  ctx.rect(bsTL.x, bsTL.y, field.width * scaleX, field.backstageDepth * scaleY);
  ctx.clip();
  ctx.strokeStyle = isDay ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 6;
  for (let d = -field.width * scaleX; d < field.width * scaleX * 2; d += 36) {
    ctx.beginPath();
    ctx.moveTo(bsTL.x + d, bsTL.y);
    ctx.lineTo(bsTL.x + d - 120, bsTL.y + field.backstageDepth * scaleY);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = isDay ? '#1e293b' : '#e2e8f0';
  ctx.font = '700 28px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'AREA BACKSTAGE / DAERAH PERSIAPAN',
    cw / 2,
    bsTL.y + (field.backstageDepth * scaleY) / 2 + 10
  );

  // Judge Zone (y > field.height/2)
  const jzTL = toCanvas(-field.width / 2, field.height / 2 + field.judgeBuffer);
  ctx.fillStyle = isDay ? 'rgba(220, 38, 38, 0.14)' : 'rgba(220, 38, 38, 0.22)';
  ctx.fillRect(jzTL.x, jzTL.y, field.width * scaleX, field.judgeBuffer * scaleY);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 10]);
  ctx.strokeRect(jzTL.x, jzTL.y, field.width * scaleX, field.judgeBuffer * scaleY);
  ctx.setLineDash([]);
  ctx.fillStyle = isDay ? '#991b1b' : '#fca5a5';
  ctx.font = '700 26px "Barlow Condensed", sans-serif';
  ctx.fillText('ZONA AMAN JURI & MIMBAR PEMBINA', cw / 2, jzTL.y + (field.judgeBuffer * scaleY) / 2 + 8);

  // Main Training Field Surface (crisp sunlit courtyard turf)
  const fTL = toCanvas(-field.width / 2, field.height / 2);
  ctx.fillStyle = isDay ? '#2e5e3e' : '#0f2922';
  ctx.fillRect(fTL.x, fTL.y, field.width * scaleX, field.height * scaleY);

  // Alternating mowing / court lanes for crisp spatial depth
  const laneCount = 8;
  const laneW = (field.width * scaleX) / laneCount;
  for (let i = 0; i < laneCount; i++) {
    if (i % 2 === 1) {
      ctx.fillStyle = isDay ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.025)';
      ctx.fillRect(fTL.x + i * laneW, fTL.y, laneW, field.height * scaleY);
    }
  }

  // Adaptive PBB Grid (1 kotak = 60 cm)
  if (field.showGrid) {
    const step = Math.max(0.3, field.gridStep);
    ctx.lineWidth = 1;
    for (let x = -Math.floor(field.width / 2 / step) * step; x <= field.width / 2 + 0.01; x += step) {
      const isMajor = Math.abs(Math.round(x / (step * 5)) * (step * 5) - x) < 0.02;
      ctx.strokeStyle = isMajor ? 'rgba(248, 250, 252, 0.30)' : 'rgba(248, 250, 252, 0.11)';
      const p1 = toCanvas(x, field.height / 2);
      const p2 = toCanvas(x, -field.height / 2);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    for (let y = -Math.floor(field.height / 2 / step) * step; y <= field.height / 2 + 0.01; y += step) {
      const isMajor = Math.abs(Math.round(y / (step * 5)) * (step * 5) - y) < 0.02;
      ctx.strokeStyle = isMajor ? 'rgba(248, 250, 252, 0.30)' : 'rgba(248, 250, 252, 0.11)';
      const p1 = toCanvas(-field.width / 2, y);
      const p2 = toCanvas(field.width / 2, y);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  // Center lines & center tactical ring
  if (field.showCenterLines) {
    const c = toCanvas(0, 0);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c.x, fTL.y);
    ctx.lineTo(c.x, fTL.y + field.height * scaleY);
    ctx.moveTo(fTL.x, c.y);
    ctx.lineTo(fTL.x + field.width * scaleX, c.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c.x, c.y, 1.5 * scaleX, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crisp White Arena Outer Boundary Line
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(fTL.x, fTL.y, field.width * scaleX, field.height * scaleY);

  // Subtle corner ticks & dimension markers
  ctx.fillStyle = 'rgba(248,250,252,0.85)';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`←  ${field.width} m  →`, cw / 2, fTL.y + field.height * scaleY + 26);

  ctx.save();
  ctx.translate(fTL.x - 18, fTL.y + (field.height * scaleY) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`${field.height} m · GRID ${(field.gridStep * 100).toFixed(0)}cm`, 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export function createWallConcreteTexture(isDay: boolean, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isDay ? '#e4e1db' : '#1e293b';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural concrete micro-grain
  for (let i = 0; i < 2200; i++) {
    const rx = Math.abs((Math.sin(i * 19.31) * 43758.5453) % 1) * 512;
    const ry = Math.abs((Math.sin(i * 73.17) * 24634.6345) % 1) * 512;
    const shade = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(82,82,91,0.045)';
    ctx.fillStyle = isDay ? shade : 'rgba(255,255,255,0.02)';
    ctx.fillRect(rx, ry, 4, 4);
  }

  // Architectural modular precast wall panel seams
  ctx.strokeStyle = isDay ? 'rgba(113,113,122,0.28)' : 'rgba(15,23,42,0.55)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  // Precast form-tie pin dots
  ctx.fillStyle = isDay ? 'rgba(82,82,91,0.32)' : 'rgba(148,163,184,0.16)';
  for (let x = 18; x < 512; x += 128) {
    for (let y = 18; y < 512; y += 128) {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.arc(x + 92, y, 2.5, 0, Math.PI * 2);
      ctx.arc(x, y + 92, 2.5, 0, Math.PI * 2);
      ctx.arc(x + 92, y + 92, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createOakWoodTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8aa82';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 32;
  for (let row = 0; row < 512 / plankH; row++) {
    const y = row * plankH;
    const toneShift = ((row * 37) % 19) - 9;
    const r = Math.min(255, Math.max(0, 201 + toneShift));
    const g = Math.min(255, Math.max(0, 171 + toneShift));
    const b = Math.min(255, Math.max(0, 130 + Math.round(toneShift * 0.7)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, 512, plankH - 1);

    // Subtle horizontal wood grain streaks
    ctx.fillStyle = 'rgba(120, 82, 42, 0.08)';
    for (let s = 0; s < 8; s++) {
      const sy = y + 3 + ((s * 7 + row * 3) % (plankH - 5));
      ctx.fillRect(0, sy, 512, 1.5);
    }

    // Staggered plank end joint
    const jointX = ((row * 163) % 448) + 32;
    ctx.fillStyle = 'rgba(92, 62, 34, 0.25)';
    ctx.fillRect(jointX, y, 2, plankH);

    // Horizontal plank seam
    ctx.fillStyle = 'rgba(92, 62, 34, 0.24)';
    ctx.fillRect(0, y + plankH - 1, 512, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createStandingSeamRoofTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#474f59';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle brushed metal panel variation
  const seamStep = 32;
  for (let x = 0; x < 512; x += seamStep) {
    const shade = ((x / seamStep) % 3) * 4;
    ctx.fillStyle = `rgb(${68 + shade}, ${76 + shade}, ${86 + shade})`;
    ctx.fillRect(x, 0, seamStep - 4, 512);

    // Raised standing seam highlight + shadow
    ctx.fillStyle = '#6b7480';
    ctx.fillRect(x + seamStep - 4, 0, 2, 512);
    ctx.fillStyle = '#252b33';
    ctx.fillRect(x + seamStep - 2, 0, 2, 512);
  }

  // Subtle cross overlap lap line
  ctx.fillStyle = 'rgba(20, 24, 30, 0.35)';
  ctx.fillRect(0, 255, 512, 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(0, 257, 512, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createTimberSoffitTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b48758';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 16) {
    const d = ((y / 16) % 3) * 6;
    ctx.fillStyle = `rgb(${176 + d}, ${131 + d}, ${84 + Math.round(d * 0.7)})`;
    ctx.fillRect(0, y, 256, 14);
    ctx.fillStyle = 'rgba(72, 44, 20, 0.35)';
    ctx.fillRect(0, y + 14, 256, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 170;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 85);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 85, 256, 85);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLabelSpriteTexture(text: string, bgColor = 'rgba(15,23,42,0.88)', textColor = '#f8fafc'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(12, 8, 232, 48, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 10), 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Draws the live 3-Window Workspace Vafor3d onto the Videotron curved CanvasTexture (RC-02).
 */
export function drawVideotronWorkspace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  meta: ProjectMeta,
  field: FieldConfig,
  members: Personnel[],
  sets: FormationSet[],
  activeSetIndex: number,
  progress: number,
  mode: 'split' | 'canvas' | 'cameras' | 'audit'
): void {
  const currSet = sets[activeSetIndex];
  const prevSet = activeSetIndex > 0 ? sets[activeSetIndex - 1] : null;
  if (!currSet) return;

  const audit = auditSetTransition(prevSet, currSet, members, field, meta.minSpacingThreshold, meta.maxStepThreshold);

  // Dark obsidian studio background
  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, w, h);

  // Top Header Strip
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, w, 58);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 58, w, 3);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`VAFOR3D WORKSPACE · ${meta.title.toUpperCase()}`, 26, 37);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    `${currSet.name} · ${meta.bpm} BPM · ${members.length} PERS`,
    w - 26,
    37
  );

  const pad = 20;
  const topY = 78;
  const bodyH = h - topY - 22;

  const drawPanelFrame = (x: number, y: number, pw: number, ph: number, title: string, accent: string) => {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, pw, ph, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.fillRect(x, y, pw, 4);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 18px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 16, y + 29);
  };

  const drawMiniCanvas = (x: number, y: number, pw: number, ph: number) => {
    drawPanelFrame(x, y, pw, ph, '1 · KANVAS 2D FORMASI & TIMELINE', '#0ea5e9');
    const fx = x + 18;
    const fy = y + 48;
    const fw = pw - 36;
    const fh = ph - 102;
    ctx.fillStyle = '#112a22';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.fillRect(fx, fy, fw, fh);
    ctx.strokeRect(fx, fy, fw, fh);

    // Center line
    ctx.strokeStyle = 'rgba(56,189,248,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx + fw / 2, fy);
    ctx.lineTo(fx + fw / 2, fy + fh);
    ctx.moveTo(fx, fy + fh / 2);
    ctx.lineTo(fx + fw, fy + fh / 2);
    ctx.stroke();

    const mapPt = (px: number, py: number) => ({
      mx: fx + ((px + field.width / 2) / field.width) * fw,
      my: fy + ((field.height / 2 - py) / field.height) * fh,
    });

    // Ghost prev paths
    if (prevSet) {
      ctx.strokeStyle = 'rgba(56,189,248,0.35)';
      ctx.lineWidth = 1.5;
      members.forEach((m) => {
        const a = prevSet.poses[m.id];
        const b = currSet.poses[m.id];
        if (!a || !b) return;
        const pa = mapPt(a.x, a.y);
        const pb = mapPt(b.x, b.y);
        ctx.beginPath();
        ctx.moveTo(pa.mx, pa.my);
        ctx.lineTo(pb.mx, pb.my);
        ctx.stroke();
      });
    }

    // Current interpolated positions
    members.forEach((m) => {
      const a = prevSet?.poses[m.id] ?? currSet.poses[m.id];
      const b = currSet.poses[m.id] ?? a;
      if (!a || !b) return;
      const pt = prevSet
        ? evaluateMemberPoseAtProgress(a, b, progress, currSet.counts, field.gridStep)
        : b;
      const mp = mapPt(pt.x, pt.y);
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(mp.mx, mp.my, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });

    // Mini timeline bar at bottom
    const barY = y + ph - 40;
    const segW = (pw - 36 - (sets.length - 1) * 4) / sets.length;
    sets.forEach((st, i) => {
      ctx.fillStyle = i === activeSetIndex ? '#0ea5e9' : '#1e293b';
      ctx.fillRect(x + 18 + i * (segW + 4), barY, segW, 24);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`S${i + 1}`, x + 18 + i * (segW + 4) + segW / 2, barY + 16);
    });
  };

  const drawMiniCameras = (x: number, y: number, pw: number, ph: number) => {
    drawPanelFrame(x, y, pw, ph, '2 · MULTI-POV KAMERA LAPANGAN (LIVE)', '#10b981');
    const cams = ['MEZANIN', 'DEPAN', 'DRONE ATAS', 'SAYAP KIRI', 'SAYAP KANAN', 'BACKSTAGE'];
    const cols = 2;
    const rows = 3;
    const cw = (pw - 42) / cols;
    const ch = (ph - 76) / rows;
    cams.forEach((label, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const cx = x + 16 + c * (cw + 10);
      const cy = y + 48 + r * (ch + 8);
      ctx.fillStyle = '#111827';
      ctx.strokeStyle = idx === 0 ? '#10b981' : 'rgba(148,163,184,0.35)';
      ctx.lineWidth = idx === 0 ? 2 : 1;
      ctx.fillRect(cx, cy, cw, ch);
      ctx.strokeRect(cx, cy, cw, ch);

      // Stylized live horizon lines
      ctx.fillStyle = 'rgba(16,185,129,0.16)';
      ctx.fillRect(cx + 2, cy + ch * 0.55, cw - 4, ch * 0.43);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(label, cx + 8, cy + 16);
      ctx.fillStyle = '#10b981';
      ctx.textAlign = 'right';
      ctx.fillText('LIVE', cx + cw - 8, cy + 16);
    });
  };

  const drawMiniAudit = (x: number, y: number, pw: number, ph: number) => {
    drawPanelFrame(x, y, pw, ph, '3 · ANALITIK SPACING & BATAS ARENA', '#f59e0b');
    const stats = [
      { label: 'JARAK MIN', val: `${audit.minSpacing.toFixed(2)} m`, color: audit.collisions.length ? '#ef4444' : '#10b981' },
      { label: 'LANGKAH MAKS', val: `${audit.maxStepSize.toFixed(2)} m`, color: audit.stepIssues.length ? '#f59e0b' : '#10b981' },
      { label: 'TABRAKAN', val: `${audit.collisions.length}`, color: audit.collisions.length ? '#ef4444' : '#10b981' },
      { label: 'PELANGGARAN', val: `${audit.boundaryIssues.length}`, color: audit.boundaryIssues.length ? '#ef4444' : '#10b981' },
    ];
    let sy = y + 58;
    stats.forEach((st) => {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 16, sy, pw - 32, 44);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(st.label, x + 26, sy + 27);
      ctx.fillStyle = st.color;
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(st.val, x + pw - 26, sy + 28);
      sy += 54;
    });

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Aba-aba: "${currSet.command.slice(0, 32)}"`, x + 18, sy + 26);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`Jenis: ${currSet.stepType} · ${currSet.counts} Hitungan`, x + 18, sy + 52);
  };

  if (mode === 'canvas') {
    drawMiniCanvas(pad, topY, w - pad * 2, bodyH);
  } else if (mode === 'cameras') {
    drawMiniCameras(pad, topY, w - pad * 2, bodyH);
  } else if (mode === 'audit') {
    drawMiniAudit(pad, topY, w - pad * 2, bodyH);
  } else {
    const col1W = Math.round((w - pad * 4) * 0.44);
    const col2W = Math.round((w - pad * 4) * 0.30);
    const col3W = w - pad * 4 - col1W - col2W;
    drawMiniCanvas(pad, topY, col1W, bodyH);
    drawMiniCameras(pad * 2 + col1W, topY, col2W, bodyH);
    drawMiniAudit(pad * 3 + col1W + col2W, topY, col3W, bodyH);
  }
}

export function createLaptopScreenTexture(title: string, lines: string[], accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, 512, 320);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px "Barlow Condensed", sans-serif';
  ctx.fillText(title, 24, 52);

  ctx.font = '500 20px "JetBrains Mono", monospace';
  let y = 104;
  lines.forEach((line) => {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(line, 24, y);
    y += 38;
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural ASUS TUF Gaming A15 top keyboard deck texture
 * matching front reference: brushed graphite deck, numpad keyboard with
 * signature translucent-white WASD keys, dual-button touchpad,
 * left Devil Fruit sticker + small white badge, and right TUF A15 / dts / Ryzen stickers.
 */
export function createTufKeyboardDeckTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 680;
  const ctx = c.getContext('2d')!;

  // Matte brushed graphite aluminum base
  const bg = ctx.createLinearGradient(0, 0, 0, c.height);
  bg.addColorStop(0, '#17191d');
  bg.addColorStop(0.55, '#1d2026');
  bg.addColorStop(1, '#16181c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);

  // Fine horizontal brushed grain
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let y = 0; y < c.height; y += 3) {
    ctx.fillRect(0, y, c.width, 1);
  }

  // Upper speaker / ventilation strip + status LED dots
  ctx.fillStyle = '#0f1115';
  ctx.fillRect(105, 58, 814, 34);
  ctx.fillStyle = '#2a2f38';
  for (let x = 114; x < 910; x += 10) {
    for (let y = 63; y < 88; y += 7) {
      ctx.fillRect(x, y, 6, 3);
    }
  }
  // Tiny status LED dots on hinge lip center-left
  ctx.fillStyle = '#e2e8f0';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(410 + i * 16, 26, 6, 4);
  }
  // Hexagonal power button on top-right
  ctx.save();
  ctx.translate(932, 68);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const px = Math.cos(a) * 14;
    const py = Math.sin(a) * 12;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#262930';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Keyboard well recess
  ctx.fillStyle = '#0b0d10';
  ctx.fillRect(62, 108, 900, 286);

  // Full gaming keyboard layout with numpad on right
  const keyX0 = 74;
  const keyY0 = 120;
  const rowH = 40;
  const rowGap = 6;
  const keyGap = 5;

  const drawKey = (
    x: number,
    y: number,
    w: number,
    h: number,
    label = '',
    isClear = false
  ) => {
    if (isClear) {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 2, y + 2, w - 4, h - 6);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      if (label) {
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + w / 2, y + h / 2);
      }
    } else {
      ctx.fillStyle = '#14171c';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(226,232,240,0.42)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      if (label) {
        ctx.fillStyle = 'rgba(241,245,249,0.78)';
        ctx.font = '600 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + w / 2, y + h / 2);
      }
    }
  };

  // Row 0: Function keys
  for (let i = 0; i < 16; i++) {
    drawKey(keyX0 + i * 42.5, keyY0, 38, 26, i === 0 ? 'ESC' : '');
  }
  // Row 1: Numbers
  const r1Y = keyY0 + 34;
  for (let i = 0; i < 14; i++) {
    drawKey(keyX0 + i * 44, r1Y, i === 13 ? 72 : 39, rowH, i > 0 && i <= 10 ? String(i % 10) : '');
  }
  // Row 2: Q W E R T Y ...
  const r2Labels = ['TAB', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'];
  const r2Y = r1Y + rowH + rowGap;
  let cx = keyX0;
  r2Labels.forEach((lbl, idx) => {
    const kw = idx === 0 ? 58 : idx === 13 ? 52 : 39;
    drawKey(cx, r2Y, kw, rowH, lbl, lbl === 'W');
    cx += kw + keyGap;
  });
  // Row 3: A S D F G ...
  const r3Labels = ['CAPS', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'ENTER'];
  const r3Y = r2Y + rowH + rowGap;
  cx = keyX0;
  r3Labels.forEach((lbl, idx) => {
    const kw = idx === 0 ? 68 : idx === 12 ? 84 : 39;
    drawKey(cx, r3Y, kw, rowH, lbl, lbl === 'A' || lbl === 'S' || lbl === 'D');
    cx += kw + keyGap;
  });
  // Row 4: Shift Z X C ...
  const r4Labels = ['SHIFT', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', 'SHIFT'];
  const r4Y = r3Y + rowH + rowGap;
  cx = keyX0;
  r4Labels.forEach((lbl, idx) => {
    const kw = idx === 0 ? 84 : idx === 11 ? 92 : 39;
    drawKey(cx, r4Y, kw, rowH, lbl);
    cx += kw + keyGap;
  });
  // Row 5: Bottom row + Space
  const r5Y = r4Y + rowH + rowGap;
  drawKey(keyX0, r5Y, 52, rowH, 'CTRL');
  drawKey(keyX0 + 57, r5Y, 44, rowH, 'FN');
  drawKey(keyX0 + 106, r5Y, 44, rowH, 'WIN');
  drawKey(keyX0 + 155, r5Y, 48, rowH, 'ALT');
  drawKey(keyX0 + 208, r5Y, 214, rowH, '');
  drawKey(keyX0 + 427, r5Y, 44, rowH, 'ALT');
  drawKey(keyX0 + 476, r5Y, 44, rowH, 'CTRL');
  // Arrow keys
  drawKey(keyX0 + 528, r5Y + 14, 34, 26, '◀');
  drawKey(keyX0 + 566, r5Y - 12, 34, 24, '▲');
  drawKey(keyX0 + 566, r5Y + 14, 34, 26, '▼');
  drawKey(keyX0 + 604, r5Y + 14, 34, 26, '▶');

  // Numpad on right side
  const npX = 768;
  for (let r = 0; r < 5; r++) {
    for (let col = 0; col < 4; col++) {
      const ky = keyY0 + 34 + r * (rowH + rowGap);
      drawKey(npX + col * 46, ky, 40, rowH, r === 0 ? '' : r === 4 && col === 0 ? '0' : '');
    }
  }

  // Glossy dark Touchpad + Two Dedicated Click Buttons
  const tpX = 332;
  const tpY = 420;
  const tpW = 294;
  const tpH = 166;
  ctx.fillStyle = '#0e1014';
  ctx.fillRect(tpX, tpY, tpW, tpH);
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(tpX, tpY, tpW, tpH);
  // Subtle diagonal sheen on touchpad
  const tpSheen = ctx.createLinearGradient(tpX, tpY, tpX + tpW, tpY + tpH);
  tpSheen.addColorStop(0, 'rgba(255,255,255,0.06)');
  tpSheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  tpSheen.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = tpSheen;
  ctx.fillRect(tpX, tpY, tpW, tpH);

  // Two physical click buttons below touchpad
  const btnY = tpY + tpH + 5;
  const btnW = (tpW - 4) / 2;
  ctx.fillStyle = '#191c22';
  ctx.fillRect(tpX, btnY, btnW, 34);
  ctx.fillRect(tpX + btnW + 4, btnY, btnW, 34);
  ctx.strokeStyle = 'rgba(148,163,184,0.25)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tpX, btnY, btnW, 34);
  ctx.strokeRect(tpX + btnW + 4, btnY, btnW, 34);

  // ── LEFT PALM REST: Purple Swirled Devil Fruit Die-Cut Sticker ──
  ctx.save();
  ctx.translate(182, 535);
  // White die-cut sticker border
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.ellipse(0, 6, 72, 62, -0.08, 0, Math.PI * 2);
  ctx.fill();
  // Curly stem protruding from top
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -40);
  ctx.quadraticCurveTo(6, -72, 46, -64);
  ctx.stroke();
  ctx.strokeStyle = '#b49a78';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.quadraticCurveTo(6, -72, 46, -64);
  ctx.stroke();

  // Purple fruit body
  const fruitGrad = ctx.createRadialGradient(-16, -12, 8, 0, 6, 62);
  fruitGrad.addColorStop(0, '#c084fc');
  fruitGrad.addColorStop(0.55, '#7e22ce');
  fruitGrad.addColorStop(1, '#3b0764');
  ctx.fillStyle = fruitGrad;
  ctx.beginPath();
  ctx.ellipse(0, 8, 58, 49, -0.05, 0, Math.PI * 2);
  ctx.fill();

  // Swirl spirals across the fruit
  ctx.strokeStyle = '#2e1065';
  ctx.lineWidth = 3.2;
  const swirls = [
    [-26, -8, 12],
    [4, -14, 13],
    [28, -4, 11],
    [-18, 22, 13],
    [16, 24, 12],
    [0, 6, 10],
  ];
  swirls.forEach(([sx, sy, sr]) => {
    ctx.beginPath();
    for (let t = 0; t < Math.PI * 3.1; t += 0.35) {
      const r = (t / (Math.PI * 3.1)) * sr;
      const px = sx + Math.cos(t) * r;
      const py = sy + Math.sin(t) * r;
      if (t === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  });
  ctx.restore();

  // Tiny white square badge next to left side of touchpad
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(272, 574, 46, 48);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(276, 578, 38, 6);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(278, 590, 34, 4);
  ctx.fillRect(278, 598, 28, 3);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(278, 608, 16, 6);

  // ── RIGHT PALM REST: ASUS TUF GAMING A15 | dts Spec Sticker ──
  const stX = 646;
  const stY = 442;
  const stW = 248;
  const stH = 152;
  ctx.fillStyle = '#111317';
  ctx.fillRect(stX, stY, stW, stH);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(stX, stY, stW, stH);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('ASUS TUF GAMING A15', stX + 10, stY + 10);
  ctx.fillStyle = '#f97316';
  ctx.font = '900 17px sans-serif';
  ctx.fillText('dts', stX + 178, stY + 7);
  ctx.fillStyle = '#84cc16';
  ctx.fillRect(stX + 216, stY + 9, 20, 14);
  // Spec icon circles inside sticker
  const badgeColors = ['#38bdf8', '#f59e0b', '#e2e8f0', '#a855f7', '#22c55e', '#f97316'];
  for (let i = 0; i < 6; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const bx = stX + 42 + col * 82;
    const by = stY + 62 + row * 50;
    ctx.fillStyle = badgeColors[i];
    ctx.beginPath();
    ctx.arc(bx, by, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(bx, by, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(226,232,240,0.6)';
    ctx.fillRect(bx - 22, by + 17, 44, 4);
  }

  // AMD Ryzen corner badge
  ctx.fillStyle = '#0b0d10';
  ctx.fillRect(910, 560, 74, 52);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(910, 560, 74, 52);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AMD', 947, 572);
  ctx.fillText('RYZEN', 947, 586);
  ctx.fillStyle = '#f97316';
  ctx.fillRect(920, 600, 54, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural ASUS TUF Gaming A15 back lid texture
 * matching back reference: brushed graphite metal, diagonal V-crease ribs,
 * micro-dot corner flanks, glossy TUF shield emblem, and white-bordered "You Noob" sticker.
 */
export function createTufLidBackTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 660;
  const ctx = c.getContext('2d')!;

  // Brushed graphite-black base
  const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
  grad.addColorStop(0, '#22252b');
  grad.addColorStop(0.5, '#16181d');
  grad.addColorStop(1, '#101216');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle diagonal brushed metal lines
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.024)';
  ctx.lineWidth = 1;
  for (let i = -c.height; i < c.width + c.height; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + c.height * 0.65, c.height);
    ctx.stroke();
  }
  ctx.restore();

  // Micro-dot textured lower triangle flanks
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let x = 0; x < 310; x += 9) {
    for (let y = 320; y < c.height; y += 9) {
      if (y > 320 + x * 0.9) {
        ctx.fillRect(x, y, 2.5, 2.5);
        ctx.fillRect(c.width - x, y, 2.5, 2.5);
      }
    }
  }

  // Sculpted V / trapezoid diagonal crease lines
  const drawCrease = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x1 + 2, y1 + 2);
    ctx.lineTo(x2 + 2, y2 + 2);
    ctx.stroke();
  };
  drawCrease(0, 140, 355, 448);
  drawCrease(c.width, 140, c.width - 355, 448);
  drawCrease(355, 448, c.width - 355, 448);
  drawCrease(355, 448, 220, c.height);
  drawCrease(c.width - 355, 448, c.width - 220, c.height);

  // Center raised glossy TUF Gaming shield wing emblem
  ctx.save();
  ctx.translate(c.width / 2, 340);
  const logoGrad = ctx.createLinearGradient(-70, -50, 70, 50);
  logoGrad.addColorStop(0, '#475569');
  logoGrad.addColorStop(0.5, '#0b0d12');
  logoGrad.addColorStop(1, '#334155');
  ctx.fillStyle = logoGrad;
  ctx.strokeStyle = 'rgba(226,232,240,0.22)';
  ctx.lineWidth = 2;

  // Left wing
  ctx.beginPath();
  ctx.moveTo(-66, -44);
  ctx.lineTo(-24, -44);
  ctx.lineTo(-24, 34);
  ctx.lineTo(-66, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center bar
  ctx.beginPath();
  ctx.moveTo(-16, -26);
  ctx.lineTo(16, -26);
  ctx.lineTo(16, 48);
  ctx.lineTo(-16, 48);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right wing
  ctx.beginPath();
  ctx.moveTo(24, -44);
  ctx.lineTo(66, -44);
  ctx.lineTo(66, 4);
  ctx.lineTo(24, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Iconic "You [Noob]" die-cut sticker centered above the TUF logo
  ctx.save();
  ctx.translate(c.width / 2, 198);
  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  // Outer white die-cut sticker border
  ctx.fillStyle = '#ffffff';
  roundRect(-142, -52, 284, 104, 24);
  ctx.fill();

  // Left text "You"
  ctx.fillStyle = '#09090b';
  ctx.font = '900 62px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('You', -80, 4);

  // Right red pill "Noob"
  ctx.fillStyle = '#ef233c';
  roundRect(-22, -38, 150, 76, 18);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 62px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText('Noob', 53, 4);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Slim bottom display chin texture with ASUS wordmark & 144Hz Adaptive SYNC sticker.
 */
export function createTufBezelChinTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, c.width, c.height);

  // Left orange-bordered 144Hz / Adaptive SYNC badge
  ctx.fillStyle = '#0b0d10';
  ctx.fillRect(10, 6, 98, 34);
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 6, 98, 34);
  ctx.fillStyle = '#f97316';
  ctx.font = '800 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('144Hz', 16, 23);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 9px sans-serif';
  ctx.fillText('Adaptive', 60, 17);
  ctx.fillText('SYNC', 60, 29);

  // Centered dark-silver ASUS embossed logo
  ctx.fillStyle = '#64748b';
  ctx.font = '800 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ASUS', c.width / 2, c.height / 2 + 1);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Twin honeycomb hexagonal rear exhaust cooling vents matching TUF Gaming A15 hinge edge.
 */
export function createTufRearVentTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#121418';
  ctx.fillRect(0, 0, c.width, c.height);

  const drawHex = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#040507';
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  for (let row = 0; row < 2; row++) {
    for (let x = 22; x < 178; x += 26) {
      drawHex(x + (row % 2) * 13, 20 + row * 24, 11);
    }
    for (let x = 334; x < 490; x += 26) {
      drawHex(x + (row % 2) * 13, 20 + row * 24, 11);
    }
  }

  // Center fine vertical grille ticks
  ctx.fillStyle = '#262b34';
  for (let x = 200; x < 312; x += 8) {
    ctx.fillRect(x, 22, 3, 20);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-contrast transparent royal-blue architectural rooftop lettering (@fachrunhdyt).
 */
export function createRoofBrandTexture(text = '@fachrunhdyt'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  // Dynamic font size so the handle fills the roof band sharply without clipping
  let fontSize = 136;
  const maxW = c.width - 64;
  do {
    ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", "Barlow Condensed", system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxW) break;
    fontSize -= 4;
  } while (fontSize > 48);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = c.width / 2;
  const cy = c.height / 2 + 4;

  // Grounded architectural drop shadow onto the charcoal standing-seam metal
  ctx.save();
  ctx.shadowColor = 'rgba(7, 12, 28, 0.72)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#0f3ee8';
  ctx.fillText(text, cx, cy);
  ctx.restore();

  // Thin bright edge backing to separate crisp strokes from dark roof seams
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
  ctx.strokeText(text, cx, cy);

  // Primary vivid royal-blue fill matching the user's reference marking
  const grad = ctx.createLinearGradient(0, cy - fontSize * 0.45, 0, cy + fontSize * 0.45);
  grad.addColorStop(0, '#2563ff');
  grad.addColorStop(0.55, '#0f4aff');
  grad.addColorStop(1, '#0832c4');
  ctx.fillStyle = grad;
  ctx.fillText(text, cx, cy);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
