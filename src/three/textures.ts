import * as THREE from 'three';
import { auditSetTransition, evaluatePathPoint } from '../lib/choreography';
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
      const pt = prevSet ? evaluatePathPoint(a, b, progress) : b;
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
