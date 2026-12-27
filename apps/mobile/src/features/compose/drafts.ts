// =====================================================================
// 💾 drafts.ts — Brouillons du composer (port de
//    .reference/bluesky/src/view/com/composer/drafts)
// =====================================================================
// Brouillons en mémoire (module-level) : sauvegarde/restauration d'un
// texte en cours de frappe. La persistance disque est assurée par
// `drafts-storage.ts` (AsyncStorage) qui réhydrate ce registre.
// =====================================================================

export interface Draft {
  id: string;
  text: string;
  parentId?: string;
  repostId?: string;
  updatedAt: number;
}

const drafts = new Map<string, Draft>();

export function saveDraft(draft: Omit<Draft, 'id' | 'updatedAt'> & { id?: string }): Draft {
  const id = draft.id ?? draft.parentId ?? draft.repostId ?? 'new';
  const record: Draft = {
    id,
    text: draft.text,
    parentId: draft.parentId,
    repostId: draft.repostId,
    updatedAt: Date.now(),
  };
  drafts.set(id, record);
  return record;
}

export function getDraft(id: string): Draft | undefined {
  const d = drafts.get(id);
  if (!d) return undefined;
  // Un brouillon vide ne sert à rien.
  if (!d.text.trim()) {
    drafts.delete(id);
    return undefined;
  }
  return d;
}

export function listDrafts(): Draft[] {
  return [...drafts.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function deleteDraft(id: string) {
  drafts.delete(id);
}

export function clearDrafts() {
  drafts.clear();
}

/** Remplace le registre depuis le stockage persistant (ignore les entrées invalides). */
export function restoreDrafts(records: unknown[]) {
  drafts.clear();
  for (const raw of records) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Partial<Draft>;
    if (
      typeof record.id !== 'string' ||
      typeof record.text !== 'string' ||
      !record.text.trim() ||
      typeof record.updatedAt !== 'number'
    ) {
      continue;
    }
    drafts.set(record.id, {
      id: record.id,
      text: record.text,
      parentId: typeof record.parentId === 'string' ? record.parentId : undefined,
      repostId: typeof record.repostId === 'string' ? record.repostId : undefined,
      updatedAt: record.updatedAt,
    });
  }
}
