import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { loadRepoEnv } from "@tommember/config";
import helmet from "helmet";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import { ApiExceptionFilter } from "./auth/api-exception.filter.js";
import { AppModule } from "./app.module.js";
import { readBackendEnv } from "./backend-env.js";

loadRepoEnv(import.meta.url);

async function main(): Promise<void> {
  const env = readBackendEnv();
  const logger = pino({
    level: env.logLevel,
    redact: ["req.headers.authorization", "req.headers.cookie", "req.body.initData", "req.body.refreshToken", "req.body.session", "req.body.password", "req.body.receiptBase64"],
  });
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.use(helmet());
  app.useGlobalFilters(new ApiExceptionFilter());
  app.use(
    pinoHttp({
      logger,
      redact: ["req.headers.authorization", "req.headers.cookie", "req.body.initData", "req.body.refreshToken", "req.body.session", "req.body.password", "req.body.receiptBase64"],
    }),
  );
  app.enableCors({
    origin: env.miniAppOrigin,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
  });
  app.enableShutdownHooks();

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("TomMember API")
      .setDescription("Tenant-scoped Mini App, orders, ledger, and session health.")
      .setVersion("0.3.0")
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup("docs", app, document);

  await app.listen(env.port);
  logger.info({ port: env.port }, "backend listening");
}

void main();
