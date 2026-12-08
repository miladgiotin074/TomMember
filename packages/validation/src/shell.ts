import { z } from "zod";

export const shellSectionSchema = z.enum([
  "home",
  "orders",
  "wallet",
  "payments",
  "tickets",
  "customers",
  "services",
  "sessions",
  "audit",
  "account",
]);

export type ShellSection = z.infer<typeof shellSectionSchema>;
