import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  FolderOpen,
  Loader2,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  buildProjectFromPdfImport,
  parseFormationPdf,
  type ImportedFormationPdfResult,
  type MarkerColorMode,
} from '../lib/pdfFormationImporter';
import { useFormationStore } from '../store/useVaforStore';

interface NewFormationModalProps {
  open: boolean;
  onClose: () => void;
}

const PARTICIPANT_PRESETS = [
  { count: 16, label: '16 Peserta', desc: 'Formasi Standar (1–16)' },
  { count: 21, label: '21 Peserta', desc: 'Formasi Menengah (1–21)' },
  { count: 31, label: '31 Peserta', desc: 'Formasi Besar (1–31)' },
];

const FIELD_PRESETS = [
  { w: 22, h: 15, label: '22 × 15 m (Resmi)' },
  { w: 25, h: 18, label: '25 × 18 m (Besar)' },
  { w: 30, h: 20, label: '30 × 20 m (Lap. Upacara)' },
];

export const NewFormationModal: React.FC<NewFormationModalProps> = ({ open, onClose }) => {
  const createNewFormationProject = useFormationStore((s) => s.createNewFormationProject);
  const createImportedFormationProject = useFormationStore((s) => s.createImportedFormationProject);
  const savedProjects = useFormationStore((s) => s.savedProjects);
  const currentMeta = useFormationStore((s) => s.meta);
  const switchProject = useFormationStore((s) => s.switchProject);
  const deleteProject = useFormationStore((s) => s.deleteProject);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [count, setCount] = useState(16);
  const [fieldPresetIdx, setFieldPresetIdx] = useState(0);
  const [bpm, setBpm] = useState(108);
  const [tab, setTab] = useState<'baru' | 'pustaka'>('baru');

  // PDF reference import state
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState<{ page: number; total: number } | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importedFileName, setImportedFileName] = useState<string | null>(null);
  const [importedPdf, setImportedPdf] = useState<ImportedFormationPdfResult | null>(null);
  const [importMode, setImportMode] = useState<'all' | 'first'>('all');
  const [countsPerSet, setCountsPerSet] = useState(8);
  const [colorMode, setColorMode] = useState<MarkerColorMode>('sky');

  if (!open) return null;

  const clearImportedPdf = () => {
    setImportedPdf(null);
    setImportedFileName(null);
    setParseError(null);
    setParseProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setParseError('Format file belum didukung. Pilih file formasi berformat PDF (.pdf).');
      return;
    }

    const fp = FIELD_PRESETS[fieldPresetIdx] ?? FIELD_PRESETS[0];
    setParseError(null);
    setIsParsing(true);
    setImportedFileName(file.name);
    setParseProgress({ page: 1, total: 1 });

    try {
      const result = await parseFormationPdf(file, {
        targetFieldWidth: fp.w,
        targetFieldHeight: fp.h,
        onProgress: (page, total) => setParseProgress({ page, total }),
      });
      setImportedPdf(result);
      setCount(result.detectedMemberCount);
      if (!title.trim()) {
        setTitle(result.suggestedTitle);
      }
      setColorMode('pdf');
      setImportMode('all');
    } catch (err) {
      setImportedPdf(null);
      setImportedFileName(null);
      setParseError(
        err instanceof Error
          ? err.message
          : 'Gagal membaca file PDF. Pastikan file tidak rusak atau terenkripsi.'
      );
    } finally {
      setIsParsing(false);
      setParseProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fp = FIELD_PRESETS[fieldPresetIdx] ?? FIELD_PRESETS[0];

    if (importedPdf) {
      const { members, sets } = buildProjectFromPdfImport(importedPdf, {
        colorMode,
        countsPerSet,
        importMode,
        fieldWidth: fp.w,
        fieldHeight: fp.h,
      });
      createImportedFormationProject({
        title: title.trim() || importedPdf.suggestedTitle || `Formasi ${members.length} Peserta`,
        fieldW: fp.w,
        fieldH: fp.h,
        bpm,
        members,
        sets,
        sourceTag: '#AcuanPDF',
      });
      clearImportedPdf();
      setTitle('');
      onClose();
      return;
    }

    const safeCount = Math.max(2, Math.min(60, Number(count) || 16));
    createNewFormationProject(title.trim() || `Formasi ${safeCount} Peserta`, safeCount, fp.w, fp.h, bpm);
    setTitle('');
    onClose();
  };

  const importedStepCount = importedPdf
    ? importMode === 'first'
      ? 1
      : importedPdf.pageCount
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[92vh] flex flex-col bg-slate-950 border border-slate-700 rounded-lg shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display text-2xl font-bold">Formasi &amp; Pustaka Proyek</h2>
            <p className="text-xs text-slate-400">
              Buat formasi baru manual atau impor PDF formasi sebagai acuan awal.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex border-b border-slate-800 px-5 gap-6 text-xs font-medium shrink-0">
          <button
            type="button"
            onClick={() => setTab('baru')}
            className={`py-2.5 border-b-2 cursor-pointer transition-colors ${
              tab === 'baru' ? 'border-sky-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Tambah Formasi Baru
          </button>
          <button
            type="button"
            onClick={() => setTab('pustaka')}
            className={`py-2.5 border-b-2 cursor-pointer transition-colors ${
              tab === 'pustaka' ? 'border-sky-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Pustaka Tersimpan ({savedProjects.length})
          </button>
        </div>

        {tab === 'baru' ? (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs overflow-y-auto">
            {/* PDF Reference File Importer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-slate-300 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <FileUp className="w-3.5 h-3.5 text-sky-400" />
                  Impor File Acuan (PDF Formasi)
                </span>
                {importedPdf && (
                  <button
                    type="button"
                    onClick={clearImportedPdf}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Hapus File
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
              />

              {!importedPdf ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !isParsing && fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !isParsing) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    handleFileSelected(e.dataTransfer.files?.[0]);
                  }}
                  className={`rounded-lg border border-dashed px-4 py-3.5 flex items-center gap-3 cursor-pointer transition-colors ${
                    isDraggingFile
                      ? 'border-sky-400 bg-sky-500/15 text-white'
                      : 'border-slate-700 bg-slate-900/70 hover:border-sky-500/70 hover:bg-slate-900 text-slate-300'
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
                    {isParsing ? (
                      <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />
                    ) : (
                      <FileUp className="w-4 h-4 text-sky-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    {isParsing ? (
                      <>
                        <div className="font-semibold text-white text-xs truncate">
                          Membaca {importedFileName ?? 'file PDF'}...
                        </div>
                        <div className="text-[11px] text-sky-300 mt-0.5 font-mono-tabular">
                          Mendeteksi posisi peserta halaman {parseProgress?.page ?? 1} / {parseProgress?.total ?? '?'}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-semibold text-white text-xs">
                          Klik atau seret file PDF Formasi ke sini
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                          Mendukung PDF ekspor formasi multi-halaman (seperti ArrangeUs: titik peserta, nomor, &amp; grid AUDIENCE–BACKSTAGE).
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-sky-500/45 bg-sky-950/25 p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="font-semibold text-white text-xs truncate">
                          {importedFileName}
                        </div>
                        <div className="text-[11px] text-sky-300 font-mono-tabular mt-0.5">
                          {importedPdf.sourceSummary}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 cursor-pointer shrink-0"
                    >
                      Ganti File
                    </button>
                  </div>

                  {/* Thumbnail preview strip */}
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {importedPdf.pages.map((pg) => (
                      <div
                        key={pg.pageNumber}
                        className="shrink-0 w-24 rounded border border-slate-700/80 bg-slate-950 overflow-hidden"
                      >
                        <img
                          src={pg.thumbnailDataUrl}
                          alt={pg.name}
                          className="w-full h-14 object-cover block"
                        />
                        <div className="px-1.5 py-1 text-[9px] text-slate-300 truncate flex items-center justify-between gap-1">
                          <span className="truncate">{pg.name}</span>
                          <span className="text-sky-400 font-mono-tabular shrink-0">{pg.dotCount}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Import options */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <label className="flex flex-col gap-1 text-[10px] text-slate-300">
                      Cakupan Impor
                      <select
                        value={importMode}
                        onChange={(e) => setImportMode(e.target.value as 'all' | 'first')}
                        className="px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-[11px] text-white cursor-pointer"
                      >
                        <option value="all">Semua Step ({importedPdf.pageCount})</option>
                        <option value="first">Hanya Step 1</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[10px] text-slate-300">
                      Hitungan / Step
                      <input
                        type="number"
                        min={1}
                        max={64}
                        value={countsPerSet}
                        onChange={(e) =>
                          setCountsPerSet(Math.max(1, Math.min(64, Number(e.target.value) || 8)))
                        }
                        className="px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-[11px] font-mono-tabular text-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[10px] text-slate-300">
                      Warna Marker
                      <select
                        value={colorMode}
                        onChange={(e) => setColorMode(e.target.value as MarkerColorMode)}
                        className="px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-[11px] text-white cursor-pointer"
                      >
                        <option value="pdf">Sesuai PDF ({importedPdf.detectedColor})</option>
                        <option value="sky">Biru Muda (#38BDF8)</option>
                        <option value="palette">Palet Berwarna</option>
                      </select>
                    </label>
                  </div>

                  {importedPdf.warnings.length > 0 && (
                    <div className="text-[10px] text-amber-300 bg-amber-950/40 border border-amber-500/35 rounded px-2.5 py-1.5">
                      {importedPdf.warnings[0]}
                      {importedPdf.warnings.length > 1
                        ? ` (+${importedPdf.warnings.length - 1} catatan lain)`
                        : ''}
                    </div>
                  )}
                </div>
              )}

              {parseError && (
                <div className="flex items-start gap-2 rounded-md border border-red-500/45 bg-red-950/40 px-3 py-2 text-[11px] text-red-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{parseError}</span>
                </div>
              )}
            </div>

            <label className="flex flex-col gap-1.5 text-slate-300 font-medium">
              Nama Formasi
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Variasi Pengibaran HUT RI 2026"
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-md text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-slate-300 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  Jumlah Peserta
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={2}
                    max={60}
                    disabled={Boolean(importedPdf)}
                    value={count}
                    onChange={(e) => setCount(Math.max(2, Math.min(60, Number(e.target.value) || 2)))}
                    className="w-16 px-2 py-1 bg-slate-900 border border-slate-700 rounded text-right font-mono-tabular text-sm text-white disabled:opacity-60"
                  />
                  <span className="text-slate-400">
                    {importedPdf ? 'otomatis dari PDF' : 'orang (2–60)'}
                  </span>
                </div>
              </div>
              {!importedPdf && (
                <div className="grid grid-cols-3 gap-2">
                  {PARTICIPANT_PRESETS.map((p) => (
                    <button
                      key={p.count}
                      type="button"
                      onClick={() => setCount(p.count)}
                      className={`p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
                        count === p.count
                          ? 'bg-sky-600/20 border-sky-500 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-semibold text-xs">{p.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{p.desc}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex flex-col gap-1.5 text-slate-300 font-medium">
                Ukuran Lapangan Resmi
                <select
                  value={fieldPresetIdx}
                  onChange={(e) => setFieldPresetIdx(Number(e.target.value))}
                  className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-md text-slate-100 cursor-pointer"
                >
                  {FIELD_PRESETS.map((fp, i) => (
                    <option key={fp.label} value={i}>
                      {fp.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-slate-300 font-medium">
                Tempo Awal (BPM)
                <select
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-md text-slate-100 font-mono-tabular cursor-pointer"
                >
                  <option value={96}>96 BPM · Langkah Biasa</option>
                  <option value={108}>108 BPM · Langkah Tegap</option>
                  <option value={120}>120 BPM · Cepat / Variasi</option>
                </select>
              </label>
            </div>

            {!importedPdf ? (
              <p className="text-[11px] text-slate-400 bg-slate-900/70 border border-slate-800 rounded-md px-3 py-2">
                Formasi baru dimulai tanpa formasi otomatis (hanya 1 step awal di area persiapan) agar Anda bebas menyusun setiap posisi dan step secara manual.
              </p>
            ) : (
              <p className="text-[11px] text-sky-200/90 bg-sky-950/35 border border-sky-500/30 rounded-md px-3 py-2">
                Semua posisi titik peserta, nomor, dan urutan step dari file PDF akan langsung dimuat ke kanvas 2D serta simulasi 3D sebagai acuan yang bebas Anda edit.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isParsing}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-md font-semibold text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {importedPdf
                  ? `Buat Formasi (${importedStepCount} Step · ${importedPdf.detectedMemberCount} Peserta)`
                  : `Buat Formasi (${count} Peserta)`}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-2 max-h-80 overflow-y-auto text-xs">
            {savedProjects.map((proj) => {
              const isCurr = proj.meta.id === currentMeta.id;
              return (
                <div
                  key={proj.meta.id}
                  className={`flex items-center justify-between gap-3 p-3 rounded-md border ${
                    isCurr ? 'bg-slate-800 border-sky-500/70' : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      switchProject(proj.meta.id);
                      onClose();
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 font-semibold text-white truncate">
                      <FolderOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      {proj.meta.title}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                      {proj.members.length} peserta · {proj.sets.length} set · {proj.field.width}×{proj.field.height} m · {proj.meta.bpm} BPM
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProject(proj.meta.id)}
                    className="p-1.5 text-slate-500 hover:text-red-400 cursor-pointer"
                    title="Hapus proyek"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
