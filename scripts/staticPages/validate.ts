export const ENTRY_ID_RE = /^[a-z0-9-]+\/[a-z0-9-]+$/;
export const INSCRIPTION_ID_RE = /^[a-z0-9-]+$/;

export function validateEntryIds(ids: Iterable<string>): void {
  const seenLower = new Map<string, string>();
  for (const id of ids) {
    if (!ENTRY_ID_RE.test(id)) {
      throw new Error(
        `Invalid entry ID "${id}": entry IDs must match ${ENTRY_ID_RE.toString()} (lowercase letters, digits, hyphens, and one slash).`,
      );
    }
    const lower = id.toLowerCase();
    const prev = seenLower.get(lower);
    if (prev && prev !== id) {
      throw new Error(`Entry ID case collision: "${prev}" and "${id}".`);
    }
    seenLower.set(lower, id);
  }
}

export function validateInscriptionIds(ids: Iterable<string>): void {
  const seenLower = new Map<string, string>();
  for (const id of ids) {
    if (!INSCRIPTION_ID_RE.test(id)) {
      throw new Error(
        `Invalid inscription ID "${id}": inscription IDs must match ${INSCRIPTION_ID_RE.toString()} (lowercase letters, digits, and hyphens only).`,
      );
    }
    const lower = id.toLowerCase();
    const prev = seenLower.get(lower);
    if (prev && prev !== id) {
      throw new Error(`Inscription ID case collision: "${prev}" and "${id}".`);
    }
    seenLower.set(lower, id);
  }
}
