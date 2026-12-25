import React, { useMemo, useState } from 'react';
import { Check, Copy, Link2, MessageSquare, Send, Smartphone } from 'lucide-react';
import { encodeShareLink } from '../lib/shareLink';
import { useFieldStore, useFormationStore } from '../store/useVaforStore';

export const ShareViewerPanel: React.FC = () => {
  const meta = useFormationStore((s) => s.meta);
  const members = useFormationStore((s) => s.members);
  const sets = useFormationStore((s) => s.sets);
  const activeSetIndex = useFormationStore((s) => s.activeSetIndex);
  const addCommentToActiveSet = useFormationStore((s) => s.addCommentToActiveSet);
  const highlightMemberId = useFormationStore((s) => s.highlightMemberId);
  const setHighlightMemberId = useFormationStore((s) => s.setHighlightMemberId);
  const field = useFieldStore((s) => s.field);

  const [copied, setCopied] = useState(false);
  const [commentAuthor, setCommentAuthor] = useState('Coach Hendri');
  const [commentRole, setCommentRole] = useState<'Owner' | 'Editor' | 'Viewer'>('Owner');
  const [commentText, setCommentText] = useState('');

  const shareUrl = useMemo(
    () =>
      encodeShareLink({
        title: meta.title,
        teamName: meta.teamName,
        bpm: meta.bpm,
        field: {
          width: field.width,
          height: field.height,
          gridStep: field.gridStep,
          backstageDepth: field.backstageDepth,
          judgeBuffer: field.judgeBuffer,
        },
        members,
        sets,
        createdAt: new Date().toISOString(),
      }),
    [meta, field, members, sets]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handlePostComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    addCommentToActiveSet(commentAuthor, commentRole, commentText);
    setCommentText('');
  };

  const currSet = sets[activeSetIndex];

  return (
    <div className="fixed inset-0 top-14 z-20 bg-slate-950 overflow-y-auto p-6 text-slate-100">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left: Browser Link Viewer (F-5.2) */}
        <section className="space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h1 className="font-display text-3xl font-bold flex items-center gap-2">
              <Link2 className="w-6 h-6 text-sky-400" />
              Browser Link Viewer
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Bagikan tautan read-only agar peserta dapat memutar formasi &amp; melihat Dot Book di HP tanpa instal aplikasi atau login.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-300">Tautan Formasi Read-Only</div>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 min-w-0 px-3 py-2 bg-slate-950 border border-slate-700 rounded text-xs font-mono-tabular text-slate-300"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-500 rounded text-xs font-semibold text-white cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Disalin' : 'Salin'}
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Data formasi dikemas aman di dalam tautan URL agar bekerja 100% langsung di Chrome/Safari mobile.
            </p>
          </div>

          {/* Highlight Nama Saya preview selector */}
          <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              Simulasi &ldquo;Highlight Nama Saya&rdquo;
            </div>
            <p className="text-xs text-slate-400">
              Saat peserta membuka tautan ini, mereka dapat menyorot posisi mereka sendiri di lapangan 3D &amp; Dot Book.
            </p>
            <select
              value={highlightMemberId ?? ''}
              onChange={(e) => setHighlightMemberId(e.target.value || null)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded text-xs text-slate-100 cursor-pointer"
            >
              <option value="">— Tanpa Sorotan —</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label || m.code} — {m.name}{m.group ? ` (${m.group})` : ''}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Right: Multi-Coach Collaboration Comments per Step (F-5.3) */}
        <section className="space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="font-display text-3xl font-bold flex items-center gap-2">
              <MessageSquare className="w-6 h-6 text-amber-400" />
              Catatan Evaluasi Pelatih
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Thread komentar untuk <strong className="text-white">{currSet?.name}</strong>. Disimpan lokal bersama proyek.
            </p>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {currSet?.comments.length === 0 && (
              <p className="text-xs text-slate-500 py-4">Belum ada catatan pelatih pada step ini.</p>
            )}
            {currSet?.comments.map((c) => (
              <div key={c.id} className="p-3.5 rounded-lg bg-slate-900 border border-slate-800 text-xs space-y-1">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="font-semibold text-slate-200">
                    {c.author} <span className="font-normal text-slate-500">· {c.role}</span>
                  </span>
                  <span className="font-mono-tabular text-[11px]">{c.createdAt}</span>
                </div>
                <p className="text-slate-300 leading-relaxed">{c.text}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handlePostComment} className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={commentAuthor}
                onChange={(e) => setCommentAuthor(e.target.value)}
                placeholder="Nama Pelatih / Juri"
                className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-slate-100"
              />
              <select
                value={commentRole}
                onChange={(e) => setCommentRole(e.target.value as 'Owner' | 'Editor' | 'Viewer')}
                className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-slate-100"
              >
                <option value="Owner">Owner (Pelatih Utama)</option>
                <option value="Editor">Editor (Asisten)</option>
                <option value="Viewer">Viewer (Juri)</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Tulis catatan evaluasi untuk step ini..."
                className="flex-1 min-w-0 px-3 py-2 bg-slate-950 border border-slate-700 rounded text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-500 rounded font-semibold text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Kirim
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
