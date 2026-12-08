import { tenantStatus, userStatus } from "@tommember/shared";
import { describe, expect, it } from "vitest";
import { DomainError } from "./errors.js";
import {
  appShell,
  assertExistingUserCanLogin,
  displayNameFromParts,
  resolveTenantRole,
  shellForTenantRole,
  tenantRole,
} from "./identity.js";

describe("tenant separation", () => {
  it("sends super admins to the system tenant and everyone else to the operator", () => {
    expect(resolveTenantRole("100", ["100", "200"])).toBe(tenantRole.system);
    expect(resolveTenantRole("300", ["100"])).toBe(tenantRole.operator);
    expect(shellForTenantRole(tenantRole.system)).toBe(appShell.staff);
    expect(shellForTenantRole(tenantRole.operator)).toBe(appShell.customer);
  });

  it("rejects a user who already belongs to the other tenant", () => {
    expect(() =>
      assertExistingUserCanLogin({
        userStatusValue: userStatus.active,
        tenantStatusValue: tenantStatus.active,
        userTenantId: "operator-id",
        expectedTenantId: "system-id",
      }),
    ).toThrowError(expect.objectContaining({ code: "tenant_mismatch" }));
  });

  it("rejects a blocked user and a suspended tenant", () => {
    expect(() =>
      assertExistingUserCanLogin({
        userStatusValue: userStatus.blocked,
        tenantStatusValue: tenantStatus.active,
        userTenantId: "operator-id",
        expectedTenantId: "operator-id",
      }),
    ).toThrowError(expect.objectContaining({ code: "user_blocked" }));
    expect(() =>
      assertExistingUserCanLogin({
        userStatusValue: userStatus.active,
        tenantStatusValue: tenantStatus.suspended,
        userTenantId: "operator-id",
        expectedTenantId: "operator-id",
      }),
    ).toThrowError(expect.objectContaining({ code: "tenant_suspended" }));
  });

  it("builds a display name without keeping blank space", () => {
    expect(
      displayNameFromParts({ firstName: "میلاد", lastName: "نمونه", username: "milad" }),
    ).toBe("میلاد نمونه");
    expect(displayNameFromParts({ firstName: "", lastName: null, username: "milad" })).toBe("milad");
    expect(displayNameFromParts({ firstName: "x".repeat(200), lastName: null, username: null })).toHaveLength(
      160,
    );
  });

  it("does not throw for an active member of the expected tenant", () => {
    expect(() =>
      assertExistingUserCanLogin({
        userStatusValue: userStatus.active,
        tenantStatusValue: tenantStatus.active,
        userTenantId: "operator-id",
        expectedTenantId: "operator-id",
      }),
    ).not.toThrow();
  });
});
