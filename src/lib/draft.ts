// Placeholder type module for drafts persisted in storage.ts.
// Full draft helpers arrive in the draft inscription builder feature.

export type DraftSeparator = "none" | "space" | "single-dot" | "double-dot" | "cross";

export interface DraftEntryItem {
  id: string;
  kind: "entry";
  entryId: string;
  form: string;
  slot: string | null;
  lineBreakAfter: boolean;
}

export interface DraftFreeItem {
  id: string;
  kind: "free";
  text: string;
  lineBreakAfter: boolean;
}

export type DraftItem = DraftEntryItem | DraftFreeItem;

export interface DraftRecord {
  id: string;
  name: string;
  separator: DraftSeparator;
  items: DraftItem[];
  createdAt: string;
  updatedAt: string;
}
