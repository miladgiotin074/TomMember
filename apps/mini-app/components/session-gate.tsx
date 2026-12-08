"use client";

import { theme } from "@tommember/ui";
import { useEffect, useState } from "react";
import {
  clearSessionAttempt,
  establishSession,
  logoutSession,
  messageForAuthCode,
  prepareTelegram,
  type IdentityView,
} from "../lib/auth-api";
import { AppShell } from "./app-shell";

type GateState =
  | { readonly kind: "loading" }
  | { readonly kind: "signedOut"; readonly message: string }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "ready"; readonly identity: IdentityView };

export function SessionGate() {
  const [state, setState] = useState<GateState>({ kind: "loading" });

  useEffect(() => {
    prepareTelegram();
    let cancelled = false;
    void establishSession()
      .then((session) => {
        if (!cancelled) {
          setState({ kind: "ready", identity: session.identity });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        const code = error instanceof Error ? error.message : "network";
        const message = messageForAuthCode(code);
        setState(code === "outside" ? { kind: "signedOut", message } : { kind: "failed", message });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function leave(): Promise<void> {
    await logoutSession();
    setState({ kind: "signedOut", message: "خارج شدید. برای ورود دوباره مینی‌اپ را باز کنید." });
  }

  function retry(): void {
    clearSessionAttempt();
    setState({ kind: "loading" });
    prepareTelegram();
    void establishSession()
      .then((session) => {
        setState({ kind: "ready", identity: session.identity });
      })
      .catch((error: unknown) => {
        const code = error instanceof Error ? error.message : "network";
        const message = messageForAuthCode(code);
        setState(code === "outside" ? { kind: "signedOut", message } : { kind: "failed", message });
      });
  }

  if (state.kind === "ready") {
    return <AppShell identity={state.identity} onLogout={() => void leave()} />;
  }

  return (
    <main
      style={{
        minHeight: "100dvh",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "32px 24px calc(32px + var(--tg-content-safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))",
        background: theme.background,
        color: theme.text,
      }}
    >
      <section
        style={{
          background: theme.surface,
          border: `1px solid ${theme.line}`,
          borderRadius: 20,
          padding: "24px 20px",
        }}
      >
        <p style={{ margin: 0, color: theme.accent, fontSize: 13, letterSpacing: "0.08em" }}>TOMMEMBER</p>
        {state.kind === "loading" ? <h1 style={heading}>در حال ورود</h1> : null}
        {state.kind === "signedOut" || state.kind === "failed" ? (
          <Notice message={state.message} onRetry={retry} />
        ) : null}
      </section>
    </main>
  );
}

function Notice({ message, onRetry }: { readonly message: string; readonly onRetry: () => void }) {
  return (
    <section style={{ marginTop: 28 }}>
      <h1 style={heading}>ورود</h1>
      <p style={{ margin: "12px 0 0", color: theme.muted, lineHeight: 1.7 }}>{message}</p>
      <button type="button" onClick={onRetry} style={buttonStyle}>
        تلاش دوباره
      </button>
    </section>
  );
}

const heading: {
  readonly margin: string;
  readonly fontSize: number;
  readonly fontWeight: number;
} = {
  margin: "12px 0 0",
  fontSize: 32,
  fontWeight: 500,
};

const buttonStyle: {
  readonly width: "100%";
  readonly marginTop: number;
  readonly background: string;
  readonly color: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
} = {
  width: "100%",
  marginTop: 24,
  background: theme.accent,
  color: theme.background,
  border: "0",
  borderRadius: 14,
  padding: "12px 16px",
  font: "inherit",
};
