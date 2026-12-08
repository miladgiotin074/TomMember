"use client";

import { get } from "../../lib/api";
import { useResource } from "../../lib/data";
import { readDestination, readShellView, type ShellLine, type Tone } from "../../lib/resources";
import { haptic } from "../../lib/telegram";
import { useApp } from "../app-context";
import { Icon, type IconName } from "../icons";
import { RowList } from "../rows";
import { Button, Card, EmptyState, ErrorState, ListSkeleton, SectionTitle, Skeleton } from "../ui";

export function Tile({
  label,
  value,
  tone,
  icon,
  onClick,
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: Tone | null;
  readonly icon?: IconName;
  readonly onClick?: () => void;
}) {
  const content = (
    <>
      <span className="tile-top">
        {icon === undefined ? null : (
          <span className="tile-icon" data-tone={tone ?? "neutral"}>
            <Icon name={icon} size={18} />
          </span>
        )}
        <span className="tile-label">{label}</span>
      </span>
      <span className="tile-value" data-tone={tone ?? undefined}>
        {value}
      </span>
    </>
  );
  if (onClick === undefined) {
    return <div className="tile">{content}</div>;
  }
  return (
    <button
      type="button"
      className="tile tile-button"
      onClick={() => {
        haptic.tap();
        onClick();
      }}
    >
      {content}
    </button>
  );
}

function lineOf(lines: readonly ShellLine[], key: string): ShellLine | undefined {
  return lines.find((line) => line.key === key);
}

/** "۱۲۰٬۰۰۰ تومان" → ["۱۲۰٬۰۰۰", "تومان"] so the number can be set large. */
function splitAmount(value: string): readonly [string, string] {
  const unit = " تومان";
  return value.endsWith(unit) ? [value.slice(0, -unit.length), "تومان"] : [value, ""];
}

function HomeSkeleton() {
  return (
    <div className="stack" aria-busy="true">
      <Skeleton height={176} radius={24} />
      <div className="tiles tiles-3">
        <Skeleton height={86} radius={18} />
        <Skeleton height={86} radius={18} />
        <Skeleton height={86} radius={18} />
      </div>
      <ListSkeleton rows={3} />
    </div>
  );
}

export function CustomerHome() {
  const { push, setTab, openSection, identity } = useApp();
  const home = useResource("shell:home", (signal) => get("/api/v1/shell/home", readShellView, { signal }));
  const view = home.data;
  if (view === null) {
    return home.error === null ? <HomeSkeleton /> : <ErrorState error={home.error} onRetry={home.reload} />;
  }
  const available = lineOf(view.lines, "available");
  const reserved = lineOf(view.lines, "reserved");
  const [amount, unit] = splitAmount(available?.value ?? "۰ تومان");
  const firstName = identity.displayName.split(/\s+/)[0] ?? identity.displayName;
  const tiles: readonly { key: string; icon: IconName; open: () => void }[] = [
    { key: "activeOrders", icon: "orders", open: () => setTab("orders") },
    { key: "openTickets", icon: "chat", open: () => setTab("tickets") },
    { key: "pendingPayments", icon: "receipt", open: () => openSection("payments") },
  ];
  return (
    <div className="stack">
      <section className="hero">
        <p className="hero-greeting">سلام {firstName} 👋</p>
        <p className="hero-label">{available?.label ?? "موجودی قابل استفاده"}</p>
        <p className="hero-amount">
          {amount} <small>{unit}</small>
        </p>
        {reserved === undefined || reserved.value.startsWith("۰") ? null : (
          <p className="hero-sub">
            {reserved.label}: {reserved.value}
          </p>
        )}
        <div className="hero-actions">
          <button
            type="button"
            className="hero-action"
            onClick={() => {
              haptic.tap();
              push({ kind: "orderNew" });
            }}
          >
            <Icon name="plus" size={20} />
            سفارش تازه
          </button>
          <button
            type="button"
            className="hero-action"
            onClick={() => {
              haptic.tap();
              push({ kind: "topup" });
            }}
          >
            <Icon name="wallet" size={20} />
            شارژ کیف پول
          </button>
        </div>
      </section>

      <div className="tiles tiles-3">
        {tiles.map((tile) => {
          const line = lineOf(view.lines, tile.key);
          return line === undefined ? null : (
            <Tile key={tile.key} label={line.label} value={line.value} tone={line.tone} icon={tile.icon} onClick={tile.open} />
          );
        })}
      </div>

      {view.rows.length === 0 ? (
        <Card className="onboarding">
          <h2>از کجا شروع کنم؟</h2>
          <ol className="steps">
            <li>
              <strong>کیف پول را شارژ کنید.</strong> مبلغ را کارت‌به‌کارت کنید و عکس رسید را بفرستید.
            </li>
            <li>
              <strong>فهرست شماره‌ها را بفرستید.</strong> هر شماره در یک خط؛ پیش از ثبت، تعداد و هزینه را می‌بینید.
            </li>
            <li>
              <strong>پیشرفت را دنبال کنید.</strong> نتیجهٔ هر سفارش همین‌جا و در ربات خبر داده می‌شود.
            </li>
          </ol>
          <Button icon="wallet" onClick={() => push({ kind: "topup" })}>
            شارژ کیف پول
          </Button>
        </Card>
      ) : (
        <>
          <SectionTitle action={{ label: "همه", run: () => setTab("orders") }}>سفارش‌های اخیر</SectionTitle>
          <RowList rows={view.rows.map((row) => ({ ...row, group: null }))} />
        </>
      )}
    </div>
  );
}

const staffTiles: readonly { readonly key: string; readonly icon: IconName }[] = [
  { key: "pendingPayments", icon: "receipt" },
  { key: "activeOrders", icon: "orders" },
  { key: "waitingTickets", icon: "chat" },
  { key: "sessions", icon: "key" },
];

export function StaffHome() {
  const { push, openSection } = useApp();
  const home = useResource("shell:home", (signal) => get("/api/v1/shell/home", readShellView, { signal }));
  const destination = useResource("settings:payment", (signal) =>
    get("/api/v1/settings/payment", readDestination, { signal }),
  );
  const view = home.data;
  if (view === null) {
    return home.error === null ? <HomeSkeleton /> : <ErrorState error={home.error} onRetry={home.reload} />;
  }
  const revenue = lineOf(view.lines, "revenueToday");
  const topups = lineOf(view.lines, "topupsToday");
  const customers = lineOf(view.lines, "customers");
  const [amount, unit] = splitAmount(revenue?.value ?? "۰ تومان");
  return (
    <div className="stack">
      <section className="hero hero-staff">
        <p className="hero-label">{revenue?.label ?? "درآمد امروز"}</p>
        <p className="hero-amount">
          {amount} <small>{unit}</small>
        </p>
        <div className="hero-meta">
          {topups === undefined ? null : (
            <span>
              {topups.label}: {topups.value}
            </span>
          )}
          {customers === undefined ? null : (
            <button type="button" onClick={() => openSection("customers")}>
              {customers.value} {customers.label}
            </button>
          )}
        </div>
      </section>

      {destination.data !== null && !destination.data.configured ? (
        <button type="button" className="callout" data-tone="warning" onClick={() => push({ kind: "destination" })}>
          <Icon name="card" />
          <span>
            <strong>کارت مقصد تنظیم نشده است</strong>
            <small>تا تنظیم نشود، مشتری‌ها نمی‌توانند کیف پول را شارژ کنند.</small>
          </span>
          <Icon name="chevron" size={18} />
        </button>
      ) : null}

      <div className="tiles">
        {staffTiles.map((tile) => {
          const line = lineOf(view.lines, tile.key);
          return line === undefined ? null : (
            <Tile
              key={tile.key}
              label={line.label}
              value={line.value}
              tone={line.tone}
              icon={tile.icon}
              onClick={line.target === null ? undefined : () => openSection(line.target ?? "home")}
            />
          );
        })}
      </div>

      {view.rows.length === 0 ? (
        <EmptyState icon="check" title="صف کاری خالی است" text="رسید، سفارش یا تیکتی منتظر شما نیست." />
      ) : (
        <RowList rows={view.rows} />
      )}
    </div>
  );
}
