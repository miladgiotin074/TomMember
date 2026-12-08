import { z } from "zod";

export const loginBodySchema = z.object({
  initData: z.string().min(1).max(4096),
});

export const refreshBodySchema = z.object({
  refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
});

export interface LoginBody {
  readonly initData: string;
}

export interface RefreshBody {
  readonly refreshToken: string;
}
