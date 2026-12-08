import type { ShellSection } from "@tommember/validation";

export interface ShellLine {
  readonly label: string;
  readonly value: string;
}

export interface ShellRow {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
}

export interface ShellView {
  readonly section: ShellSection;
  readonly title: string;
  readonly lines: readonly ShellLine[];
  readonly rows: readonly ShellRow[];
}
