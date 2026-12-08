import { platformLimit } from "@tommember/shared";
import { z } from "zod";

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);

export const pageQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(platformLimit.pageSizeMax)
    .default(platformLimit.pageSizeDefault),
});

export interface PageQuery {
  readonly cursor: string | undefined;
  readonly limit: number;
}
