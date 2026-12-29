"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { IconAlert, LogoMark } from "@/components/icons";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen flex-col lg:flex-row">
      {/* Brand panel */}
      <section className="relative flex flex-col overflow-hidden px-6 pb-7 pt-6 sm:px-10 lg:w-[46%] lg:justify-between lg:px-14 lg:py-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-40 bottom-[-10rem] h-[420px] w-[420px] rounded-full border border-line opacity-70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 bottom-[-6rem] h-[280px] w-[280px] rounded-full border border-line opacity-70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[-2rem] left-[-2rem] h-[140px] w-[140px] rounded-full border border-signal-line opacity-60"
        />

        <div className="relative flex items-center gap-2.5">
          <LogoMark className="h-9 w-9 shrink-0" />
          <span className="font-display text-[30px] leading-none tracking-[-0.01em] text-mist-50">
            Guardian
          </span>
          <span className="eyebrow mt-1 hidden sm:inline">Console</span>
        </div>

        <div className="relative mt-8 max-w-md lg:mt-0">
          <p className="eyebrow text-signal">Personal device console</p>
          <p className="mt-4 font-display text-[34px] leading-[1.05] text-mist-50 sm:text-5xl">
            Your phone’s status,
            <br />
            <span className="italic text-mist-300">in one quiet place.</span>
          </p>
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-mist-400">
            Live location, on-demand photos and the siren — for the one phone paired to this
            console.
          </p>
        </div>

        <p className="eyebrow relative mt-8 hidden lg:block">Private console · single phone</p>
      </section>

      {/* Sign-in form */}
      <section className="flex flex-1 items-center border-t border-line px-6 py-10 sm:px-10 lg:border-l lg:border-t-0 lg:px-16">
        <div className="mx-auto w-full max-w-sm">
          <p className="eyebrow">Console access</p>
          <h1 className="mt-2 font-display text-3xl leading-none text-mist-50 sm:text-4xl">
            Sign in
          </h1>

          <form onSubmit={submit} className="mt-7 flex flex-col gap-5">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-mist-400">Email</span>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-mist-400">Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field"
              />
            </label>

            {error && (
              <p
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-sm leading-relaxed text-mist-100"
              >
                <IconAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                <span className="min-w-0 break-words">{error}</span>
              </p>
            )}

            <button type="submit" disabled={busy} className="btn-signal mt-1 h-12 text-base">
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="mt-6 text-xs leading-relaxed text-mist-500">
            Sign in to see the paired phone, its location feed and alert controls. Pairing happens
            once, on the dashboard.
          </p>
        </div>
      </section>
    </main>
  );
}
