import { describe, expect, it } from "vitest";
import { parseInput, RequestValidationError } from "./parse.js";
import { shellSectionSchema } from "./shell.js";

describe("shell section", () => {
  it("accepts the known screens and rejects anything else", () => {
    expect(parseInput(shellSectionSchema, "orders")).toBe("orders");
    expect(() => parseInput(shellSectionSchema, "ledger")).toThrow(RequestValidationError);
  });
});
