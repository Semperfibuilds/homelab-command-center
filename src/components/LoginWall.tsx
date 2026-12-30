// SPDX-License-Identifier: MIT
"use client";

import { Lock, ShieldCheck } from "lucide-react";
import { useState } from "react";

export function LoginWall({
  needsBootstrap,
  onAuthenticated,
}: {
  needsBootstrap: boolean;
  onAuthenticated?: () => void;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (needsBootstrap) {
      if (passphrase.trim().length < 12) {
        setError("Choose a passphrase of at least 12 characters.");
        return;
      }
      if (passphrase !== confirm) {
        setError("Passphrases do not match.");
        return;
      }
    }

    setBusy(true);
    try {
      const endpoint = needsBootstrap ? "/api/auth/bootstrap" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      if (onAuthenticated) {
        onAuthenticated();
      } else {
        window.location.reload();
      }
    } catch {
      setError("Could not reach the local server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="glass-panel w-full max-w-md rounded-3xl p-6 shadow-2xl">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
            {needsBootstrap ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold">Homelab Command Center</h1>
            <p className="text-xs text-[var(--muted)]">
              {needsBootstrap ? "First-run security setup" : "Sign in to your private deck"}
            </p>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[var(--text-soft)]">
          {needsBootstrap
            ? "No default password exists. Create a strong passphrase (12+ characters) to protect all API reads, network controls, and bot telemetry. Your session secret and bot ingest token are generated automatically and stored with 0600 permissions."
            : "Enter your operator passphrase to unlock network telemetry, device controls, and the 3D bot office."}
        </p>

        <form onSubmit={(e) => void submit(e)} className="mt-5 space-y-3">
          <div>
            <label htmlFor="passphrase" className="block text-xs text-[var(--muted)]">
              {needsBootstrap ? "Create Operator Passphrase" : "Operator Passphrase"}
            </label>
            <input
              id="passphrase"
              type="password"
              autoFocus
              required
              minLength={needsBootstrap ? 10 : 1}
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder={needsBootstrap ? "At least 10 characters…" : "Enter passphrase…"}
              className="chip-surface mt-1 w-full rounded-2xl px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>

          {needsBootstrap ? (
            <div>
              <label htmlFor="confirm" className="block text-xs text-[var(--muted)]">
                Confirm Passphrase
              </label>
              <input
                id="confirm"
                type="password"
                required
                minLength={10}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter passphrase…"
                className="chip-surface mt-1 w-full rounded-2xl px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
          ) : null}

          {error ? (
            <p className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-[var(--accent)] py-2.5 text-sm font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-50"
          >
            {busy
              ? "Please wait…"
              : needsBootstrap
                ? "Create Passphrase & Launch"
                : "Unlock Command Center"}
          </button>
        </form>
      </div>
    </div>
  );
}
