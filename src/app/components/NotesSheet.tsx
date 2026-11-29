import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import {
  X, Bold, Italic, Heading2, Link2, Code2, List, ListOrdered, Quote, Minus,
  Plus, Trash2, Check, Clock, FileText,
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

const noteTitle = (content: string) => {
  const firstLine = content.trim().split('\n')[0] || '';
  return firstLine.replace(/^#{1,6}\s*|^[-*+]\s*|^\d+\.\s*|^>\s*/, '').trim() || 'Untitled note';
};

export const NotesSheet: React.FC<NotesSheetProps> = ({ isOpen, onClose, media, profileId }) => {
  const { getToken } = useAuth();
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateIn, setAnimateIn] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(true);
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
    const stored = getLocalNotes(profileId, media.id);
    // Empty notes are never kept — locally or in the database.
    const emptyRealNotes = stored.filter((n) => !n.id.startsWith('local-') && !n.content?.trim());
    for (const note of emptyRealNotes) void deleteNoteRemote(getToken, note.id);
    const local = stored.filter((n) => n.content?.trim());
    if (local.length > 0) {
      setNotes(local);
      setActiveId(local[0].id);
      setDraft(local[0].content);
      saveLocalNotes(profileId, media.id, local);
      return;
    }
    const fresh = makeLocalNote(profileId, media.id);
    setNotes([fresh]);
    setActiveId(fresh.id);
    setDraft('');
  }, [isOpen, profileId, media?.id, getToken]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeId) ?? notes[0] ?? null,
    [notes, activeId]
  );

  const flushNoteSave = async (
    targetProfileId: string,
    targetMediaId: string,
    targetNoteId: string,
    targetDraft: string,
    silentSelection = false
  ) => {
    const current = notesRef.current.find((n) => n.id === targetNoteId);
    if (!current || current.content === targetDraft) {
      setSaving(false);
      return;
    }

    if (!targetDraft.trim()) {
      if (!current.id.startsWith('local-')) void deleteNoteRemote(getToken, current.id);
      const remaining = notesRef.current.filter((n) => n.id !== targetNoteId && n.content?.trim());
      if (silentSelection) {
        saveLocalNotes(targetProfileId, targetMediaId, remaining);
        setSaving(false);
        return;
      }
      let nextActive: string;
      if (remaining.length > 0) {
        nextActive = remaining[0].id;
      } else {
        const fresh = makeLocalNote(targetProfileId, targetMediaId);
        remaining.push(fresh);
        nextActive = fresh.id;
      }
      setNotes(remaining);
      setActiveId(nextActive);
      setDraft('');
      saveLocalNotes(targetProfileId, targetMediaId, remaining);
      setSaving(false);
      return;
    }

    const saved = await saveNoteRemote(getToken, {
      profileId: targetProfileId,
      mediaId: targetMediaId,
      id: current.id.startsWith('local-') ? undefined : current.id,
      content: targetDraft,
    });
    const now = new Date().toISOString();
    const updated: Note = saved ?? { ...current, content: targetDraft, updatedAt: now };
    setNotes((prev) => {
      const next = prev.map((n) => (n.id === targetNoteId ? updated : n));
      saveLocalNotes(targetProfileId, targetMediaId, next);
      return next;
    });
    if (!silentSelection && saved && saved.id !== targetNoteId) setActiveId(saved.id);
    setSaving(false);
  };

  // Keep latest draft state for flush-on-close / switch / unmount
  const pendingDraftRef = useRef<{ profileId: string; mediaId: string; activeId: string; draft: string } | null>(null);
  useEffect(() => {
    if (isOpen && profileId && media?.id && activeId) {
      pendingDraftRef.current = { profileId, mediaId: media.id, activeId, draft };
    }
  }, [isOpen, profileId, media?.id, activeId, draft]);

  const flushPendingSilent = () => {
    const p = pendingDraftRef.current;
    if (p) {
      pendingDraftRef.current = null;
      void flushNoteSave(p.profileId, p.mediaId, p.activeId, p.draft, true);
    }
  };

  // Flush any dirty draft immediately when closing or unmounting the sheet
  useEffect(() => {
    if (isOpen) return;
    flushPendingSilent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => () => flushPendingSilent(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);

  // Debounced autosave — content, updatedAt and (for new notes) id are persisted.
  useEffect(() => {
    if (!isOpen || !profileId || !media?.id || !activeId) return;
    const current = notesRef.current.find((n) => n.id === activeId);
    if (!current || current.content === draft) return;
    setSaving(true);
    const timer = setTimeout(() => {
      void flushNoteSave(profileId, media.id, activeId, draft);
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, activeId, isOpen, profileId, media?.id, getToken]);

  const selectNote = (note: Note) => {
    if (note.id !== activeId) flushPendingSilent();
    setActiveId(note.id);
    setDraft(note.content);
    setEditing(false);
  };

  const createNote = () => {
    if (!profileId || !media?.id) return;
    flushPendingSilent();
    const fresh = makeLocalNote(profileId, media.id);
    setNotes((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setDraft('');
    setEditing(true);
    // New notes stay local and unsaved until the user actually writes something.
    saveLocalNotes(profileId, media.id, [fresh, ...notesRef.current.filter((n) => n.content?.trim())]);
    requestAnimationFrame(() => textareaRef.current?.focus());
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
    const start = editing && el ? el.selectionStart : draft.length;
    const end = editing && el ? el.selectionEnd : draft.length;
    const selected = draft.slice(start, end) || placeholder;
    const next = `${draft.slice(0, start)}${before}${selected}${after}${draft.slice(end)}`;
    setDraft(next);
    setEditing(true);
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
          ? 'backdrop-blur-2xl opacity-100 pointer-events-auto'
          : 'backdrop-blur-none opacity-0 pointer-events-none'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Notes for ${media.title}`}
    >
      <div
        className={`relative w-full md:max-w-5xl lg:max-w-6xl max-h-[94vh] md:max-h-[88vh] flex flex-col overflow-hidden rounded-t-[2rem] md:rounded-3xl border-t md:border border-white/25 bg-white/[0.06] backdrop-blur-2xl shadow-[0_20px_70px_rgba(255,255,255,0.05)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          animateIn
            ? 'opacity-100 translate-y-0 md:translate-y-0 md:scale-100'
            : 'opacity-0 translate-y-full md:translate-y-4 md:scale-[0.96]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scaled + blurred thumbnail, no dark layer */}
        {thumbnail && (
          <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
            <img
              src={thumbnail}
              alt=""
              aria-hidden="true"
              className="w-full h-full object-cover scale-125 blur-3xl brightness-[0.65] saturate-125"
              referrerPolicy="no-referrer"
            />
          </div>
        )}

        <div className="relative z-10 flex flex-col min-h-0 flex-1">
          {/* Grab handle */}
          <div
            className="w-12 h-1.5 bg-white/40 rounded-full mx-auto mt-3 mb-1 shrink-0 md:hidden cursor-pointer"
            onClick={onClose}
          />

          {/* Header — single line: brand + highlighted movie name, no poster */}
          <div className="flex items-center gap-3 px-5 sm:px-8 pt-4 pb-3 border-b border-white/10 shrink-0">
            <h2 className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-1 font-['Outfit']">
              <span className="text-sm sm:text-base font-black text-white tracking-tight">
                Break down your thoughts for
              </span>
              <span className="relative inline-flex max-w-full">
                <span className="text-lg sm:text-2xl font-black text-white tracking-tight leading-tight truncate">
                  {media.title}
                </span>
                <svg
                  viewBox="0 0 120 10"
                  preserveAspectRatio="none"
                  className="absolute -bottom-1 left-0 w-full h-2 text-[#E50914] pointer-events-none"
                  aria-hidden="true"
                >
                  <path
                    d="M0 6 Q 8 0 16 6 T 32 6 T 48 6 T 64 6 T 80 6 T 96 6 T 112 6 T 128 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h2>
            <button
              onClick={onClose}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-zinc-100 hover:text-white transition-all active:scale-95 shrink-0"
              aria-label="Close notes"
            >
              <X className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* Notes rail mimics mobile on every viewport: fixed height, horizontal scroll */}
          <div className="flex flex-1 min-h-0 flex-col">
            <div className="shrink-0 h-[64px] w-full overflow-x-auto scrollbar-none border-b border-white/10 p-2 flex flex-row gap-1.5">
              {notes.map((note) => (
                <button
                  key={note.id}
                  onClick={() => selectNote(note)}
                  className={`shrink-0 w-36 flex items-center gap-2 px-3 py-1.5 rounded-xl border text-left transition-all cursor-pointer ${
                    note.id === activeId
                      ? 'bg-white/20 border-white/30 text-white'
                      : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span className="truncate text-[11px] sm:text-xs font-bold">{noteTitle(note.content)}</span>
                </button>
              ))}
            </div>

            {/* Main area: toolbar + one shared writing/preview surface */}
            <div className="flex-1 min-h-[260px] flex flex-col">
              {/* Toolbar row */}
              <div className="flex items-center gap-1 px-4 sm:px-6 py-2 border-b border-white/10 shrink-0 overflow-x-auto scrollbar-none">
                {tools.map(({ label, icon: Icon, run }) => (
                  <button
                    key={label}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={run}
                    title={label}
                    aria-label={label}
                    className="shrink-0 w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-zinc-100 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                ))}
                <span className={`ml-auto shrink-0 flex items-center gap-1 text-[11px] ${saving ? 'text-amber-200' : 'text-emerald-300'}`}>
                  {saving ? <Clock className="w-3 h-3 animate-pulse" /> : <Check className="w-3 h-3" />}
                  {saving ? 'Saving…' : 'Saved'}
                </span>
              </div>

              {/* Same place for writing and instant preview */}
              <div
                className="relative flex-1 min-h-0 cursor-text"
                onClick={() => { if (!editing) { setEditing(true); requestAnimationFrame(() => textareaRef.current?.focus()); } }}
              >
                <textarea
                  ref={textareaRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onFocus={() => setEditing(true)}
                  onBlur={() => setEditing(false)}
                  spellCheck={false}
                  placeholder="Write your breakdown in Markdown…"
                  className={`absolute inset-0 w-full h-full resize-none bg-transparent focus:outline-none p-5 sm:p-6 text-sm sm:text-base leading-[1.85] text-zinc-50 placeholder:text-zinc-400 font-mono ${editing ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                />
                <div className={`absolute inset-0 overflow-y-auto scrollbar-none p-5 sm:p-6 text-sm sm:text-base leading-[1.85] text-zinc-50 font-['Plus_Jakarta_Sans',sans-serif] ${editing ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                  <MarkdownPreview content={draft} emptyLabel="Your notes will appear here as you write." />
                </div>
              </div>
            </div>
          </div>

          {/* Footer — dates + delete + new note */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-8 py-4 border-t border-white/10 shrink-0">
            <div className="flex flex-col text-[11px] text-zinc-300 font-mono">
              <span>Created: {formatDate(activeNote?.createdAt)}</span>
              <span>Modified: {formatDate(activeNote?.updatedAt)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={deleteNote}
                className="px-4 py-2 rounded-full bg-white/5 hover:bg-red-500/20 border border-white/10 text-xs font-bold text-zinc-200 hover:text-red-200 transition-all cursor-pointer flex items-center gap-1.5"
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
