import { tenantStatus, userStatus } from "@tommember/shared";
import { DomainError } from "./errors.js";
import type { TelegramProfile } from "./init-data.js";

export const tenantRole: {
  readonly operator: "operator";
  readonly system: "system";
} = {
  operator: "operator",
  system: "system",
};

export type TenantRole = (typeof tenantRole)[keyof typeof tenantRole];

export const appShell: {
  readonly customer: "customer";
  readonly staff: "staff";
} = {
  customer: "customer",
  staff: "staff",
};

export type AppShell = (typeof appShell)[keyof typeof appShell];

export function resolveTenantRole(
  telegramUserId: string,
  superAdminTelegramIds: readonly string[],
): TenantRole {
  return superAdminTelegramIds.includes(telegramUserId) ? tenantRole.system : tenantRole.operator;
}

export function shellForTenantRole(role: TenantRole): AppShell {
  return role === tenantRole.system ? appShell.staff : appShell.customer;
}

export function assertExistingUserCanLogin(input: {
  readonly userStatusValue: string;
  readonly tenantStatusValue: string;
  readonly userTenantId: string;
  readonly expectedTenantId: string;
}): void {
  if (input.userTenantId !== input.expectedTenantId) {
    throw new DomainError("tenant_mismatch");
  }
  if (input.tenantStatusValue !== tenantStatus.active) {
    throw new DomainError("tenant_suspended");
  }
  if (input.userStatusValue !== userStatus.active) {
    throw new DomainError("user_blocked");
  }
}

export function assertActiveMembership(userStatusValue: string, tenantStatusValue: string): void {
  if (tenantStatusValue !== tenantStatus.active) {
    throw new DomainError("tenant_suspended");
  }
  if (userStatusValue !== userStatus.active) {
    throw new DomainError("user_blocked");
  }
}

export function displayNameFromParts(parts: {
  readonly firstName: string;
  readonly lastName: string | null;
  readonly username: string | null;
}): string {
  const full = [parts.firstName, parts.lastName ?? ""].join(" ").replace(/\s+/g, " ").trim();
  const chosen = full.length > 0 ? full : (parts.username ?? "کاربر");
  return chosen.slice(0, 160);
}

export function displayNameFor(profile: TelegramProfile): string {
  return displayNameFromParts(profile);
}
