import { z } from "zod";

export interface FieldIssue {
  readonly path: string;
  readonly message: string;
}

export class RequestValidationError extends Error {
  readonly issues: readonly FieldIssue[];

  constructor(issues: readonly FieldIssue[]) {
    super("request_validation_failed");
    this.name = "RequestValidationError";
    this.issues = issues;
  }
}

export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new RequestValidationError(
      parsed.error.issues.map((issue) => ({
        path: issue.path.map((part) => String(part)).join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}
