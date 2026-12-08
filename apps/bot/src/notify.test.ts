import { describe, expect, it } from "vitest";
import { deliverNotice, isUndeliverable, type MessageSender } from "./notify.js";

const ticketId = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const origin = "https://app.example.com";

interface Sent {
  readonly chatId: string;
  readonly text: string;
  readonly buttonUrl: string | null;
}

function recorder(failures: unknown[] = []): MessageSender & { readonly sent: Sent[] } {
  const sent: Sent[] = [];
  return {
    sent,
    async send(chatId, text, buttonUrl) {
      const failure = failures.shift();
      if (failure !== undefined) {
        throw failure;
      }
      sent.push({ chatId, text, buttonUrl });
    },
  };
}

function job(payload: unknown, createdAt: string = new Date().toISOString()) {
  return { payload, createdAt };
}

describe("deliverNotice", () => {
  it("sends the text with a button that opens the screen", async () => {
    const sender = recorder();
    const outcome = await deliverNotice(sender, job({ chatId: "42", text: "پاسخ تازه", open: `ticket.${ticketId}` }), origin);
    expect(outcome).toBe("sent");
    expect(sender.sent).toEqual([
      { chatId: "42", text: "پاسخ تازه", buttonUrl: `${origin}/?open=ticket.${ticketId}` },
    ]);
  });

  it("sends without a button when no mini-app origin is set", async () => {
    const sender = recorder();
    await deliverNotice(sender, job({ chatId: "42", text: "x", open: null }), undefined);
    expect(sender.sent[0]?.buttonUrl).toBeNull();
  });

  it("completes quietly when the user blocked the bot", async () => {
    const sender = recorder([{ error_code: 403, description: "Forbidden: bot was blocked by the user" }]);
    const outcome = await deliverNotice(sender, job({ chatId: "42", text: "x", open: null }), origin);
    expect(outcome).toBe("undeliverable");
  });

  it("drops the button when Telegram refuses it", async () => {
    const sender = recorder([{ error_code: 400, description: "Bad Request: BUTTON_TYPE_INVALID" }]);
    const outcome = await deliverNotice(sender, job({ chatId: "42", text: "x", open: null }), origin);
    expect(outcome).toBe("sent_without_button");
    expect(sender.sent).toEqual([{ chatId: "42", text: "x", buttonUrl: null }]);
  });

  it("rethrows rate limits and network errors so the queue retries", async () => {
    const limited = recorder([{ error_code: 429, description: "Too Many Requests: retry after 3" }]);
    await expect(deliverNotice(limited, job({ chatId: "42", text: "x", open: null }), origin)).rejects.toEqual({
      error_code: 429,
      description: "Too Many Requests: retry after 3",
    });
  });

  it("skips malformed and day-old notices", async () => {
    const sender = recorder();
    expect(await deliverNotice(sender, job({ chatId: "x", text: "x" }), origin)).toBe("skipped_invalid");
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    expect(await deliverNotice(sender, job({ chatId: "42", text: "x", open: null }, old), origin)).toBe(
      "skipped_stale",
    );
    expect(sender.sent).toEqual([]);
  });
});

describe("isUndeliverable", () => {
  it("only treats permanent errors as undeliverable", () => {
    expect(isUndeliverable({ error_code: 400, description: "Bad Request: chat not found" })).toBe(true);
    expect(isUndeliverable({ error_code: 400, description: "Bad Request: message is too long" })).toBe(false);
    expect(isUndeliverable(new Error("socket hang up"))).toBe(false);
  });
});
