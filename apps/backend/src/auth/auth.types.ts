import type { AppShell } from "@tommember/domain";

export interface RequestMeta {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

export interface Actor {
  readonly userId: string;
  readonly tenantId: string;
  readonly sessionId: string;
  readonly tokenVersion: number;
}

export interface IdentityView {
  readonly userId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantName: string;
  readonly shell: AppShell;
  readonly displayName: string;
  readonly username: string | null;
}

/**
 * Who is asking and which tenant's operator data the request reads and writes.
 * Customers work inside their own tenant. Staff belong to the system tenant and work the operator's desk.
 */
export interface Workspace {
  readonly actor: Actor;
  readonly identity: IdentityView;
  readonly tenantId: string;
  readonly staff: boolean;
}

export interface StaffRecipient {
  readonly userId: string;
  readonly tenantId: string;
  readonly telegramUserId: string;
}

export interface SessionResponse {
  readonly accessToken: string;
  readonly accessExpiresAt: string;
  readonly refreshToken: string;
  readonly refreshExpiresAt: string;
  readonly identity: IdentityView;
}
