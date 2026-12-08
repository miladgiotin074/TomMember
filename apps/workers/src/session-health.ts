import type { PrismaClient } from "@tommember/database";
import { decryptSecret, DomainError } from "@tommember/domain";
import { telegramSessionStatus } from "@tommember/shared";
import { connectThroughProxy, ProxyUnreachableError } from "@tommember/telegram-mtproto";
import { sessionCheckPlan } from "./session-plan.js";

export async function checkDueSessions(input: {
  readonly prisma: PrismaClient;
  readonly cipherKey: string | undefined;
  readonly apiId: number | undefined;
  readonly apiHash: string | undefined;
  readonly limit: number;
}): Promise<void> {
  const cap = input.limit < 1 ? 1 : input.limit;
  for (let index = 0; index < cap; index += 1) {
    const checked = await checkNext(input);
    if (!checked) {
      return;
    }
  }
}

async function checkNext(input: {
  readonly prisma: PrismaClient;
  readonly cipherKey: string | undefined;
  readonly apiId: number | undefined;
  readonly apiHash: string | undefined;
}): Promise<boolean> {
  const picked = await input.prisma.$transaction(async (tx) => {
    const rows: unknown = await tx.$queryRaw`
      SELECT id::text AS id
      FROM telegram_sessions
      WHERE deleted_at IS NULL
        AND status IN ('pending_validation', 'active')
      ORDER BY last_checked_at ASC NULLS FIRST, id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    const id = firstId(rows);
    if (id === null) {
      return null;
    }
    const session = await tx.telegramSession.findUnique({
      where: { id },
      select: { id: true, tenantId: true, ciphertext: true, nonce: true },
    });
    if (session === null) {
      return null;
    }
    await tx.telegramSession.update({
      where: { id: session.id },
      data: { lastCheckedAt: new Date() },
    });
    return session;
  });
  if (picked === null) {
    return false;
  }
  const proxy = await input.prisma.proxyConfig.findFirst({
    where: { tenantId: picked.tenantId, isActive: true },
    select: { host: true, port: true, username: true, passwordCiphertext: true, passwordNonce: true },
  });
  const plan = sessionCheckPlan({
    cipherKey: input.cipherKey,
    apiId: input.apiId,
    apiHash: input.apiHash,
    proxyHost: proxy === null ? null : proxy.host,
  });
  if (plan !== "connect" || input.cipherKey === undefined || input.apiId === undefined || input.apiHash === undefined || proxy === null) {
    await note(input.prisma, picked.id, picked.tenantId, plan === "connect" ? "not_configured" : plan, false);
    return true;
  }
  let sessionText = "";
  try {
    sessionText = decryptSecret(
      { ciphertext: new Uint8Array(picked.ciphertext), nonce: new Uint8Array(picked.nonce) },
      input.cipherKey,
    );
    const password = proxyPassword(proxy.passwordCiphertext, proxy.passwordNonce, input.cipherKey);
    const handle = await connectThroughProxy({
      session: sessionText,
      apiId: input.apiId,
      apiHash: input.apiHash,
      proxy: {
        host: proxy.host,
        port: proxy.port,
        ...(proxy.username === null ? {} : { username: proxy.username }),
        ...(password === null ? {} : { password }),
      },
      timeoutSeconds: 20,
      probeTimeoutMs: 3000,
    });
    try {
      const authorized = await handle.isAuthorized();
      if (!authorized) {
        await note(input.prisma, picked.id, picked.tenantId, "unauthorized", true);
        return true;
      }
      const userId = await handle.getOwnUserId();
      await input.prisma.telegramSession.update({
        where: { id: picked.id },
        data: {
          status: telegramSessionStatus.active,
          lastOkAt: new Date(),
          lastErrorCode: null,
          ...(/^\d+$/.test(userId) ? { telegramUserId: BigInt(userId) } : {}),
        },
      });
      await input.prisma.telegramSessionEvent.create({
        data: { sessionId: picked.id, tenantId: picked.tenantId, eventType: "health", result: "ok" },
      });
    } finally {
      await handle.disconnect();
    }
  } catch (error) {
    const code =
      error instanceof ProxyUnreachableError ? "proxy_down" : error instanceof DomainError ? error.code : "check_failed";
    const invalidate = code === "unauthorized" || code === "cipher_invalid";
    await note(input.prisma, picked.id, picked.tenantId, code, invalidate);
  } finally {
    sessionText = "";
  }
  return true;
}

function proxyPassword(ciphertext: Uint8Array | null, nonce: Uint8Array | null, key: string): string | null {
  if (ciphertext === null || nonce === null) {
    return null;
  }
  return decryptSecret({ ciphertext: new Uint8Array(ciphertext), nonce: new Uint8Array(nonce) }, key);
}

async function note(
  prisma: PrismaClient,
  sessionId: string,
  tenantId: string,
  code: string,
  invalidate: boolean,
): Promise<void> {
  await prisma.telegramSession.update({
    where: { id: sessionId },
    data: {
      lastErrorCode: code.slice(0, 80),
      ...(invalidate ? { status: telegramSessionStatus.invalid } : {}),
    },
  });
  await prisma.telegramSessionEvent.create({
    data: {
      sessionId,
      tenantId,
      eventType: "health",
      result: "error",
      errorCode: code.slice(0, 80),
    },
  });
}

function firstId(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return null;
  }
  for (const row of value) {
    if (typeof row !== "object" || row === null) {
      continue;
    }
    for (const [key, field] of Object.entries(row)) {
      if (key === "id" && typeof field === "string" && field.length > 0) {
        return field;
      }
    }
  }
  return null;
}
