// SPDX-License-Identifier: MIT
"use client";

import { KeyRound, Lock, ShieldAlert, Terminal } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

interface TerminalStatus {
  enabled: boolean;
  enrolled: boolean;
  killed: boolean;
  unlocked: boolean;
  lockedUntilMs: number;
  failures: number;
  audit: { ts: string; event: string; detail: string }[];
  commands: { id: string; label: string }[];
}

export function TerminalView() {
  const [status, setStatus] = useState<TerminalStatus | null>(null);
  const [lockedUntilLabel, setLockedUntilLabel] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [enrollData, setEnrollData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [output, setOutput] = useState<string>("Select a diagnostic command after unlocking with 2FA.");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/terminal", { cache: "no-store" });
      if (res.ok) {
        const next = (await res.json()) as TerminalStatus;
        setStatus(next);
        setLockedUntilLabel(
          next.lockedUntilMs > Date.now()
            ? new Date(next.lockedUntilMs).toLocaleTimeString()
            : null,
        );
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function postAction(payload: Record<string, unknown>) {
    setMsg(null);
    const res = await fetch("/api/terminal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      secret?: string;
      otpauthUri?: string;
      output?: string;
    };
    if (!res.ok) {
      setMsg(data.error || "Terminal action failed");
    } else {
      if (data.secret && data.otpauthUri) {
        setEnrollData({ secret: data.secret, otpauthUri: data.otpauthUri });
      }
      if (typeof data.output === "string") {
        setOutput(data.output);
      }
    }
    await load();
  }

  return (
    <div className="scrollbar-thin flex h-full flex-col gap-4 overflow-y-auto p-1">
      <section className="glass-panel rounded-3xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="font-display text-base font-semibold">Optional 2FA Host Console</h2>
              <p className="text-xs text-[var(--muted)]">
                Protected by RFC 6238 TOTP with disk-persisted lockout & replay protection. Public Tailscale Funnel requests are permanently rejected.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {status?.unlocked ? (
              <button
                type="button"
                onClick={() => void postAction({ action: "lock" })}
                className="chip-surface inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs"
              >
                <Lock className="h-3.5 w-3.5" /> Lock
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void postAction({ action: "kill" })}
              className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Kill Switch
            </button>
          </div>
        </div>

        {!status?.enabled ? (
          <div className="mt-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            Host command execution is disabled by default for safety. Set{" "}
            <code className="font-mono">TERMINAL_ENABLED=true</code> in <code className="font-mono">.env</code>{" "}
            on a trusted tailnet host to enable allowlisted diagnostics.
          </div>
        ) : null}

        {msg ? (
          <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {msg}
          </p>
        ) : null}

        {!status?.enrolled ? (
          <div className="mt-4 space-y-3">
            <p className="text-xs text-[var(--text-soft)]">
              No authenticator secret is enrolled yet. Generate a TOTP secret to pair with any RFC 6238 authenticator app.
            </p>
            <button
              type="button"
              onClick={() => void postAction({ action: "enroll" })}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-slate-950"
            >
              <KeyRound className="h-3.5 w-3.5" /> Generate 2FA Secret
            </button>
          </div>
        ) : null}

        {enrollData ? (
          <div className="chip-surface mt-3 space-y-1.5 rounded-2xl p-3 text-xs">
            <div className="font-semibold text-[var(--accent)]">Save this secret in your authenticator app (shown once):</div>
            <div className="break-all font-mono">{enrollData.secret}</div>
            <div className="break-all font-mono text-[11px] text-[var(--muted)]">{enrollData.otpauthUri}</div>
          </div>
        ) : null}

        {status?.enrolled && !status.unlocked ? (
          <form
            className="mt-4 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void postAction({ action: status.killed ? "resume" : "unlock", code });
              setCode("");
            }}
          >
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="6-digit 2FA code"
              className="chip-surface w-44 rounded-full px-4 py-2 font-mono text-xs outline-none"
            />
            <button
              type="submit"
              className="rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-slate-950"
            >
              {status.killed ? "Resume & Unlock" : "Unlock Console"}
            </button>
            {lockedUntilLabel ? (
              <span className="text-xs text-rose-300">
                Locked until {lockedUntilLabel}
              </span>
            ) : null}
          </form>
        ) : null}

        {status?.unlocked ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {status.commands.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => void postAction({ action: "exec", command: cmd.id })}
                  className="chip-surface rounded-full px-3 py-1.5 text-xs hover:border-[var(--accent)]"
                >
                  {cmd.label}
                </button>
              ))}
            </div>
            <pre className="max-h-72 overflow-auto rounded-2xl border border-white/10 bg-black/70 p-3 font-mono text-xs text-emerald-300">
              {output}
            </pre>
          </div>
        ) : null}
      </section>

      {/* Audit Log */}
      <section className="glass-panel rounded-3xl p-4">
        <h3 className="font-display text-sm font-semibold">Terminal Audit Log</h3>
        {status?.audit && status.audit.length > 0 ? (
          <div className="mt-2 space-y-1.5 text-xs">
            {status.audit.map((entry, idx) => (
              <div key={`${entry.ts}-${idx}`} className="chip-surface flex items-center justify-between gap-2 rounded-xl px-3 py-1.5">
                <span className="font-mono text-[11px] text-[var(--accent)]">{entry.event}</span>
                <span className="flex-1 truncate text-[var(--text-soft)]">{entry.detail}</span>
                <span className="font-mono text-[10px] text-[var(--muted)]">{entry.ts.slice(11, 19)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-[var(--muted)]">No terminal audit events recorded yet.</p>
        )}
      </section>
    </div>
  );
}
