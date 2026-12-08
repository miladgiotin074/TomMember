import type { ShellSection } from "@tommember/validation";

export function sectionAllowed(shell: "customer" | "staff", section: ShellSection): boolean {
  if (section === "home" || section === "orders" || section === "account") {
    return true;
  }
  if (section === "wallet") {
    return shell === "customer";
  }
  if (section === "customers" || section === "sessions") {
    return shell === "staff";
  }
  return false;
}

export function sectionTitle(section: ShellSection): string {
  if (section === "home") {
    return "خانه";
  }
  if (section === "orders") {
    return "سفارش‌ها";
  }
  if (section === "wallet") {
    return "کیف پول";
  }
  if (section === "customers") {
    return "مشتری‌ها";
  }
  if (section === "sessions") {
    return "نشست‌ها";
  }
  if (section === "dashboard") {
    return "داشبورد";
  }
  if (section === "payments") {
    return "پرداخت‌ها";
  }
  if (section === "tickets") {
    return "تیکت‌ها";
  }
  if (section === "audit") {
    return "حسابرسی";
  }
  return "حساب";
}
