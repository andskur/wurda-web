// Resolves missing paradigm slot and runic_text metadata for Old Norse draft
// items (for example, early Compare clicks before tables finished loading, or
// drafts saved before runicText was stored).

import type { WurdaClient } from "../worker/client";
import type { ParadigmResult } from "../wasm/pkg/web/types";
import {
  CASE_LABEL_TO_SLOT_TAG,
  compareSlotRank,
  draftItemWriteArgs,
  needsRunicResolution,
  type DraftItem,
} from "./draft";
import { buildParadigmRequest } from "./requests";

export interface ResolvedDraftFormMeta {
  slot: string;
  runicText: string | null;
}

export async function resolveDraftItemMeta(
  client: WurdaClient,
  item: DraftItem,
  cache?: Map<string, ParadigmResult | null>,
): Promise<ResolvedDraftFormMeta | null> {
  if (item.kind !== "entry") return null;

  let paradigm: ParadigmResult | null;
  if (cache?.has(item.entryId)) {
    paradigm = cache.get(item.entryId) ?? null;
  } else {
    try {
      const env = await client.paradigm(buildParadigmRequest(item.entryId));
      paradigm = env.ok ? env.result : null;
    } catch {
      paradigm = null;
    }
    cache?.set(item.entryId, paradigm);
  }
  if (!paradigm) return null;

  const caseTag = item.slot ? CASE_LABEL_TO_SLOT_TAG[item.slot.toLowerCase()] : undefined;
  let best: { rank: number; meta: ResolvedDraftFormMeta } | null = null;

  if (caseTag) {
    for (const pRow of paradigm.rows) {
      if (!pRow.slot.includes(caseTag)) continue;
      const match = pRow.forms.find((f) => f.form === item.form);
      if (!match) continue;
      const rank = compareSlotRank(pRow.slot);
      if (!best || rank > best.rank) {
        best = {
          rank,
          meta: { slot: pRow.slot, runicText: match.runic_text ?? null },
        };
      }
    }
  }

  if (!best) {
    for (const pRow of paradigm.rows) {
      const match = pRow.forms.find((f) => f.form === item.form);
      if (!match) continue;
      const rank = compareSlotRank(pRow.slot);
      if (!best || rank > best.rank) {
        best = {
          rank,
          meta: { slot: pRow.slot, runicText: match.runic_text ?? null },
        };
      }
    }
  }

  return best?.meta ?? null;
}

export async function resolveDraftItemForWrite(
  client: WurdaClient,
  item: DraftItem,
  pairing: string,
  cache?: Map<string, ParadigmResult | null>,
): Promise<{
  args: { textOrId: string; slot?: string | null };
  resolved: ResolvedDraftFormMeta | null;
}> {
  if (needsRunicResolution(item) && item.kind === "entry") {
    const resolved = await resolveDraftItemMeta(client, item, cache);
    if (resolved) {
      const patched: DraftItem = {
        ...item,
        slot: resolved.slot,
        runicText: resolved.runicText,
      };
      return {
        args: draftItemWriteArgs(patched, pairing),
        resolved,
      };
    }
  }
  return { args: draftItemWriteArgs(item, pairing), resolved: null };
}
