import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { DomainError } from "@tommember/domain";
import { RequestValidationError } from "@tommember/validation";
import { bodyParserCode, codeForHttpStatus, isDatabaseUnavailable, statusForDomainCode } from "./http-status.js";

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      response.end();
      return;
    }
    response.setHeader("Cache-Control", "no-store");
    if (exception instanceof DomainError) {
      response.status(statusForDomainCode(exception.code)).json({ code: exception.code });
      return;
    }
    if (exception instanceof RequestValidationError) {
      response.status(400).json({ code: "request_validation_failed", issues: exception.issues });
      return;
    }
    const parser = bodyParserCode(exception);
    if (parser !== null) {
      response.status(parser.status).json({ code: parser.code });
      return;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (isHealthReport(body)) {
        response.status(status).json(body);
        return;
      }
      response.status(status).json({ code: codeForHttpStatus(status) });
      return;
    }
    if (isDatabaseUnavailable(exception)) {
      response.status(503).json({ code: "dependency_down" });
      return;
    }
    const name = exception instanceof Error ? exception.name : "UnknownError";
    this.logger.error(name);
    response.status(500).json({ code: "internal_error" });
  }
}

function isHealthReport(body: unknown): boolean {
  return typeof body === "object" && body !== null && "service" in body && "dependencies" in body;
}
