"use client";

import { useCallback, useEffect, useState } from "react";
import { errorCode, signOut, startSession, type Identity } from "../lib/api";
import { forgetCache } from "../lib/data";
import { messageFor } from "../lib/messages";
import { bootTelegram, haptic } from "../lib/telegram";
import { App } from "./app";
import { Icon, type IconName } from "./icons";
import { Button, Skeleton } from "./ui";

type GateState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly identity: Identity }
  | { readonly kind: "stopped"; readonly icon: IconName; readonly title: string; readonly message: string; readonly retry: boolean };

function stoppedFor(error: unknown): GateState {
  const code = errorCode(error);
  if (code === "outside") {
    return { kind: "stopped", icon: "phone", title: "از داخل تلگرام باز کنید", message: messageFor(error), retry: false };
  }
  if (code === "user_blocked") {
    return { kind: "stopped", icon: "ban", title: "حساب مسدود است", message: messageFor(error), retry: false };
  }
  if (code === "network" || code === "dependency_down" || code === "rate_limited") {
    return { kind: "stopped", icon: "refresh", title: "اتصال برقرار نشد", message: messageFor(error), retry: true };
  }
  return { kind: "stopped", icon: "alert", title: "ورود انجام نشد", message: messageFor(error), retry: true };
}

export function SessionGate() {
  const [state, setState] = useState<GateState>({ kind: "loading" });

  const begin = useCallback(() => {
    setState({ kind: "loading" });
    startSession().then(
      (identity) => {
        setState({ kind: "ready", identity });
      },
      (error: unknown) => {
        haptic.error();
        setState(stoppedFor(error));
      },
    );
  }, []);

  useEffect(() => {
    bootTelegram();
    begin();
  }, [begin]);

  const leave = useCallback(() => {
    void signOut().finally(() => {
      forgetCache();
      setState({
        kind: "stopped",
        icon: "logout",
        title: "از حساب خارج شدید",
        message: "برای ورود دوباره، برنامه را از ربات باز کنید یا دکمهٔ زیر را بزنید.",
        retry: true,
      });
    });
  }, []);

  if (state.kind === "ready") {
    return <App identity={state.identity} onSignOut={leave} />;
  }

  if (state.kind === "loading") {
    return (
      <div className="app app-boot" aria-busy="true" aria-label="در حال ورود">
        <div className="app-header">
          <Skeleton width="36px" height={36} radius={18} />
          <div className="header-title">
            <Skeleton width="40%" height={16} />
          </div>
        </div>
        <main className="app-main">
          <div className="stack">
            <Skeleton height={176} radius={24} />
            <div className="tiles tiles-3">
              <Skeleton height={86} radius={18} />
              <Skeleton height={86} radius={18} />
              <Skeleton height={86} radius={18} />
            </div>
            <Skeleton height={64} radius={18} />
            <Skeleton height={64} radius={18} />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="gate">
      <div className="gate-card">
        <span className="gate-icon">
          <Icon name={state.icon} size={32} />
        </span>
        <p className="gate-brand">TomMember</p>
        <h1>{state.title}</h1>
        <p>{state.message}</p>
        {state.retry ? (
          <Button icon="refresh" onClick={begin}>
            تلاش دوباره
          </Button>
        ) : null}
      </div>
    </div>
  );
}
