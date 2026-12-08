export type ShellSection =
  | "home"
  | "orders"
  | "wallet"
  | "customers"
  | "sessions"
  | "account"
  | "dashboard"
  | "payments"
  | "tickets"
  | "audit";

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

export function primaryTabs(shell: "customer" | "staff"): readonly ShellSection[] {
  if (shell === "staff") {
    return ["home", "orders", "dashboard"];
  }
  return ["home", "orders", "wallet"];
}

export function moreDestinations(shell: "customer" | "staff"): readonly ShellSection[] {
  if (shell === "staff") {
    return ["customers", "sessions", "payments", "tickets", "audit", "account"];
  }
  return ["payments", "tickets", "account"];
}

export function destinationsFor(shell: "customer" | "staff"): readonly ShellSection[] {
  return [...primaryTabs(shell), ...moreDestinations(shell)];
}

export function tabLabel(section: ShellSection): string {
  if (section === "home") return "خانه";
  if (section === "orders") return "سفارش";
  if (section === "wallet") return "کیف";
  if (section === "dashboard") return "داشبورد";
  return sectionLabel(section);
}

export function findLine(lines: readonly ShellLine[], label: string): string | null {
  for (const line of lines) {
    if (line.label === label) {
      return line.value;
    }
  }
  return null;
}

export function metricSection(label: string): ShellSection | null {
  if (label === "سفارش‌ها" || label === "سفارش فعال") return "orders";
  if (label === "تیکت‌های باز" || label === "تیکت باز") return "tickets";
  if (label === "مشتری‌ها") return "customers";
  if (label === "نشست‌ها") return "sessions";
  if (label === "رسید در انتظار") return "payments";
  return null;
}

export function isProfileLine(label: string): boolean {
  return label === "نام" || label === "مجموعه" || label === "پوسته" || label === "نام کاربری";
}

export function isMoneyLine(label: string): boolean {
  return label === "موجودی" || label === "رزرو" || label === "کیف پول";
}

export function sectionPath(section: ShellSection): string {
  if (section === "dashboard" || section === "payments" || section === "tickets" || section === "audit") {
    return `/api/v1/desk/${section}`;
  }
  return `/api/v1/shell/${section}`;
}

export function sectionLabel(section: ShellSection): string {
  if (section === "home") return "خانه";
  if (section === "orders") return "سفارش‌ها";
  if (section === "wallet") return "کیف پول";
  if (section === "customers") return "مشتری‌ها";
  if (section === "sessions") return "نشست‌ها";
  if (section === "dashboard") return "داشبورد";
  if (section === "payments") return "پرداخت‌ها";
  if (section === "tickets") return "تیکت‌ها";
  if (section === "audit") return "حسابرسی";
  return "حساب";
}

export function openSection(stack: readonly ShellSection[], section: ShellSection): readonly ShellSection[] {
  if (section === "home") {
    return ["home"];
  }
  const top = stack[stack.length - 1];
  if (top === section) {
    return stack;
  }
  const existing = stack.indexOf(section);
  if (existing >= 0) {
    return stack.slice(0, existing + 1);
  }
  return [...stack, section];
}

export function popSection(stack: readonly ShellSection[]): readonly ShellSection[] {
  if (stack.length <= 1) {
    return stack;
  }
  return stack.slice(0, -1);
}

export function parseShellView(value: unknown): ShellView {
  if (!isObject(value)) {
    throw new Error("session_invalid");
  }
  return {
    section: readSection(value),
    title: requireString(value, "title"),
    lines: readLines(value),
    rows: readRows(value),
  };
}

function readSection(value: object): ShellSection {
  const field = readField(value, "section");
  if (
    field === "home" ||
    field === "orders" ||
    field === "wallet" ||
    field === "customers" ||
    field === "sessions" ||
    field === "account" ||
    field === "dashboard" ||
    field === "payments" ||
    field === "tickets" ||
    field === "audit"
  ) {
    return field;
  }
  throw new Error("session_invalid");
}

function readLines(value: object): ShellLine[] {
  return readItems(value, "lines").map((item) => {
    if (!isObject(item)) {
      throw new Error("session_invalid");
    }
    return { label: requireString(item, "label"), value: requireString(item, "value") };
  });
}

function readRows(value: object): ShellRow[] {
  return readItems(value, "rows").map((item) => {
    if (!isObject(item)) {
      throw new Error("session_invalid");
    }
    return {
      id: requireString(item, "id"),
      title: requireString(item, "title"),
      detail: requireString(item, "detail"),
    };
  });
}

function readItems(value: object, key: string): unknown[] {
  const field = readField(value, key);
  if (!Array.isArray(field)) {
    throw new Error("session_invalid");
  }
  const items: unknown[] = [];
  for (const item of field) {
    items.push(item);
  }
  return items;
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function readField(value: object, key: string): unknown {
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (entryKey === key) {
      return entryValue;
    }
  }
  return undefined;
}

function requireString(value: object, key: string): string {
  const field = readField(value, key);
  if (typeof field !== "string" || field.length === 0) {
    throw new Error("session_invalid");
  }
  return field;
}
