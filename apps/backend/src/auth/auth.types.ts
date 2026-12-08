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

export interface SessionResponse {
  readonly accessToken: string;
  readonly accessExpiresAt: string;
  readonly refreshToken: string;
  readonly refreshExpiresAt: string;
  readonly identity: IdentityView;
}
