import { Controller, Get, Header, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { parseInput, recordIdSchema, ticketBodySchema, ticketMessageSchema } from "@tommember/validation";
import type { Request, Response } from "express";
import { AccessGuard } from "../auth/access.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { RateLimit, RateLimitGuard } from "../auth/rate-limit.guard.js";
import { requestBody } from "../auth/request.js";
import type { CommerceResult } from "./access.js";
import { actorOf, listenClose, ownValue } from "./http.js";
import { NotificationsService, type NotificationItem } from "./notifications.service.js";
import { SupportService, type TicketThread } from "./support.service.js";

const pulseEveryMs = 5000;
const heartbeatEveryMs = 25000;
/**
 * The access token is checked when the stream opens. Ending the stream before the
 * token would expire makes the client reconnect with a fresh one, so a blocked
 * user or a revoked session stops receiving pulses.
 */
const streamLifetimeMs = 10 * 60 * 1000;

@ApiTags("support")
@ApiBearerAuth()
@Controller("api/v1")
@UseGuards(AccessGuard, RateLimitGuard)
export class SupportController {
  constructor(
    private readonly support: SupportService,
    private readonly notifications: NotificationsService,
  ) {}

  @Post("tickets")
  @Header("Cache-Control", "no-store")
  @RateLimit("ticket-open", 10, 60)
  @ApiOperation({ summary: "Open a customer ticket" })
  openTicket(@Req() request: Request): Promise<CommerceResult> {
    const body = parseInput(ticketBodySchema, requestBody(request));
    return this.support.open(actorOf(request), body);
  }

  @Get("tickets/:id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Ticket with its conversation" })
  ticket(@Req() request: Request, @Param("id") id: string): Promise<TicketThread> {
    return this.support.thread(actorOf(request), parseInput(recordIdSchema, id));
  }

  @Post("tickets/:id/messages")
  @Header("Cache-Control", "no-store")
  @RateLimit("ticket-message", 30, 60)
  @ApiOperation({ summary: "Reply on a ticket" })
  reply(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(ticketMessageSchema, requestBody(request));
    return this.support.reply(actorOf(request), parseInput(recordIdSchema, id), body.body);
  }

  @Post("tickets/:id/close")
  @Header("Cache-Control", "no-store")
  @RateLimit("ticket-message", 30, 60)
  @ApiOperation({ summary: "Close a ticket" })
  close(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    return this.support.close(actorOf(request), parseInput(recordIdSchema, id));
  }

  @Get("notifications")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Latest notifications of the signed-in user" })
  list(@Req() request: Request): Promise<{ readonly unread: number; readonly items: readonly NotificationItem[] }> {
    return this.notifications.list(actorOf(request));
  }

  @Post("notifications/read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Mark every notification as read" })
  readAll(@Req() request: Request): Promise<{ readonly unread: number }> {
    return this.notifications.readAll(actorOf(request));
  }

  @Get("notifications/stream")
  @ApiOperation({ summary: "Server-sent pulse: unread count, latest notice and queue badges" })
  stream(@Req() request: Request, @Res() response: Response): void {
    const actor = actorOf(request);
    response.status(200);
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Connection", "keep-alive");
    response.setHeader("X-Accel-Buffering", "no");
    const flush = ownValue(response, "flushHeaders");
    if (typeof flush === "function") {
      flush.call(response);
    }
    response.write("retry: 4000\n\n");
    let last = "";
    let busy = false;
    let closed = false;
    const publish = () => {
      if (busy || closed) {
        return;
      }
      busy = true;
      void this.pulseOnce(actor)
        .then((data) => {
          if (!closed && data !== last) {
            last = data;
            response.write(`event: pulse\ndata: ${data}\n\n`);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    };
    const timer = setInterval(publish, pulseEveryMs);
    const heartbeat = setInterval(() => {
      if (!closed) {
        response.write(": ping\n\n");
      }
    }, heartbeatEveryMs);
    publish();
    const stop = () => {
      closed = true;
      clearInterval(timer);
      clearInterval(heartbeat);
      clearTimeout(lifetime);
    };
    const lifetime = setTimeout(() => {
      stop();
      response.end();
    }, streamLifetimeMs);
    listenClose(request, stop);
    listenClose(response, stop);
  }

  private async pulseOnce(actor: Actor): Promise<string> {
    return JSON.stringify(await this.notifications.pulse(actor));
  }
}
