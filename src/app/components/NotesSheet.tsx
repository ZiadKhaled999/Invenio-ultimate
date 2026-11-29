import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import {
  X, Bold, Italic, Heading2, Link2, Code2, List, ListOrdered, Quote, Minus,
  Plus, Trash2, Check, Clock, NotebookPen,
} from 'lucide-react';
import type { MediaItem } from '../types.js';
import { MarkdownPreview } from '../lib/markdown.js';
import {
  getLocalNotes, saveLocalNotes, saveNoteRemote, deleteNoteRemote, type Note,
} from '../lib/notes.js';

interface NotesSheetProps {
  isOpen: boolean;
  onClose: () => void;
  media: MediaItem | null;
  profileId?: string | null;
}

const makeLocalNote = (profileId: string, mediaId: string): Note => {
  const now = new Date().toISOString();
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    profileId, mediaId, content: '', createdAt: now, updatedAt: now,
  };
};

const formatDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
};

export const NotesSheet: React.FC<NotesSheetProps> = ({ isOpen, onClose, media, profileId }) => {
  const { getToken } = useAuth();
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateIn, setAnimateIn] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const notesRef = useRef<Note[]>(notes);
  notesRef.current = notes;

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      const frame = requestAnimationFrame(() => setTimeout(() => setAnimateIn(true), 20));
      return () => cancelAnimationFrame(frame);
    }
    setAnimateIn(false);
    const timer = setTimeout(() => setShouldRender(false), 480);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  // Load this title's notes when the sheet opens.
  useEffect(() => {
    if (!isOpen || !profileId || !media?.id) return;
    const local = getLocalNotes(profileId, media.id);
    if (local.length > 0) {
      setNotes(local);
      setActiveId(local[0].id);
      setDraft(local[0].content);
      return;
    }
    const fresh = makeLocalNote(profileId, media.id);
    setNotes([fresh]);
    setActiveId(fresh.id);
    setDraft('');
    void (async () => {
      const saved = await saveNoteRemote(getToken, { profileId, mediaId: media.id, content: '' });
      const note = saved ?? fresh;
      setNotes((prev) => {
        if (!prev.some((n) => n.id === fresh.id)) return prev;
        const next = prev.map((n) => (n.id === fresh.id ? note : n));
        saveLocalNotes(profileId, media.id, next);
        return next;
      });
      setActiveId((prev) => (prev === fresh.id ? note.id : prev));
    })();
  }, [isOpen, profileId, media?.id, getToken]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeId) ?? notes[0] ?? null,
    [notes, activeId]
  );

  // Debounced autosave — content, updatedAt and (for new notes) id are persisted.
  useEffect(() => {
    if (!isOpen || !profileId || !media?.id || !activeId) return;
    const current = notesRef.current.find((n) => n.id === activeId);
    if (!current || current.content === draft) return;
    setSaving(true);
    const timer = setTimeout(async () => {
      const saved = await saveNoteRemote(getToken, {
        profileId,
        mediaId: media.id,
        id: current.id.startsWith('local-') ? undefined : current.id,
        content: draft,
      });
      const now = new Date().toISOString();
      const updated: Note = saved ?? { ...current, content: draft, updatedAt: now };
      setNotes((prev) => {
        const next = prev.map((n) => (n.id === activeId ? updated : n));
        saveLocalNotes(profileId, media.id, next);
        return next;
      });
      if (saved && saved.id !== activeId) setActiveId(saved.id);
      setSaving(false);
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, activeId, isOpen, profileId, media?.id, getToken]);

  const selectNote = (note: Note) => {
    setActiveId(note.id);
    setDraft(note.content);
  };

  const createNote = () => {
    if (!profileId || !media?.id) return;
    const fresh = makeLocalNote(profileId, media.id);
    setNotes((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setDraft('');
    void (async () => {
      const saved = await saveNoteRemote(getToken, { profileId, mediaId: media.id, content: '' });
      const note = saved ?? fresh;
      setNotes((prev) => {
        if (!prev.some((n) => n.id === fresh.id)) return prev;
        const next = prev.map((n) => (n.id === fresh.id ? note : n));
        saveLocalNotes(profileId, media.id, next);
        return next;
      });
      setActiveId((prev) => (prev === fresh.id ? note.id : prev));
    })();
  };

  const deleteNote = () => {
    if (!profileId || !media?.id || !activeNote) return;
    const remaining = notes.filter((n) => n.id !== activeNote.id);
    setNotes(remaining);
    saveLocalNotes(profileId, media.id, remaining);
    if (!activeNote.id.startsWith('local-')) void deleteNoteRemote(getToken, activeNote.id);
    if (remaining.length > 0) selectNote(remaining[0]);
    else createNote();
  };

  const insertMarkdown = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const selected = draft.slice(start, end) || placeholder;
    const next = `${draft.slice(0, start)}${before}${selected}${after}${draft.slice(end)}`;
    setDraft(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  if (!shouldRender || !media) return null;

  const thumbnail = media.banner || media.poster || '';

  const tools = [
    { label: 'Bold', icon: Bold, run: () => insertMarkdown('**', '**', 'bold text') },
    { label: 'Italic', icon: Italic, run: () => insertMarkdown('*', '*', 'italic text') },
    { label: 'Heading', icon: Heading2, run: () => insertMarkdown('## ', '', 'Heading') },
    { label: 'Link', icon: Link2, run: () => insertMarkdown('[', '](https://)', 'link text') },
    { label: 'Code', icon: Code2, run: () => insertMarkdown('`', '`', 'code') },
    { label: 'List', icon: List, run: () => insertMarkdown('- ', '', 'item') },
    { label: 'Numbered list', icon: ListOrdered, run: () => insertMarkdown('1. ', '', 'item') },
    { label: 'Quote', icon: Quote, run: () => insertMarkdown('> ', '', 'quote') },
    { label: 'Divider', icon: Minus, run: () => insertMarkdown('\n---\n', '', '') },
  ];

  return (
    <div
      className={`fixed inset-0 z-[210] flex items-end md:items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] p-0 md:p-6 ${
        animateIn
          ? 'bg-white/[0.03] backdrop-blur-2xl opacity-100 pointer-events-auto'
          : 'bg-transparent backdrop-blur-none opacity-0 pointer-events-none'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Notes for ${media.title}`}
    >
      <div
        className={`relative w-full md:max-w-5xl lg:max-w-6xl max-h-[94vh] md:max-h-[88vh] flex flex-col overflow-hidden rounded-t-[2rem] md:rounded-3xl border-t md:border border-white/20 bg-white/[0.07] backdrop-blur-2xl shadow-[0_20px_70px_rgba(255,255,255,0.06)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          animateIn
            ? 'opacity-100 translate-y-0 md:translate-y-0 md:scale-100'
            : 'opacity-0 translate-y-full md:translate-y-4 md:scale-[0.96]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scaled + blurred movie thumbnail behind the glass */}
        {thumbnail && (
          <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
            <img
              src={thumbnail}
              alt=""
              aria-hidden="true"
              className="w-full h-full object-cover scale-125 blur-3xl brightness-[0.28] saturate-125"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/40" />
          </div>
        )}

        <div className="relative z-10 flex flex-col min-h-0 flex-1">
          {/* Grab handle */}
          <div
            className="w-12 h-1.5 bg-white/40 rounded-full mx-auto mt-3 mb-1 shrink-0 md:hidden cursor-pointer"
            onClick={onClose}
          />

          {/* Brand header */}
          <div className="flex items-center gap-4 px-5 sm:px-8 pt-4 pb-3 border-b border-white/10 shrink-0">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <NotebookPen className="w-5 h-5 text-[#E50914]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#E50914] font-['Outfit']">Notes</p>
              <h2 className="text-base sm:text-xl font-black text-white font-['Outfit'] tracking-tight truncate">
                Break down your thoughts for {media.title}
              </h2>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-zinc-200 hover:text-white transition-all active:scale-95 shrink-0"
              aria-label="Close notes"
            >
              <X className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* Saved notes strip */}
          <div className="flex items-center gap-2 px-5 sm:px-8 py-3 overflow-x-auto scrollbar-none border-b border-white/10 shrink-0">
            {notes.map((note) => (
              <button
                key={note.id}
                onClick={() => selectNote(note)}
                className={`shrink-0 max-w-[220px] px-3 py-1.5 rounded-full border text-[11px] font-bold transition-all cursor-pointer ${
                  note.id === activeId
                    ? 'bg-white/20 border-white/30 text-white'
                    : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <span className="block truncate">{note.content.trim().split('\n')[0] || 'Untitled note'}</span>
                <span className="block truncate text-[9px] text-zinc-400 font-mono">{formatDate(note.updatedAt)}</span>
              </button>
            ))}
            <button
              onClick={createNote}
              className="shrink-0 w-8 h-8 rounded-full bg-[#E50914]/20 border border-[#E50914]/40 text-[#E50914] flex items-center justify-center hover:bg-[#E50914]/30 transition-all cursor-pointer"
              title="New note"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Markdown toolbar */}
          <div className="flex items-center gap-1 px-5 sm:px-8 py-2 border-b border-white/10 shrink-0 overflow-x-auto scrollbar-none">
            {tools.map(({ label, icon: Icon, run }) => (
              <button
                key={label}
                type="button"
                onClick={run}
                title={label}
                aria-label={label}
                className="shrink-0 w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-zinc-200 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>

          {/* Editor + live preview */}
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4 px-5 sm:px-8 py-4">
            <div className="flex flex-col min-h-[220px] md:min-h-0">
              <div className="flex items-center justify-between mb-2 text-[10px] font-black uppercase tracking-[0.25em] text-zinc-400 font-['Outfit']">
                <span>Markdown</span>
                <span className={`flex items-center gap-1 normal-case tracking-normal ${saving ? 'text-amber-300' : 'text-emerald-400'}`}>
                  {saving ? <Clock className="w-3 h-3 animate-pulse" /> : <Check className="w-3 h-3" />}
                  {saving ? 'Saving…' : 'Saved'}
                </span>
              </div>
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                spellCheck={false}
                placeholder="Write your breakdown in Markdown…"
                className="flex-1 w-full resize-none rounded-2xl bg-black/20 border border-white/15 focus:border-[#E50914]/60 focus:outline-none p-4 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 font-mono backdrop-blur-md"
              />
            </div>
            <div className="flex flex-col min-h-[220px] md:min-h-0">
              <div className="mb-2 text-[10px] font-black uppercase tracking-[0.25em] text-zinc-400 font-['Outfit']">Preview</div>
              <div className="flex-1 overflow-y-auto rounded-2xl bg-white/5 border border-white/10 p-4 text-sm leading-relaxed text-zinc-100 backdrop-blur-md scrollbar-none font-['Plus_Jakarta_Sans',sans-serif]">
                <MarkdownPreview content={draft} emptyLabel="Your rendered notes will appear here." />
              </div>
            </div>
          </div>

          {/* Footer — dates + actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-8 py-4 border-t border-white/10 shrink-0">
            <div className="flex flex-col text-[11px] text-zinc-400 font-mono">
              <span>Created: {formatDate(activeNote?.createdAt)}</span>
              <span>Modified: {formatDate(activeNote?.updatedAt)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={deleteNote}
                className="px-4 py-2 rounded-full bg-white/5 hover:bg-red-500/20 border border-white/10 text-xs font-bold text-zinc-300 hover:text-red-300 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
              <button
                onClick={createNote}
                className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-bold text-white transition-all cursor-pointer flex items-center gap-1.5 font-['Outfit']"
              >
                <Plus className="w-3.5 h-3.5" /> New note
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default NotesSheet;
