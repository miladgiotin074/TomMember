import {
  noticeLink,
  readTelegramNotice,
  telegramNoticeMaxAgeMs,
  type TelegramNotice,
} from "@tommember/shared";

/** What the sender did with one job; anything thrown is retried by the queue. */
export type SendOutcome = "sent" | "sent_without_button" | "skipped_invalid" | "skipped_stale" | "undeliverable";

export interface NoticeJob {
  readonly payload: unknown;
  readonly createdAt: unknown;
}

export interface TelegramSendError {
  readonly error_code: number;
  readonly description: string;
}

export interface MessageSender {
  send(chatId: string, text: string, buttonUrl: string | null): Promise<void>;
}

export function readNoticeJob(data: unknown): NoticeJob {
  if (typeof data !== "object" || data === null) {
    return { payload: null, createdAt: null };
  }
  return { payload: Reflect.get(data, "payload"), createdAt: Reflect.get(data, "createdAt") };
}

export function isStale(createdAt: unknown, now: number): boolean {
  if (typeof createdAt !== "string") {
    return false;
  }
  const time = Date.parse(createdAt);
  return Number.isFinite(time) && now - time > telegramNoticeMaxAgeMs;
}

/**
 * The user blocked the bot, never started it, or the account is gone: no retry
 * will deliver the message, so the job completes instead of failing.
 */
export function isUndeliverable(error: unknown): boolean {
  const code = telegramErrorCode(error);
  if (code === 403) {
    return true;
  }
  const description = telegramErrorDescription(error).toLowerCase();
  return code === 400 && (description.includes("chat not found") || description.includes("user is deactivated"));
}

/** A 400 about the button itself, e.g. a mini-app address Telegram refuses. */
export function isButtonRejected(error: unknown): boolean {
  const description = telegramErrorDescription(error).toLowerCase();
  return (
    telegramErrorCode(error) === 400 &&
    (description.includes("button") || description.includes("web_app") || description.includes("url"))
  );
}

export async function deliverNotice(
  sender: MessageSender,
  job: NoticeJob,
  origin: string | undefined,
  now = Date.now(),
): Promise<SendOutcome> {
  const notice: TelegramNotice | null = readTelegramNotice(job.payload);
  if (notice === null) {
    return "skipped_invalid";
  }
  if (isStale(job.createdAt, now)) {
    return "skipped_stale";
  }
  const buttonUrl = origin === undefined ? null : noticeLink(origin, notice.open);
  try {
    await sender.send(notice.chatId, notice.text, buttonUrl);
    return "sent";
  } catch (error) {
    if (isUndeliverable(error)) {
      return "undeliverable";
    }
    if (buttonUrl !== null && isButtonRejected(error)) {
      await sender.send(notice.chatId, notice.text, null);
      return "sent_without_button";
    }
    throw error;
  }
}

function telegramErrorCode(error: unknown): number | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const code = Reflect.get(error, "error_code");
  return typeof code === "number" ? code : null;
}

function telegramErrorDescription(error: unknown): string {
  if (typeof error !== "object" || error === null) {
    return "";
  }
  const description = Reflect.get(error, "description");
  return typeof description === "string" ? description : "";
}
