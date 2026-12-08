import { describe, expect, it } from "vitest";
import { noticeLink, readTelegramNotice, telegramTextMax } from "./queues.js";

const orderId = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

describe("readTelegramNotice", () => {
  it("accepts a well-formed notice", () => {
    expect(readTelegramNotice({ chatId: "123456", text: "سلام", open: `order.${orderId}` })).toEqual({
      chatId: "123456",
      text: "سلام",
      open: `order.${orderId}`,
    });
  });

  it("drops an unknown screen instead of linking to it", () => {
    expect(readTelegramNotice({ chatId: "1", text: "x", open: "javascript:alert(1)" })?.open).toBeNull();
    expect(readTelegramNotice({ chatId: "1", text: "x", open: `wallet.${orderId}` })?.open).toBeNull();
  });

  it("rejects a bad chat id or empty text", () => {
    expect(readTelegramNotice({ chatId: "abc", text: "x", open: null })).toBeNull();
    expect(readTelegramNotice({ chatId: "1", text: "   ", open: null })).toBeNull();
    expect(readTelegramNotice(null)).toBeNull();
    expect(readTelegramNotice("text")).toBeNull();
  });

  it("caps the text Telegram receives", () => {
    const notice = readTelegramNotice({ chatId: "1", text: "a".repeat(telegramTextMax + 50), open: null });
    expect(notice?.text.length).toBe(telegramTextMax);
  });
});

describe("noticeLink", () => {
  it("puts the screen in the query string", () => {
    expect(noticeLink("https://app.example.com/", `ticket.${orderId}`)).toBe(
      `https://app.example.com/?open=ticket.${orderId}`,
    );
    expect(noticeLink("https://app.example.com", null)).toBe("https://app.example.com/");
  });
});
