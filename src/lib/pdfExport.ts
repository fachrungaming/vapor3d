import { jsPDF } from 'jspdf';
import { auditSetTransition, buildMemberDotBook } from './choreography';
import type { FieldConfig, FormationSet, Personnel, ProjectMeta } from './types';

function drawMiniCompass(doc: jsPDF, cx: number, cy: number, r: number, deg: number): void {
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.25);
  doc.circle(cx, cy, r);
  const rad = ((deg - 90) * Math.PI) / 180;
  const ex = cx + Math.cos(rad) * (r * 0.85);
  const ey = cy + Math.sin(rad) * (r * 0.85);
  doc.setDrawColor(220, 38, 38);
  doc.setLineWidth(0.5);
  doc.line(cx, cy, ex, ey);
  doc.setFillColor(220, 38, 38);
  doc.circle(ex, ey, 0.55, 'F');
}

function renderDotBookCard(
  doc: jsPDF,
  originX: number,
  originY: number,
  cardW: number,
  cardH: number,
  member: Personnel,
  meta: ProjectMeta,
  sets: FormationSet[],
  field: FieldConfig
): void {
  const entries = buildMemberDotBook(member.id, sets, field, meta.maxStepThreshold);

  // Outer card frame + cut border
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.rect(originX, originY, cardW, cardH);

  // Header strip
  doc.setFillColor(15, 23, 42);
  doc.rect(originX, originY, cardW, 18, 'F');
  doc.setFillColor(220, 38, 38);
  doc.rect(originX, originY + 18, cardW, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`DOT BOOK · ${member.code}`, originX + 5, originY + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${member.name}${member.group ? ` · ${member.group}` : ''}`, originX + 5, originY + 13.5);

  doc.setFontSize(7.5);
  doc.text(`${meta.title}`, originX + cardW - 5, originY + 7.5, { align: 'right' });
  doc.text(`${meta.bpm} BPM · ${field.width}×${field.height} m`, originX + cardW - 5, originY + 13.5, { align: 'right' });

  // Table header
  let y = originY + 26;
  doc.setFillColor(241, 245, 249);
  doc.rect(originX + 4, y - 4, cardW - 8, 7, 'F');
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text('SET', originX + 6, y + 0.5);
  doc.text('HIT', originX + 20, y + 0.5);
  doc.text('X / Y (m)', originX + 31, y + 0.5);
  doc.text('LANGKAH', originX + 53, y + 0.5);
  doc.text('HADAP', originX + 74, y + 0.5);
  doc.text('ABA-ABA / CATATAN', originX + 91, y + 0.5);

  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);

  entries.forEach((e, idx) => {
    if (y > originY + cardH - 12) return;
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(originX + 4, y - 4, cardW - 8, 9.5, 'F');
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(`#${e.setIndex}`, originX + 6, y + 1);
    doc.setFont('helvetica', 'normal');
    doc.text(`${e.counts}`, originX + 21, y + 1);
    doc.text(`${e.x.toFixed(1)}, ${e.y.toFixed(1)}`, originX + 31, y + 1);
    doc.text(
      e.isInPlaceMarch ? 'JDT' : e.setIndex === 1 ? 'Awal' : `${e.stepSize.toFixed(2)}m`,
      originX + 53,
      y + 1
    );

    drawMiniCompass(doc, originX + 78, y - 0.5, 3, e.facing);
    doc.setFontSize(5.8);
    doc.text(`${e.facing}°`, originX + 82.5, y + 1);
    doc.setFontSize(6.5);

    const actionPart = e.actionsSummary ? `[${e.actionsSummary}] ` : e.isInPlaceMarch ? '[JDT] ' : '';
    const shortCmd = `${actionPart}${e.command}${e.isBackstage ? ' [BACKSTAGE]' : ''}`;
    doc.text(doc.splitTextToSize(shortCmd, cardW - 96).slice(0, 1), originX + 91, y + 0.2);
    if (e.warning) {
      doc.setTextColor(185, 28, 28);
      doc.setFontSize(5.7);
      doc.text(e.warning.slice(0, 42), originX + 91, y + 3.8);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(6.5);
    }

    y += 10;
  });

  // Footer
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(6.5);
  doc.text(`Vafor3d · ${meta.teamName} · Dicetak offline siap potong`, originX + 5, originY + cardH - 4);
}

/**
 * Exports Individual Dot Book PDF (F-2.6): A5 pocket or 2-per-A4 printable sheets.
 */
export function exportDotBookPDF(
  membersToExport: Personnel[],
  meta: ProjectMeta,
  sets: FormationSet[],
  field: FieldConfig,
  layout: 'a5' | 'a4-2up' = 'a4-2up'
): void {
  if (layout === 'a5') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
    membersToExport.forEach((member, idx) => {
      if (idx > 0) doc.addPage();
      renderDotBookCard(doc, 6, 6, 136, 198, member, meta, sets, field);
    });
    doc.save(`Vafor3d_DotBook_A5_${meta.title.replace(/\s+/g, '_')}.pdf`);
    return;
  }

  // 2 cards per A4 sheet
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  membersToExport.forEach((member, idx) => {
    if (idx > 0 && idx % 2 === 0) doc.addPage();
    const slot = idx % 2;
    const cardW = 190;
    const cardH = 132;
    const ox = 10;
    const oy = slot === 0 ? 10 : 153;
    renderDotBookCard(doc, ox, oy, cardW, cardH, member, meta, sets, field);
    if (slot === 0) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineDashPattern([2, 2], 0);
      doc.line(6, 147.5, 204, 147.5);
      doc.setLineDashPattern([], 0);
    }
  });
  doc.save(`Vafor3d_DotBook_A4_${meta.title.replace(/\s+/g, '_')}.pdf`);
}

/**
 * Exports all formation sheets as printable A4 landscape PDF with boundary & collision summary (F-5.1).
 */
export function exportFormationSheetsPDF(
  meta: ProjectMeta,
  members: Personnel[],
  sets: FormationSet[],
  field: FieldConfig
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;

  sets.forEach((set, idx) => {
    if (idx > 0) doc.addPage();
    const prev = idx > 0 ? sets[idx - 1] : null;
    const audit = auditSetTransition(prev, set, members, field, meta.minSpacingThreshold, meta.maxStepThreshold);

    // Header bar
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 20, 'F');
    doc.setFillColor(220, 38, 38);
    doc.rect(0, 20, pageW, 1.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(`${meta.title} — ${set.name}`, 12, 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Aba-aba: "${set.command}" · ${set.stepType} · ${set.counts} hitungan · ${meta.bpm} BPM`, 12, 16);
    doc.text(`Halaman ${idx + 1}/${sets.length}`, pageW - 12, 13, { align: 'right' });

    // Field plot area
    const plotX = 14;
    const plotY = 30;
    const plotW = 200;
    const totalH = field.height + field.backstageDepth + field.judgeBuffer;
    const scale = Math.min(plotW / field.width, 155 / totalH);
    const drawW = field.width * scale;
    const drawH = field.height * scale;
    const bx = plotX + (plotW - drawW) / 2;
    const by = plotY + field.judgeBuffer * scale + 6;

    // Judge buffer
    doc.setFillColor(254, 242, 242);
    doc.rect(bx, by - field.judgeBuffer * scale, drawW, field.judgeBuffer * scale, 'F');
    doc.setTextColor(185, 28, 28);
    doc.setFontSize(7);
    doc.text('ZONA JURI / DEPAN', bx + drawW / 2, by - field.judgeBuffer * scale + 4, { align: 'center' });

    // Main field
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.rect(bx, by, drawW, drawH, 'FD');

    // Backstage
    doc.setFillColor(241, 245, 249);
    doc.rect(bx, by + drawH, drawW, field.backstageDepth * scale, 'FD');
    doc.setTextColor(71, 85, 105);
    doc.text('AREA BACKSTAGE / PERSIAPAN', bx + drawW / 2, by + drawH + 5, { align: 'center' });

    // Grid lines
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    for (let x = -field.width / 2; x <= field.width / 2; x += field.gridStep * 2) {
      const px = bx + (x + field.width / 2) * scale;
      doc.line(px, by, px, by + drawH);
    }
    for (let y = -field.height / 2; y <= field.height / 2; y += field.gridStep * 2) {
      const py = by + (field.height / 2 - y) * scale;
      doc.line(bx, py, bx + drawW, py);
    }

    // Center crosshair
    doc.setDrawColor(14, 165, 233);
    doc.setLineWidth(0.25);
    doc.line(bx + drawW / 2, by, bx + drawW / 2, by + drawH);
    doc.line(bx, by + drawH / 2, bx + drawW, by + drawH / 2);

    // Paths from prev
    if (prev) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);
      members.forEach((m) => {
        const pf = prev.poses[m.id];
        const pt = set.poses[m.id];
        if (!pf || !pt) return;
        const fx = bx + (pf.x + field.width / 2) * scale;
        const fy = by + (field.height / 2 - pf.y) * scale;
        const tx = bx + (pt.x + field.width / 2) * scale;
        const ty = by + (field.height / 2 - pt.y) * scale;
        doc.line(fx, fy, tx, ty);
      });
    }

    // Personnel dots
    members.forEach((m) => {
      const p = set.poses[m.id];
      if (!p) return;
      const px = bx + (p.x + field.width / 2) * scale;
      const py = by + (field.height / 2 - p.y) * scale;
      const hex = m.color.replace('#', '');
      const r = parseInt(hex.substring(0, 2), 16) || 14;
      const g = parseInt(hex.substring(2, 4), 16) || 165;
      const b = parseInt(hex.substring(4, 6), 16) || 233;
      doc.setFillColor(r, g, b);
      doc.circle(px, py, 2.7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(4.5);
      doc.setFont('helvetica', 'bold');
      doc.text((m.label || m.code).slice(0, 3), px, py + 1.2, { align: 'center' });
    });

    // Audit Summary Sidebar
    const sx = 224;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(sx, 32, 62, 160, 'FD');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Audit Formasi', sx + 5, 41);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Personel: ${members.length} orang`, sx + 5, 50);
    doc.text(`Jarak Min: ${audit.minSpacing.toFixed(2)} m`, sx + 5, 56);
    doc.text(`Langkah Maks: ${audit.maxStepSize.toFixed(2)} m/hit`, sx + 5, 62);
    doc.text(`Tabrakan (<${meta.minSpacingThreshold}m): ${audit.collisions.length}`, sx + 5, 70);
    doc.text(`Langkah Lebar: ${audit.stepIssues.length}`, sx + 5, 76);
    doc.text(`Batas Arena: ${audit.boundaryIssues.length}`, sx + 5, 82);

    doc.setFont('helvetica', 'bold');
    doc.text('Catatan Pelatih:', sx + 5, 96);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    let cy = 103;
    set.comments.slice(0, 5).forEach((c) => {
      const lines = doc.splitTextToSize(`${c.author}: ${c.text}`, 52);
      doc.text(lines, sx + 5, cy);
      cy += lines.length * 4 + 3;
    });

    doc.setTextColor(100, 116, 139);
    doc.setFontSize(7);
    doc.text(`Vafor3d · ${meta.teamName} · Offline-First Export`, 12, pageH - 8);
  });

  doc.save(`Vafor3d_LembarFormasi_${meta.title.replace(/\s+/g, '_')}.pdf`);
}
