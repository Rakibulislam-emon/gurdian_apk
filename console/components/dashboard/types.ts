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
  /** "Allow all the time" location granted (new app only). */
  bgLocation?: boolean;
  /** True while the Notes screen is visible on the phone (new app only). */
  appVisible?: boolean;
  locationEnabled?: boolean;
  gpsEnabled?: boolean;
  networkEnabled?: boolean;
  ignoringBatteryOpt?: boolean;
  available?: boolean;
  fixAt?: number;
  fixCount?: number;
  fixProvider?: string;
  fixAcc?: number;
  /** "now" (one-shot request) or "live" (Live mode session). */
  fixSrc?: string;
  initialSource?: string;
  /** Latest "Get location now" attempt: running / ok / failure code. */
  lastAttemptAt?: number;
  lastAttemptOk?: boolean;
  lastAttemptCode?: string;
  lastAttemptSrc?: string;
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

/** Latest `alert` command. `errorCode` "REMOTE_STOP" means stopped from the dashboard. */
export type AlertState = { id: string; status: string; sentAt: number; errorCode?: string };

/** A `location_now` command as written back by the phone. */
export type LocationRequestState = {
  id: string;
  status: string;
  errorCode?: string;
  createdAt: number;
  expiresAt?: number;
};

export const STALE_MS = 45 * 60 * 1000;

/** Live mode window written by the console (`policy.liveUntil`). */
export const LIVE_MINUTES = 30;
