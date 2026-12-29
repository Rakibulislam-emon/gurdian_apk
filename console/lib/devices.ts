import type { Meta } from "@/components/dashboard/types";

export type ParsedDevice = { id: string; addedAt: number; label: string | null };

/**
 * `users/{uid}/devices/{id}` is `true` for phones paired before multi-device
 * support, and `{ addedAt, label }` for newer ones. Both are accepted; the
 * oldest pairing sorts first so the original phone keeps its place.
 */
export function parseDeviceEntries(raw: unknown): ParsedDevice[] {
  if (!raw || typeof raw !== "object") return [];
  const entries: ParsedDevice[] = [];
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value !== true && (value === null || typeof value !== "object")) continue;
    const obj = value === true ? {} : (value as { addedAt?: unknown; label?: unknown });
    entries.push({
      id,
      addedAt: typeof obj.addedAt === "number" ? obj.addedAt : 0,
      label: typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : null,
    });
  }
  return entries.sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id));
}

export function deviceDisplayName(
  device: { id: string; label?: string | null; meta?: Meta | null },
  distinguish = false
): string {
  const label = device.label?.trim();
  if (label) return label;
  const name = device.meta?.name?.trim();
  const model = device.meta?.model?.trim();
  if (distinguish && model) return model;
  return name || model || "Notes phone";
}

/** `?device=` keeps the chosen phone across refresh, bookmarks and the Photos page. */
export function readDeviceParam(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("device");
  return value && value.trim() ? value.trim() : null;
}

export function writeDeviceParam(id: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("device", id);
  else url.searchParams.delete("device");
  window.history.replaceState(window.history.state, "", url.toString());
}
