"use client";

import { theme } from "@tommember/ui";
import { useEffect, useState } from "react";
import { authorizedGet, messageForAuthCode, watchUnread, type IdentityView } from "../lib/auth-api.js";
import {
  destinationsFor,
  openSection,
  parseShellView,
  popSection,
  sectionLabel,
  sectionPath,
  type ShellSection,
  type ShellView,
} from "../lib/shell-view.js";
import { SectionActions } from "./section-actions.js";

type ScreenState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly view: ShellView }
  | { readonly kind: "failed"; readonly message: string };

export function AppShell({
  identity,
  onLogout,
}: {
  readonly identity: IdentityView;
  readonly onLogout: () => void;
}) {
  const [stack, setStack] = useState<readonly ShellSection[]>(["home"]);
  const [attempt, setAttempt] = useState(0);
  const [unread, setUnread] = useState(0);
  const [screen, setScreen] = useState<ScreenState>({ kind: "loading" });
  const current = stack[stack.length - 1] ?? "home";
  const depth = stack.length;

  useEffect(() => {
    const button = window.Telegram?.WebApp?.BackButton;
    if (button === undefined) {
      return;
    }
    const onBack = () => {
      setStack((prev) => popSection(prev));
    };
    if (depth > 1) {
      button.onClick?.(onBack);
      button.show?.();
    } else {
      button.hide?.();
    }
    return () => {
      button.offClick?.(onBack);
      button.hide?.();
    };
  }, [depth]);

  useEffect(() => watchUnread(setUnread), []);

  useEffect(() => {
    let cancelled = false;
    setScreen({ kind: "loading" });
    void authorizedGet(sectionPath(current))
      .then((body) => {
        if (cancelled) {
          return;
        }
        const view = parseShellView(body);
        if (view.section !== current) {
          throw new Error("session_invalid");
        }
        setScreen({ kind: "ready", view });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        const code = error instanceof Error ? error.message : "network";
        setScreen({ kind: "failed", message: messageForAuthCode(code) });
      });
    return () => {
      cancelled = true;
    };
  }, [current, attempt]);

  return (
    <main style={frame}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <p style={{ margin: 0, color: theme.accent, fontSize: 13, letterSpacing: "0.08em" }}>
          TOMMEMBER{unread > 0 ? ` · ${unread}` : ""}
        </p>
        {depth > 1 ? (
          <button type="button" onClick={() => setStack((prev) => popSection(prev))} style={quietButton}>
            بازگشت
          </button>
        ) : null}
      </header>
      <section style={{ flex: 1, overflow: "auto", padding: "20px 0" }}>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 500 }}>{sectionLabel(current)}</h1>
        {screen.kind === "loading" ? <p style={muted}>در حال خواندن</p> : null}
        {screen.kind === "failed" ? (
          <div>
            <p style={muted}>{screen.message}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)} style={quietButton}>
              تلاش دوباره
            </button>
          </div>
        ) : null}
        {screen.kind === "ready" ? (
          <Screen
            view={screen.view}
            shell={identity.shell}
            onLogout={onLogout}
            onDone={() => setAttempt((value) => value + 1)}
          />
        ) : null}
      </section>
      <nav style={nav}>
        {destinationsFor(identity.shell).map((section) => (
          <button
            key={section}
            type="button"
            onClick={() => setStack((prev) => openSection(prev, section))}
            style={{
              ...navButton,
              color: section === current ? theme.accent : theme.muted,
              borderColor: section === current ? theme.accent : theme.line,
            }}
          >
            {sectionLabel(section)}
          </button>
        ))}
      </nav>
    </main>
  );
}

function Screen({
  view,
  shell,
  onLogout,
  onDone,
}: {
  readonly view: ShellView;
  readonly shell: "customer" | "staff";
  readonly onLogout: () => void;
  readonly onDone: () => void;
}) {
  return (
    <div>
      {view.lines.map((line) => (
        <p key={line.label} style={{ margin: "14px 0 0", lineHeight: 1.7 }}>
          <span style={{ color: theme.muted }}>{line.label}</span>
          <span> {line.value}</span>
        </p>
      ))}
      {view.rows.length === 0 &&
      (view.section === "orders" || view.section === "customers" || view.section === "sessions") ? (
        <p style={muted}>موردی ثبت نشده است.</p>
      ) : null}
      {view.rows.map((row) => (
        <article key={row.id} style={card}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 500 }}>{row.title}</h2>
          <p style={{ ...muted, marginTop: 8 }}>{row.detail}</p>
        </article>
      ))}
      <SectionActions shell={shell} view={view} onDone={onDone} />
      {view.section === "account" ? (
        <button type="button" onClick={onLogout} style={{ ...quietButton, marginTop: 24 }}>
          خروج
        </button>
      ) : null}
    </div>
  );
}

const frame: {
  readonly minHeight: "100vh";
  readonly display: "flex";
  readonly flexDirection: "column";
  readonly padding: string;
  readonly background: string;
  readonly color: string;
} = {
  minHeight: "100vh",
  display: "flex",
  flexDirection: "column",
  padding: "20px 16px 12px",
  background: theme.background,
  color: theme.text,
};

const muted: {
  readonly margin: string;
  readonly color: string;
  readonly lineHeight: number;
} = {
  margin: "12px 0 0",
  color: theme.muted,
  lineHeight: 1.7,
};

const card: {
  readonly marginTop: number;
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
} = {
  marginTop: 12,
  background: theme.surface,
  border: `1px solid ${theme.line}`,
  borderRadius: 16,
  padding: "16px",
};

const quietButton: {
  readonly background: string;
  readonly color: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
} = {
  background: "transparent",
  color: theme.text,
  border: `1px solid ${theme.line}`,
  borderRadius: 12,
  padding: "10px 14px",
  font: "inherit",
};

const nav: {
  readonly display: "flex";
  readonly gap: number;
  readonly overflowX: "auto";
} = {
  display: "flex",
  gap: 8,
  overflowX: "auto",
};

const navButton: {
  readonly flex: string;
  readonly minWidth: number;
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
} = {
  flex: "1 0 auto",
  minWidth: 72,
  background: "transparent",
  border: "1px solid",
  borderRadius: 12,
  padding: "12px 8px",
  font: "inherit",
};
