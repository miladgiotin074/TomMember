import { Inject, Injectable } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import type { AuthTransaction } from "@tommember/database";
import { telegramNotifyJob, telegramTextMax, type NoticeTargetKind } from "@tommember/shared";
import { AuthService } from "../auth/auth.service.js";
import { BACKEND_ENV } from "../backend-env.js";

export type TargetKind = NoticeTargetKind;

export interface NoticeInput {
  readonly type: string;
  readonly title: string;
  readonly body: string;
  readonly target: { readonly kind: TargetKind; readonly id: string } | null;
  /** Text for the Telegram message. Defaults to title and body. */
  readonly telegram?: string;
}

/**
 * Writes the in-app notification and a Telegram message in the caller's transaction.
 * The worker publishes the outbox row after commit and the bot sends the message.
 * Without a bot token there is no bot to send it, so only the in-app notice is kept.
 */
@Injectable()
export class NotifierService {
  constructor(
    private readonly auth: AuthService,
    @Inject(BACKEND_ENV) private readonly env: BackendEnv,
  ) {}

  async customer(tx: AuthTransaction, tenantId: string, customerId: string, notice: NoticeInput): Promise<void> {
    const customer = await tx.customer.findFirst({
      where: { id: customerId, tenantId },
      select: { userId: true, user: { select: { tenantId: true, telegramUserId: true } } },
    });
    if (customer === null) {
      return;
    }
    await tx.notification.create({
      data: {
        tenantId: customer.user.tenantId,
        userId: customer.userId,
        type: notice.type,
        title: notice.title,
        body: notice.body,
        payload: payloadFor(notice),
      },
    });
    await this.telegram(tx, tenantId, customer.user.telegramUserId.toString(), notice);
  }

  async staff(tx: AuthTransaction, tenantId: string, notice: NoticeInput): Promise<void> {
    const recipients = await this.auth.staffRecipients();
    for (const recipient of recipients) {
      await tx.notification.create({
        data: {
          tenantId: recipient.tenantId,
          userId: recipient.userId,
          type: notice.type,
          title: notice.title,
          body: notice.body,
          payload: payloadFor(notice),
        },
      });
      await this.telegram(tx, tenantId, recipient.telegramUserId, notice);
    }
  }

  private async telegram(tx: AuthTransaction, tenantId: string, chatId: string, notice: NoticeInput): Promise<void> {
    if (this.env.botToken === undefined) {
      return;
    }
    await tx.outboxMessage.create({
      data: {
        tenantId,
        type: telegramNotifyJob,
        payload: {
          chatId,
          text: (notice.telegram ?? `${notice.title}\n${notice.body}`).slice(0, telegramTextMax),
          open: notice.target === null ? null : `${notice.target.kind}.${notice.target.id}`,
        },
      },
    });
  }
}

function payloadFor(notice: NoticeInput): { target: { kind: TargetKind; id: string } | null } {
  return { target: notice.target === null ? null : { kind: notice.target.kind, id: notice.target.id } };
}
