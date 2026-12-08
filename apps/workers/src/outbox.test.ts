import { describe, expect, it } from "vitest";
import { queueFor, queueNameFor, serial } from "./outbox.js";

describe("outbox routing", () => {
  it("sends Telegram notices to the bot's queue and the rest to infrastructure", () => {
    expect(queueFor("telegram.notify")).toBe("telegram");
    expect(queueNameFor("telegram.notify")).toBe("tommember.telegram");
    expect(queueFor("order.queued")).toBe("infrastructure");
    expect(queueNameFor("payment.approved")).toBe("tommember.infrastructure");
  });
});

describe("serial", () => {
  it("skips a tick while the previous run is still going", async () => {
    let runs = 0;
    let finish: () => void = () => undefined;
    const tick = serial(
      () =>
        new Promise<void>((resolve) => {
          runs += 1;
          finish = resolve;
        }),
    );
    tick();
    tick();
    expect(runs).toBe(1);
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    tick();
    expect(runs).toBe(2);
  });
});
