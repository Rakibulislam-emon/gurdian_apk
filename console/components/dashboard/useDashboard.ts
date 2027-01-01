"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { get, onValue, ref, remove, set, update } from "firebase/database";
import { auth, db } from "@/lib/firebase";
import type { TrailPoint } from "@/components/DeviceMap";
import {
  deviceDisplayName,
  parseDeviceEntries,
  readDeviceParam,
  writeDeviceParam,
} from "@/lib/devices";
import {
  LIVE_MINUTES,
  type AlertState,
  type Current,
  type DebugError,
  type DeviceInfo,
  type DeviceSummary,
  type ListenerState,
  type LocDebug,
  type LocationRequestState,
  type Meta,
  type PcAlarm,
  type PhoneAlert,
  type Policy,
  type Presence,
  type SmsDebug,
  type Triggers,
} from "./types";

/**
 * All data + side effects for the dashboard. Kept free of markup so the view
 * stays presentational. Every Firebase path and guard is the same as before
 * multi-device support; the only addition is a tiny per-phone summary
 * (presence/listener) and a per-phone `phoneAlert` listener so the PC alarm
 * rings no matter which linked phone is currently open.
 */
export function useDashboard() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [deviceList, setDeviceList] = useState<DeviceInfo[]>([]);
  const [devicesLoaded, setDevicesLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // Which phone the telemetry state below belongs to. Until the selection
  // effect rebinds it, the view treats telemetry as empty, so the frame right
  // after switching phones never shows the previous phone's numbers.
  const [boundDevice, setBoundDevice] = useState<string | null>(null);
  const [addingDevice, setAddingDevice] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, DeviceSummary>>({});
  const [phoneAlerts, setPhoneAlerts] = useState<Record<string, PhoneAlert | null>>({});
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
  const [alertStopBusy, setAlertStopBusy] = useState(false);
  const alertStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [locRequest, setLocRequest] = useState<LocationRequestState | null>(null);
  const [locSending, setLocSending] = useState(false);
  const [sharingFlag, setSharingFlag] = useState<boolean | null>(null);
  const [locDebug, setLocDebug] = useState<LocDebug | null>(null);
  const [debugError, setDebugError] = useState<DebugError | null>(null);
  const [pcAlarm, setPcAlarm] = useState<{ deviceId: string; at: number } | null>(null);
  const [soundReady, setSoundReady] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const alarmNodesRef = useRef<{ stop: () => void } | null>(null);
  const activeAlertRef = useRef<{ deviceId: string; at: number } | null>(null);
  // Alerts already stopped/expired in this tab. The DB write marking them
  // "seen" is async; this keeps a lingering "pending" snapshot from re-ringing.
  const handledAlertsRef = useRef<Set<string>>(new Set());
  const autoStopRef = useRef<number | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const deviceSeqRef = useRef(0);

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

  // ---- Linked phones ------------------------------------------------------
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const devicesRef = ref(db, `users/${user.uid}/devices`);
    const unsub = onValue(devicesRef, async (snap) => {
      const seq = ++deviceSeqRef.current;
      const parsed = parseDeviceEntries(snap.val());
      const list = await Promise.all(
        parsed.map(async (entry) => {
          const metaSnap = await get(ref(db, `devices/${entry.id}/meta`));
          return {
            id: entry.id,
            meta: (metaSnap.val() ?? {}) as Meta,
            label: entry.label,
            addedAt: entry.addedAt,
          } satisfies DeviceInfo;
        })
      );
      // A newer membership snapshot already started; let it win.
      if (cancelled || seq !== deviceSeqRef.current) return;
      setDeviceList(list);
      setDevicesLoaded(true);
      const ids = new Set(list.map((d) => d.id));
      setSelected((prev) => {
        if (prev && ids.has(prev)) return prev;
        const wanted = readDeviceParam();
        if (wanted && ids.has(wanted)) return wanted;
        return list[0]?.id ?? null;
      });
      // Forget transient state for phones that are no longer linked.
      setSummaries((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([id]) => ids.has(id)))
      );
      setPhoneAlerts((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([id]) => ids.has(id)))
      );
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [user]);

  // Keep the chosen phone in the URL so refresh / back / Photos open the same
  // one. Wait for the first membership read before touching the URL, otherwise
  // a deep link like `?device=B` would be wiped while the list is still loading.
  const deviceCount = deviceList.length;
  useEffect(() => {
    if (!user || !devicesLoaded) return;
    if (selected) writeDeviceParam(selected);
    else if (deviceCount === 0) writeDeviceParam(null);
  }, [selected, user, deviceCount, devicesLoaded]);

  const deviceKey = deviceList.map((d) => d.id).join("|");

  // Tiny always-on status per linked phone for the device switcher.
  useEffect(() => {
    const ids = deviceKey ? deviceKey.split("|") : [];
    const unsubs: (() => void)[] = [];
    for (const id of ids) {
      const apply = (patch: Partial<DeviceSummary>) =>
        setSummaries((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), ...patch } }));
      unsubs.push(
        onValue(ref(db, `devices/${id}/presence`), (s) =>
          apply({ presence: (s.val() ?? {}) as Presence })
        )
      );
      unsubs.push(
        onValue(ref(db, `devices/${id}/listener`), (s) =>
          apply({ listener: (s.val() ?? {}) as ListenerState })
        )
      );
    }
    return () => unsubs.forEach((u) => u());
  }, [deviceKey]);

  // `phoneAlert` is a tiny node; listen for every linked phone so the PC
  // alarm rings even when the phone asking is not the one open on screen.
  useEffect(() => {
    const ids = deviceKey ? deviceKey.split("|") : [];
    const unsubs: (() => void)[] = [];
    for (const id of ids) {
      unsubs.push(
        onValue(ref(db, `devices/${id}/phoneAlert`), (s) =>
          setPhoneAlerts((prev) => ({
            ...prev,
            [id]: (s.val() ?? null) as PhoneAlert | null,
          }))
        )
      );
    }
    return () => unsubs.forEach((u) => u());
  }, [deviceKey]);

  // ---- Selected phone telemetry -------------------------------------------
  useEffect(() => {
    // Clear first: switching phones must never flash the previous phone's data.
    setPresence({});
    setListener({});
    setCurrent(null);
    setTrail([]);
    setPolicy({});
    setPinInput("");
    setSmsDebug(null);
    setTriggers(null);
    setSharingFlag(null);
    setLocDebug(null);
    setDebugError(null);
    setAlertState(null);
    setAlertBusy(false);
    setAlertStopBusy(false);
    if (alertStopTimerRef.current) {
      clearTimeout(alertStopTimerRef.current);
      alertStopTimerRef.current = null;
    }
    setLocRequest(null);
    setLocSending(false);
    setBoundDevice(selected);
    if (!selected) return;
    const base = `devices/${selected}`;
    const unsubscribers = [
      onValue(ref(db, `${base}/meta/sharing`), (s) =>
        setSharingFlag(s.exists() ? s.val() === true : null)
      ),
      onValue(ref(db, `${base}/presence`), (s) => setPresence((s.val() ?? {}) as Presence)),
      onValue(ref(db, `${base}/listener`), (s) => setListener((s.val() ?? {}) as ListenerState)),
      onValue(ref(db, `${base}/location/current`), (s) =>
        setCurrent((s.val() ?? null) as Current | null)
      ),
      onValue(ref(db, `${base}/policy`), (s) => setPolicy((s.val() ?? {}) as Policy)),
      onValue(ref(db, `${base}/debug/lastSms`), (s) =>
        setSmsDebug((s.val() ?? null) as SmsDebug | null)
      ),
      onValue(ref(db, `${base}/debug/triggers`), (s) =>
        setTriggers((s.val() ?? null) as Triggers | null)
      ),
      onValue(ref(db, `${base}/debug/location`), (s) =>
        setLocDebug((s.val() ?? null) as LocDebug | null)
      ),
      onValue(ref(db, `${base}/debug/lastError`), (s) =>
        setDebugError((s.val() ?? null) as DebugError | null)
      ),
      onValue(ref(db, `${base}/commands`), (s) => {
        type Cmd = {
          type?: string;
          status?: string;
          errorCode?: string;
          createdAt?: number;
          expiresAt?: number;
        };
        const list = Object.entries((s.val() ?? {}) as Record<string, Cmd>).map(([id, c]) => ({
          id,
          ...c,
        }));
        const byNewest = (a: { createdAt?: number }, b: { createdAt?: number }) =>
          (b.createdAt ?? 0) - (a.createdAt ?? 0);
        const latest = list.filter((c) => c.type === "alert").sort(byNewest)[0];
        setAlertState(
          latest
            ? {
                id: latest.id,
                status: latest.status ?? "pending",
                sentAt: latest.createdAt ?? 0,
                errorCode: latest.errorCode,
              }
            : null
        );
        const latestLoc = list.filter((c) => c.type === "location_now").sort(byNewest)[0];
        setLocRequest(
          latestLoc
            ? {
                id: latestLoc.id,
                status: latestLoc.status ?? "pending",
                errorCode: latestLoc.errorCode,
                createdAt: latestLoc.createdAt ?? 0,
                expiresAt: latestLoc.expiresAt,
              }
            : null
        );
      }),
    ];
    return () => unsubscribers.forEach((u) => u());
  }, [selected]);

  // The stop button stays busy until the phone confirms (the alert command
  // turns "seen"), or until the short safety timer runs out.
  useEffect(() => {
    if (!alertState || (alertState.status !== "pending" && alertState.status !== "ringing")) {
      setAlertStopBusy(false);
      if (alertStopTimerRef.current) {
        clearTimeout(alertStopTimerRef.current);
        alertStopTimerRef.current = null;
      }
    }
  }, [alertState]);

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
    setBusy(false);
  }, []);

  const dismissNotice = useCallback(() => setNotice(""), []);

  // ---- Reverse siren: phone -> PC alarm ----------------------------------
  // The phone writes devices/{id}/phoneAlert {at, status:"pending"}. The PC
  // rings only for fresh alerts (<=60 s old) and stops on button or after
  // 2 minutes. Any linked phone can ask, not only the one currently open.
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
      if (activeAlertRef.current !== null) startPcTone();
    }
  }, [startPcTone]);

  function stopPhoneAlarm(ackBy: string) {
    const active = activeAlertRef.current;
    if (active) handledAlertsRef.current.add(`${active.deviceId}|${active.at}`);
    stopPcTone();
    if (autoStopRef.current) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    activeAlertRef.current = null;
    setPcAlarm(null);
    if (active) {
      void update(ref(db, `devices/${active.deviceId}/phoneAlert`), {
        status: "seen",
        ackAt: Date.now(),
        ackBy,
      }).catch(() => {});
    }
  }

  useEffect(() => {
    const nowMs = Date.now();

    // Drop handled markers once the stored alert is no longer that pending one.
    for (const key of [...handledAlertsRef.current]) {
      const cut = key.lastIndexOf("|");
      const id = key.slice(0, cut);
      const at = Number(key.slice(cut + 1));
      const alert = phoneAlerts[id];
      if (!alert || alert.status !== "pending" || (alert.at ?? 0) !== at) {
        handledAlertsRef.current.delete(key);
      }
    }

    // Never ring late: a pending alert older than 60 s is marked expired.
    for (const [id, alert] of Object.entries(phoneAlerts)) {
      if (!alert || alert.status !== "pending") continue;
      const at = alert.at ?? 0;
      if (at && nowMs - at > 60_000) {
        void update(ref(db, `devices/${id}/phoneAlert`), { status: "expired" }).catch(() => {});
      }
    }

    // Already ringing? Keep going unless that alert was acked from elsewhere,
    // expired, or its phone was unlinked.
    const current = activeAlertRef.current;
    if (current) {
      const alert = phoneAlerts[current.deviceId];
      const stillPending =
        deviceList.some((d) => d.id === current.deviceId) &&
        alert?.status === "pending" &&
        (alert.at ?? 0) === current.at;
      if (stillPending) return;
      stopPcTone();
      if (autoStopRef.current) {
        window.clearTimeout(autoStopRef.current);
        autoStopRef.current = null;
      }
      activeAlertRef.current = null;
      setPcAlarm(null);
    }

    // Ring for the most recent fresh pending alert from any linked phone.
    let next: { deviceId: string; at: number } | null = null;
    for (const device of deviceList) {
      const alert = phoneAlerts[device.id];
      if (!alert || alert.status !== "pending") continue;
      const at = alert.at ?? 0;
      if (!at || nowMs - at > 60_000) continue;
      if (handledAlertsRef.current.has(`${device.id}|${at}`)) continue;
      if (!next || at > next.at) next = { deviceId: device.id, at };
    }
    if (!next) return;

    activeAlertRef.current = next;
    setPcAlarm(next);
    startPcTone();
    autoStopRef.current = window.setTimeout(() => {
      const active = activeAlertRef.current;
      if (active) handledAlertsRef.current.add(`${active.deviceId}|${active.at}`);
      stopPcTone();
      activeAlertRef.current = null;
      setPcAlarm(null);
      if (active) {
        void update(ref(db, `devices/${active.deviceId}/phoneAlert`), {
          status: "seen",
          ackAt: Date.now(),
          ackBy: "auto",
        }).catch(() => {});
      }
    }, 120_000);
  }, [phoneAlerts, deviceList, startPcTone, stopPcTone]);

  useEffect(() => {
    return () => {
      stopPcTone();
      if (autoStopRef.current) window.clearTimeout(autoStopRef.current);
      activeAlertRef.current = null;
    };
  }, [stopPcTone]);

  // ---- Pairing / unlinking / labels ---------------------------------------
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

      // Link the phone under the owner node. New entries are objects so they
      // can carry pair order + label; a phone that was already linked keeps
      // its place and name.
      const entryRef = ref(db, `users/${user.uid}/devices/${pairing.deviceId}`);
      const existing = (await get(entryRef)).val();
      if (!existing || typeof existing !== "object") {
        await set(entryRef, { addedAt: Date.now() });
      }
      // Proof of pairing the phone can trust; a console reset removes it, which
      // makes the app return to pairing mode instead of showing "linked" forever.
      await set(ref(db, `devices/${pairing.deviceId}/pairedAt`), Date.now());
      await update(ref(db, `pairing/${cleaned}`), { used: true });
      setSelected(pairing.deviceId);
      setAddingDevice(false);
      setCode("");
      showNotice("Device paired.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Pairing failed.", "err");
    } finally {
      setBusy(false);
    }
  }

  // Unpairing the open phone returns the console to that phone's pairing
  // screen, or to the next linked phone when there is one. A command is sent
  // first so the phone itself drops back to pairing mode (clears shared data,
  // stops services, shows a fresh code).
  async function unpair() {
    if (!selected || !user) return;
    const target = selected;
    const device = deviceList.find((d) => d.id === target);
    const name = device ? deviceDisplayName(device, deviceList.length > 1) : "this phone";
    const ok = window.confirm(
      `Unpair ${name}? It will clear shared data on this console, go offline on the phone and show a new pairing code.`
    );
    if (!ok) return;
    try {
      const cmd = crypto.randomUUID();
      await update(ref(db, `devices/${target}/commands/${cmd}`), {
        type: "unpair",
        payload: {},
        status: "pending",
        createdAt: Date.now(),
      });
      await remove(ref(db, `users/${user.uid}/devices/${target}`));
      const remaining = deviceList.filter((d) => d.id !== target);
      setSelected(remaining[0]?.id ?? null);
      showNotice(
        remaining.length
          ? `Unpaired ${name}.`
          : "Device unpaired. Enter the new code shown on the phone.",
        "ok"
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not unpair.", "err");
    }
  }

  async function renameDevice(id: string, raw: string) {
    if (!user) return;
    const clean = raw.trim().replace(/\s+/g, " ").slice(0, 32);
    try {
      const entryRef = ref(db, `users/${user.uid}/devices/${id}`);
      const snap = await get(entryRef);
      if (!snap.exists()) return;
      const cur = snap.val();
      if (clean) {
        if (cur && typeof cur === "object") await update(entryRef, { label: clean });
        else await set(entryRef, { addedAt: 0, label: clean }); // legacy `true` entry
      } else if (cur && typeof cur === "object") {
        await update(entryRef, { label: null });
      }
      setDeviceList((prev) =>
        prev.map((d) => (d.id === id ? { ...d, label: clean || null } : d))
      );
      showNotice(clean ? `Renamed to ${clean}.` : "Custom name cleared.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not rename device.", "err");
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

  /**
   * Dashboard "Stop sound": tells the phone to silence the siren now — the
   * same stop path as the PIN keypad / SMS STOP. Needs phone app 1.4.1+;
   * the view disables the button for older apps.
   */
  async function stopAlert(deviceId: string) {
    if (alertStopBusy) return;
    if (!(presence.online || listener.online)) {
      showNotice("Phone is offline — enter the siren code on the phone, or text STOP <code>.", "err");
      return;
    }
    if (!alertState || (alertState.status !== "pending" && alertState.status !== "ringing")) {
      showNotice("Nothing is ringing from the dashboard right now.", "err");
      return;
    }
    setAlertStopBusy(true);
    try {
      const cmd = crypto.randomUUID();
      const t = Date.now();
      await update(ref(db, `devices/${deviceId}/commands/${cmd}`), {
        type: "stop_alert",
        payload: { targetCommandId: alertState.id },
        status: "pending",
        createdAt: t,
        expiresAt: t + 60_000,
      });
      void nudge(deviceId, "stop_alert", cmd);
      showNotice("Stop sent — the phone goes silent in a moment.", "ok");
      if (alertStopTimerRef.current) clearTimeout(alertStopTimerRef.current);
      alertStopTimerRef.current = setTimeout(() => setAlertStopBusy(false), 12_000);
    } catch (err) {
      setAlertStopBusy(false);
      showNotice(err instanceof Error ? err.message : "Could not send the stop request.", "err");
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

  /**
   * One fresh fix: the phone takes a single location point and stops. Nothing
   * is left tracking after it finishes — the command status is the feedback.
   */
  async function requestLocationNow(deviceId: string) {
    if (locSending) return;
    if (!(presence.online || listener.online)) {
      showNotice("Phone is offline — cannot ask for a location fix.", "err");
      return;
    }
    if (sharingFlag === false || presence.sharing === false || presence.mode === "off") {
      showNotice("Location sharing is switched off on the phone.", "err");
      return;
    }
    const active =
      locRequest &&
      (locRequest.status === "pending" || locRequest.status === "running") &&
      (!locRequest.expiresAt || locRequest.expiresAt > Date.now());
    if (active) {
      showNotice("A location request is already waiting for the phone.", "err");
      return;
    }
    setLocSending(true);
    try {
      const cmd = crypto.randomUUID();
      const t = Date.now();
      await update(ref(db, `devices/${deviceId}/commands/${cmd}`), {
        type: "location_now",
        payload: {},
        status: "pending",
        createdAt: t,
        expiresAt: t + 90_000,
      });
      void nudge(deviceId, "location_now", cmd);
      showNotice("Location request sent — the phone takes one fresh fix, then stops.", "ok");
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not request a location fix.", "err");
    } finally {
      setLocSending(false);
    }
  }

  async function toggleLive(deviceId: string, on: boolean) {
    if (on && !(presence.online || listener.online)) {
      showNotice("Phone is offline — live mode needs the phone online.", "err");
      return;
    }
    try {
      await update(ref(db, `devices/${deviceId}/policy`), {
        liveUntil: on ? Date.now() + LIVE_MINUTES * 60 * 1000 : 0,
        updatedAt: Date.now(),
      });
      showNotice(
        on
          ? `Live mode on for ${LIVE_MINUTES} minutes. The phone's location indicator stays on until it ends.`
          : "Live mode off — the phone stops location updates now.",
        "ok"
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Could not change live mode.", "err");
    }
  }

  const selectedDevice = selected ? deviceList.find((d) => d.id === selected) ?? null : null;
  const active = selectedDevice?.meta;
  // With one phone the masthead keeps its original name; with several, two
  // phones both called "Notes phone" would be indistinguishable, so fall back
  // to the model until the owner renames them.
  const activeName = selectedDevice ? deviceDisplayName(selectedDevice, deviceList.length > 1) : "";
  const alarmDevice = pcAlarm ? deviceList.find((d) => d.id === pcAlarm.deviceId) : undefined;
  const pcAlarmView: PcAlarm | null = pcAlarm
    ? {
        ...pcAlarm,
        name: alarmDevice ? deviceDisplayName(alarmDevice, deviceList.length > 1) : "Phone",
      }
    : null;

  const bound = selected !== null && boundDevice === selected;
  const viewPresence = bound ? presence : {};
  const viewListener = bound ? listener : {};
  const viewCurrent = bound ? current : null;
  const viewTrail = bound ? trail : [];
  const viewPolicy = bound ? policy : {};
  const viewSmsDebug = bound ? smsDebug : null;
  const viewTriggers = bound ? triggers : null;
  const viewSharingFlag = bound ? sharingFlag : null;
  const viewLocDebug = bound ? locDebug : null;
  const viewDebugError = bound ? debugError : null;
  const viewAlertState = bound ? alertState : null;
  const viewLocRequest = bound ? locRequest : null;
  const viewPinInput = bound ? pinInput : "";

  return {
    checking,
    deviceList,
    activeId: selected,
    activeName,
    active,
    addingDevice,
    summaries,
    presence: viewPresence,
    listener: viewListener,
    current: viewCurrent,
    trail: viewTrail,
    policy: viewPolicy,
    smsDebug: viewSmsDebug,
    triggers: viewTriggers,
    pcAlarm: pcAlarmView,
    sharingFlag: viewSharingFlag,
    locDebug: viewLocDebug,
    debugError: viewDebugError,
    alertState: viewAlertState,
    alertStopBusy: bound ? alertStopBusy : false,
    locRequest: viewLocRequest,
    locSending: bound ? locSending : false,
    soundReady,
    now,
    showTrail,
    setShowTrail,
    code,
    setCode,
    pinInput: viewPinInput,
    setPinInput,
    notice,
    noticeTone,
    dismissNotice,
    busy,
    alertBusy,
    onPair: () => void claim(),
    onStartAddDevice: () => {
      setCode("");
      setAddingDevice(true);
    },
    onCancelAddDevice: () => {
      setAddingDevice(false);
      setCode("");
    },
    onSelectDevice: (id: string) => setSelected(id),
    onRenameDevice: (id: string, label: string) => void renameDevice(id, label),
    onUnpair: () => void unpair(),
    onSendAlert: () => {
      if (selected) void sendAlert(selected);
    },
    onStopAlert: () => {
      if (selected) void stopAlert(selected);
    },
    onSavePin: () => {
      if (selected) void savePin(selected);
    },
    onGetLocation: () => {
      if (selected) void requestLocationNow(selected);
    },
    onToggleLive: (on: boolean) => {
      if (selected) void toggleLive(selected, on);
    },
    onStopPhoneAlarm: () => stopPhoneAlarm("console"),
    onEnablePcSound: () => void enablePcSound(),
    onOpenPhotos: () =>
      router.push(
        selected ? `/dashboard/media?device=${encodeURIComponent(selected)}` : "/dashboard/media"
      ),
    onSignOut: () => void signOut(auth),
  };
}

export type DashboardModel = ReturnType<typeof useDashboard>;
