import { readWholeAmount, toLatinDigits } from "@tommember/shared";
import { z } from "zod";

export const recordIdSchema = z.uuid();

/** A positive whole toman amount. Persian digits and thousands separators are accepted. */
export const amountSchema = z.preprocess(
  (value) => (typeof value === "string" ? (readWholeAmount(value) ?? value) : typeof value === "number" ? String(value) : value),
  z.string().regex(/^[1-9]\d{0,14}$/),
);

const quantitySchema = z.preprocess(
  (value) => (typeof value === "string" ? Number(toLatinDigits(value).trim()) : value),
  z.number().int().min(1).max(2000),
);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === undefined || value.length === 0 ? null : value));

export const serviceBodySchema = z
  .object({
    code: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,64}$/),
    name: z.string().trim().min(1).max(160),
    description: optionalText(500),
    unitPrice: amountSchema,
    minQuantity: quantitySchema,
    maxQuantity: quantitySchema,
  })
  .refine((value) => value.maxQuantity >= value.minQuantity, { path: ["maxQuantity"], message: "max_below_min" });

export const serviceUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    unitPrice: amountSchema.optional(),
    minQuantity: quantitySchema.optional(),
    maxQuantity: quantitySchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), { message: "empty_update" });

export const orderBodySchema = z.object({
  serviceId: z.uuid(),
  lines: z.array(z.string().max(40)).min(1).max(2000),
});

export const orderCancelSchema = z.object({
  reason: optionalText(300),
});

export const settleBodySchema = z.object({
  succeeded: z.preprocess(
    (value) => (typeof value === "string" ? Number(toLatinDigits(value).trim()) : value),
    z.number().int().nonnegative(),
  ),
});

export const refundBodySchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export const paymentBodySchema = z.object({
  amount: amountSchema,
  note: optionalText(500),
  mime: z.string().max(120).optional(),
  receiptBase64: z.string().min(8).max(2_100_000),
});

export const paymentRejectSchema = z.object({
  note: z.string().trim().min(1).max(300),
});

export const paymentSettingsSchema = z.object({
  cardNumber: z.preprocess(
    (value) => (typeof value === "string" ? toLatinDigits(value).replace(/[\s-]/g, "") : value),
    z.string().regex(/^\d{16}$/),
  ),
  holder: z.string().trim().min(2).max(120),
  bank: optionalText(60),
  sheba: z.preprocess(
    (value) =>
      typeof value === "string" ? toLatinDigits(value).replace(/[\s-]/g, "").toUpperCase() : value,
    z
      .string()
      .regex(/^(IR\d{24})?$/)
      .optional()
      .transform((value) => (value === undefined || value.length === 0 ? null : value)),
  ),
  note: optionalText(300),
});

export const adjustBodySchema = z.object({
  direction: z.enum(["credit", "debit"]),
  amount: amountSchema,
  reason: z.string().trim().min(2).max(300),
});

export const customerStatusSchema = z.object({
  status: z.enum(["active", "blocked"]),
  reason: optionalText(300),
});

export const sessionBodySchema = z.object({
  label: z.string().trim().min(1).max(160),
  session: z.string().trim().min(10).max(8000),
  phoneMask: z.string().trim().max(32).optional(),
});

export const proxyBodySchema = z.object({
  host: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[A-Za-z0-9.-]+$|^\[?[0-9a-fA-F:]+\]?$/),
  port: z.preprocess(
    (value) => (typeof value === "string" ? Number(toLatinDigits(value).trim()) : value),
    z.number().int().min(1).max(65535),
  ),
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

export const listFilterSchema = z.enum(["active", "done", "all", "pending", "open", "closed", "blocked"]);

export const listQuerySchema = z.object({
  cursor: z.string().min(1).max(200).optional(),
  filter: listFilterSchema.optional(),
});

export type ListFilter = z.infer<typeof listFilterSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
