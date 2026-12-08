"use client";

import { Fragment, type ReactNode } from "react";
import { useSection } from "../lib/data";
import { grouped, relativeTime, signedAmount } from "../lib/format";
import type { RowKind, Section, ShellRow, Tone } from "../lib/resources";
import { haptic } from "../lib/telegram";
import { useApp } from "./app-context";
import { Icon, type IconName } from "./icons";
import { Chips, EmptyState, ErrorState, ListSkeleton, MoreButton, Pill } from "./ui";

const kindIcon: Readonly<Record<RowKind, IconName>> = {
  order: "orders",
  payment: "receipt",
  ticket: "chat",
  customer: "user",
  service: "box",
  session: "key",
  audit: "activity",
  ledger: "wallet",
};

export function rowTone(row: ShellRow): Tone {
  if (row.kind === "ledger" && row.amount !== null && row.status === null) {
    return row.amount.startsWith("-") ? "neutral" : "positive";
  }
  return row.status?.tone ?? "neutral";
}

function ledgerIcon(row: ShellRow): IconName {
  if (row.amount === null || row.status !== null) {
    return "clock";
  }
  return row.amount.startsWith("-") ? "arrowUp" : "arrowDown";
}

export function Row({
  row,
  onOpen,
  trailing,
}: {
  readonly row: ShellRow;
  readonly onOpen?: (() => void) | null;
  readonly trailing?: ReactNode;
}) {
  const icon = row.kind === "ledger" ? ledgerIcon(row) : kindIcon[row.kind];
  const tone = rowTone(row);
  const body = (
    <>
      <span className="row-icon" data-tone={tone}>
        <Icon name={icon} size={20} />
      </span>
      <span className="row-main">
        <span className="row-title">{row.title}</span>
        {row.subtitle === null || row.subtitle.length === 0 ? null : <span className="row-sub">{row.subtitle}</span>}
      </span>
      <span className="row-end">
        {row.amount === null ? null : (
          <span className="row-amount" data-tone={row.kind === "ledger" ? tone : undefined}>
            {row.kind === "ledger" && row.status === null ? signedAmount(row.amount) : grouped(row.amount)}
          </span>
        )}
        {row.status === null ? null : <Pill status={row.status} />}
        {row.time === null ? null : <span className="row-time">{relativeTime(row.time)}</span>}
      </span>
      {trailing}
    </>
  );
  if (onOpen === undefined || onOpen === null) {
    return <div className="row">{body}</div>;
  }
  return (
    <button
      type="button"
      className="row row-button"
      onClick={() => {
        haptic.tap();
        onOpen();
      }}
    >
      {body}
    </button>
  );
}

/** Which screen a row opens, if any. */
export function useRowOpener(): (row: ShellRow) => (() => void) | null {
  const { push, staff } = useApp();
  return (row) => {
    if (row.kind === "order") return () => push({ kind: "order", id: row.id });
    if (row.kind === "payment") return () => push({ kind: "payment", id: row.id });
    if (row.kind === "ticket") return () => push({ kind: "ticket", id: row.id });
    if (row.kind === "customer" && staff) return () => push({ kind: "customer", id: row.id });
    if (row.kind === "service" && staff) return () => push({ kind: "service", id: row.id });
    return null;
  };
}

export function RowList({
  rows,
  onOpen,
}: {
  readonly rows: readonly ShellRow[];
  readonly onOpen?: (row: ShellRow) => (() => void) | null;
}) {
  const opener = useRowOpener();
  const open = onOpen ?? opener;
  const groups: { readonly title: string | null; readonly rows: ShellRow[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last.title === row.group) {
      last.rows.push(row);
    } else {
      groups.push({ title: row.group, rows: [row] });
    }
  }
  return (
    <>
      {groups.map((group, index) => (
        <Fragment key={`${group.title ?? "rows"}-${index}`}>
          {group.title === null ? null : <h3 className="group-title">{group.title}</h3>}
          <div className="list">
            {group.rows.map((row) => (
              <Row key={`${row.kind}-${row.id}`} row={row} onOpen={open(row)} />
            ))}
          </div>
        </Fragment>
      ))}
    </>
  );
}

const emptyCopy: Readonly<Partial<Record<Section, { icon: IconName; title: string; text: string }>>> = {
  orders: { icon: "orders", title: "سفارشی نیست", text: "سفارش‌هایی که ثبت می‌شوند اینجا دیده می‌شوند." },
  wallet: { icon: "wallet", title: "تراکنشی نیست", text: "شارژ، رزرو و برداشت کیف پول اینجا ثبت می‌شود." },
  payments: { icon: "receipt", title: "رسیدی نیست", text: "رسیدهای کارت‌به‌کارت و وضعیت بررسی‌شان اینجاست." },
  tickets: { icon: "chat", title: "گفتگویی نیست", text: "هر سؤال یا مشکلی داشتید، یک گفتگوی تازه باز کنید." },
  customers: { icon: "users", title: "مشتری‌ای نیست", text: "مشتری‌ها با اولین ورود به ربات اینجا اضافه می‌شوند." },
  services: { icon: "box", title: "خدمتی تعریف نشده", text: "برای شروع فروش، اولین خدمت را بسازید." },
  sessions: { icon: "key", title: "نشستی نیست", text: "نشست‌های تلگرام را برای انجام سفارش‌ها اضافه کنید." },
  audit: { icon: "activity", title: "رویدادی نیست", text: "کارهای حساس اینجا ثبت می‌شوند." },
};

/** A section of the shell API as a filterable, paged list. */
export function SectionList({
  section,
  filter,
  onFilter,
  header,
  emptyAction,
  onOpen,
}: {
  readonly section: Section;
  readonly filter: string | null;
  readonly onFilter: (filter: string) => void;
  readonly header?: (lines: NonNullable<ReturnType<typeof useSection>["view"]>["lines"]) => ReactNode;
  readonly emptyAction?: ReactNode;
  readonly onOpen?: (row: ShellRow) => (() => void) | null;
}) {
  const { pulse } = useApp();
  const list = useSection(section, filter);
  const view = list.view;
  const empty = emptyCopy[section] ?? { icon: "info" as IconName, title: "چیزی نیست", text: "" };
  const badges = pulse?.badges ?? {};
  return (
    <div className="stack">
      {view === null ? null : (
        <Chips
          label="فیلتر"
          value={view.filter}
          onChange={onFilter}
          options={view.filters.map((option) => ({
            ...option,
            badge: option.key === "pending" || option.key === "open" || option.key === "active" ? badges[section] : undefined,
          }))}
        />
      )}
      {view === null ? null : header?.(view.lines)}
      {view === null && list.error !== null ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {view === null && list.error === null ? <ListSkeleton /> : null}
      {view !== null && list.rows.length === 0 ? (
        <EmptyState icon={empty.icon} title={empty.title} text={empty.text} action={emptyAction} />
      ) : null}
      {view !== null && list.rows.length > 0 ? <RowList rows={list.rows} onOpen={onOpen} /> : null}
      {view !== null && list.next !== null ? <MoreButton busy={list.loadingMore} onClick={list.loadMore} /> : null}
    </div>
  );
}
