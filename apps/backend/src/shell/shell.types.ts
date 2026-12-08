import type { ShellSection } from "@tommember/validation";

export type Tone = "positive" | "negative" | "warning" | "info" | "neutral";

export type RowKind =
  | "order"
  | "payment"
  | "ticket"
  | "customer"
  | "service"
  | "session"
  | "audit"
  | "ledger";

export interface RowStatus {
  readonly code: string;
  readonly label: string;
  readonly tone: Tone;
}

export interface ShellLine {
  /** Stable machine key; the client never matches on the Persian label. */
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly tone: Tone | null;
  /** Section the line opens when tapped. */
  readonly target: ShellSection | null;
}

export interface ShellRow {
  readonly id: string;
  readonly kind: RowKind;
  readonly title: string;
  readonly subtitle: string | null;
  /** Whole toman as a signed integer string, formatted by the client. */
  readonly amount: string | null;
  readonly status: RowStatus | null;
  /** ISO time, formatted by the client. */
  readonly time: string | null;
  /** Optional group heading when one view mixes several queues. */
  readonly group: string | null;
}

export interface ShellFilter {
  readonly key: string;
  readonly label: string;
}

export interface ShellView {
  readonly section: ShellSection;
  readonly title: string;
  readonly lines: readonly ShellLine[];
  readonly rows: readonly ShellRow[];
  readonly next: string | null;
  readonly filter: string | null;
  readonly filters: readonly ShellFilter[];
}
