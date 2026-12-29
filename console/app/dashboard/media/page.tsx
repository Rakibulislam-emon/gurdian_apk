"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { get, onValue, ref, update } from "firebase/database";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import {
  IconAlert,
  IconArrowLeft,
  IconCamera,
  IconCheck,
  IconImages,
  IconX,
  LogoMark,
} from "@/components/icons";
import { DeviceSwitcher } from "@/components/dashboard/DeviceSwitcher";
import type { DeviceInfo } from "@/components/dashboard/types";
import {
  deviceDisplayName,
  parseDeviceEntries,
  readDeviceParam,
  writeDeviceParam,
} from "@/lib/devices";
import { ago, formatBytes } from "@/lib/format";

type Media = {
  thumb?: string;
  data?: string;
  w?: number;
  h?: number;
  bytes?: number;
  ts?: number;
  facing?: string;
};

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const PHOTO_CAP = 10;

type PhotoCmd = {
  status: string;
  errorCode?: string;
  createdAt: number;
  expiresAt?: number;
};

/** Plain-language reason for a failed photo command. Old APKs send raw text. */
function photoErrorText(code?: string): string {
  switch (code) {
    case "CAMERA_BLOCKED":
      return "The phone blocked the camera while Notes was in the background. On Android 14+, open Notes on the phone, keep it on screen and tap Take photo again.";
    case "QUOTA_EXCEEDED":
      return "The phone already took 10 photos today.";
    case "NO_PERMISSION":
      return "Camera permission is not granted on the phone. Open Notes → tap the title ×4 → Grant camera permission.";
    default:
      return code ? `The phone reported: ${code}` : "The phone could not take the photo.";
  }
}

export default function MediaPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [selected, setSelected] = useState("");
  const [media, setMedia] = useState<(Media & { id: string })[]>([]);
  const [todayCount, setTodayCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"ok" | "err">("ok");
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [photoCmd, setPhotoCmd] = useState<PhotoCmd | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("guardian_facing");
    if (saved === "front" || saved === "back") setFacing(saved);
  }, []);

  function chooseFacing(value: "back" | "front") {
    setFacing(value);
    window.localStorage.setItem("guardian_facing", value);
  }

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (!u) router.replace("/login");
      else setUser(u);
      setChecking(false);
    });
  }, [router]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const unsub = onValue(ref(db, `users/${user.uid}/devices`), async (snap) => {
      const parsed = parseDeviceEntries(snap.val());
      const list = await Promise.all(
        parsed.map(async (entry) => {
          const metaSnap = await get(ref(db, `devices/${entry.id}/meta`));
          return {
            id: entry.id,
            meta: (metaSnap.val() ?? {}) as DeviceInfo["meta"],
            label: entry.label,
            addedAt: entry.addedAt,
          } satisfies DeviceInfo;
        })
      );
      if (cancelled) return;
      setDevices(list);
      setSelected((prev) => {
        if (prev && list.some((d) => d.id === prev)) return prev;
        const wanted = readDeviceParam();
        if (wanted && list.some((d) => d.id === wanted)) return wanted;
        return list[0]?.id ?? "";
      });
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [user]);

  // Keep Photos on the same phone as the dashboard via `?device=`.
  useEffect(() => {
    if (!user) return;
    if (selected) writeDeviceParam(selected);
  }, [selected, user]);

  useEffect(() => {
    // Clear the previous phone's gallery before loading the newly chosen one.
    setMedia([]);
    setTodayCount(0);
    setLightbox(null);
    if (!selected) return;
    const unsub = onValue(ref(db, `devices/${selected}/media`), (snap) => {
      const value = (snap.val() ?? {}) as Record<string, Media>;
      const now = Date.now();
      const all = Object.entries(value)
        .map(([id, m]) => ({ ...m, id }))
        .filter((m) => typeof m.ts === "number" && m.ts > now - SEVEN_DAYS)
        .sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
      setMedia(all);
      setTodayCount(all.filter((m) => (m.ts ?? 0) > now - DAY).length);
    });
    return unsub;
  }, [selected]);

  // Latest photo request for the chosen phone, so a refusal (for example a
  // camera blocked in the background on Android 14+) is shown instead of
  // leaving "Waiting for the phone" forever.
  useEffect(() => {
    setPhotoCmd(null);
    if (!selected) return;
    const unsub = onValue(ref(db, `devices/${selected}/commands`), (snap) => {
      const value = (snap.val() ?? {}) as Record<
        string,
        {
          type?: string;
          status?: string;
          errorCode?: string;
          createdAt?: number;
          expiresAt?: number;
        }
      >;
      const latest = Object.values(value)
        .filter((c) => c.type === "photo")
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
      setPhotoCmd(
        latest
          ? {
              status: latest.status ?? "pending",
              errorCode: latest.errorCode,
              createdAt: latest.createdAt ?? 0,
              expiresAt: latest.expiresAt,
            }
          : null
      );
    });
    return unsub;
  }, [selected]);

  // Close the lightbox with Escape.
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  const show = useCallback((message: string, tone: "ok" | "err" = "ok") => {
    setNotice(message);
    setNoticeTone(tone);
    setTimeout(() => setNotice(""), 5000);
  }, []);

  async function requestPhoto() {
    if (!selected) return;
    if (todayCount >= PHOTO_CAP) {
      show(`Daily limit reached (${PHOTO_CAP} photos). Try again tomorrow.`, "err");
      return;
    }
    setBusy(true);
    try {
      const cmd = crypto.randomUUID();
      const now = Date.now();
      await update(ref(db, `devices/${selected}/commands/${cmd}`), {
        type: "photo",
        payload: { facing },
        status: "pending",
        createdAt: now,
        expiresAt: now + 60_000,
      });
      // Wake the phone if Android has frozen the app in the background.
      void fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: selected, type: "photo", commandId: cmd }),
      }).catch(() => {});
      show("Photo requested — waiting for the phone (up to 60 s).");
    } catch (err) {
      show(err instanceof Error ? err.message : "Could not send the request.", "err");
    } finally {
      setBusy(false);
    }
  }

  if (checking) {
    return (
      <main className="grid min-h-screen place-items-center px-6">
        <div className="flex flex-col items-center text-center">
          <LogoMark className="h-12 w-12" />
          <p className="mt-5 font-display text-3xl text-mist-50">Guardian</p>
          <p className="mt-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-mist-500">
            <span aria-hidden="true" className="h-1.5 w-1.5 animate-status-pulse rounded-full bg-signal" />
            Loading photos
          </p>
        </div>
      </main>
    );
  }

  const remaining = Math.max(0, PHOTO_CAP - todayCount);
  const lightboxItem = lightbox ? media.find((m) => (m.data || m.thumb) === lightbox) : undefined;
  const multiple = devices.length > 1;
  const selectedDevice = devices.find((d) => d.id === selected);
  const selectedName = selectedDevice
    ? deviceDisplayName(selectedDevice, multiple)
    : "No device paired";
  const dashHref = selected ? `/dashboard?device=${encodeURIComponent(selected)}` : "/dashboard";
  const tabs = devices.map((d) => ({
    id: d.id,
    name: deviceDisplayName(d, multiple),
    model: d.meta.model,
    detail: d.label ? d.meta.model ?? "Paired phone" : d.meta.name ?? "Phone",
  }));

  return (
    <div className="relative flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-[rgba(5,8,13,0.84)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <a
            href={dashHref}
            className="flex min-w-0 items-center gap-2.5 rounded-xl"
            aria-label="Guardian dashboard"
          >
            <LogoMark className="h-8 w-8 shrink-0" />
            <span className="font-display text-[27px] leading-none tracking-[-0.01em] text-mist-50">
              Guardian
            </span>
            <span className="eyebrow mt-1 hidden sm:inline">Photos</span>
          </a>
          <button
            type="button"
            onClick={() => router.push(dashHref)}
            className="btn-ghost h-10 min-h-0 px-3.5"
          >
            <IconArrowLeft className="h-4 w-4" />
            Dashboard
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-12 pt-5 sm:px-6 sm:pt-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">On-demand capture</p>
            <h1 className="mt-2 font-display text-4xl leading-none text-mist-50 sm:text-5xl">
              Photos
            </h1>
          </div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-ink-900 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-mist-300">
            <span className="h-1.5 w-1.5 rounded-full bg-signal" />
            {todayCount} of {PHOTO_CAP} today
          </p>
        </div>

        {multiple && (
          <div className="mt-5">
            <DeviceSwitcher
              tabs={tabs}
              activeId={selected}
              onSelect={setSelected}
              now={Date.now()}
            />
          </div>
        )}

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className={`gd-rise mt-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm text-mist-100 ${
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
          </div>
        )}

        {/* Capture controls */}
        <section className="panel mt-5 overflow-hidden" aria-label="Capture controls">
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:gap-8">
              <div className="min-w-0">
                <p className="eyebrow">Phone</p>
                <p className="mt-2 truncate text-base font-semibold text-mist-50">
                  {selectedName}
                </p>
                {selectedDevice?.meta.model && selectedDevice.label && (
                  <p className="mt-0.5 truncate font-mono text-[11px] text-mist-500">
                    {selectedDevice.meta.model}
                  </p>
                )}
              </div>
              <fieldset>
                <legend className="eyebrow">Camera</legend>
                <div className="mt-2 inline-flex rounded-xl border border-line bg-ink-950 p-1">
                  {(["back", "front"] as const).map((side) => {
                    const active = facing === side;
                    return (
                      <label key={side} className="relative cursor-pointer">
                        <input
                          type="radio"
                          name="facing"
                          className="peer sr-only"
                          checked={active}
                          onChange={() => chooseFacing(side)}
                        />
                        <span
                          className={`block min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors ${
                            active
                              ? "bg-signal text-ink-950"
                              : "text-mist-300 hover:text-mist-50"
                          } peer-focus-visible:ring-2 peer-focus-visible:ring-signal`}
                        >
                          {side} camera
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>

            <div className="flex flex-col gap-2 lg:items-end">
              <button
                type="button"
                onClick={requestPhoto}
                disabled={busy || !selected || todayCount >= PHOTO_CAP}
                className="btn-signal h-12 w-full px-6 text-base sm:w-auto"
              >
                <IconCamera className="h-[18px] w-[18px]" />
                {busy ? "Requesting…" : "Take photo"}
              </button>
              <p className="text-xs leading-relaxed text-mist-500">
                {remaining} left today · requests expire after 60 s.
              </p>
              {photoCmd &&
                (() => {
                  const nowMs = Date.now();
                  const waiting = photoCmd.status === "pending" || photoCmd.status === "running";
                  const expired = waiting && nowMs - photoCmd.createdAt > 70_000;
                  if (waiting) {
                    return (
                      <p
                        className={`max-w-xs text-left text-xs leading-relaxed lg:text-right ${
                          expired ? "text-warn" : "text-mist-400"
                        }`}
                      >
                        {expired
                          ? "No answer from the phone — the request expired after 60 s."
                          : "Waiting for the phone to capture…"}
                      </p>
                    );
                  }
                  if (
                    photoCmd.status === "failed" &&
                    nowMs - photoCmd.createdAt < 10 * 60_000
                  ) {
                    return (
                      <p className="flex max-w-xs items-start gap-1.5 text-left text-xs leading-relaxed text-danger lg:text-right">
                        <IconAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{photoErrorText(photoCmd.errorCode)}</span>
                      </p>
                    );
                  }
                  return null;
                })()}
            </div>
          </div>
        </section>

        {/* Gallery */}
        {media.length === 0 ? (
          <section className="mt-5 grid place-items-center rounded-2xl border border-dashed border-line-strong bg-ink-900 px-6 py-16 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-2xl border border-line bg-ink-900 text-mist-400">
              <IconImages className="h-5 w-5" />
            </span>
            <p className="mt-4 font-display text-2xl text-mist-50">No photos in the last 7 days</p>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-mist-400">
              Tap “Take photo” above to capture one. Photos are kept here for seven days.
            </p>
          </section>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {media.map((m) => {
              const src = m.thumb || m.data;
              const full = m.data || m.thumb || null;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setLightbox(full)}
                    disabled={!full}
                    aria-label={`Open photo captured ${ago(m.ts)}, ${m.facing ?? "back"} camera`}
                    className="group block w-full overflow-hidden rounded-2xl border border-line bg-ink-900 text-left transition-colors hover:border-line-strong disabled:cursor-default"
                  >
                    <span className="relative block aspect-[4/3] overflow-hidden bg-ink-850">
                      {src ? (
                        <img
                          src={`data:image/jpeg;base64,${src}`}
                          alt={`Capture from the ${m.facing ?? "back"} camera, ${ago(m.ts)}`}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-xs text-mist-600">
                          no image
                        </span>
                      )}
                      <span className="absolute left-2 top-2 rounded-md border border-white/10 bg-[rgba(5,8,13,0.72)] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-mist-200 backdrop-blur-sm">
                        {m.facing ?? "back"}
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-2 px-3.5 py-2.5 font-mono text-[11px] text-mist-400">
                      <span className="truncate">{ago(m.ts)}</span>
                      <span className="shrink-0 text-mist-500">{formatBytes(m.bytes)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          className="fixed inset-0 z-50 flex flex-col bg-[rgba(5,8,13,0.95)] backdrop-blur-md"
          onClick={() => setLightbox(null)}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <p className="eyebrow truncate">
              {lightboxItem
                ? `${ago(lightboxItem.ts)} · ${lightboxItem.facing ?? "back"} camera · ${formatBytes(lightboxItem.bytes)}`
                : "Photo"}
            </p>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Close photo"
              className="icon-btn"
            >
              <IconX className="h-5 w-5" />
            </button>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-hidden px-4 pb-6 sm:px-8">
            <img
              src={`data:image/jpeg;base64,${lightbox}`}
              alt={lightboxItem ? `Full photo from ${lightboxItem.facing ?? "back"} camera` : "Full photo"}
              className="max-h-full max-w-full rounded-xl border border-line object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
