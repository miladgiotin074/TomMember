import type { ShellSection } from "@tommember/validation";

const customerSections: readonly ShellSection[] = ["home", "orders", "wallet", "payments", "tickets", "account"];
const staffSections: readonly ShellSection[] = [
  "home",
  "orders",
  "payments",
  "tickets",
  "customers",
  "services",
  "sessions",
  "audit",
  "account",
];

export function sectionAllowed(shell: "customer" | "staff", section: ShellSection): boolean {
  return (shell === "staff" ? staffSections : customerSections).includes(section);
}

export function sectionTitle(section: ShellSection): string {
  if (section === "home") return "خانه";
  if (section === "orders") return "سفارش‌ها";
  if (section === "wallet") return "کیف پول";
  if (section === "payments") return "رسیدها";
  if (section === "tickets") return "پشتیبانی";
  if (section === "customers") return "مشتری‌ها";
  if (section === "services") return "خدمات";
  if (section === "sessions") return "نشست‌ها";
  if (section === "audit") return "رویدادها";
  return "حساب";
}
