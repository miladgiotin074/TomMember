import { Controller, Get, Header, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { DomainError } from "@tommember/domain";
import { loginBodySchema, parseInput, refreshBodySchema } from "@tommember/validation";
import type { Request } from "express";
import { AccessGuard } from "./access.guard.js";
import { actorFor } from "./actor.js";
import { AuthService } from "./auth.service.js";
import { RateLimit, RateLimitGuard } from "./rate-limit.guard.js";
import type { IdentityView, SessionResponse } from "./auth.types.js";
import { requestBody, requestMeta } from "./request.js";

@ApiTags("auth")
@Controller("api/v1")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("auth/telegram")
  @UseGuards(RateLimitGuard)
  @RateLimit("auth-login", 30, 60)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Verify Telegram Mini App initData and open a session" })
  telegram(@Req() request: Request): Promise<SessionResponse> {
    const body = parseInput(loginBodySchema, requestBody(request));
    return this.auth.login(body.initData, requestMeta(request));
  }

  @Post("auth/refresh")
  @UseGuards(RateLimitGuard)
  @RateLimit("auth-refresh", 60, 60)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Rotate a refresh token and issue a new access token" })
  refresh(@Req() request: Request): Promise<SessionResponse> {
    const body = parseInput(refreshBodySchema, requestBody(request));
    return this.auth.refresh(body.refreshToken, requestMeta(request));
  }

  @Post("auth/logout")
  @UseGuards(RateLimitGuard)
  @RateLimit("auth-refresh", 60, 60)
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Revoke the presented refresh token" })
  async logout(@Req() request: Request): Promise<void> {
    const body = parseInput(refreshBodySchema, requestBody(request));
    await this.auth.logout(body.refreshToken, requestMeta(request));
  }

  @Get("me")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Current user, tenant, and shell" })
  me(@Req() request: Request): Promise<IdentityView> {
    const actor = actorFor(request);
    if (actor === undefined) {
      throw new DomainError("access_invalid");
    }
    return this.auth.identity(actor);
  }
}
