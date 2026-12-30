// SPDX-License-Identifier: MIT
"use client";

import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class PanelErrorBoundary extends React.Component<
  { children: React.ReactNode; label?: string },
  State
> {
  constructor(props: { children: React.ReactNode; label?: string }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || "Unexpected rendering error" };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="glass-panel flex h-full flex-col items-center justify-center rounded-3xl p-6 text-center">
          <p className="font-display text-sm font-semibold">
            {this.props.label || "Panel"} hit a rendering error
          </p>
          <p className="mt-1 max-w-md text-xs text-[var(--muted)]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: "" })}
            className="mt-3 rounded-full bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-slate-950"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
