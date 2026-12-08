import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { loadRepoEnv } from "@tommember/config";
import helmet from "helmet";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import { ApiExceptionFilter } from "./auth/api-exception.filter.js";
import { AppModule } from "./app.module.js";
import { readBackendEnv } from "./backend-env.js";

loadRepoEnv(import.meta.url);

const redactedPaths = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.body.initData",
  "req.body.refreshToken",
  "req.body.session",
  "req.body.password",
  "req.body.receiptBase64",
];

async function main(): Promise<void> {
  const env = readBackendEnv();
  const logger = pino({ level: env.logLevel, redact: redactedPaths });
  // The default JSON limit is 100 KB, far below a phone photo of a bank receipt.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, bodyParser: false });
  app.useBodyParser("json", { limit: "4mb" });
  // Caddy and Nginx sit on the private Docker network; read the client address they forward.
  app.set("trust proxy", "loopback, linklocal, uniquelocal");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.use(pinoHttp({ logger, redact: redactedPaths }));
  app.enableCors({
    origin: env.miniAppOrigin,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
    exposedHeaders: ["Content-Disposition"],
    maxAge: 600,
  });
  app.enableShutdownHooks();

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("TomMember API")
      .setDescription("Tenant-scoped Mini App, orders, ledger, receipts, support and session health.")
      .setVersion("0.4.0")
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup("docs", app, document);

  await app.listen(env.port);
  logger.info({ port: env.port }, "backend listening");
}

void main();
