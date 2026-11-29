export async function hashPin(pin: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`invenio-pin:${pin}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function hasPin(profile: { pin?: string; pinHash?: string }): boolean {
  return Boolean(profile.pin || profile.pinHash);
}

export async function verifyPin(candidate: string, profile: { pin?: string; pinHash?: string }): Promise<boolean> {
  if (profile.pinHash) {
    return (await hashPin(candidate)) === profile.pinHash;
  }
  // legacy plaintext fallback (will be migrated)
  return profile.pin === candidate;
}
