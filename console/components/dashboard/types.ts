export type Meta = {
  name?: string;
  model?: string;
  sharing?: boolean;
  appVersion?: string;
  versionCode?: number;
  sdkInt?: number;
};

export type Presence = {
  online?: boolean;
  lastSeen?: number;
  battery?: number;
  charging?: boolean;
  net?: string;
  mode?: string;
  sharing?: boolean;
};

export type ListenerState = { online?: boolean; ts?: number };

export type Current = { lat: number; lng: number; acc?: number; ts?: number; at?: number; provider?: string };

export type Policy = {
  intervalMs?: number;
  distanceM?: number;
  liveUntil?: number;
  updatedAt?: number;
  sirenPin?: string;
};

export type SmsDebug = { at?: number; sender?: string; body?: string; result?: string };
export type Triggers = { sms?: boolean; at?: number };
export type PhoneAlert = { at?: number; status?: string; kind?: string; ackAt?: number };

/** One linked phone as shown in the console (label + order live in the owner's node). */
export type DeviceInfo = { id: string; meta: Meta; label: string | null; addedAt: number };

/** Tiny always-on status for the device switcher (presence + listener only). */
export type DeviceSummary = { presence?: Presence; listener?: ListenerState };

/** An active reverse-siren (phone asked the PC to ring). */
export type PcAlarm = { deviceId: string; at: number; name: string };

export type LocDebug = {
  alive?: boolean;
  at?: number;
  onCreateAt?: number;
  startAt?: number;
  requestAt?: number;
  requestOk?: boolean;
  requestError?: string;
  fgOk?: boolean;
  fgError?: string;
  fine?: boolean;
  coarse?: boolean;
  locationEnabled?: boolean;
  gpsEnabled?: boolean;
  networkEnabled?: boolean;
  ignoringBatteryOpt?: boolean;
  available?: boolean;
  fixAt?: number;
  fixCount?: number;
  fixProvider?: string;
  fixAcc?: number;
  initialSource?: string;
  lastError?: string;
  lastErrorAt?: number;
  destroyedAt?: number;
  normalStop?: boolean;
  taskRemovedAt?: number;
  mode?: string;
  intervalMs?: number;
  platformFallback?: boolean;
  platformProviders?: string;
  fusedOk?: boolean;
  version?: string;
};

export type DebugError = { message?: string; ts?: number; version?: string };

export type AlertState = { status: string; sentAt: number };

export const STALE_MS = 45 * 60 * 1000;

export type Cadence = {
  key: string;
  name: string;
  detail: string;
  intervalMs: number;
  distanceM: number;
};

/** Ordered faster -> balanced -> saver. The default (no policy yet) is "balanced". */
export const CADENCES: Cadence[] = [
  { key: "faster", name: "Faster", detail: "1 min moving · 5 min idle", intervalMs: 60_000, distanceM: 25 },
  { key: "balanced", name: "Balanced", detail: "2 min moving · 10 min idle", intervalMs: 120_000, distanceM: 50 },
  { key: "saver", name: "Battery saver", detail: "5 min moving · 20 min idle", intervalMs: 300_000, distanceM: 100 },
];

export const DEFAULT_CADENCE_INDEX = 1;
