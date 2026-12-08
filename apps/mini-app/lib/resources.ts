/**
 * Typed views of the API's responses. Every reader checks the shape it relies on,
 * so a server change shows an error state instead of a broken screen.
 */
import { ApiError } from "./api";

export type Tone = "positive" | "negative" | "warning" | "info" | "neutral";

export type Section =
  | "home"
  | "orders"
  | "wallet"
  | "payments"
  | "tickets"
  | "customers"
  | "services"
  | "sessions"
  | "audit"
  | "account";

export const sections: readonly Section[] = [
  "home",
  "orders",
  "wallet",
  "payments",
  "tickets",
  "customers",
  "services",
  "sessions",
  "audit",
  "account",
];

export type RowKind = "order" | "payment" | "ticket" | "customer" | "service" | "session" | "audit" | "ledger";

export interface RowStatus {
  readonly code: string;
  readonly label: string;
  readonly tone: Tone;
}

export interface ShellLine {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly tone: Tone | null;
  readonly target: Section | null;
}

export interface ShellRow {
  readonly id: string;
  readonly kind: RowKind;
  readonly title: string;
  readonly subtitle: string | null;
  readonly amount: string | null;
  readonly status: RowStatus | null;
  readonly time: string | null;
  readonly group: string | null;
}

export interface ShellFilter {
  readonly key: string;
  readonly label: string;
}

export interface ShellView {
  readonly section: Section;
  readonly title: string;
  readonly lines: readonly ShellLine[];
  readonly rows: readonly ShellRow[];
  readonly next: string | null;
  readonly filter: string | null;
  readonly filters: readonly ShellFilter[];
}

export interface Mutation {
  readonly id: string;
  readonly replay: boolean;
}

export interface ServiceItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly unitPrice: string;
  readonly minQuantity: number;
  readonly maxQuantity: number;
  readonly active: boolean;
}

export interface OrderQuote {
  readonly submitted: number;
  readonly valid: number;
  readonly rejected: number;
  readonly duplicates: number;
  readonly suppressed: number;
  readonly unitPrice: string;
  readonly total: string;
  readonly available: string;
  readonly sufficient: boolean;
  readonly minQuantity: number;
  readonly maxQuantity: number;
  readonly quantityOk: boolean;
}

export interface Party {
  readonly id: string;
  readonly name: string;
}

export interface OrderDetail {
  readonly id: string;
  readonly shortId: string;
  readonly status: RowStatus;
  readonly settlement: { readonly code: string; readonly label: string };
  readonly service: Party;
  readonly customer: Party | null;
  readonly quantities: {
    readonly submitted: number;
    readonly valid: number;
    readonly rejected: number;
    readonly succeeded: number;
    readonly failed: number;
  };
  readonly amounts: {
    readonly unitPrice: string;
    readonly total: string;
    readonly reserved: string;
    readonly captured: string;
    readonly released: string;
    readonly refunded: string;
  };
  readonly cancelReason: string | null;
  readonly createdAt: string;
  readonly completedAt: string | null;
  readonly items: readonly { readonly lineNo: number; readonly mask: string; readonly status: string }[];
  readonly itemCount: number;
  readonly events: readonly { readonly label: string; readonly time: string }[];
  readonly can: { readonly settle: boolean; readonly refund: boolean; readonly cancel: boolean };
}

export interface PaymentDetail {
  readonly id: string;
  readonly amount: string;
  readonly status: RowStatus;
  readonly note: string | null;
  readonly reviewNote: string | null;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
  readonly customer: Party | null;
  readonly receipt: { readonly mime: string; readonly sizeBytes: number } | null;
  readonly can: { readonly approve: boolean; readonly reject: boolean };
}

export interface PaymentDestination {
  readonly configured: boolean;
  readonly cardNumber: string | null;
  readonly holder: string | null;
  readonly bank: string | null;
  readonly sheba: string | null;
  readonly note: string | null;
}

export interface TicketMessage {
  readonly id: string;
  readonly body: string;
  readonly fromStaff: boolean;
  readonly mine: boolean;
  readonly author: string;
  readonly time: string;
}

export interface TicketThread {
  readonly id: string;
  readonly subject: string;
  readonly status: RowStatus;
  readonly createdAt: string;
  readonly closedAt: string | null;
  readonly customer: Party | null;
  readonly messages: readonly TicketMessage[];
  readonly can: { readonly reply: boolean; readonly close: boolean };
}

export interface CustomerDetail {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly telegramId: string;
  readonly status: RowStatus;
  readonly joinedAt: string;
  readonly lastSeenAt: string | null;
  readonly wallet: { readonly available: string; readonly reserved: string };
  readonly counts: {
    readonly orders: number;
    readonly activeOrders: number;
    readonly openTickets: number;
    readonly pendingPayments: number;
  };
  readonly recentOrders: readonly ShellRow[];
}

export interface ProxyItem {
  readonly id: string;
  readonly host: string;
  readonly port: number;
  readonly hasAuth: boolean;
  readonly active: boolean;
  readonly lastOk: boolean | null;
  readonly lastCheckedAt: string | null;
}

export type TargetKind = "order" | "payment" | "ticket" | "customer";

export interface NoticeTarget {
  readonly kind: TargetKind;
  readonly id: string;
}

export interface NotificationItem {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly body: string;
  readonly time: string;
  readonly read: boolean;
  readonly target: NoticeTarget | null;
}

export interface NotificationList {
  readonly unread: number;
  readonly items: readonly NotificationItem[];
}

export interface Pulse {
  readonly unread: number;
  readonly latest: NotificationItem | null;
  readonly badges: Readonly<Record<string, number>>;
}

// ---------------------------------------------------------------- readers

function fail(): never {
  throw new ApiError("response_invalid");
}

function record(value: unknown): object {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : fail();
}

function field(value: object, key: string): unknown {
  return Reflect.get(value, key);
}

function text(value: object, key: string): string {
  const found = field(value, key);
  return typeof found === "string" ? found : fail();
}

function maybeText(value: object, key: string): string | null {
  const found = field(value, key);
  if (found === null || found === undefined) {
    return null;
  }
  return typeof found === "string" ? found : fail();
}

function count(value: object, key: string): number {
  const found = field(value, key);
  return typeof found === "number" && Number.isFinite(found) ? found : fail();
}

function flag(value: object, key: string): boolean {
  const found = field(value, key);
  return typeof found === "boolean" ? found : fail();
}

function amount(value: object, key: string): string {
  const found = field(value, key);
  return typeof found === "string" && /^-?\d+$/.test(found) ? found : fail();
}

function list<T>(value: object, key: string, read: (item: unknown) => T): T[] {
  const found = field(value, key);
  return Array.isArray(found) ? found.map(read) : fail();
}

function tone(value: unknown): Tone {
  return value === "positive" || value === "negative" || value === "warning" || value === "info" || value === "neutral"
    ? value
    : "neutral";
}

function section(value: unknown): Section | null {
  return typeof value === "string" && sections.some((entry) => entry === value) ? (value as Section) : null;
}

const rowKinds: readonly RowKind[] = ["order", "payment", "ticket", "customer", "service", "session", "audit", "ledger"];

function rowKind(value: unknown): RowKind {
  const found = rowKinds.find((entry) => entry === value);
  return found ?? fail();
}

export function readStatus(value: unknown): RowStatus {
  const item = record(value);
  return { code: text(item, "code"), label: text(item, "label"), tone: tone(field(item, "tone")) };
}

function readParty(value: unknown): Party | null {
  if (value === null || value === undefined) {
    return null;
  }
  const item = record(value);
  return { id: text(item, "id"), name: text(item, "name") };
}

export function readRow(value: unknown): ShellRow {
  const item = record(value);
  const status = field(item, "status");
  const rowAmount = field(item, "amount");
  return {
    id: text(item, "id"),
    kind: rowKind(field(item, "kind")),
    title: text(item, "title"),
    subtitle: maybeText(item, "subtitle"),
    amount: typeof rowAmount === "string" && /^-?\d+$/.test(rowAmount) ? rowAmount : null,
    status: status === null || status === undefined ? null : readStatus(status),
    time: maybeText(item, "time"),
    group: maybeText(item, "group"),
  };
}

export function readShellView(value: unknown): ShellView {
  const item = record(value);
  return {
    section: section(field(item, "section")) ?? fail(),
    title: text(item, "title"),
    lines: list(item, "lines", (entry) => {
      const line = record(entry);
      return {
        key: text(line, "key"),
        label: text(line, "label"),
        value: text(line, "value"),
        tone: field(line, "tone") === null ? null : tone(field(line, "tone")),
        target: section(field(line, "target")),
      };
    }),
    rows: list(item, "rows", readRow),
    next: maybeText(item, "next"),
    filter: maybeText(item, "filter"),
    filters: list(item, "filters", (entry) => {
      const option = record(entry);
      return { key: text(option, "key"), label: text(option, "label") };
    }),
  };
}

export function readMutation(value: unknown): Mutation {
  const item = record(value);
  return { id: text(item, "id"), replay: field(item, "replay") === true };
}

export function readService(value: unknown): ServiceItem {
  const item = record(value);
  return {
    id: text(item, "id"),
    code: text(item, "code"),
    name: text(item, "name"),
    description: maybeText(item, "description"),
    unitPrice: amount(item, "unitPrice"),
    minQuantity: count(item, "minQuantity"),
    maxQuantity: count(item, "maxQuantity"),
    active: flag(item, "active"),
  };
}

export function readServices(value: unknown): ServiceItem[] {
  return list(record(value), "items", readService);
}

export function readQuote(value: unknown): OrderQuote {
  const item = record(value);
  return {
    submitted: count(item, "submitted"),
    valid: count(item, "valid"),
    rejected: count(item, "rejected"),
    duplicates: count(item, "duplicates"),
    suppressed: count(item, "suppressed"),
    unitPrice: amount(item, "unitPrice"),
    total: amount(item, "total"),
    available: amount(item, "available"),
    sufficient: flag(item, "sufficient"),
    minQuantity: count(item, "minQuantity"),
    maxQuantity: count(item, "maxQuantity"),
    quantityOk: flag(item, "quantityOk"),
  };
}

export function readOrder(value: unknown): OrderDetail {
  const item = record(value);
  const quantities = record(field(item, "quantities"));
  const amounts = record(field(item, "amounts"));
  const settlement = record(field(item, "settlement"));
  const can = record(field(item, "can"));
  return {
    id: text(item, "id"),
    shortId: text(item, "shortId"),
    status: readStatus(field(item, "status")),
    settlement: { code: text(settlement, "code"), label: text(settlement, "label") },
    service: readParty(field(item, "service")) ?? fail(),
    customer: readParty(field(item, "customer")),
    quantities: {
      submitted: count(quantities, "submitted"),
      valid: count(quantities, "valid"),
      rejected: count(quantities, "rejected"),
      succeeded: count(quantities, "succeeded"),
      failed: count(quantities, "failed"),
    },
    amounts: {
      unitPrice: amount(amounts, "unitPrice"),
      total: amount(amounts, "total"),
      reserved: amount(amounts, "reserved"),
      captured: amount(amounts, "captured"),
      released: amount(amounts, "released"),
      refunded: amount(amounts, "refunded"),
    },
    cancelReason: maybeText(item, "cancelReason"),
    createdAt: text(item, "createdAt"),
    completedAt: maybeText(item, "completedAt"),
    items: list(item, "items", (entry) => {
      const line = record(entry);
      return { lineNo: count(line, "lineNo"), mask: text(line, "mask"), status: text(line, "status") };
    }),
    itemCount: count(item, "itemCount"),
    events: list(item, "events", (entry) => {
      const event = record(entry);
      return { label: text(event, "label"), time: text(event, "time") };
    }),
    can: { settle: flag(can, "settle"), refund: flag(can, "refund"), cancel: flag(can, "cancel") },
  };
}

export function readPayment(value: unknown): PaymentDetail {
  const item = record(value);
  const can = record(field(item, "can"));
  const receipt = field(item, "receipt");
  return {
    id: text(item, "id"),
    amount: amount(item, "amount"),
    status: readStatus(field(item, "status")),
    note: maybeText(item, "note"),
    reviewNote: maybeText(item, "reviewNote"),
    createdAt: text(item, "createdAt"),
    reviewedAt: maybeText(item, "reviewedAt"),
    customer: readParty(field(item, "customer")),
    receipt:
      receipt === null || receipt === undefined
        ? null
        : { mime: text(record(receipt), "mime"), sizeBytes: count(record(receipt), "sizeBytes") },
    can: { approve: flag(can, "approve"), reject: flag(can, "reject") },
  };
}

export function readDestination(value: unknown): PaymentDestination {
  const item = record(value);
  return {
    configured: flag(item, "configured"),
    cardNumber: maybeText(item, "cardNumber"),
    holder: maybeText(item, "holder"),
    bank: maybeText(item, "bank"),
    sheba: maybeText(item, "sheba"),
    note: maybeText(item, "note"),
  };
}

export function readThread(value: unknown): TicketThread {
  const item = record(value);
  const can = record(field(item, "can"));
  return {
    id: text(item, "id"),
    subject: text(item, "subject"),
    status: readStatus(field(item, "status")),
    createdAt: text(item, "createdAt"),
    closedAt: maybeText(item, "closedAt"),
    customer: readParty(field(item, "customer")),
    messages: list(item, "messages", (entry) => {
      const message = record(entry);
      return {
        id: text(message, "id"),
        body: text(message, "body"),
        fromStaff: flag(message, "fromStaff"),
        mine: flag(message, "mine"),
        author: text(message, "author"),
        time: text(message, "time"),
      };
    }),
    can: { reply: flag(can, "reply"), close: flag(can, "close") },
  };
}

export function readCustomer(value: unknown): CustomerDetail {
  const item = record(value);
  const wallet = record(field(item, "wallet"));
  const counts = record(field(item, "counts"));
  return {
    id: text(item, "id"),
    name: text(item, "name"),
    username: maybeText(item, "username"),
    telegramId: text(item, "telegramId"),
    status: readStatus(field(item, "status")),
    joinedAt: text(item, "joinedAt"),
    lastSeenAt: maybeText(item, "lastSeenAt"),
    wallet: { available: amount(wallet, "available"), reserved: amount(wallet, "reserved") },
    counts: {
      orders: count(counts, "orders"),
      activeOrders: count(counts, "activeOrders"),
      openTickets: count(counts, "openTickets"),
      pendingPayments: count(counts, "pendingPayments"),
    },
    recentOrders: list(item, "recentOrders", readRow),
  };
}

export function readProxies(value: unknown): ProxyItem[] {
  return Array.isArray(value)
    ? value.map((entry) => {
        const item = record(entry);
        const lastOk = field(item, "lastOk");
        return {
          id: text(item, "id"),
          host: text(item, "host"),
          port: count(item, "port"),
          hasAuth: flag(item, "hasAuth"),
          active: flag(item, "active"),
          lastOk: typeof lastOk === "boolean" ? lastOk : null,
          lastCheckedAt: maybeText(item, "lastCheckedAt"),
        };
      })
    : fail();
}

const targetKinds: readonly TargetKind[] = ["order", "payment", "ticket", "customer"];

export function readTarget(value: unknown): NoticeTarget | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const kind = targetKinds.find((entry) => entry === Reflect.get(value, "kind"));
  const id = Reflect.get(value, "id");
  return kind === undefined || typeof id !== "string" ? null : { kind, id };
}

/** "order.<uuid>" from a deep link or a notification button. */
export function parseTarget(value: string | null): NoticeTarget | null {
  if (value === null) {
    return null;
  }
  const match = /^(order|payment|ticket|customer)\.([0-9a-f-]{36})$/.exec(value);
  if (match === null) {
    return null;
  }
  return readTarget({ kind: match[1], id: match[2] });
}

export function readNotification(value: unknown): NotificationItem {
  const item = record(value);
  return {
    id: text(item, "id"),
    type: text(item, "type"),
    title: text(item, "title"),
    body: text(item, "body"),
    time: text(item, "time"),
    read: flag(item, "read"),
    target: readTarget(field(item, "target")),
  };
}

export function readNotifications(value: unknown): NotificationList {
  const item = record(value);
  return { unread: count(item, "unread"), items: list(item, "items", readNotification) };
}

export function readUnread(value: unknown): number {
  return count(record(value), "unread");
}

export function readPulse(value: unknown): Pulse {
  const item = record(value);
  const latest = field(item, "latest");
  const badges: Record<string, number> = {};
  const rawBadges = field(item, "badges");
  if (typeof rawBadges === "object" && rawBadges !== null) {
    for (const [key, entry] of Object.entries(rawBadges)) {
      if (typeof entry === "number" && Number.isFinite(entry)) {
        badges[key] = entry;
      }
    }
  }
  return {
    unread: count(item, "unread"),
    latest: latest === null || latest === undefined ? null : readNotification(latest),
    badges,
  };
}

export function ignoreBody(): void {
  return undefined;
}
