import { cloudMutation, enqueueSync } from './syncEngine.js';

export interface Note {
  id: string;
  profileId: string;
  mediaId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

const notesKey = (profileId: string, mediaId: string) => `invenio_notes:${profileId}:${mediaId}`;

export function getLocalNotes(profileId: string, mediaId: string): Note[] {
  try {
    const raw = localStorage.getItem(notesKey(profileId, mediaId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalNotes(profileId: string, mediaId: string, notes: Note[]): void {
  try {
    localStorage.setItem(notesKey(profileId, mediaId), JSON.stringify(notes));
  } catch { /* storage may be unavailable */ }
}

/**
 * Notes are written through the durable outbox. A client-generated UUID is
 * used as the note id so a replayed save updates the same row instead of
 * creating a duplicate.
 */
function newNoteId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  return `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, '0').slice(-12)}`;
}

export async function saveNoteRemote(
  _getToken: () => Promise<string | null>,
  input: { profileId: string; mediaId: string; id?: string; content: string }
): Promise<Note | null> {
  const id = input.id ?? newNoteId();
  const result = await cloudMutation({
    path: '/api/notes/save',
    body: { profileId: input.profileId, mediaId: input.mediaId, id, content: input.content },
    key: `note:${id}`,
    priority: 10,
    label: 'Note',
  });
  if (!result.ok) return null;
  const note = result.body?.note;
  if (note && typeof note === 'object') return note as Note;
  const now = new Date().toISOString();
  return {
    id,
    profileId: input.profileId,
    mediaId: input.mediaId,
    content: input.content,
    createdAt: now,
    updatedAt: now,
  };
}

export async function deleteNoteRemote(
  _getToken: () => Promise<string | null>,
  id: string
): Promise<boolean> {
  enqueueSync({
    path: '/api/notes/delete',
    body: { id },
    key: `note-delete:${id}`,
    priority: 10,
    label: 'Delete note',
  });
  return true;
}
