/** BullMQ queues shared by the worker that publishes the outbox and the services that consume it. */
export const queueName = {
  infrastructure: "tommember.infrastructure",
  telegram: "tommember.telegram",
} as const;

/** Outbox type, and job name, for a Telegram message to one user. */
export const telegramNotifyJob = "telegram.notify";

/** A notification older than this is no longer worth sending. */
export const telegramNoticeMaxAgeMs = 24 * 60 * 60 * 1000;

export const telegramTextMax = 3500;

export type NoticeTargetKind = "order" | "payment" | "ticket" | "customer";

/** What the bot sends: the text, and the mini-app screen its button opens. */
export interface TelegramNotice {
  readonly chatId: string;
  readonly text: string;
  /** "kind.id", read by the mini app from ?open=. */
  readonly open: string | null;
}

const openPattern = /^(order|payment|ticket|customer)\.[0-9a-f-]{36}$/;

export function readTelegramNotice(value: unknown): TelegramNotice | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const chatId = Reflect.get(value, "chatId");
  const text = Reflect.get(value, "text");
  const open = Reflect.get(value, "open");
  if (typeof chatId !== "string" || !/^-?\d{1,20}$/.test(chatId)) {
    return null;
  }
  if (typeof text !== "string" || text.trim().length === 0) {
    return null;
  }
  return {
    chatId,
    text: text.slice(0, telegramTextMax),
    open: typeof open === "string" && openPattern.test(open) ? open : null,
  };
}

/** The mini-app address a notification button opens; the screen goes in ?open=. */
export function noticeLink(origin: string, open: string | null): string {
  const base = origin.replace(/\/+$/, "");
  return open === null ? `${base}/` : `${base}/?open=${encodeURIComponent(open)}`;
}
