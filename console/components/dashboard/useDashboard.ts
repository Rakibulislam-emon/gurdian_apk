"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { get, onValue, ref, remove, set, update } from "firebase/database";
import { auth, db } from "@/lib/firebase";
import type { TrailPoint } from "@/components/DeviceMap";
import {
  CADENCES,
  type AlertState,
  type Current,
  type DebugError,
  type ListenerState,
  type LocDebug,
  type Meta,
  type PhoneAlert,
  type Policy,
  type Presence,
  type SmsDebug,
  type Triggers,
} from "./types";

/**
 * All data + side effects for the dashboard. Kept free of markup so the view
 * stays presentational. Every Firebase path and guard is unchanged from the
 * pre-redesign page.
 */
export function useDashboard() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [devices, setDevices] = useState<Record<string, Meta>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [presence, setPresence] = useState<Presence>({});
  const [listener, setListener] = useState<ListenerState>({});
  const [current, setCurrent] = useState<Current | null>(null);
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const [policy, setPolicy] = useState<Policy>({});
  const [smsDebug, setSmsDebug] = useState<SmsDebug | null>(null);
  const [triggers, setTriggers] = useState<Triggers | null>(null);
  const [code, setCode] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"ok" | "err">("ok");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [showTrail, setShowTrail] = useState(true);
  const [alertState, setAlertState] = useState<AlertState | null>(null);
  const [alertBusy, setAlertBusy] = useState(false);
  const [phoneAlert, setPhoneAlert] = useState<PhoneAlert | null>(null);
  const [sharingFlag, setSharingFlag] = useState<boolean | null>(null);
  const [locDebug, setLocDebug] = useState<LocDebug | null>(null);
  const [debugError, setDebugError] = useState<DebugError | null>(null);
  const [pcAlarmActive, setPcAlarmActive] = useState(false);
  const [soundReady, setSoundReady] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const alarmNodesRef = useRef<{ stop: () => void } | null>(null);
  const activeAlertAtRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Show the code currently stored on the phone's policy.
  useEffect(() => {
    if (policy.sirenPin) setPinInput(policy.sirenPin);
  }, [policy.sirenPin]);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (!u) router.replace("/login");
      else setUser(u);
      setChecking(false);
    });
  }, [router]);

  // device list
  useEffect(() => {
    if (!user) return;
    const devicesRef = ref(db, `users/${user.uid}/devices`);
    const unsub = onValue(devicesRef, async (snap) => {
      const ids = Object.keys((snap.val() as Record<string, boolean> | null) ?? {});
      const entries = await Promise.all(
        ids.map(async (id) => {
          const metaSnap = await get(ref(db, `devices/${id}/meta`));
          return [id, (metaSnap.val() ?? {}) as Meta] as const;
        })
      );
      setDevices(Object.fromEntries(entries));
      setSelected((prev) => (prev && ids.includes(prev) ? prev : ids[0] ?? null));
    });
    return unsub;
  }, [user]);

  // selected device telemetry
  useEffect(() => {
    if (!selected) {
      setPresence({});
      setListener({});
      setCurrent(null);
      setTrail([]);
      setPolicy({});
      setSmsDebug(null);
      setTriggers(null);
      setPhoneAlert(null);
      setSharingFlag(null);
      setLocDebug(null);
      setDebugError(null);
      return;
    }
    const base = `devices/${selected}`;
    const unsubscribers = [
      onValue(ref(db, `${base}/meta/sharing`), (s) => setSharingFlag(s.exists() ? s.val() === true : null)),
      onValue(ref(db, `${base}/presence`), (s) => setPresence((s.val() ?? {}) as Presence)),
      onValue(ref(db, `${base}/listener`), (s) => setListener((s.val() ?? {}) as ListenerState)),
      onValue(ref(db, `${base}/location/current`), (s) => setCurrent((s.val() ?? null) as Current | null)),
      onValue(ref(db, `${base}/policy`), (s) => setPolicy((s.val() ?? {}) as Policy)),
      onValue(ref(db, `${base}/debug/lastSms`), (s) => setSmsDebug((s.val() ?? null) as SmsDebug | null)),
      onValue(ref(db, `${base}/debug/triggers`), (s) => setTriggers((s.val() ?? null) as Triggers | null)),
      onValue(ref(db, `${base}/debug/location`), (s) => setLocDebug((s.val() ?? null) as LocDebug | null)),
      onValue(ref(db, `${base}/debug/lastError`), (s) => setDebugError((s.val() ?? null) as DebugError | null)),
      onValue(ref(db, `${base}/phoneAlert`), (s) => setPhoneAlert((s.val() ?? null) as PhoneAlert | null)),
      onValue(ref(db, `${base}/commands`), (s) => {
        const list = Object.values((s.val() ?? {}) as Record<string, { type?: string; status?: string; createdAt?: number }>);
        const alerts = list.filter((c) => c.type === "alert").sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        const latest = alerts[0];
        setAlertState(latest ? { status: latest.status ?? "pending", sentAt: latest.createdAt ?? 0 } : null);
      }),
    ];
    return () => unsubscribers.forEach((u) => u());
  }, [selected]);

  // trail is loaded periodically rather than streamed — keeps egress low
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    async function load() {
      const snap = await get(ref(db, `devices/${selected}/location/trail`));
      if (cancelled) return;
      const value = (snap.val() ?? {}) as Record<string, TrailPoint>;
      const points = Object.values(value)
        .filter((p) => typeof p?.lat === "number" && typeof p?.lng === "number")
        .sort((a, b) => (a.at ?? a.ts ?? 0) - (b.at ?? b.ts ?? 0));
      setTrail(points);
    }
    load();
    pollRef.current = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [selected]);

  const showNotice = useCallback((message: string, tone: "ok" | "err") => {
    setNotice(message);
    setNoticeTone(tone);
  }, []);

  const dismissNotice = useCallback(() => setNotice(""), []);

  // ---- Reverse siren: phone -> PC alarm ----------------------------------
  // The phone writes devices/{id}/phoneAlert {at, status:"pending"}. The PC
  // rings only for fresh alerts (<=60 s old) and stops on button or after 2 min.
  const stopPcTone = useCallback(() => {
    const current = alarmNodesRef.current;
    if (!current) return;
    alarmNodesRef.current = null;
    current.stop();
  }, []);

  const startPcTone = useCallback(() => {
    stopPcTone();
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state !== "running") return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(760, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    let high = false;
    const warble = window.setInterval(() => {
      high = !high;
      try {
        osc.frequency.setTargetAtTime(high ? 1020 : 720, ctx.currentTime, 0.015);
      } catch {
        /* context closed */
      }
    }, 360);
    alarmNodesRef.current = {
      stop: () => {
        window.clearInterval(warble);
        try {
          gain.gain.cancelScheduledValues(ctx.currentTime);
          gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
        } catch {
          /* context closed */
        }
        window.setTimeout(() => {
          try {
            osc.stop();
            osc.disconnect();
            gain.disconnect();
          } catch {
            /* already stopped */
          }
        }, 140);
      },
    };
  }, [stopPcTone]);

  const enablePcSound = useCallback(async () => {
    let ctx = audioCtxRef.current;
    if (!ctx) {
      ctx = new AudioContext();
      audioCtxRef.current = ctx;
    }
    try {
      await ctx.resume();
    } catch {
      /* browser refused audio */
    }
    if (ctx.state === "running") {
      setSoundReady(true);
      if (activeAlertAtRef.current !== null) startPcTone();
    }
  }, [startPcTone]);

  function stopPhoneAlarm(ackBy: string) {
    const at = activeAlertAtRef.current;
    stopPcTone();
    if (autoStopRef.current) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    activeAlertAtRef.current = null;
    setPcAlarmActive(false);
    if (selected && at !== null) {
      void update(ref(db, `devices/${selected}/phoneAlert`), {
        status: "seen",
        ackAt: Date.now(),
        ackBy,
      }).catch(() => {});
    }
  }

  useEffect(() => {
    if (!selected || !phoneAlert || phoneAlert.status !== "pending") {
      if (activeAlertAtRef.current !== null) {
        stopPcTone();
        if (autoStopRef.current) {
          window.clearTimeout(autoStopRef.current);
          autoStopRef.current = null;
        }
        activeAlertAtRef.current = null;
        setPcAlarmActive(false);
      }
      return;
    }
    const at = phoneAlert.at ?? 0;
    if (!at) return;
    if (Date.now() - at > 60_000) {
      // Triggered while the phone was offline / arrived too late: never ring late.
      void update(ref(db, `devices/${selected}/phoneAlert`), { status: "expired" }).catch(() => {});
      return;
    }
    if (activeAlertAtRef.current === at) return;
    activeAlertAtRef.current = at;
    setPcAlarmActive(true);
    startPcTone();
    if (autoStopRef.current) window.clearTimeout(autoStopRef.current);
    autoStopRef.current = window.setTimeout(() => {
      stopPcTone();
      activeAlertAtRef.current = null;
      setPcAlarmActive(false);
      void update(ref(db, `devices/${selected}/phoneAlert`), {
        status: "seen",
        ackAt: Date.now(),
        ackBy: "auto",
      }).catch(() => {});
    }, 120_000);
  }, [phoneAlert, selected, startPcTone, stopPcTone]);

  useEffect(() => {
    return () => {
      stopPcTone();
      if (autoStopRef.current) window.clearTimeout(autoStopRef.current);
      activeAlertAtRef.current = null;
    };
  }, [stopPcTone]);

  async function claim() {
    const cleaned = code.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      showNotice("Enter the 6-digit code shown on the phone.", "err");
      return;
    }
    if (!user) return;
    setBusy(true);
    try {
      const pairing = (await get(ref(db, `pairing/${cleaned}`))).val() as
        | { deviceId?: string; used?: boolean; expiresAt?: number }
        | null;
      if (!pairing) throw new Error("Code not found — check the phone screen.");
      if (pairing.used) throw new Error("That code was already used.");
      if (pairing.expiresAt && pairing.expiresAt < Date.now())
        throw new Error("Code expired — reopen the app on the phone.");
      if (!pairing.deviceId) throw new Error("Pairing record is incomplete.");
      await set(ref(db, `users/${user.uid}/devices/${pairing.deviceId}`), true);
      // Proof of pairing the phone can trust; a console reset removes it, which
      // makes the app return to pairing mode instead of showing "linked" forever.
      await set(ref(db, `devices/${pairing.deviceId}/pairedAt`), Date.now());
      await update(ref(db, `pairing/${cleaned}`), { used: true });
      setCode("");
      showNotice("Device paired.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Pairing failed.", "err");
    } finally {
      setBusy(false);
    }
  }

  // One-device mode: unpairing the active phone returns the console to the
  // pairing screen. A command is sent first so the phone itself drops back to
  // pairing mode (clears shared data, stops services, shows a fresh code) —
  // removing only the console bookmark left the phone "linked" forever.
  async function unpair() {
    if (!selected || !user) return;
    if (!window.confirm("Unpair this phone? It will clear shared data, go offline and show a new pairing code.")) return;
    try {
      const cmd = crypto.randomUUID();
      await update(ref(db, `devices/${selected}/commands/${cmd}`), {
        type: "unpair",
        payload: {},
        status: "pending",
        createdAt: Date.now(),
      });
      await remove(ref(db, `users/${user.uid}/devices/${selected}`));
      setSelected(null);
      showNotice("Device unpaired. Enter the new code shown on the phone.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not unpair.", "err");
    }
  }

  async function nudge(deviceId: string, type: string, commandId?: string) {
    // Best effort: the RTDB command still stands if the push cannot be sent.
    try {
      await fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId, type, commandId }),
      });
    } catch {
      /* offline console — the phone will pick the command up on its own */
    }
  }

  async function sendAlert(deviceId: string) {
    if (alertBusy) return;
    // Never queue a siren while the phone is offline: it must not fire later
    // when the phone happens to reconnect. Offline ringing is SMS RING only.
    if (!(presence.online || listener.online)) {
      showNotice("Phone is offline — alert blocked. Use SMS RING to ring it offline.", "err");
      return;
    }
    if (alertState && (alertState.status === "ringing" || alertState.status === "pending")) {
      showNotice("An alert is already active.", "err");
      return;
    }
    setAlertBusy(true);
    try {
      const cmd = crypto.randomUUID();
      const t = Date.now();
      await update(ref(db, `devices/${deviceId}/commands/${cmd}`), {
        type: "alert",
        payload: {},
        status: "pending",
        createdAt: t,
        expiresAt: t + 60_000,
      });
      void nudge(deviceId, "alert", cmd);
      showNotice("Alert sent — waiting for the phone.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not send alert.", "err");
    } finally {
      setAlertBusy(false);
    }
  }

  async function savePin(deviceId: string) {
    const clean = pinInput.replace(/\D/g, "");
    if (!/^\d{4}$/.test(clean)) {
      showNotice("The siren code must be exactly 4 digits.", "err");
      return;
    }
    try {
      await update(ref(db, `devices/${deviceId}/policy`), {
        sirenPin: clean,
        updatedAt: Date.now(),
      });
      setPinInput(clean);
      showNotice(`Siren code saved: ${clean}. Entering it on the phone stops the siren.`, "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not save the siren code.", "err");
    }
  }

  async function saveCadence(index: number, deviceId: string) {
    const choice = CADENCES[index];
    if (!choice) return;
    try {
      await update(ref(db, `devices/${deviceId}/policy`), {
        intervalMs: choice.intervalMs,
        distanceM: choice.distanceM,
        updatedAt: Date.now(),
      });
      showNotice("Cadence updated.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not update cadence.", "err");
    }
  }

  async function toggleLive(deviceId: string, on: boolean) {
    try {
      await update(ref(db, `devices/${deviceId}/policy`), {
        liveUntil: on ? Date.now() + 30 * 60 * 1000 : 0,
        updatedAt: Date.now(),
      });
      showNotice(on ? "Live mode on for 30 minutes." : "Live mode off.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not change live mode.", "err");
    }
  }

  const active = selected ? devices[selected] : undefined;

  return {
    checking,
    devices,
    active,
    presence,
    listener,
    current,
    trail,
    policy,
    smsDebug,
    triggers,
    phoneAlert,
    sharingFlag,
    locDebug,
    debugError,
    alertState,
    pcAlarmActive,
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
    onPair: () => void claim(),
    onUnpair: () => void unpair(),
    onSendAlert: () => {
      if (selected) void sendAlert(selected);
    },
    onSavePin: () => {
      if (selected) void savePin(selected);
    },
    onSaveCadence: (index: number) => {
      if (selected) void saveCadence(index, selected);
    },
    onToggleLive: (on: boolean) => {
      if (selected) void toggleLive(selected, on);
    },
    onStopPhoneAlarm: () => stopPhoneAlarm("console"),
    onEnablePcSound: () => void enablePcSound(),
    onOpenPhotos: () => router.push("/dashboard/media"),
    onSignOut: () => void signOut(auth),
  };
}

export type DashboardModel = ReturnType<typeof useDashboard>;
