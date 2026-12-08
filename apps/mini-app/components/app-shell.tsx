"use client";

import { theme } from "@tommember/ui";
import { useEffect, useState } from "react";
import { authorizedGet, messageForAuthCode, watchUnread, type IdentityView } from "../lib/auth-api";
import {
  findLine,
  isMoneyLine,
  isProfileLine,
  metricSection,
  moreDestinations,
  openSection,
  parseShellView,
  popSection,
  primaryTabs,
  sectionLabel,
  sectionPath,
  tabLabel,
  type ShellLine,
  type ShellRow,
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [screen, setScreen] = useState<ScreenState>({ kind: "loading" });
  const current = stack[stack.length - 1] ?? "home";
  const depth = stack.length;
  const moreItems = moreDestinations(identity.shell);
  const moreActive = moreOpen || moreItems.indexOf(current) >= 0;

  useEffect(() => {
    const button = window.Telegram?.WebApp?.BackButton;
    if (button === undefined) {
      return;
    }
    const onBack = () => {
      setMoreOpen(false);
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

  function open(section: ShellSection): void {
    setMoreOpen(false);
    setStack((prev) => openSection(prev, section));
  }

  return (
    <main style={frame}>
      <header style={header}>
        <div style={{ minWidth: 0 }}>
          <p style={name}>{identity.displayName}</p>
          <p style={role}>
            {identity.tenantName} · {identity.shell === "staff" ? "کارکنان" : "مشتری"}
          </p>
        </div>
        {depth > 1 ? (
          <button type="button" onClick={() => open("home")} style={quietButton}>
            خانه
          </button>
        ) : null}
      </header>
      <section style={content}>
        {current === "home" ? null : (
          <div style={{ marginBottom: 16 }}>
            <h1 style={title}>{sectionLabel(current)}</h1>
            <p style={hint}>{sectionHint(current)}</p>
          </div>
        )}
        {unread > 0 ? <p style={pill}>{persianDigits(unread)} اعلان خوانده‌نشده</p> : null}
        {screen.kind === "loading" ? <p style={hint}>در حال خواندن</p> : null}
        {screen.kind === "failed" ? (
          <article style={card}>
            <p style={{ margin: 0, lineHeight: 1.7 }}>{screen.message}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)} style={primaryButton}>
              تلاش دوباره
            </button>
          </article>
        ) : null}
        {screen.kind === "ready" ? (
          <Screen
            view={screen.view}
            shell={identity.shell}
            onOpen={open}
            onLogout={onLogout}
            onDone={() => setAttempt((value) => value + 1)}
          />
        ) : null}
      </section>
      {moreOpen ? (
        <div style={sheetWrap}>
          <button type="button" aria-label="بستن" onClick={() => setMoreOpen(false)} style={backdrop} />
          <div style={sheet}>
            <p style={{ margin: "4px 8px 8px", color: theme.muted, fontSize: 13 }}>بخش‌های دیگر</p>
            {moreItems.map((section) => (
              <button
                key={section}
                type="button"
                onClick={() => open(section)}
                style={{
                  ...sheetButton,
                  color: section === current ? theme.background : theme.text,
                  background: section === current ? theme.accent : "transparent",
                }}
              >
                {sectionLabel(section)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <nav style={nav}>
        {primaryTabs(identity.shell).map((section) => (
          <button
            key={section}
            type="button"
            onClick={() => open(section)}
            style={tabStyle(section === current && !moreOpen)}
          >
            {tabLabel(section)}
          </button>
        ))}
        <button type="button" onClick={() => setMoreOpen((openSheet) => !openSheet)} style={tabStyle(moreActive)}>
          بیشتر
        </button>
      </nav>
    </main>
  );
}

function Screen({
  view,
  shell,
  onOpen,
  onLogout,
  onDone,
}: {
  readonly view: ShellView;
  readonly shell: "customer" | "staff";
  readonly onOpen: (section: ShellSection) => void;
  readonly onLogout: () => void;
  readonly onDone: () => void;
}) {
  if (view.section === "home") {
    return <Home view={view} shell={shell} onOpen={onOpen} />;
  }
  if (view.section === "account") {
    return <Account lines={view.lines} onLogout={onLogout} />;
  }
  if (view.section === "wallet" || view.section === "dashboard") {
    return (
      <div>
        {view.section === "wallet" ? <Money lines={view.lines} /> : <Metrics lines={view.lines} onOpen={onOpen} />}
        {view.section === "wallet" ? (
          <button type="button" onClick={() => onOpen("payments")} style={primaryButton}>
            شارژ با رسید
          </button>
        ) : null}
      </div>
    );
  }
  const notes = view.lines.filter((line) => !isProfileLine(line.label) && !isMoneyLine(line.label));
  return (
    <div>
      {notes.map((line) => (
        <p key={line.label} style={hint}>
          {line.label} {line.value}
        </p>
      ))}
      <SectionActions shell={shell} view={view} onDone={onDone} />
      <RowList section={view.section} rows={view.rows} />
    </div>
  );
}

function Home({
  view,
  shell,
  onOpen,
}: {
  readonly view: ShellView;
  readonly shell: "customer" | "staff";
  readonly onOpen: (section: ShellSection) => void;
}) {
  const metrics = view.lines.filter((line) => metricSection(line.label) !== null);
  return (
    <div>
      <h1 style={title}>{shell === "staff" ? "میز کار" : "خانه"}</h1>
      <p style={hint}>
        {shell === "staff" ? "وضعیت همین مجموعه، بدون دادهٔ مشتری دیگر." : "موجودی، سفارش و گفتگوهای همین حساب."}
      </p>
      {shell === "customer" ? <Money lines={view.lines} /> : null}
      {shell === "customer" ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button type="button" onClick={() => onOpen("payments")} style={primaryButton}>
            شارژ
          </button>
          <button type="button" onClick={() => onOpen("orders")} style={quietWide}>
            سفارش
          </button>
        </div>
      ) : null}
      <Metrics lines={metrics} onOpen={onOpen} />
    </div>
  );
}

function Money({ lines }: { readonly lines: readonly ShellLine[] }) {
  const available = findLine(lines, "موجودی");
  const reserved = findLine(lines, "رزرو");
  const missing = findLine(lines, "کیف پول");
  if (available === null && reserved === null) {
    return (
      <article style={card}>
        <p style={{ margin: 0, lineHeight: 1.7 }}>{missing ?? "کیف پول با اولین رسید ساخته می‌شود."}</p>
      </article>
    );
  }
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <article style={hero}>
        <p style={eyebrow}>موجودی قابل استفاده</p>
        <p style={heroValue}>{available ?? "ساخته نشده"}</p>
      </article>
      <article style={card}>
        <p style={eyebrow}>رزرو شده برای سفارش باز</p>
        <p style={value}>{reserved ?? "ساخته نشده"}</p>
      </article>
    </div>
  );
}

function Metrics({
  lines,
  onOpen,
}: {
  readonly lines: readonly ShellLine[];
  readonly onOpen: (section: ShellSection) => void;
}) {
  if (lines.length === 0) {
    return null;
  }
  return (
    <div style={metricGrid}>
      {lines.map((line) => {
        const target = metricSection(line.label);
        if (target === null) {
          return (
            <article key={line.label} style={stat}>
              <p style={eyebrow}>{line.label}</p>
              <p style={value}>{line.value}</p>
            </article>
          );
        }
        return (
          <button key={line.label} type="button" onClick={() => onOpen(target)} style={metricButton}>
            <span style={eyebrow}>{line.label}</span>
            <span style={value}>{line.value}</span>
          </button>
        );
      })}
    </div>
  );
}

function Account({ lines, onLogout }: { readonly lines: readonly ShellLine[]; readonly onLogout: () => void }) {
  return (
    <div>
      {lines.map((line) => (
        <article key={line.label} style={card}>
          <p style={eyebrow}>{line.label}</p>
          <p style={value}>{line.value}</p>
        </article>
      ))}
      <button type="button" onClick={onLogout} style={quietWide}>
        خروج از حساب
      </button>
    </div>
  );
}

function RowList({ section, rows }: { readonly section: ShellSection; readonly rows: readonly ShellRow[] }) {
  if (rows.length === 0) {
    return (
      <article style={card}>
        <p style={{ margin: 0, lineHeight: 1.7 }}>{emptyCopy(section)}</p>
      </article>
    );
  }
  return (
    <div>
      {rows.map((row) => (
        <article key={row.id} style={card}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 500, overflowWrap: "anywhere" }}>{row.title}</h2>
          <p style={{ ...hint, marginTop: 8 }}>{row.detail}</p>
        </article>
      ))}
    </div>
  );
}

function tabStyle(active: boolean): {
  readonly minWidth: 0;
  readonly minHeight: number;
  readonly borderRadius: number;
  readonly border: string;
  readonly font: string;
  readonly fontSize: number;
  readonly color: string;
  readonly background: string;
} {
  return {
    minWidth: 0,
    minHeight: 44,
    borderRadius: 14,
    border: "0",
    font: "inherit",
    fontSize: 13,
    color: active ? theme.background : theme.text,
    background: active ? theme.accent : theme.surface,
  };
}

function sectionHint(section: ShellSection): string {
  if (section === "orders") return "هر سفارش مبلغ را رزرو می‌کند و نتیجه را کارکنان ثبت می‌کنند.";
  if (section === "wallet") return "مبلغ‌ها تومان و بدون اعشار هستند.";
  if (section === "payments") return "رسید را بفرستید. بعد از تأیید، موجودی اضافه می‌شود.";
  if (section === "tickets") return "پیام‌ها برای همین حساب می‌ماند.";
  if (section === "customers") return "فقط مشتریان همین مجموعه.";
  if (section === "sessions") return "رشتهٔ نشست بعد از ذخیره دیگر نشان داده نمی‌شود.";
  if (section === "dashboard") return "عددها از دادهٔ واقعی همین مجموعه است.";
  if (section === "audit") return "آخرین کارهای ثبت‌شده.";
  return "مشخصات همین ورود تلگرام.";
}

function emptyCopy(section: ShellSection): string {
  if (section === "orders") return "هنوز سفارشی ثبت نشده است.";
  if (section === "customers") return "هنوز مشتری‌ای ثبت نشده است.";
  if (section === "sessions") return "هنوز نشستی ثبت نشده است.";
  if (section === "payments") return "هنوز رسیدی ثبت نشده است.";
  if (section === "tickets") return "هنوز تیکتی ثبت نشده است.";
  if (section === "audit") return "هنوز رویدادی ثبت نشده است.";
  return "موردی برای نمایش نیست.";
}

function persianDigits(value: number): string {
  let text = "";
  for (const char of String(value)) {
    const index = "0123456789".indexOf(char);
    text += index >= 0 ? "۰۱۲۳۴۵۶۷۸۹".charAt(index) : char;
  }
  return text;
}

const frame: {
  readonly position: "relative";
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
  position: "relative",
  height: "100dvh",
  maxHeight: "100dvh",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  padding: "12px 16px calc(10px + var(--tg-content-safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))",
  background: theme.background,
  color: theme.text,
};

const header: {
  readonly display: "flex";
  readonly justifyContent: "space-between";
  readonly alignItems: "center";
  readonly gap: number;
} = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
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
  padding: "16px 0 12px",
};

const name: {
  readonly margin: 0;
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly overflowWrap: "anywhere";
} = {
  margin: 0,
  fontSize: 16,
  fontWeight: 500,
  overflowWrap: "anywhere",
};

const role: {
  readonly margin: string;
  readonly color: string;
  readonly fontSize: number;
} = {
  margin: "4px 0 0",
  color: theme.muted,
  fontSize: 13,
};

const title: {
  readonly margin: 0;
  readonly fontSize: number;
  readonly fontWeight: number;
} = {
  margin: 0,
  fontSize: 28,
  fontWeight: 500,
};

const hint: {
  readonly margin: string;
  readonly color: string;
  readonly lineHeight: number;
  readonly fontSize: number;
} = {
  margin: "8px 0 0",
  color: theme.muted,
  lineHeight: 1.7,
  fontSize: 14,
};

const eyebrow: {
  readonly margin: 0;
  readonly color: string;
  readonly fontSize: number;
} = {
  margin: 0,
  color: theme.muted,
  fontSize: 13,
};

const value: {
  readonly margin: string;
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly lineHeight: number;
  readonly overflowWrap: "anywhere";
} = {
  margin: "8px 0 0",
  fontSize: 18,
  fontWeight: 500,
  lineHeight: 1.45,
  overflowWrap: "anywhere",
};

const heroValue: {
  readonly margin: string;
  readonly color: string;
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly lineHeight: number;
  readonly overflowWrap: "anywhere";
} = {
  margin: "8px 0 0",
  color: theme.accent,
  fontSize: 28,
  fontWeight: 500,
  lineHeight: 1.35,
  overflowWrap: "anywhere",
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

const hero: {
  readonly marginTop: number;
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
} = {
  marginTop: 16,
  background: theme.surface,
  border: `1px solid ${theme.line}`,
  borderRadius: 20,
  padding: "18px",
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

const metricGrid: {
  readonly display: "grid";
  readonly gridTemplateColumns: "1fr 1fr";
  readonly gap: number;
  readonly marginTop: number;
} = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 8,
  marginTop: 12,
};

const metricButton: {
  readonly display: "flex";
  readonly flexDirection: "column";
  readonly alignItems: "stretch";
  readonly textAlign: "right";
  readonly minWidth: 0;
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
  readonly color: string;
} = {
  display: "flex",
  flexDirection: "column",
  alignItems: "stretch",
  textAlign: "right",
  minWidth: 0,
  background: theme.surface,
  border: `1px solid ${theme.line}`,
  borderRadius: 16,
  padding: "14px",
  font: "inherit",
  color: theme.text,
};

const pill: {
  readonly display: "inline-block";
  readonly margin: string;
  readonly padding: string;
  readonly borderRadius: number;
  readonly background: string;
  readonly color: string;
  readonly fontSize: number;
} = {
  display: "inline-block",
  margin: "0 0 12px",
  padding: "6px 10px",
  borderRadius: 999,
  background: theme.surface,
  color: theme.accent,
  fontSize: 13,
};

const primaryButton: {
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
  marginTop: 16,
  background: theme.accent,
  color: theme.background,
  border: "0",
  borderRadius: 14,
  padding: "12px 14px",
  font: "inherit",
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
  padding: "8px 12px",
  font: "inherit",
};

const quietWide: {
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
  marginTop: 16,
  background: "transparent",
  color: theme.text,
  border: `1px solid ${theme.line}`,
  borderRadius: 14,
  padding: "12px 14px",
  font: "inherit",
};

const nav: {
  readonly display: "grid";
  readonly gridTemplateColumns: "repeat(4, minmax(0, 1fr))";
  readonly gap: number;
  readonly flex: "0 0 auto";
} = {
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  gap: 8,
  flex: "0 0 auto",
};

const sheetWrap: {
  readonly position: "absolute";
  readonly inset: 0;
  readonly zIndex: number;
} = {
  position: "absolute",
  inset: 0,
  zIndex: 2,
};

const backdrop: {
  readonly position: "absolute";
  readonly inset: 0;
  readonly border: string;
  readonly background: string;
  readonly padding: 0;
} = {
  position: "absolute",
  inset: 0,
  border: "0",
  background: "rgba(0, 0, 0, 0.55)",
  padding: 0,
};

const sheet: {
  readonly position: "absolute";
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly maxHeight: "70%";
  readonly overflow: "auto";
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
} = {
  position: "absolute",
  left: 16,
  right: 16,
  bottom: 74,
  maxHeight: "70%",
  overflow: "auto",
  background: theme.surface,
  border: `1px solid ${theme.line}`,
  borderRadius: 20,
  padding: "12px",
};

const sheetButton: {
  readonly display: "block";
  readonly width: "100%";
  readonly textAlign: "right";
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly marginTop: number;
  readonly font: string;
} = {
  display: "block",
  width: "100%",
  textAlign: "right",
  border: "0",
  borderRadius: 12,
  padding: "14px 12px",
  marginTop: 4,
  font: "inherit",
};
