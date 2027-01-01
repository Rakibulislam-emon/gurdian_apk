"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  IconAlert,
  IconBell,
  IconBattery,
  IconCheck,
  IconChevronDown,
  IconCrosshair,
  IconExternal,
  IconImages,
  IconLock,
  IconLogOut,
  IconMapPin,
  IconMapPinOff,
  IconMessage,
  IconPencil,
  IconPlus,
  IconRadio,
  IconRadioTower,
  IconSiren,
  IconStop,
  IconUnlink,
  IconWifi,
  IconX,
  LogoMark,
} from "@/components/icons";
import { deviceDisplayName } from "@/lib/devices";
import { ago, formatCoord, shortAgo } from "@/lib/format";
import { DeviceSwitcher, type DeviceTab } from "./DeviceSwitcher";
import {
  LIVE_MINUTES,
  STALE_MS,
  type AlertState,
  type LocDebug,
  type LocationRequestState,
  type Meta,
} from "./types";
import type { DashboardModel } from "./useDashboard";

const DeviceMap = dynamic(() => import("@/components/DeviceMap"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full w-full place-items-center bg-ink-950">
      <div className="text-center">
        <p className="eyebrow">Loading map</p>
        <div className="mx-auto mt-3 h-px w-24 overflow-hidden rounded-full bg-line">
          <div className="h-full w-1/2 animate-status-pulse rounded-full bg-signal" />
        </div>
      </div>
    </div>
  ),
});

const MAP_HEIGHT = "h-[300px] sm:h-[380px] lg:h-[440px] xl:h-[480px]";

type Tone = "signal" | "warn" | "danger" | "neutral";

const dotClass: Record<Tone, string> = {
  signal: "bg-signal",
  warn: "bg-warn",
  danger: "bg-danger",
  neutral: "bg-mist-500",
};

const toneText: Record<Tone, string> = {
  signal: "text-signal",
  warn: "text-warn",
  danger: "text-danger",
  neutral: "text-mist-100",
};

const chipTone: Record<Tone, string> = {
  signal: "border-signal-line bg-signal-soft text-signal",
  warn: "border-warn-line bg-warn-soft text-warn",
  danger: "border-danger-line bg-danger-soft text-danger",
  neutral: "border-line bg-ink-800 text-mist-300",
};

export type DashboardViewProps = DashboardModel;

/* ------------------------------------------------------------------ */
/* Small presentational primitives                                     */
/* ------------------------------------------------------------------ */

function Chip({ tone, pulse, children }: { tone: Tone; pulse?: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] ${chipTone[tone]}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${dotClass[tone]} ${pulse ? "animate-status-pulse" : ""}`}
      />
      {children}
    </span>
  );
}

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>{children}</section>;
}

function PanelHead({
  index,
  title,
  aside,
}: {
  index: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-5 py-4 sm:px-6">
      <h2 className="flex items-baseline gap-2.5">
        <span className="font-mono text-[11px] tracking-[0.18em] text-signal">{index}</span>
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-mist-300">
          {title}
        </span>
      </h2>
      {aside}
    </div>
  );
}

function alertTone(s: AlertState): Tone {
  if (s.status === "ringing") return "danger";
  if (s.status === "seen") return "signal";
  return "warn";
}

function alertSummary(s: AlertState, now: number) {
  const what =
    s.status === "ringing"
      ? "Ringing on phone"
      : s.status === "seen"
        ? s.errorCode === "REMOTE_STOP"
          ? "Stopped from dashboard"
          : "Seen on phone"
        : s.status === "pending"
          ? "Pending on phone"
          : s.status;
  return `${what} · ${ago(s.sentAt, now)}`;
}

/** Phone app 1.4.1+ handles the dashboard's `stop_alert` command. */
function supportsRemoteStop(meta?: Meta): boolean {
  if (!meta) return false;
  if (typeof meta.versionCode === "number") return meta.versionCode >= 20;
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(meta.appVersion ?? "");
  if (!m) return false;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  return major > 1 || (major === 1 && (minor > 4 || (minor === 4 && patch >= 1)));
}

function networkLabel(net?: string) {
  if (!net) return "—";
  if (net.toLowerCase() === "wifi") return "Wi-Fi";
  if (net.toLowerCase() === "cell" || net.toLowerCase() === "mobile") return "Mobile";
  return net;
}

/** Plain-language explanation for a failed `location_now` command. */
function locationErrorText(code?: string): string {
  switch (code) {
    case "NEED_BACKGROUND_LOCATION":
      return "the phone refused because Notes was in the background. On the phone: Settings → Apps → Notes → Permissions → Location → Allow all the time. Or open Notes on the phone and try again.";
    case "NO_PERMISSION":
      return "location permission is not granted on the phone. Open Notes → tap the title ×4 → Enable sharing.";
    case "LOCATION_OFF":
      return "the phone's own Location (GPS) switch is off. Turn it on in the phone's quick settings.";
    case "NO_FIX":
      return "no GPS fix arrived within about 40 seconds. Try again near a window, or check that phone Location is on.";
    case "SHARING_OFF":
      return "location sharing is switched off on the phone. Open Notes → tap the title ×4 → Enable sharing.";
    default:
      return code
        ? `the phone reported “${code}”.`
        : "the phone could not take a location fix.";
  }
}

function LocateButton({
  onGetLocation,
  locSending,
  requestActive,
  disabled,
  disabledReason,
}: {
  onGetLocation: () => void;
  locSending: boolean;
  requestActive: boolean;
  disabled: boolean;
  disabledReason?: string;
}) {
  return (
    <button
      type="button"
      onClick={onGetLocation}
      disabled={disabled || requestActive || locSending}
      title={requestActive ? "Waiting for the phone" : disabled ? disabledReason : undefined}
      className="btn-signal min-h-[44px] px-4 py-2.5 text-sm"
    >
      {requestActive && !locSending ? (
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      ) : (
        <IconCrosshair className="h-4 w-4" />
      )}
      {locSending ? "Sending…" : requestActive ? "Locating…" : "Get location now"}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Header + boot                                                       */
/* ------------------------------------------------------------------ */

function Header({
  hasDevice,
  soundReady,
  onEnablePcSound,
  onOpenPhotos,
  onSignOut,
}: {
  hasDevice: boolean;
  soundReady: boolean;
  onEnablePcSound: () => void;
  onOpenPhotos: () => void;
  onSignOut: () => void;
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-[rgba(5,8,13,0.84)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <a
          href="/dashboard"
          className="flex min-w-0 items-center gap-2.5 rounded-xl"
          aria-label="Guardian dashboard"
        >
          <LogoMark className="h-8 w-8 shrink-0" />
          <span className="font-display text-[27px] leading-none tracking-[-0.01em] text-mist-50">
            Guardian
          </span>
          <span className="eyebrow mt-1 hidden sm:inline">Console</span>
        </a>

        <nav className="flex items-center gap-2" aria-label="Console actions">
          {hasDevice && (soundReady ? (
            <span
              className="hidden h-10 items-center gap-2 rounded-xl border border-signal-line bg-signal-soft px-3 font-mono text-[10px] uppercase tracking-[0.14em] text-signal sm:inline-flex"
              title="PC alarm sound is enabled in this browser"
            >
              <IconBell className="h-3.5 w-3.5" />
              PC sound ready
            </span>
          ) : (
            <button
              type="button"
              onClick={onEnablePcSound}
              title="Browsers need one click before a page may play sound"
              aria-label="Enable PC alarm sound"
              className="btn-warn h-10 min-h-0 px-3 text-[13px] sm:text-sm"
            >
              <IconBell className="h-4 w-4" />
              <span className="sm:hidden">PC sound</span>
              <span className="hidden sm:inline">Enable PC alarm sound</span>
            </button>
          ))}

          <button
            type="button"
            onClick={onOpenPhotos}
            aria-label="Photos"
            title="Photos"
            className="btn-ghost h-10 min-h-0 px-3"
          >
            <IconImages className="h-4 w-4" />
            <span className="hidden md:inline">Photos</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="icon-btn h-10 w-10"
          >
            <IconLogOut className="h-4 w-4" />
          </button>
        </nav>
      </div>
    </header>
  );
}

function BootScreen() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="flex flex-col items-center text-center">
        <LogoMark className="h-12 w-12" />
        <p className="mt-5 font-display text-3xl text-mist-50">Guardian</p>
        <p className="mt-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-mist-500">
          <span aria-hidden="true" className="h-1.5 w-1.5 animate-status-pulse rounded-full bg-signal" />
          Connecting to console
        </p>
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Masthead + vitals rail                                              */
/* ------------------------------------------------------------------ */

function Vital({
  icon,
  label,
  value,
  sub,
  tone = "neutral",
  children,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub: string;
  tone?: Tone;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0 bg-ink-900 px-4 py-3.5 sm:px-5">
      <dt className="eyebrow flex items-center gap-1.5">
        <span className="text-mist-500 [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
        {label}
      </dt>
      <dd className={`mt-1.5 font-mono text-[15px] font-medium leading-none ${toneText[tone]}`}>
        {value}
      </dd>
      <dd className="mt-1.5 text-xs leading-snug text-mist-500">{sub}</dd>
      {children}
    </div>
  );
}

function Masthead({
  deviceId,
  active,
  name,
  label,
  onRename,
  onAddPhone,
  presence,
  listener,
  phoneOnline,
  sharingOn,
  liveActive,
  liveMinutesLeft,
  legacyAlwaysOn,
  current,
  stale,
  now,
}: {
  deviceId: string;
  active: Meta;
  name: string;
  label: string | null;
  onRename: (label: string) => void;
  onAddPhone: () => void;
  presence: DashboardModel["presence"];
  listener: DashboardModel["listener"];
  phoneOnline: boolean;
  sharingOn: boolean;
  liveActive: boolean;
  liveMinutesLeft: number;
  /** App 1.3.x or older: still runs an always-on location service. */
  legacyAlwaysOn: boolean;
  current: DashboardModel["current"];
  stale: boolean;
  now: number;
}) {
  const metaParts = [
    active.model,
    active.appVersion ? `App ${active.appVersion}` : null,
    typeof active.sdkInt === "number" ? `Android SDK ${active.sdkInt}` : null,
  ].filter((part): part is string => Boolean(part));

  const battery =
    typeof presence.battery === "number" && presence.battery >= 0 ? presence.battery : null;
  const fixAt = current?.at ?? current?.ts;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  // Switching phones always leaves rename mode so a draft never jumps phones.
  useEffect(() => {
    setEditing(false);
  }, [deviceId, name]);

  function beginEdit() {
    setDraft(label ?? "");
    setEditing(true);
  }

  function submitRename() {
    onRename(draft);
    setEditing(false);
  }

  return (
    <section aria-label="Device status" className="panel overflow-hidden">
      <div className="px-5 pb-5 pt-5 sm:px-6 sm:pb-6 sm:pt-6 lg:px-7">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="eyebrow flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`h-1.5 w-1.5 rounded-full ${phoneOnline ? "bg-signal animate-status-pulse" : "bg-mist-500"}`} />
            <span>{phoneOnline ? "Phone online" : "Phone offline"}</span>
            <span className="text-mist-600">/</span>
            <span className={sharingOn && !legacyAlwaysOn ? "text-mist-400" : "text-warn"}>
              {!sharingOn
                ? "location sharing off"
                : legacyAlwaysOn
                  ? "always-on location (old app)"
                  : liveActive
                    ? "live location"
                    : "location on demand"}
            </span>
          </p>
          <button
            type="button"
            onClick={onAddPhone}
            title="Add another phone"
            className="-my-1 inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line px-3.5 text-[13px] font-medium text-mist-300 transition-colors hover:border-signal-line hover:bg-signal-soft hover:text-signal"
          >
            <IconPlus className="h-4 w-4" />
            Add phone
          </button>
        </div>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitRename();
            }}
            className="mt-2.5 flex flex-wrap items-center gap-2"
          >
            <label htmlFor="device-rename" className="sr-only">
              Phone name
            </label>
            <input
              id="device-rename"
              autoFocus
              maxLength={32}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setEditing(false);
                }
              }}
              placeholder={active.name ?? active.model ?? "Phone name"}
              className="field h-12 min-w-0 flex-1 font-sans text-xl sm:max-w-sm"
            />
            <button type="submit" className="btn-signal min-h-[44px] px-4">
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="btn-ghost min-h-[44px] px-4"
            >
              Cancel
            </button>
            <p className="w-full text-xs leading-relaxed text-mist-500">
              Leave empty to use the phone&apos;s own name.
            </p>
          </form>
        ) : (
          <div className="mt-2.5 flex items-center gap-2.5">
            <h1 className="min-w-0 truncate font-display text-[34px] leading-none text-mist-50 sm:text-5xl">
              {name || "Notes phone"}
            </h1>
            <button
              type="button"
              onClick={beginEdit}
              title="Rename phone"
              aria-label={`Rename ${name || "phone"}`}
              className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-transparent text-mist-500 transition-colors hover:border-line hover:bg-ink-800 hover:text-mist-100"
            >
              <IconPencil className="h-4 w-4" />
            </button>
          </div>
        )}
        {metaParts.length > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] leading-relaxed tracking-wide text-mist-500">
            {metaParts.map((part, i) => (
              <span key={part} className="inline-flex items-center gap-2.5">
                {i > 0 && (
                  <span aria-hidden="true" className="text-mist-600">
                    ·
                  </span>
                )}
                {part}
              </span>
            ))}
          </p>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
        <Vital
          icon={<IconRadio />}
          label="Connection"
          value={phoneOnline ? "Online" : "Offline"}
          sub={`last seen ${ago(presence.lastSeen, now)}`}
          tone={phoneOnline ? "signal" : "warn"}
        />
        <Vital
          icon={<IconMapPin />}
          label="Location"
          value={
            !sharingOn ? "Stopped" : liveActive ? "Live" : legacyAlwaysOn ? "Always on" : "On demand"
          }
          sub={
            !sharingOn
              ? "disconnected on phone"
              : liveActive
                ? `live session · ends in ${liveMinutesLeft} min`
                : legacyAlwaysOn
                  ? `old app · tracks continuously`
                  : current
                    ? `idle · last fix ${shortAgo(fixAt, now)}`
                    : "idle · no fix yet"
          }
          tone={!sharingOn ? "warn" : liveActive ? "signal" : legacyAlwaysOn ? "warn" : "neutral"}
        />
        <Vital
          icon={<IconBattery />}
          label="Battery"
          value={battery !== null ? `${battery}%` : "—"}
          sub={battery === null ? "not reported" : presence.charging ? "charging" : "on battery"}
          tone={battery !== null && battery <= 15 && !presence.charging ? "danger" : "neutral"}
        >
          {battery !== null && (
            <div
              aria-hidden="true"
              className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-ink-700"
            >
              <div
                className={`h-full rounded-full ${battery <= 15 && !presence.charging ? "bg-danger" : "bg-mist-300"}`}
                style={{ width: `${Math.min(100, Math.max(0, battery))}%` }}
              />
            </div>
          )}
        </Vital>
        <Vital
          icon={<IconWifi />}
          label="Network"
          value={networkLabel(presence.net)}
          sub={phoneOnline ? "link up" : "last known"}
          tone="neutral"
        />
        <Vital
          icon={<IconRadioTower />}
          label="Listener"
          value={listener.online ? "Alive" : "Offline"}
          sub={listener.online ? ago(listener.ts, now) : "open Notes (4 taps) to restart"}
          tone={listener.online ? "signal" : "warn"}
        />
        <Vital
          icon={<IconCrosshair />}
          label="Last fix"
          value={current ? shortAgo(fixAt, now) : "None"}
          sub={
            current
              ? `${typeof current.acc === "number" ? `±${Math.round(current.acc)} m` : "accuracy n/a"} · ${current.provider ?? "fused"}`
              : sharingOn
                ? "waiting for the phone"
                : "not sharing"
          }
          tone={!current ? "neutral" : stale ? "warn" : "signal"}
        />
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 01 Location                                                         */
/* ------------------------------------------------------------------ */

function LocationPanel({
  sharingOn,
  current,
  trail,
  showTrail,
  onShowTrailChange,
  stale,
  now,
  locProblem,
  liveActive,
  legacyAlwaysOn,
  phoneOnline,
  locRequest,
  locSending,
  onGetLocation,
}: {
  sharingOn: boolean;
  current: DashboardModel["current"];
  trail: DashboardModel["trail"];
  showTrail: boolean;
  onShowTrailChange: (value: boolean) => void;
  stale: boolean;
  now: number;
  locProblem: string | null;
  liveActive: boolean;
  legacyAlwaysOn: boolean;
  phoneOnline: boolean;
  locRequest: LocationRequestState | null;
  locSending: boolean;
  onGetLocation: () => void;
}) {
  const fixAt = current?.at ?? current?.ts;
  const requestRunning = locRequest?.status === "pending" || locRequest?.status === "running";
  const requestExpired = Boolean(locRequest?.expiresAt && locRequest.expiresAt <= now);
  const requestActive = requestRunning && !requestExpired && !legacyAlwaysOn;
  const requestFailed = locRequest?.status === "failed" && !legacyAlwaysOn;
  const canAsk = sharingOn && phoneOnline && !requestActive && !locSending && !legacyAlwaysOn;
  const disabledReason = !phoneOnline
    ? "Phone is offline"
    : !sharingOn
      ? "Sharing is off"
      : legacyAlwaysOn
        ? "This phone runs app 1.3.x, which has no on-demand location. Install 1.4.0 on the phone to use it."
        : undefined;

  const statusChip = !sharingOn ? (
    <Chip tone="warn">Disconnected</Chip>
  ) : (
    <Chip
      tone={!current ? "neutral" : legacyAlwaysOn ? "warn" : liveActive ? (stale ? "warn" : "signal") : "neutral"}
      pulse={liveActive || legacyAlwaysOn}
    >
      {legacyAlwaysOn ? "Always on" : liveActive ? "Live" : "On demand"} ·{" "}
      {current ? `fix ${ago(fixAt, now)}` : "no fix yet"}
    </Chip>
  );

  const locate = (
    <LocateButton
      onGetLocation={onGetLocation}
      locSending={locSending}
      requestActive={requestActive}
      disabled={!canAsk}
      disabledReason={disabledReason}
    />
  );

  const failureBanner = requestFailed && locRequest && (
    <div className="flex items-start gap-2.5 border-b border-danger-line bg-danger-soft px-5 py-3 text-sm text-danger sm:px-6">
      <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0 leading-relaxed">
        <span className="font-medium">Location request failed:</span>{" "}
        {locationErrorText(locRequest.errorCode)}
        <span className="ml-1.5 whitespace-nowrap font-mono text-[11px] text-mist-400">
          · {ago(locRequest.createdAt, now)}
        </span>
      </p>
    </div>
  );

  return (
    <Panel className="overflow-hidden">
      <PanelHead index="01" title="Location" aside={statusChip} />

      {!sharingOn ? (
        <div className="relative overflow-hidden px-5 py-10 sm:px-8 sm:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-warn-line"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full border border-line"
          />
          <div className="relative max-w-xl">
            <span className="inline-grid h-12 w-12 place-items-center rounded-2xl border border-warn-line bg-warn-soft text-warn">
              <IconMapPinOff className="h-5 w-5" />
            </span>
            <h3 className="mt-5 font-display text-3xl leading-[1.05] text-mist-50 sm:text-4xl">
              Location sharing is disconnected on the phone
            </h3>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-mist-300 sm:text-[15px]">
              Nothing is being sent to this dashboard. On the phone: tap the “Notes” title 4 times
              → Enable sharing to reconnect.
            </p>
            <ol className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] uppercase tracking-[0.14em] text-mist-400">
              <li className="flex items-center gap-2">
                <span className="text-warn">01</span> Open Notes
              </li>
              <li className="flex items-center gap-2">
                <span className="text-warn">02</span> Tap title ×4
              </li>
              <li className="flex items-center gap-2">
                <span className="text-warn">03</span> Enable sharing
              </li>
            </ol>
          </div>
        </div>
      ) : !current ? (
        <>
          {failureBanner}
          <div className="relative grid min-h-[300px] place-items-center overflow-hidden px-5 py-12 sm:min-h-[380px] lg:min-h-[440px] xl:min-h-[480px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 sm:h-[420px] sm:w-[420px]"
            >
              <div className="absolute inset-0 rounded-full border border-line" />
              <div className="absolute inset-[15%] rounded-full border border-line" />
              <div className="absolute inset-[31%] rounded-full border border-line" />
              {liveActive && (
                <div className="absolute inset-0 animate-radar-sweep rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,rgba(95,227,161,0.22)_64deg,transparent_104deg)]" />
              )}
            </div>
            <div className="relative max-w-md px-2 text-center">
              <p className={`eyebrow ${legacyAlwaysOn ? "text-warn" : "text-signal"}`}>
                {legacyAlwaysOn
                  ? "Old app · always-on service"
                  : liveActive
                    ? "Live mode · update every 20 s"
                    : requestActive
                      ? "Taking one fix"
                      : "On demand"}
              </p>
              <h3 className="mt-2 font-display text-3xl text-mist-50">No location fix yet</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-mist-400">
                {legacyAlwaysOn
                  ? "This phone still runs app 1.3.x, which sends fixes on its own schedule and keeps the phone's location indicator on. Install 1.4.0 on the phone to switch to on-demand location."
                  : liveActive
                    ? "Live mode is on. The phone sends a fresh fix every 20 seconds — the first point appears on the map as soon as it arrives."
                    : "Location is on demand: nothing runs while idle. Ask the phone for one fresh fix — it stops right after sending it, and the phone's location indicator only appears for that moment."}
              </p>
              <div className="mt-5 flex flex-col items-center gap-2">
                {!liveActive && locate}
                <p className="text-xs leading-relaxed text-mist-500">
                  {legacyAlwaysOn
                    ? "On-demand needs app 1.4.0 or newer on the phone."
                    : liveActive
                      ? "Waiting for the first live fix…"
                      : !phoneOnline
                        ? "Phone offline — open Notes on the phone to bring it online."
                        : requestActive
                          ? "Waiting for the phone to answer (up to 40 s)…"
                          : "One fresh fix · no continuous tracking"}
                </p>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          {failureBanner}
          {locProblem && (
            <div className="flex items-start gap-2.5 border-b border-warn-line bg-warn-soft px-5 py-3 text-sm text-warn sm:px-6">
              <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0 leading-relaxed">{locProblem}</p>
            </div>
          )}

          <div className={`relative isolate w-full overflow-hidden bg-ink-950 ${MAP_HEIGHT}`}>
            <DeviceMap
              lat={current.lat}
              lng={current.lng}
              accuracy={current.acc}
              trail={showTrail ? trail : []}
              stale={stale}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-3 z-[500] h-4 w-4 border-l border-t border-white/30"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-3 z-[500] h-4 w-4 border-r border-t border-white/30"
            />
            <div className="pointer-events-none absolute left-4 top-4 z-[500] flex flex-wrap gap-1.5">
              <span className="rounded-lg border border-white/10 bg-[rgba(5,8,13,0.8)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-mist-100 backdrop-blur-md">
                ±{typeof current.acc === "number" ? Math.round(current.acc) : "?"} m
              </span>
              <span className="rounded-lg border border-white/10 bg-[rgba(5,8,13,0.8)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-mist-300 backdrop-blur-md">
                {current.provider ?? "fused"}
              </span>
            </div>
          </div>

          <div className="border-t border-line px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs text-mist-300">
                <span className="whitespace-nowrap text-mist-100">
                  {formatCoord(current.lat, "lat")}
                  <span className="mx-1.5 text-mist-600">/</span>
                  {formatCoord(current.lng, "lng")}
                </span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${current.lat},${current.lng}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md text-signal underline-offset-4 transition-colors hover:underline"
                >
                  Open in Maps
                  <IconExternal className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                {locate}
                <label className="inline-flex min-h-[36px] cursor-pointer select-none items-center gap-2.5 text-xs text-mist-300">
                  <input
                    type="checkbox"
                    checked={showTrail}
                    onChange={(e) => onShowTrailChange(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className="relative h-5 w-9 shrink-0 rounded-full border border-line-strong bg-ink-800 transition-colors after:absolute after:left-[3px] after:top-1/2 after:h-3.5 after:w-3.5 after:-translate-y-1/2 after:rounded-full after:bg-mist-400 after:transition-transform peer-checked:border-signal-line peer-checked:bg-signal-soft peer-checked:after:translate-x-4 peer-checked:after:bg-signal peer-focus-visible:ring-2 peer-focus-visible:ring-signal peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ink-900"
                  />
                  <span>
                    Show 7-day trail <span className="font-mono text-mist-500">({trail.length})</span>
                  </span>
                </label>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-mist-500">
              {legacyAlwaysOn
                ? "Old app: the phone sends fixes continuously and keeps its location indicator on. Install 1.4.0 on the phone to switch to on-demand location."
                : requestActive
                  ? "Asking the phone for one fresh fix — it stops right after sending it."
                  : liveActive
                    ? "Live mode is on: a fresh fix every 20 s while the window lasts; the phone shows its location indicator until it ends."
                    : "On demand: nothing tracks while idle. The last fix stays until you ask for a new one."}
            </p>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* 02 Location mode (on demand + timed Live mode)                      */
/* ------------------------------------------------------------------ */

function OnDemandPanel({
  liveActive,
  liveMinutesLeft,
  legacyAlwaysOn,
  phoneOnline,
  bgLocation,
  onToggleLive,
}: {
  liveActive: boolean;
  liveMinutesLeft: number;
  legacyAlwaysOn: boolean;
  phoneOnline: boolean;
  bgLocation: boolean | null;
  onToggleLive: (on: boolean) => void;
}) {
  const idleSteps = !liveActive && !legacyAlwaysOn;
  return (
    <Panel>
      <PanelHead
        index="02"
        title="Location mode"
        aside={
          liveActive ? (
            <Chip tone="warn" pulse>
              Live · ends in {liveMinutesLeft} min
            </Chip>
          ) : legacyAlwaysOn ? (
            <Chip tone="warn">Always on · old app</Chip>
          ) : (
            <Chip tone="neutral">On demand · idle</Chip>
          )
        }
      />
      {legacyAlwaysOn && (
        <div className="flex items-start gap-2.5 border-b border-warn-line bg-warn-soft px-5 py-3 text-sm text-warn sm:px-6">
          <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 leading-relaxed">
            This phone still runs app 1.3.x, which keeps location running continuously. Install
            1.4.0 on the phone to switch to on-demand location — nothing else here changes.
          </p>
        </div>
      )}
      <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-2 lg:gap-6">
        <div className="min-w-0">
          <p className="eyebrow">How location runs</p>
          <h3 className="mt-2 font-display text-2xl leading-tight text-mist-50 sm:text-[28px]">
            {liveActive
              ? "Live updates are on"
              : legacyAlwaysOn
                ? "Continuous tracking (old app)"
                : "Nothing is tracking while idle"}
          </h3>
          <p className="mt-2.5 text-sm leading-relaxed text-mist-300">
            {liveActive
              ? "The phone sends a fresh fix every 20 seconds for the rest of the window. Its location indicator stays on until the window ends, you stop it, or sharing is turned off on the phone."
              : legacyAlwaysOn
                ? "With app 1.3.x the phone sends fixes on a fixed schedule and the location indicator stays on while sharing is enabled. App 1.4.0 changes this to on demand."
                : "There is no location service and no GPS request running while idle. “Get location now” takes one fresh fix and stops; the phone shows its location indicator only for that moment."}
          </p>
          <ul className="mt-4 grid gap-2 font-mono text-[11px] uppercase tracking-[0.12em]">
            <li className="flex items-center gap-2">
              <span className={idleSteps ? "text-signal" : "text-mist-600"}>01</span>
              <span className={idleSteps ? "text-mist-200" : "text-mist-500"}>Idle · no location</span>
            </li>
            <li className="flex items-center gap-2">
              <span className={idleSteps ? "text-signal" : "text-mist-600"}>02</span>
              <span className={idleSteps ? "text-mist-200" : "text-mist-500"}>
                One-shot · only when asked
              </span>
            </li>
            <li className="flex items-center gap-2">
              <span className={liveActive ? "text-warn" : "text-mist-600"}>03</span>
              <span className={liveActive ? "text-warn" : "text-mist-500"}>
                Live · timed, visible
              </span>
            </li>
          </ul>
        </div>

        <div className="flex min-w-0 flex-col justify-center gap-2.5 rounded-xl border border-line bg-ink-950 p-4 sm:p-5">
          <p className="eyebrow flex items-center gap-1.5">
            <IconCrosshair className="h-3.5 w-3.5" />
            Live mode
          </p>
          <button
            type="button"
            onClick={() => onToggleLive(!liveActive)}
            disabled={!liveActive && !phoneOnline}
            title={!liveActive && !phoneOnline ? "Phone is offline" : undefined}
            className={`${liveActive ? "btn-warn" : "btn-ghost"} w-full`}
          >
            <IconCrosshair className="h-4 w-4" />
            {liveActive ? "Stop live mode now" : `Start live mode · ${LIVE_MINUTES} min`}
          </button>
          <p className="text-xs leading-relaxed text-mist-500">
            {liveActive
              ? `Ends in ${liveMinutesLeft} min — it stops by itself, or stop it now.`
              : `Temporarily turns on continuous location updates for ${LIVE_MINUTES} minutes. The phone's location indicator stays on until the window ends.`}
          </p>
          {!liveActive && !phoneOnline && (
            <p className="text-xs leading-relaxed text-mist-500">
              Phone offline — open Notes on the phone to bring it online.
            </p>
          )}
          {bgLocation === false && (
            <p className="flex items-start gap-2 rounded-lg border border-warn-line bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
              <IconAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              This phone only allows location while Notes is open. Open Notes on the phone to start
              live mode, or set Location to “Allow all the time” for background use.
            </p>
          )}
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* 03 Alert & siren                                                    */
/* ------------------------------------------------------------------ */

function AlertPanel({
  phoneOnline,
  alertBusy,
  alertState,
  alertStopBusy,
  stopSupported,
  soundReady,
  sirenPin,
  isDefaultPin,
  pinInput,
  onPinInput,
  onSavePin,
  onSendAlert,
  onStopAlert,
  onEnablePcSound,
  triggers,
  smsDebug,
  now,
}: {
  phoneOnline: boolean;
  alertBusy: boolean;
  alertState: AlertState | null;
  alertStopBusy: boolean;
  stopSupported: boolean;
  soundReady: boolean;
  sirenPin: string;
  isDefaultPin: boolean;
  pinInput: string;
  onPinInput: (value: string) => void;
  onSavePin: () => void;
  onSendAlert: () => void;
  onStopAlert: () => void;
  onEnablePcSound: () => void;
  triggers: DashboardModel["triggers"];
  smsDebug: DashboardModel["smsDebug"];
  now: number;
}) {
  const alertDisabled =
    alertBusy || !phoneOnline || alertState?.status === "ringing";
  const alertActive = alertState?.status === "ringing" || alertState?.status === "pending";
  const stopDisabled = alertStopBusy || !phoneOnline || !stopSupported;

  function submitPin(e: FormEvent) {
    e.preventDefault();
    onSavePin();
  }

  return (
    <Panel>
      <PanelHead
        index="03"
        title="Alert & siren"
        aside={
          alertState ? (
            <Chip tone={alertTone(alertState)} pulse={alertState.status === "ringing"}>
              {alertSummary(alertState, now)}
            </Chip>
          ) : undefined
        }
      />

      <div className="grid md:grid-cols-2 lg:grid-cols-1">
        {/* Emergency column */}
        <div className="border-b border-line p-5 sm:p-6 md:border-b-0 md:border-r lg:border-b lg:border-r-0">
          <p className="eyebrow">Phone siren</p>
          <p className="mt-2 text-sm leading-relaxed text-mist-400">
            Rings the phone siren over the internet. Only works while the phone is online — stop it
            here, or with the siren code on the phone.
          </p>

          <button
            type="button"
            onClick={onSendAlert}
            disabled={alertDisabled}
            title={phoneOnline ? undefined : "Phone is offline — alert blocked"}
            className="btn-danger mt-4 h-14 w-full text-base"
          >
            <IconSiren className="h-5 w-5" />
            {alertBusy ? "Sending…" : !phoneOnline ? "Sound alert (phone offline)" : "Sound alert"}
          </button>

          {alertActive && (
            <>
              <button
                type="button"
                onClick={onStopAlert}
                disabled={stopDisabled}
                title={
                  !stopSupported
                    ? "This phone runs app 1.4.0 or older — stop the siren with the code on the phone."
                    : !phoneOnline
                      ? "Phone is offline — enter the siren code on the phone."
                      : undefined
                }
                className="btn-signal mt-2.5 h-12 w-full text-base"
              >
                <IconStop className="h-4 w-4" />
                {alertStopBusy ? "Stopping…" : "Stop sound"}
              </button>
              {!stopSupported && (
                <p className="mt-2 text-xs leading-relaxed text-warn">
                  Stop from the dashboard needs phone app 1.4.1. On this phone, enter the siren
                  code on the Notes PIN screen (or text STOP {sirenPin}).
                </p>
              )}
            </>
          )}

          <div className="mt-3 min-h-[44px] text-sm leading-relaxed">
            {!phoneOnline ? (
              <>
                <p className="flex items-start gap-2 font-medium text-warn">
                  <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  Blocked — phone is offline
                </p>
                <div className="mt-2.5 rounded-xl border border-warn-line bg-warn-soft p-3.5 text-xs leading-relaxed text-mist-200">
                  {triggers?.sms === false ? (
                    <>
                      Phone is offline and its SMS trigger is NOT set up — internet commands
                      cannot reach it. On the phone: tap the “Notes” title 4 times → Offline SMS
                      trigger → Set up → allow restricted settings once.
                    </>
                  ) : (
                    <>
                      Phone is offline — internet commands cannot reach it. Offline trigger: text{" "}
                      <span className="cmd">RING</span> (or{" "}
                      <span className="cmd">RING {sirenPin}</span>) to the phone — SMS needs no
                      internet.
                    </>
                  )}
                </div>
                {alertActive && (
                  <p className="mt-2 text-xs leading-relaxed text-warn">
                    The siren stays ringing until someone enters the siren code on the phone’s PIN
                    screen (or texts STOP {sirenPin} to the phone).
                  </p>
                )}
              </>
            ) : alertActive && alertStopBusy ? (
              <p className="text-signal">Stop sent — waiting for the phone to go silent.</p>
            ) : alertState?.status === "ringing" ? (
              <p className="text-danger">
                Ringing on the phone.{" "}
                {stopSupported
                  ? "Tap Stop sound above — or type the siren code on the phone."
                  : "It keeps ringing until the siren code is typed on the phone."}
              </p>
            ) : alertState?.status === "pending" ? (
              <p className="text-warn">Sent — waiting for the phone to start ringing.</p>
            ) : alertState?.status === "seen" ? (
              <p className="text-signal">
                {alertState.errorCode === "REMOTE_STOP"
                  ? "Stopped from the dashboard. The phone is silent."
                  : "The phone confirmed the last alert and stopped ringing."}
              </p>
            ) : (
              <p className="text-mist-400">
                {stopSupported
                  ? "Ready. The phone rings until you tap Stop sound here or enter the siren code on it."
                  : "Ready. The phone rings until the siren code is entered on it."}
              </p>
            )}
          </div>

          <div className="mt-4 border-t border-line pt-4">
            {soundReady ? (
              <p className="flex items-center gap-2 text-xs text-signal">
                <IconBell className="h-3.5 w-3.5" />
                PC alarm sound ready — a phone-requested alarm can ring on this computer.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={onEnablePcSound}
                  className="btn-warn h-10 min-h-0 self-start px-3 text-xs"
                >
                  <IconBell className="h-3.5 w-3.5" />
                  Enable PC alarm sound
                </button>
                <p className="text-xs leading-relaxed text-mist-500">
                  Needed once per browser tab so a phone-requested alarm can ring here.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Siren code + SMS column */}
        <div className="min-w-0 p-5 sm:p-6">
          <p className="eyebrow">Siren code</p>
          <form onSubmit={submitPin} className="mt-2.5 flex flex-wrap items-end gap-2.5">
            <label className="min-w-0 flex-1 basis-36">
              <span className="mb-1.5 block text-xs text-mist-400">
                Siren code (4 digits) — stops the siren
              </span>
              <input
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                placeholder="0000"
                value={pinInput}
                onChange={(e) => onPinInput(e.target.value.replace(/\D/g, ""))}
                className="field h-12 text-center font-mono text-2xl tracking-[0.45em] placeholder:text-mist-600 sm:text-2xl"
              />
            </label>
            <button type="submit" className="btn-signal h-12 px-5">
              Save code
            </button>
          </form>

          <p className="mt-3 text-xs text-mist-400">
            Active code{" "}
            <span className="cmd text-[13px] tracking-[0.25em] text-signal">{sirenPin}</span>
            {isDefaultPin && <span className="ml-2 text-warn">default — set your own</span>}
          </p>

          <div className="mt-4 rounded-xl border border-line bg-ink-950 p-3.5">
            <p className="eyebrow flex items-center gap-1.5">
              <IconMessage className="h-3.5 w-3.5" />
              Offline SMS commands
            </p>
            <dl className="mt-2.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-mist-400">Start the siren</dt>
                <dd className="text-right">
                  <span className="cmd">RING</span> <span className="text-mist-600">or</span>{" "}
                  <span className="cmd">RING {sirenPin}</span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-mist-400">Stop the siren</dt>
                <dd className="text-right">
                  <span className="cmd">STOP {sirenPin}</span>
                </dd>
              </div>
            </dl>
            <p className="mt-2.5 text-[11px] leading-relaxed text-mist-500">
              Text these to the phone — SMS works with no internet. The siren keeps ringing until
              the code is typed on the phone.
            </p>
          </div>

          <dl className="mt-4 space-y-3.5 border-t border-line pt-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-mist-400">Last SMS seen by phone</dt>
              <dd className="min-w-0 text-right">
                {smsDebug?.at ? (
                  <span
                    className={`break-words font-mono ${
                      smsDebug.result?.includes("OK") ? "text-signal" : "text-warn"
                    }`}
                  >
                    {smsDebug.result} · {smsDebug.body || "—"} · {ago(smsDebug.at, now)}
                  </span>
                ) : (
                  <span className="text-warn">none yet</span>
                )}
                <span className="mt-0.5 block text-[11px] text-mist-500">
                  {smsDebug?.at ? "syncs after reconnect" : "no SMS has reached the app yet"}
                </span>
              </dd>
            </div>
            <div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-mist-400">Offline SMS trigger</dt>
                <dd className="min-w-0 text-right">
                  {triggers === null ? (
                    <span className="text-warn">Not reported yet</span>
                  ) : triggers.sms ? (
                    <span className="inline-flex items-center gap-1 font-medium text-signal">
                      <IconCheck className="h-3.5 w-3.5" />
                      Ready
                    </span>
                  ) : (
                    <span className="text-warn">Not active</span>
                  )}
                </dd>
              </div>
              {triggers === null && (
                <dd className="mt-1 text-[11px] leading-relaxed text-mist-500">
                  Open the app on the phone once so it can report its state.
                </dd>
              )}
              {triggers && !triggers.sms && (
                <dd className="mt-1.5 rounded-lg border border-warn-line bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
                  On the phone: tap “Notes” 4 times → Offline SMS trigger → Set up → allow
                  restricted settings once.
                </dd>
              )}
            </div>
          </dl>
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* 04 Location diagnostics                                             */
/* ------------------------------------------------------------------ */

function DiagItem({
  label,
  value,
  tone = "neutral",
  wide = false,
}: {
  label: string;
  value: string;
  tone?: Tone;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "min-w-0 sm:col-span-2 lg:col-span-3" : "min-w-0"}>
      <dt className="eyebrow">{label}</dt>
      <dd className={`mt-1 break-words font-mono text-[13px] leading-relaxed ${toneText[tone]}`}>
        {value}
      </dd>
    </div>
  );
}

function buildDiagItems(
  locDebug: LocDebug,
  now: number,
  mode: string | undefined,
  liveActive: boolean
) {
  const items: { label: string; value: string; tone?: Tone; wide?: boolean }[] = [];
  // Older APKs (1.3.x and earlier) ran an always-on location service whose
  // presence mode was idle / moving / live. The 1.4 app is on demand, so the
  // only time its location service exists is a short Live mode window.
  const legacyAlwaysOn = mode === "idle" || mode === "moving";

  items.push({
    label: "Location service",
    value: locDebug.alive
      ? legacyAlwaysOn
        ? "Always-on service (old app)"
        : "Live session running"
      : liveActive
        ? locDebug.destroyedAt
          ? `Not running — stopped ${ago(locDebug.destroyedAt, now)}`
          : "Not started yet"
        : locDebug.destroyedAt
          ? `Idle — stopped ${ago(locDebug.destroyedAt, now)}`
          : "Idle — not running",
    tone: locDebug.alive ? (legacyAlwaysOn ? "warn" : "signal") : liveActive ? "warn" : "neutral",
  });

  items.push({
    label: "Background location",
    value:
      locDebug.bgLocation === undefined
        ? "Not reported (app older than 1.4)"
        : locDebug.bgLocation
          ? "Allow all the time"
          : "While app open only",
    tone: locDebug.bgLocation === undefined ? "neutral" : locDebug.bgLocation ? "signal" : "warn",
  });

  items.push({
    label: "Last request",
    value: !locDebug.lastAttemptAt
      ? "None yet"
      : locDebug.lastAttemptOk
        ? `Done ${ago(locDebug.lastAttemptAt, now)} · ${locDebug.lastAttemptSrc ?? locDebug.fixSrc ?? "fix"}`
        : locDebug.lastAttemptCode === "running"
          ? `Running · started ${ago(locDebug.lastAttemptAt, now)}`
          : `${locDebug.lastAttemptCode ?? "Failed"} · ${ago(locDebug.lastAttemptAt, now)}`,
    tone: !locDebug.lastAttemptAt
      ? "neutral"
      : locDebug.lastAttemptOk
        ? "signal"
        : locDebug.lastAttemptCode === "running"
          ? "warn"
          : "danger",
  });

  items.push({
    label: "Permission",
    value: locDebug.fine ? "Fine" : locDebug.coarse ? "Coarse only" : "Missing",
    tone: locDebug.fine ? "signal" : locDebug.coarse ? "warn" : "danger",
  });

  items.push({
    label: "Phone Location switch",
    value:
      locDebug.locationEnabled === false ? "OFF" : locDebug.locationEnabled ? "On" : "Unknown",
    tone:
      locDebug.locationEnabled === false ? "danger" : locDebug.locationEnabled ? "signal" : "neutral",
  });

  items.push({
    label: "Provider",
    value:
      locDebug.fusedOk === false
        ? locDebug.platformFallback
          ? "Fused unavailable — platform fallback"
          : "Fused unavailable"
        : locDebug.platformFallback
          ? "Platform GPS fallback"
          : "Fused (OK)",
    tone:
      locDebug.fusedOk === false
        ? locDebug.platformFallback
          ? "warn"
          : "danger"
        : locDebug.platformFallback
          ? "warn"
          : "signal",
  });

  if (locDebug.requestError) {
    items.push({ label: "Request error", value: locDebug.requestError, tone: "danger", wide: true });
  } else if (locDebug.requestOk) {
    items.push({
      label: "Request",
      value: `Sent ${ago(locDebug.requestAt, now)} (${locDebug.mode ?? (legacyAlwaysOn ? mode : "live")}, ${Math.round((locDebug.intervalMs ?? 0) / 1000)}s)`,
      tone: "neutral",
    });
  } else if (!locDebug.alive || legacyAlwaysOn) {
    items.push({
      label: "Request",
      value: legacyAlwaysOn ? "Not sent yet" : "None — idle",
      tone: legacyAlwaysOn ? "warn" : "neutral",
    });
  }

  items.push({
    label: "Fixes received",
    value: locDebug.fixCount
      ? `${locDebug.fixCount} — last ${ago(locDebug.fixAt, now)} (${locDebug.fixProvider ?? "?"} ±${Math.round(locDebug.fixAcc ?? 0)} m${locDebug.fixSrc ? ` · ${locDebug.fixSrc}` : ""})`
      : "None yet",
    tone: locDebug.fixCount ? "signal" : "warn",
  });

  if (locDebug.fgError) {
    items.push({
      label: "Foreground start",
      value: locDebug.fgError,
      tone: "danger",
      wide: true,
    });
  }

  items.push({
    label: "Battery optimisation",
    value:
      locDebug.ignoringBatteryOpt === true
        ? "Unrestricted"
        : locDebug.ignoringBatteryOpt === false
          ? "May be limited"
          : "Unknown",
    tone:
      locDebug.ignoringBatteryOpt === true
        ? "signal"
        : locDebug.ignoringBatteryOpt === false
          ? "warn"
          : "neutral",
  });

  if (locDebug.lastError) {
    items.push({
      label: `Last error (${ago(locDebug.lastErrorAt, now)})`,
      value: locDebug.lastError,
      tone: "danger",
      wide: true,
    });
  }

  return items;
}

function DiagnosticsPanel({
  locDebug,
  locProblem,
  debugError,
  now,
  mode,
  liveActive,
}: {
  locDebug: LocDebug | null;
  locProblem: string | null;
  debugError: DashboardModel["debugError"];
  now: number;
  mode?: string;
  liveActive: boolean;
}) {
  return (
    <Panel className="mt-5">
      <details open={Boolean(locProblem)} className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-4 transition-colors hover:bg-ink-850 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-baseline gap-2 sm:gap-2.5">
            <span className="shrink-0 font-mono text-[11px] tracking-[0.18em] text-signal">04</span>
            <span className="font-mono text-[10px] font-medium uppercase leading-relaxed tracking-[0.12em] text-mist-300 sm:text-[11px] sm:tracking-[0.2em]">
              Location diagnostics from the phone
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {locProblem ? (
              <Chip tone="warn">Needs attention</Chip>
            ) : (
              <span className="hidden sm:inline-flex">
                <Chip tone="neutral">Details</Chip>
              </span>
            )}
            <IconChevronDown className="h-4 w-4 text-mist-400 transition-transform duration-200 group-open:rotate-180" />
          </span>
        </summary>

        <div className="border-t border-line px-5 py-5 sm:px-6">
          {locProblem && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-sm leading-relaxed text-warn">
              <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0">{locProblem}</p>
            </div>
          )}
          {debugError?.message && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm leading-relaxed text-danger">
              <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0 break-words">
                Last app error ({ago(debugError.ts, now)}): {debugError.message}
              </p>
            </div>
          )}

          {locDebug ? (
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              {buildDiagItems(locDebug, now, mode, liveActive).map((item) => (
                <DiagItem key={item.label} {...item} />
              ))}
            </dl>
          ) : (
            <p className="text-sm text-mist-400">
              The phone has not sent diagnostics yet. They appear after sharing is switched on
              once.
            </p>
          )}
        </div>
      </details>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Pairing (no device yet)                                             */
/* ------------------------------------------------------------------ */

function PairingView({
  code,
  onCodeChange,
  busy,
  onPair,
  adding = false,
  onCancel,
}: {
  code: string;
  onCodeChange: (value: string) => void;
  busy: boolean;
  onPair: () => void;
  adding?: boolean;
  onCancel?: () => void;
}) {
  const steps: [string, string, string][] = [
    ["01", "Open Notes", "Open the Notes app on the phone."],
    ["02", "Tap the title ×4", "Tap the “Notes” title 4 times quickly to open the hidden panel."],
    ["03", "Enter the code", "Type the 6-digit code shown on the phone into the box below."],
  ];

  return (
    <div className="mx-auto w-full max-w-3xl pt-2 sm:pt-8">
      <section className="panel relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-28 -top-28 h-80 w-80 opacity-80"
        >
          <div className="absolute inset-0 rounded-full border border-line" />
          <div className="absolute inset-[18%] rounded-full border border-line" />
          <div className="absolute inset-[36%] rounded-full border border-signal-line" />
          <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-signal shadow-[0_0_16px_rgba(95,227,161,0.9)]" />
        </div>

        <div className="relative p-6 sm:p-9 lg:p-11">
          <p className="eyebrow flex items-center gap-2 text-signal">
            <IconLock className="h-3.5 w-3.5" />
            {adding ? "Setup · add phone" : "Setup · pair a phone"}
          </p>
          <h1 className="mt-3 font-display text-4xl leading-[1] text-mist-50 sm:text-5xl">
            {adding ? "Add another phone" : "Pair your phone"}
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-mist-300 sm:text-[15px]">
            {adding
              ? "Get the 6-digit code from the hidden Notes panel on the new phone and enter it below. Every phone already linked here stays connected."
              : "No device is linked yet. The pairing code lives behind the hidden panel in Notes — nothing on the cover screen shows it."}
          </p>

          <ol className="mt-7 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
            {steps.map(([n, title, detail]) => (
              <li key={n} className="bg-ink-900 p-4">
                <p className="font-mono text-[11px] tracking-[0.18em] text-signal">{n}</p>
                <p className="mt-2 text-sm font-semibold text-mist-50">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-mist-400">{detail}</p>
              </li>
            ))}
          </ol>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onPair();
            }}
            className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <label className="min-w-0 flex-1">
              <span className="mb-1.5 block text-xs text-mist-400">6-digit code from the phone</span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(e) => onCodeChange(e.target.value.replace(/\D/g, ""))}
                className="field h-14 text-center font-mono text-2xl tracking-[0.45em] placeholder:text-mist-600 sm:text-2xl"
              />
            </label>
            <button type="submit" disabled={busy} className="btn-signal h-14 px-7 text-base">
              {busy ? "Pairing…" : adding ? "Add phone" : "Pair device"}
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="btn-ghost h-14 px-5 text-base"
              >
                Cancel
              </button>
            )}
          </form>
          <p className="mt-3 text-xs leading-relaxed text-mist-500">
            Single-use code · expires in 10 minutes · each phone pairs separately.
          </p>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile sticky emergency bar                                         */
/* ------------------------------------------------------------------ */

function MobileAlertBar({
  phoneOnline,
  alertBusy,
  alertState,
  alertStopBusy,
  stopSupported,
  now,
  onSendAlert,
  onStopAlert,
}: {
  phoneOnline: boolean;
  alertBusy: boolean;
  alertState: AlertState | null;
  alertStopBusy: boolean;
  stopSupported: boolean;
  now: number;
  onSendAlert: () => void;
  onStopAlert: () => void;
}) {
  const alertActive = alertState?.status === "ringing" || alertState?.status === "pending";
  const disabled = alertBusy || !phoneOnline || alertState?.status === "ringing";
  const stopDisabled = alertStopBusy || !phoneOnline || !stopSupported;
  const line = !phoneOnline
    ? "Blocked — phone is offline"
    : alertActive && alertStopBusy
      ? "Stop sent — waiting for the phone"
      : alertState
        ? alertSummary(alertState, now)
        : "Rings the phone siren";

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[rgba(5,8,13,0.92)] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl lg:hidden">
      <div className="mx-auto flex max-w-[1320px] items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{alertActive ? "Phone siren" : "Sound alert"}</p>
          <p
            className={`mt-0.5 truncate text-xs ${
              !phoneOnline
                ? "text-warn"
                : alertActive && !stopSupported
                  ? "text-warn"
                  : "text-mist-300"
            }`}
          >
            {line}
          </p>
        </div>
        {alertActive ? (
          <button
            type="button"
            onClick={onStopAlert}
            disabled={stopDisabled}
            title={
              !stopSupported
                ? "This phone runs app 1.4.0 or older — stop the siren with the code on the phone."
                : !phoneOnline
                  ? "Phone is offline — enter the siren code on the phone."
                  : undefined
            }
            className="btn-signal h-12 shrink-0 px-5 text-[15px]"
          >
            <IconStop className="h-[18px] w-[18px]" />
            {alertStopBusy ? "Stopping…" : "Stop sound"}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSendAlert}
            disabled={disabled}
            title={phoneOnline ? undefined : "Phone is offline — alert blocked"}
            className="btn-danger h-12 shrink-0 px-5 text-[15px]"
          >
            <IconSiren className="h-[18px] w-[18px]" />
            {alertBusy ? "Sending…" : phoneOnline ? "Sound alert" : "Phone offline"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* View                                                                */
/* ------------------------------------------------------------------ */

export function DashboardView({
  checking,
  deviceList,
  activeId,
  activeName,
  active,
  addingDevice,
  summaries,
  presence,
  listener,
  current,
  trail,
  policy,
  smsDebug,
  triggers,
  pcAlarm,
  sharingFlag,
  locDebug,
  debugError,
  alertState,
  alertStopBusy,
  locRequest,
  locSending,
  soundReady,
  now,
  showTrail,
  setShowTrail,
  code,
  setCode,
  pinInput,
  setPinInput,
  notice,
  noticeTone,
  dismissNotice,
  busy,
  alertBusy,
  onPair,
  onStartAddDevice,
  onCancelAddDevice,
  onSelectDevice,
  onRenameDevice,
  onUnpair,
  onSendAlert,
  onStopAlert,
  onSavePin,
  onGetLocation,
  onToggleLive,
  onStopPhoneAlarm,
  onEnablePcSound,
  onOpenPhotos,
  onSignOut,
}: DashboardViewProps) {
  if (checking) return <BootScreen />;

  const activeDevice = activeId ? deviceList.find((d) => d.id === activeId) ?? null : null;
  const hasDevice = Boolean(active && activeDevice);
  const showChrome = hasDevice && !addingDevice;
  const multiple = deviceList.length > 1;
  const deviceTabs: DeviceTab[] = deviceList.map((d) => {
    const summary = summaries[d.id];
    const p = summary?.presence;
    const online = Boolean(p?.online || summary?.listener?.online);
    const sharingOff = d.meta.sharing === false || p?.sharing === false || p?.mode === "off";
    return {
      id: d.id,
      name: deviceDisplayName(d, multiple),
      model: d.meta.model,
      online,
      battery: typeof p?.battery === "number" && p.battery >= 0 ? p.battery : null,
      sharingOff,
      lastSeen: p?.lastSeen ?? summary?.listener?.ts,
      alerting: pcAlarm?.deviceId === d.id,
    };
  });
  const phoneOnline = Boolean(presence.online || listener.online);
  // Sharing is "connected" only while the phone says so: meta/sharing=false,
  // presence.sharing=false or mode "off" all mean the phone stopped sharing.
  const sharingOn =
    sharingFlag !== false && presence.sharing !== false && presence.mode !== "off";

  const locProblem = (() => {
    if (!sharingOn || !locDebug) return null;
    if (locDebug.fgError) return `Location service could not start on the phone: ${locDebug.fgError}`;
    if (locDebug.requestError) return `Location request error: ${locDebug.requestError}`;
    if (locDebug.locationEnabled === false)
      return "The phone's own Location (GPS) switch is OFF in system settings.";
    if (locDebug.lastError) return `Location error: ${locDebug.lastError}`;
    return null;
  })();

  const stale = (() => {
    const t = current?.at ?? current?.ts;
    return !t || now - t > STALE_MS;
  })();

  const sirenPin = policy.sirenPin ?? "0000";
  const stopSupported = supportsRemoteStop(active);
  const liveActive = (policy.liveUntil ?? 0) > now;
  const liveMinutesLeft = Math.max(0, Math.round(((policy.liveUntil ?? 0) - now) / 60000));
  // App 1.3.x and older only ever reported "idle" / "moving" while its
  // always-on location service was running. App 1.4 reports "standby".
  const legacyAlwaysOn =
    sharingOn && !liveActive && (presence.mode === "idle" || presence.mode === "moving");
  const hasDiagnostics = Boolean(locProblem || locDebug || debugError?.message);

  return (
    <div className="relative flex min-h-screen flex-col">
      <Header
        hasDevice={hasDevice}
        soundReady={soundReady}
        onEnablePcSound={onEnablePcSound}
        onOpenPhotos={onOpenPhotos}
        onSignOut={onSignOut}
      />

      <main
        className={`mx-auto w-full max-w-[1320px] flex-1 px-4 pt-5 sm:px-6 sm:pt-6 lg:px-8 ${
          showChrome ? "pb-28 lg:pb-12" : "pb-12"
        }`}
      >
        {pcAlarm && (
          <section
            role="alert"
            aria-live="assertive"
            className="gd-rise sticky top-[72px] z-30 mb-4 overflow-hidden rounded-2xl border border-danger-line bg-[#1B0B0E]/95 shadow-alarm backdrop-blur-xl"
          >
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-danger-line bg-danger-soft text-danger">
                  <IconSiren className="h-5 w-5 animate-alarm-flash" />
                </span>
                <div className="min-w-0">
                  <p className="font-display text-[26px] leading-none text-mist-50 sm:text-[28px]">
                    Phone requested alarm
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-mist-300">
                    Received {ago(pcAlarm.at, now)} from {pcAlarm.name}.{" "}
                    {soundReady
                      ? "Ringing on this PC until you stop it (auto-stops after 2 minutes)."
                      : "PC sound is off — enable PC alarm sound to ring here."}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {!soundReady && (
                  <button
                    type="button"
                    onClick={onEnablePcSound}
                    className="btn-warn h-12 flex-1 sm:flex-none"
                  >
                    <IconBell className="h-4 w-4" />
                    Enable PC alarm sound
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopPhoneAlarm}
                  className="btn-danger h-12 flex-1 px-6 text-base sm:flex-none"
                >
                  Stop alarm
                </button>
              </div>
            </div>
          </section>
        )}

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className={`gd-rise mb-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm text-mist-100 ${
              noticeTone === "ok"
                ? "border-signal-line bg-signal-soft"
                : "border-danger-line bg-danger-soft"
            }`}
          >
            <span className={`mt-0.5 shrink-0 ${noticeTone === "ok" ? "text-signal" : "text-danger"}`}>
              {noticeTone === "ok" ? (
                <IconCheck className="h-4 w-4" />
              ) : (
                <IconAlert className="h-4 w-4" />
              )}
            </span>
            <p className="min-w-0 flex-1 break-words leading-relaxed">{notice}</p>
            <button
              type="button"
              onClick={dismissNotice}
              aria-label="Dismiss message"
              className="-m-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-mist-400 transition-colors hover:bg-ink-800 hover:text-mist-50"
            >
              <IconX className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {showChrome && multiple && (
          <div className="mb-4">
            <DeviceSwitcher
              tabs={deviceTabs}
              activeId={activeId}
              onSelect={onSelectDevice}
              onAdd={onStartAddDevice}
              now={now}
            />
          </div>
        )}

        {!hasDevice || !active || !activeDevice ? (
          <PairingView code={code} onCodeChange={setCode} busy={busy} onPair={onPair} />
        ) : addingDevice ? (
          <PairingView
            adding
            code={code}
            onCodeChange={setCode}
            busy={busy}
            onPair={onPair}
            onCancel={onCancelAddDevice}
          />
        ) : (
          <>
            <Masthead
              deviceId={activeDevice.id}
              active={active}
              name={activeName}
              label={activeDevice.label}
              onRename={(label) => onRenameDevice(activeDevice.id, label)}
              onAddPhone={onStartAddDevice}
              presence={presence}
              listener={listener}
              phoneOnline={phoneOnline}
              sharingOn={sharingOn}
              liveActive={liveActive}
              liveMinutesLeft={liveMinutesLeft}
              legacyAlwaysOn={legacyAlwaysOn}
              current={current}
              stale={stale}
              now={now}
            />

            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="flex min-w-0 flex-col gap-5 lg:col-span-7 xl:col-span-8">
                <LocationPanel
                  sharingOn={sharingOn}
                  current={current}
                  trail={trail}
                  showTrail={showTrail}
                  onShowTrailChange={setShowTrail}
                  stale={stale}
                  now={now}
                  locProblem={locProblem}
                  liveActive={liveActive}
                  legacyAlwaysOn={legacyAlwaysOn}
                  phoneOnline={phoneOnline}
                  locRequest={locRequest}
                  locSending={locSending}
                  onGetLocation={onGetLocation}
                />
                {sharingOn && (
                  <OnDemandPanel
                    liveActive={liveActive}
                    liveMinutesLeft={liveMinutesLeft}
                    legacyAlwaysOn={legacyAlwaysOn}
                    phoneOnline={phoneOnline}
                    bgLocation={locDebug ? (locDebug.bgLocation ?? null) : null}
                    onToggleLive={onToggleLive}
                  />
                )}
              </div>

              <div className="min-w-0 lg:col-span-5 xl:col-span-4">
                <AlertPanel
                  phoneOnline={phoneOnline}
                  alertBusy={alertBusy}
                  alertState={alertState}
                  alertStopBusy={alertStopBusy}
                  stopSupported={stopSupported}
                  soundReady={soundReady}
                  sirenPin={sirenPin}
                  isDefaultPin={!policy.sirenPin}
                  pinInput={pinInput}
                  onPinInput={setPinInput}
                  onSavePin={onSavePin}
                  onSendAlert={onSendAlert}
                  onStopAlert={onStopAlert}
                  onEnablePcSound={onEnablePcSound}
                  triggers={triggers}
                  smsDebug={smsDebug}
                  now={now}
                />
              </div>
            </div>

            {sharingOn && hasDiagnostics && (
              <DiagnosticsPanel
                locDebug={locDebug}
                locProblem={locProblem}
                debugError={debugError}
                now={now}
                mode={presence.mode}
                liveActive={liveActive}
              />
            )}

            <footer className="mt-6 flex flex-col gap-4 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-xl text-xs leading-relaxed text-mist-500">
                {multiple ? (
                  <>
                    Unpairing <span className="text-mist-300">{activeName}</span> clears its shared
                    data on this console and asks that phone to forget the link and show a new
                    pairing code. Other phones stay linked.
                  </>
                ) : (
                  "Unpairing clears the shared data on this console and asks the phone to forget the link and show a new pairing code."
                )}
              </p>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {!multiple && (
                  <button
                    type="button"
                    onClick={onStartAddDevice}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-mist-300 transition-colors hover:border-signal-line hover:bg-signal-soft hover:text-signal"
                  >
                    <IconPlus className="h-4 w-4" />
                    Add phone
                  </button>
                )}
                <button
                  type="button"
                  onClick={onUnpair}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-mist-400 transition-colors hover:border-danger-line hover:bg-danger-soft hover:text-danger"
                >
                  <IconUnlink className="h-4 w-4" />
                  {multiple ? "Unpair this phone" : "Unpair device / start fresh"}
                </button>
              </div>
            </footer>
          </>
        )}
      </main>

      {showChrome && (
        <MobileAlertBar
          phoneOnline={phoneOnline}
          alertBusy={alertBusy}
          alertState={alertState}
          alertStopBusy={alertStopBusy}
          stopSupported={stopSupported}
          now={now}
          onSendAlert={onSendAlert}
          onStopAlert={onStopAlert}
        />
      )}
    </div>
  );
}
