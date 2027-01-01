// Captures static HTML baked into #wurda-prerender before React mounts so
// entry and inscription pages keep their readable text visible until the
// interactive engine finishes loading the same record.

export type PrerenderKind = "entry" | "inscription";

interface CapturedPrerender {
  kind: PrerenderKind;
  id: string;
  html: string;
}

let captured: CapturedPrerender | null = null;

export function captureInitialPrerender(rootEl: ParentNode): void {
  const el = rootEl.querySelector<HTMLElement>("#wurda-prerender");
  if (!el) {
    captured = null;
    return;
  }
  const kind = el.dataset.staticKind;
  const id = el.dataset.staticId;
  if ((kind === "entry" || kind === "inscription") && id) {
    captured = { kind, id, html: el.innerHTML };
  } else {
    captured = null;
  }
}

export function getInitialPrerender(kind: PrerenderKind, id: string): string | null {
  if (!captured || captured.kind !== kind || captured.id !== id) {
    return null;
  }
  return captured.html;
}

export function clearInitialPrerender(): void {
  captured = null;
}

export function handlePrerenderLinkClick(
  event: {
    defaultPrevented: boolean;
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    target: EventTarget | null;
    preventDefault: () => void;
  },
  navigate: (to: string) => void,
): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const node = event.target as HTMLElement | null;
  const anchor = node?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
  const href = anchor.getAttribute("href");
  if (!href || !href.startsWith("/") || href.startsWith("//")) return;
  event.preventDefault();
  navigate(href);
}
