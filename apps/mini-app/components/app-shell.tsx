"use client";

import { theme } from "@tommember/ui";
import { useEffect, useState } from "react";
import { authorizedGet, messageForAuthCode, watchUnread, type IdentityView } from "../lib/auth-api";
import {
  destinationsFor,
  openSection,
  parseShellView,
  popSection,
  sectionLabel,
  sectionPath,
  type ShellSection,
  type ShellView,
} from "../lib/shell-view";
import { SectionActions } from "./section-actions";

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
      <section style={content}>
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
              color: section === current ? theme.background : theme.text,
              background: section === current ? theme.accent : "transparent",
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
      {view.lines.length === 0 ? null : (
        <div style={stats}>
          {view.lines.map((line) => (
            <article key={line.label} style={{ ...stat, gridColumn: spanFor(line.value) }}>
              <p style={{ margin: 0, color: theme.muted, fontSize: 13 }}>{line.label}</p>
              <p style={{ margin: "8px 0 0", fontSize: 18, fontWeight: 500, lineHeight: 1.5, overflowWrap: "anywhere" }}>
                {line.value}
              </p>
            </article>
          ))}
        </div>
      )}
      {view.rows.length === 0 &&
      (view.section === "orders" || view.section === "customers" || view.section === "sessions") ? (
        <p style={muted}>موردی ثبت نشده است.</p>
      ) : null}
      {view.rows.map((row) => (
        <article key={row.id} style={card}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 500 }}>{row.title}</h2>
          <p style={{ ...muted, marginTop: 8, overflowWrap: "anywhere" }}>{row.detail}</p>
        </article>
      ))}
      <SectionActions shell={shell} view={view} onDone={onDone} />
      {view.section === "account" ? (
        <button type="button" onClick={onLogout} style={{ ...quietButton, marginTop: 24, width: "100%" }}>
          خروج
        </button>
      ) : null}
    </div>
  );
}

function spanFor(value: string): "auto" | "1 / -1" {
  return value.length > 18 ? "1 / -1" : "auto";
}

const frame: {
  readonly height: "100dvh";
  readonly maxHeight: "100dvh";
  readonly boxSizing: "border-box";
  readonly display: "flex";
  readonly flexDirection: "column";
  readonly overflow: "hidden";
  readonly padding: string;
  readonly background: string;
  readonly color: string;
} = {
  height: "100dvh",
  maxHeight: "100dvh",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  padding: "16px 16px calc(12px + var(--tg-content-safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))",
  background: theme.background,
  color: theme.text,
};

const content: {
  readonly flex: "1 1 auto";
  readonly minHeight: 0;
  readonly overflow: "auto";
  readonly padding: string;
} = {
  flex: "1 1 auto",
  minHeight: 0,
  overflow: "auto",
  padding: "20px 0 12px",
};

const stats: {
  readonly display: "grid";
  readonly gridTemplateColumns: "1fr 1fr";
  readonly gap: number;
  readonly marginTop: number;
} = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 8,
  marginTop: 16,
};

const stat: {
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly minWidth: 0;
} = {
  background: theme.surface,
  border: `1px solid ${theme.line}`,
  borderRadius: 16,
  padding: "14px",
  minWidth: 0,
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
  readonly display: "grid";
  readonly gridTemplateColumns: "repeat(3, minmax(0, 1fr))";
  readonly gap: number;
  readonly flex: "0 0 auto";
} = {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
  gap: 8,
  flex: "0 0 auto",
};

const navButton: {
  readonly minWidth: 0;
  readonly minHeight: number;
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly textAlign: "center";
} = {
  minWidth: 0,
  minHeight: 44,
  background: "transparent",
  border: "1px solid",
  borderRadius: 12,
  padding: "8px 4px",
  font: "inherit",
  fontSize: 13,
  lineHeight: 1.3,
  textAlign: "center",
};
