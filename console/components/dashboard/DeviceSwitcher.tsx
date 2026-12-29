"use client";

import { IconPlus } from "@/components/icons";
import { shortAgo } from "@/lib/format";

export type DeviceTab = {
  id: string;
  name: string;
  model?: string;
  online?: boolean;
  battery?: number | null;
  sharingOff?: boolean;
  lastSeen?: number;
  alerting?: boolean;
  /** Fixed second line, used where live status is not available (e.g. Photos). */
  detail?: string;
};

/**
 * Horizontal phone switcher shown only when more than one phone is linked.
 * Single-phone consoles never render this, so the familiar dashboard layout
 * stays untouched. On narrow screens the rail scrolls sideways inside its own
 * box instead of widening the page.
 */
export function DeviceSwitcher({
  tabs,
  activeId,
  onSelect,
  onAdd,
  now,
  label = "Paired phones",
}: {
  tabs: DeviceTab[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd?: () => void;
  now: number;
  label?: string;
}) {
  if (tabs.length < 2 && !onAdd) return null;
  // `tabs.length < 2`: a single-phone console never shows a rail; Dashboard
  // also gates this on `deviceList.length > 1`, and Photos likewise.

  return (
    <nav aria-label={label} className="gd-scroll-x flex snap-x gap-2 overflow-x-auto pb-2">
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const online = Boolean(tab.online);
        const status =
          tab.detail ??
          (tab.alerting
            ? "Alarm requested"
            : online
              ? [
                  tab.battery !== null && tab.battery !== undefined ? `${tab.battery}%` : null,
                  tab.sharingOff ? "sharing off" : "online",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : `Offline${tab.lastSeen ? ` · ${shortAgo(tab.lastSeen, now)}` : ""}`);

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelect(tab.id)}
            aria-pressed={active}
            title={tab.model ? `${tab.name} · ${tab.model}` : tab.name}
            className={`flex min-h-[56px] shrink-0 snap-start items-center gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors ${
              active
                ? "border-signal-line bg-signal-soft"
                : "border-line bg-ink-900 hover:border-line-strong hover:bg-ink-850"
            }`}
          >
            {tab.detail === undefined && (
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${
                  tab.alerting
                    ? "animate-alarm-flash bg-danger"
                    : online
                      ? "animate-status-pulse bg-signal"
                      : "bg-mist-600"
                }`}
              />
            )}
            <span className="min-w-0">
              <span
                className={`block max-w-[150px] truncate text-sm font-semibold sm:max-w-[200px] ${
                  active ? "text-mist-50" : "text-mist-200"
                }`}
              >
                {tab.name}
              </span>
              <span
                className={`mt-0.5 block max-w-[170px] truncate font-mono text-[10px] uppercase tracking-[0.12em] sm:max-w-[220px] ${
                  tab.alerting
                    ? "text-danger"
                    : online || tab.detail
                      ? "text-mist-400"
                      : "text-mist-500"
                }`}
              >
                {status}
              </span>
            </span>
          </button>
        );
      })}
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          title="Pair another phone"
          className="flex min-h-[56px] shrink-0 snap-start items-center gap-2 rounded-xl border border-dashed border-line-strong px-3.5 text-sm font-medium text-mist-300 transition-colors hover:border-signal-line hover:bg-signal-soft hover:text-signal"
        >
          <IconPlus className="h-4 w-4" />
          Add phone
        </button>
      )}
    </nav>
  );
}
