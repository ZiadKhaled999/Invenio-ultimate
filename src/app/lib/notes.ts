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

async function authHeaders(getToken: () => Promise<string | null>): Promise<HeadersInit | null> {
  const token = await getToken();
  if (!token) return null;
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

export async function saveNoteRemote(
  getToken: () => Promise<string | null>,
  input: { profileId: string; mediaId: string; id?: string; content: string }
): Promise<Note | null> {
  const headers = await authHeaders(getToken);
  if (!headers) return null;
  try {
    const res = await fetch('/api/notes/save', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.note ?? null;
  } catch {
    return null;
  }
}

export async function deleteNoteRemote(
  getToken: () => Promise<string | null>,
  id: string
): Promise<boolean> {
  const headers = await authHeaders(getToken);
  if (!headers) return false;
  try {
    const res = await fetch('/api/notes/delete', {
      method: 'POST',
      headers,
      body: JSON.stringify({ id }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
