import { z } from "zod";

export const shellSectionSchema = z.enum([
  "home",
  "orders",
  "wallet",
  "customers",
  "sessions",
  "account",
  "dashboard",
  "payments",
  "tickets",
  "audit",
]);

export type ShellSection = z.infer<typeof shellSectionSchema>;
