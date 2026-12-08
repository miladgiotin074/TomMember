import { z } from "zod";
import { ConfigError } from "./errors.js";

const nodeEnvironments = ["development", "test", "production"] as const;
const nodeEnvSchema = z.enum(nodeEnvironments).default("development");

function portSchema(fallback: string) {
  return z
    .string()
    .regex(/^[0-9]+$/)
    .default(fallback)
    .transform((value) => Number(value))
    .refine((value) => value >= 1 && value <= 65535, { message: "port is out of range" });
}

const positiveIntSchema = (fallback: string) =>
  z
    .string()
    .regex(/^[0-9]+$/)
    .default(fallback)
    .transform((value) => Number(value))
    .refine((value) => value >= 1, { message: "value must be positive" });

function formatIssues(issues: readonly { path: readonly PropertyKey[]; message: string }[]): string {
  return issues
    .map((issue) => {
      const path = issue.path.map((part) => String(part)).join(".");
      return path.length > 0 ? `${path}: ${issue.message}` : issue.message;
    })
    .join("; ");
}

function parseEnv<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new ConfigError(formatIssues(parsed.error.issues));
  }
  return parsed.data;
}

const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(64);

const maxTelegramId = 9223372036854775807n;

function httpsOrigin(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed.startsWith("https://")) {
    return undefined;
  }
  return trimmed;
}

function readApiId(value: string | undefined): number | undefined {
  if (value === undefined || !/^[1-9]\d{0,9}$/.test(value.trim())) {
    return undefined;
  }
  const parsed = Number(value.trim());
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function telegramIds(value: string | undefined): readonly string[] {
  if (value === undefined || value.trim().length === 0) {
    return [];
  }
  const ids = new Set<string>();
  for (const part of value.split(",")) {
    const id = part.trim();
    if (id.length > 0) {
      ids.add(id);
    }
  }
  return [...ids];
}

const defaultOperatorName = "TomMember";
const operatorNameLimit = 64;

function displayName(value: string | undefined): string | undefined {
  const cleaned = value?.trim().replace(/\s+/g, " ");
  return cleaned === undefined || cleaned.length === 0 ? undefined : cleaned;
}

const backendEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    BACKEND_PORT: portSchema("4000"),
    MINI_APP_ORIGIN: z.string().min(1).default("http://localhost:3000"),
    LOG_LEVEL: z.string().min(1).default("info"),
    AUTH_TOKEN_SECRET: z.string().min(32),
    BOT_TOKEN: z.string().optional(),
    SESSION_CIPHER_KEY: z.string().optional(),
    PHONE_PEPPER: z.string().optional(),
    OPERATOR_TENANT_SLUG: slugSchema.default("operator"),
    SYSTEM_TENANT_SLUG: slugSchema.default("system"),
    OPERATOR_NAME: z.string().optional(),
    SUPER_ADMIN_TELEGRAM_IDS: z.string().optional(),
  })
  .superRefine((value, context) => {
    if (value.OPERATOR_TENANT_SLUG === value.SYSTEM_TENANT_SLUG) {
      context.addIssue({
        code: "custom",
        path: ["SYSTEM_TENANT_SLUG"],
        message: "system tenant slug must differ from the operator slug",
      });
    }
    if ([...(displayName(value.OPERATOR_NAME) ?? "")].length > operatorNameLimit) {
      context.addIssue({
        code: "custom",
        path: ["OPERATOR_NAME"],
        message: `operator name must be at most ${operatorNameLimit} characters`,
      });
    }
    for (const id of telegramIds(value.SUPER_ADMIN_TELEGRAM_IDS)) {
      if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > maxTelegramId) {
        context.addIssue({
          code: "custom",
          path: ["SUPER_ADMIN_TELEGRAM_IDS"],
          message: "telegram ids must be positive decimal integers",
        });
        return;
      }
    }
  })
  .transform((value) => ({
    nodeEnv: value.NODE_ENV,
    databaseUrl: value.DATABASE_URL,
    redisUrl: value.REDIS_URL,
    port: value.BACKEND_PORT,
    miniAppOrigin: value.MINI_APP_ORIGIN,
    logLevel: value.LOG_LEVEL,
    authTokenSecret: value.AUTH_TOKEN_SECRET,
    botToken: value.BOT_TOKEN !== undefined && value.BOT_TOKEN.length >= 20 ? value.BOT_TOKEN : undefined,
    sessionCipherKey:
      value.SESSION_CIPHER_KEY !== undefined && value.SESSION_CIPHER_KEY.length >= 32
        ? value.SESSION_CIPHER_KEY
        : undefined,
    phonePepper: value.PHONE_PEPPER !== undefined && value.PHONE_PEPPER.length >= 16 ? value.PHONE_PEPPER : undefined,
    operatorTenantSlug: value.OPERATOR_TENANT_SLUG,
    systemTenantSlug: value.SYSTEM_TENANT_SLUG,
    operatorName: displayName(value.OPERATOR_NAME) ?? defaultOperatorName,
    superAdminTelegramIds: telegramIds(value.SUPER_ADMIN_TELEGRAM_IDS),
  }));

export interface BackendEnv {
  readonly nodeEnv: (typeof nodeEnvironments)[number];
  readonly databaseUrl: string;
  readonly redisUrl: string;
  readonly port: number;
  readonly miniAppOrigin: string;
  readonly logLevel: string;
  readonly authTokenSecret: string;
  readonly botToken: string | undefined;
  readonly sessionCipherKey: string | undefined;
  readonly phonePepper: string | undefined;
  readonly operatorTenantSlug: string;
  readonly systemTenantSlug: string;
  /** The shop name customers see in the Mini App. */
  readonly operatorName: string;
  readonly superAdminTelegramIds: readonly string[];
}

export interface BackendEnvSource {
  readonly NODE_ENV?: string;
  readonly DATABASE_URL?: string;
  readonly REDIS_URL?: string;
  readonly BACKEND_PORT?: string;
  readonly MINI_APP_ORIGIN?: string;
  readonly LOG_LEVEL?: string;
  readonly AUTH_TOKEN_SECRET?: string;
  readonly BOT_TOKEN?: string;
  readonly SESSION_CIPHER_KEY?: string;
  readonly PHONE_PEPPER?: string;
  readonly OPERATOR_TENANT_SLUG?: string;
  readonly SYSTEM_TENANT_SLUG?: string;
  readonly OPERATOR_NAME?: string;
  readonly SUPER_ADMIN_TELEGRAM_IDS?: string;
}

export function loadBackendEnv(source: BackendEnvSource): BackendEnv {
  return parseEnv(backendEnvSchema, {
    NODE_ENV: source.NODE_ENV,
    DATABASE_URL: source.DATABASE_URL,
    REDIS_URL: source.REDIS_URL,
    BACKEND_PORT: source.BACKEND_PORT,
    MINI_APP_ORIGIN: source.MINI_APP_ORIGIN,
    LOG_LEVEL: source.LOG_LEVEL,
    AUTH_TOKEN_SECRET: source.AUTH_TOKEN_SECRET,
    BOT_TOKEN: source.BOT_TOKEN,
    SESSION_CIPHER_KEY: source.SESSION_CIPHER_KEY,
    PHONE_PEPPER: source.PHONE_PEPPER,
    OPERATOR_TENANT_SLUG: source.OPERATOR_TENANT_SLUG,
    SYSTEM_TENANT_SLUG: source.SYSTEM_TENANT_SLUG,
    OPERATOR_NAME: source.OPERATOR_NAME,
    SUPER_ADMIN_TELEGRAM_IDS: source.SUPER_ADMIN_TELEGRAM_IDS,
  });
}

const botEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    REDIS_URL: z.string().min(1),
    BOT_PORT: portSchema("4002"),
    BOT_ENABLED: z.enum(["true", "false"]).default("false"),
    BOT_TOKEN: z.string().optional(),
    MINI_APP_ORIGIN: z.string().optional(),
    LOG_LEVEL: z.string().min(1).default("info"),
  })
  .superRefine((value, context) => {
    if (value.BOT_ENABLED !== "true") {
      return;
    }
    if (value.BOT_TOKEN === undefined || value.BOT_TOKEN.length < 20) {
      context.addIssue({
        code: "custom",
        path: ["BOT_TOKEN"],
        message: "BOT_TOKEN is required when BOT_ENABLED is true",
      });
    }
  })
  .transform((value) => ({
    nodeEnv: value.NODE_ENV,
    redisUrl: value.REDIS_URL,
    port: value.BOT_PORT,
    botEnabled: value.BOT_ENABLED === "true",
    botToken: value.BOT_ENABLED === "true" ? value.BOT_TOKEN : undefined,
    miniAppOrigin: httpsOrigin(value.MINI_APP_ORIGIN),
    logLevel: value.LOG_LEVEL,
  }));

export interface BotEnv {
  readonly nodeEnv: (typeof nodeEnvironments)[number];
  readonly redisUrl: string;
  readonly port: number;
  readonly botEnabled: boolean;
  readonly botToken: string | undefined;
  readonly miniAppOrigin: string | undefined;
  readonly logLevel: string;
}

export interface BotEnvSource {
  readonly NODE_ENV?: string;
  readonly REDIS_URL?: string;
  readonly BOT_PORT?: string;
  readonly BOT_ENABLED?: string;
  readonly BOT_TOKEN?: string;
  readonly MINI_APP_ORIGIN?: string;
  readonly LOG_LEVEL?: string;
}

export function loadBotEnv(source: BotEnvSource): BotEnv {
  return parseEnv(botEnvSchema, {
    NODE_ENV: source.NODE_ENV,
    REDIS_URL: source.REDIS_URL,
    BOT_PORT: source.BOT_PORT,
    BOT_ENABLED: source.BOT_ENABLED,
    BOT_TOKEN: source.BOT_TOKEN,
    MINI_APP_ORIGIN: source.MINI_APP_ORIGIN,
    LOG_LEVEL: source.LOG_LEVEL,
  });
}

const workerEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    WORKER_PORT: portSchema("4001"),
    WORKER_ROLE: z.string().min(1).default("infrastructure"),
    WORKER_HEARTBEAT_MS: positiveIntSchema("10000"),
    WORKER_MAX_CONCURRENT_ORDERS: positiveIntSchema("10"),
    WORKER_MAX_CONNECTIONS: positiveIntSchema("1"),
    LOG_LEVEL: z.string().min(1).default("info"),
    SESSION_CIPHER_KEY: z.string().optional(),
    TG_API_ID: z.string().optional(),
    TG_API_HASH: z.string().optional(),
  })
  .transform((value) => ({
    nodeEnv: value.NODE_ENV,
    databaseUrl: value.DATABASE_URL,
    redisUrl: value.REDIS_URL,
    port: value.WORKER_PORT,
    role: value.WORKER_ROLE,
    heartbeatMs: value.WORKER_HEARTBEAT_MS,
    maxConcurrentOrders: value.WORKER_MAX_CONCURRENT_ORDERS,
    maxConnections: value.WORKER_MAX_CONNECTIONS,
    logLevel: value.LOG_LEVEL,
    sessionCipherKey:
      value.SESSION_CIPHER_KEY !== undefined && value.SESSION_CIPHER_KEY.length >= 32
        ? value.SESSION_CIPHER_KEY
        : undefined,
    telegramApiId: readApiId(value.TG_API_ID),
    telegramApiHash:
      value.TG_API_HASH !== undefined && value.TG_API_HASH.trim().length >= 8 ? value.TG_API_HASH.trim() : undefined,
  }));

export interface WorkerEnv {
  readonly nodeEnv: (typeof nodeEnvironments)[number];
  readonly databaseUrl: string;
  readonly redisUrl: string;
  readonly port: number;
  readonly role: string;
  readonly heartbeatMs: number;
  readonly maxConcurrentOrders: number;
  readonly maxConnections: number;
  readonly logLevel: string;
  readonly sessionCipherKey: string | undefined;
  readonly telegramApiId: number | undefined;
  readonly telegramApiHash: string | undefined;
}

export interface WorkerEnvSource {
  readonly NODE_ENV?: string;
  readonly DATABASE_URL?: string;
  readonly REDIS_URL?: string;
  readonly WORKER_PORT?: string;
  readonly WORKER_ROLE?: string;
  readonly WORKER_HEARTBEAT_MS?: string;
  readonly WORKER_MAX_CONCURRENT_ORDERS?: string;
  readonly WORKER_MAX_CONNECTIONS?: string;
  readonly LOG_LEVEL?: string;
  readonly SESSION_CIPHER_KEY?: string;
  readonly TG_API_ID?: string;
  readonly TG_API_HASH?: string;
}

export function loadWorkerEnv(source: WorkerEnvSource): WorkerEnv {
  return parseEnv(workerEnvSchema, {
    NODE_ENV: source.NODE_ENV,
    DATABASE_URL: source.DATABASE_URL,
    REDIS_URL: source.REDIS_URL,
    WORKER_PORT: source.WORKER_PORT,
    WORKER_ROLE: source.WORKER_ROLE,
    WORKER_HEARTBEAT_MS: source.WORKER_HEARTBEAT_MS,
    WORKER_MAX_CONCURRENT_ORDERS: source.WORKER_MAX_CONCURRENT_ORDERS,
    WORKER_MAX_CONNECTIONS: source.WORKER_MAX_CONNECTIONS,
    LOG_LEVEL: source.LOG_LEVEL,
    SESSION_CIPHER_KEY: source.SESSION_CIPHER_KEY,
    TG_API_ID: source.TG_API_ID,
    TG_API_HASH: source.TG_API_HASH,
  });
}
