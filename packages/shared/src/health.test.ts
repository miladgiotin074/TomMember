import { describe, expect, it } from "vitest";
import { collectHealth, dependencyState, healthHttpStatus, healthStatus } from "./health.js";

describe("collectHealth", () => {
  it("reports ok when every probe succeeds", async () => {
    const report = await collectHealth("backend", [
      { name: "postgres", required: true, probe: async () => undefined },
    ]);

    expect(report.status).toBe(healthStatus.ok);
    expect(report.dependencies[0]?.state).toBe(dependencyState.up);
    expect(healthHttpStatus(report)).toBe(200);
  });

  it("reports down when a required probe fails and hides the internal error", async () => {
    const report = await collectHealth("backend", [
      {
        name: "postgres",
        required: true,
        probe: async () => {
          throw new Error("password=secret");
        },
      },
    ]);

    expect(report.status).toBe(healthStatus.down);
    expect(report.dependencies[0]?.state).toBe(dependencyState.down);
    expect(JSON.stringify(report)).not.toContain("secret");
    expect(healthHttpStatus(report)).toBe(503);
  });

  it("reports degraded when only an optional probe fails", async () => {
    const report = await collectHealth("bot", [
      { name: "redis", required: true, probe: async () => undefined },
      {
        name: "telegram",
        required: false,
        probe: async () => {
          throw new Error("telegram_unavailable");
        },
      },
    ]);

    expect(report.status).toBe(healthStatus.degraded);
    expect(healthHttpStatus(report)).toBe(503);
  });
});
