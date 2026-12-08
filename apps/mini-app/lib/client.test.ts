import { describe, expect, it } from "vitest";
import { ApiError, backendUrl, errorCode, parseStoredRefresh, readSession, storedRefreshFits } from "./api";
import { cardGroups, grouped, handle, ibanGroups, onlyDigits, relativeTime, signedAmount, splitLines, toman } from "./format";
import { messageFor } from "./messages";
import { parseBlock } from "./pulse";
import { parseTarget, readShellView } from "./resources";
import { initDataFromHash, initDataUserId, isDarkColor } from "./telegram";

const refreshToken = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQR";
const orderId = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

const identity = {
  userId: "6c1d5b4a-1f2e-4a3b-8c7d-9e0f1a2b3c4d",
  tenantId: "6c1d5b4a-1f2e-4a3b-8c7d-9e0f1a2b3c4e",
  tenantSlug: "operator",
  tenantName: "اپراتور",
  shell: "customer",
  displayName: "سارا",
  username: null,
};

describe("auth client", () => {
  it("reads the backend url with and without a trailing slash", () => {
    const previous = process.env.NEXT_PUBLIC_BACKEND_URL;
    delete process.env.NEXT_PUBLIC_BACKEND_URL;
    expect(backendUrl()).toBe("http://127.0.0.1:4000");
    process.env.NEXT_PUBLIC_BACKEND_URL = "https://api.example.com/";
    expect(backendUrl()).toBe("https://api.example.com");
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_BACKEND_URL;
    } else {
      process.env.NEXT_PUBLIC_BACKEND_URL = previous;
    }
  });

  it("accepts a session payload and keeps its expiry", () => {
    const session = readSession({
      accessToken: "v1.payload.signature",
      accessExpiresAt: "2026-12-08T12:15:00.000Z",
      refreshToken,
      refreshExpiresAt: "2026-12-15T12:00:00.000Z",
      identity,
    });
    expect(session.identity.shell).toBe("customer");
    expect(session.identity.username).toBeNull();
    expect(session.accessExpiresAt).toBe(Date.parse("2026-12-08T12:15:00.000Z"));
  });

  it("rejects a short refresh token or an unknown shell", () => {
    expect(() =>
      readSession({ accessToken: "a", accessExpiresAt: "x", refreshToken: "short", identity }),
    ).toThrow(ApiError);
    expect(() =>
      readSession({ accessToken: "a", accessExpiresAt: "x", refreshToken, identity: { ...identity, shell: "admin" } }),
    ).toThrow("session_invalid");
  });

  it("reads Telegram init data from the launch hash", () => {
    const raw = "query_id=AAE&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc";
    const hash = `#tgWebAppData=${encodeURIComponent(raw)}&tgWebAppVersion=8.0&tgWebAppPlatform=android`;
    expect(initDataFromHash(hash)).toBe(raw);
    expect(initDataFromHash("")).toBeNull();
    expect(initDataFromHash("#tgWebAppVersion=8.0")).toBeNull();
  });

  it("tells a dark Telegram background from a light one", () => {
    expect(isDarkColor("#212d3b")).toBe(true);
    expect(isDarkColor("#ffffff")).toBe(false);
    expect(isDarkColor("white")).toBeNull();
  });

  it("reads the Telegram user id from init data", () => {
    const data = new URLSearchParams({ user: JSON.stringify({ id: 700000002, first_name: "سارا" }), hash: "x" });
    expect(initDataUserId(data.toString())).toBe("700000002");
    expect(initDataUserId("auth_date=1&hash=x")).toBeNull();
    expect(initDataUserId("user=%7Bnot-json&hash=x")).toBeNull();
    expect(initDataUserId(null)).toBeNull();
  });

  it("keeps a stored refresh token only for the Telegram user it was issued to", () => {
    const stored = parseStoredRefresh(JSON.stringify({ token: refreshToken, owner: "700000002" }));
    expect(stored).toEqual({ token: refreshToken, owner: "700000002" });
    expect(parseStoredRefresh(refreshToken)).toBeNull();
    expect(parseStoredRefresh(JSON.stringify({ token: "short", owner: null }))).toBeNull();
    expect(parseStoredRefresh(JSON.stringify({ token: refreshToken, owner: "x1" }))).toBeNull();
    if (stored === null) {
      throw new Error("expected a stored token");
    }
    expect(storedRefreshFits(stored, "700000002")).toBe(true);
    expect(storedRefreshFits(stored, null)).toBe(true);
    expect(storedRefreshFits(stored, "700000001")).toBe(false);
    expect(storedRefreshFits({ token: refreshToken, owner: null }, "700000001")).toBe(false);
  });
});

describe("formatting", () => {
  it("groups whole toman amounts in Persian digits", () => {
    expect(grouped("1234567")).toBe("۱٬۲۳۴٬۵۶۷");
    expect(grouped(12n)).toBe("۱۲");
    expect(grouped("-40000")).toBe("−۴۰٬۰۰۰");
    expect(toman("250000")).toBe("۲۵۰٬۰۰۰ تومان");
    expect(signedAmount("120000")).toBe("+۱۲۰٬۰۰۰");
    expect(signedAmount("-5000")).toBe("−۵٬۰۰۰");
  });

  it("keeps only the digits a person typed, in any script", () => {
    expect(onlyDigits("۱۲۰٬۰۰۰ تومان")).toBe("120000");
    expect(onlyDigits("٠٠٥٠")).toBe("50");
    expect(onlyDigits("6037-9911 2233 4455", 16)).toBe("6037991122334455");
  });

  it("splits a pasted number list on lines, commas and semicolons", () => {
    expect(splitLines("0912 111 2233\n\n+989121112234، 09121112235;09121112236\r\n")).toEqual([
      "0912 111 2233",
      "+989121112234",
      "09121112235",
      "09121112236",
    ]);
  });

  it("groups a sheba in fours and keeps a username's @ attached", () => {
    expect(ibanGroups("ir120170000000123456789012")).toBe("IR12 0170 0000 0012 3456 7890 12");
    expect(handle("sara_shop")).toBe(`${String.fromCharCode(0x2066)}@sara_shop${String.fromCharCode(0x2069)}`);
  });

  it("groups a card number for reading", () => {
    expect(cardGroups("6037991122334455")).toBe("6037 9911 2233 4455");
  });

  it("describes recent times relatively", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    expect(relativeTime("2026-12-08T11:59:40.000Z", now)).toBe("همین حالا");
    expect(relativeTime("2026-12-08T11:55:00.000Z", now)).toBe("۵ دقیقه پیش");
    expect(relativeTime(null, now)).toBe("");
  });
});

describe("responses", () => {
  it("parses a shell view with structured lines and rows", () => {
    const view = readShellView({
      section: "orders",
      title: "سفارش‌ها",
      lines: [{ key: "count", label: "تعداد", value: "۱", tone: null, target: null }],
      rows: [
        {
          id: orderId,
          kind: "order",
          title: "عضو کانال",
          subtitle: "۱۰ شماره",
          amount: "50000",
          status: { code: "queued", label: "در صف", tone: "info" },
          time: "2026-12-08T12:00:00.000Z",
          group: null,
        },
      ],
      next: null,
      filter: "all",
      filters: [{ key: "all", label: "همه" }],
    });
    expect(view.rows[0]?.status?.tone).toBe("info");
    expect(view.lines[0]?.target).toBeNull();
    expect(view.filters).toHaveLength(1);
  });

  it("refuses a view with an unknown section", () => {
    expect(() => readShellView({ section: "dashboard", title: "", lines: [], rows: [], next: null, filter: null, filters: [] })).toThrow(
      "response_invalid",
    );
  });

  it("reads a deep link target and ignores anything else", () => {
    expect(parseTarget(`order.${orderId}`)).toEqual({ kind: "order", id: orderId });
    expect(parseTarget(`wallet.${orderId}`)).toBeNull();
    expect(parseTarget("order.1")).toBeNull();
    expect(parseTarget(null)).toBeNull();
  });

  it("reads a pulse event from the stream and skips comments", () => {
    const pulse = parseBlock('event: pulse\ndata: {"unread":2,"latest":null,"badges":{"payments":3}}');
    expect(pulse).toEqual({ unread: 2, latest: null, badges: { payments: 3 } });
    expect(parseBlock(": ping")).toBeNull();
    expect(parseBlock("retry: 4000")).toBeNull();
  });
});

describe("messages", () => {
  it("names the fields a validation error points at", () => {
    const error = new ApiError("request_validation_failed", 400, [{ path: "amount" }, { path: "cardNumber" }]);
    expect(messageFor(error)).toBe("مقدار مبلغ، شمارهٔ کارت درست نیست.");
  });

  it("falls back to a generic message for unknown codes", () => {
    expect(messageFor(new ApiError("something_new"))).toContain("دوباره");
    expect(errorCode(new Error("network"))).toBe("network");
    expect(messageFor(new ApiError("insufficient_funds"))).toContain("موجودی");
  });
});
