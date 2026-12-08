import { z } from "zod";

export const recordIdSchema = z.uuid();

export const serviceBodySchema = z.object({
  code: z.string().regex(/^[a-z0-9-]{2,64}$/),
  name: z.string().trim().min(1).max(160),
  unitPrice: z.string().regex(/^[1-9]\d{0,14}$/),
  minQuantity: z.number().int().min(1).max(2000),
  maxQuantity: z.number().int().min(1).max(2000),
});

export const orderBodySchema = z.object({
  serviceId: z.uuid(),
  lines: z.array(z.string().max(40)).min(1).max(2000),
});

export const settleBodySchema = z.object({
  succeeded: z.number().int().nonnegative(),
});

export const refundBodySchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export const paymentBodySchema = z.object({
  amount: z.string().regex(/^[1-9]\d{0,14}$/),
  note: z.string().trim().max(500).optional(),
  mime: z.string().regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/),
  receiptBase64: z.string().min(8).max(2_000_000),
});

export const sessionBodySchema = z.object({
  label: z.string().trim().min(1).max(160),
  session: z.string().trim().min(10).max(8000),
  phoneMask: z.string().trim().max(32).optional(),
});

export const proxyBodySchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65535),
  username: z.string().trim().max(160).optional(),
  password: z.string().max(160).optional(),
});

export const ticketBodySchema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(4000),
});

export const ticketMessageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

export const deskSectionSchema = z.enum(["dashboard", "payments", "tickets", "audit"]);

export type DeskSection = z.infer<typeof deskSectionSchema>;
