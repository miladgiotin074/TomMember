import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { DomainError } from "@tommember/domain";
import { RedisService } from "../redis.service.js";
import { actorFor } from "./actor.js";

const rateRuleKey = "tommember:rate-rule";

export interface RateRule {
  readonly name: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

/** Fixed-window limit per signed-in user, or per client address before sign-in. */
export const RateLimit = (name: string, limit: number, windowSeconds: number) =>
  SetMetadata(rateRuleKey, { name, limit, windowSeconds } satisfies RateRule);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.get<RateRule | undefined>(rateRuleKey, context.getHandler());
    if (rule === undefined) {
      return true;
    }
    const request: unknown = context.switchToHttp().getRequest();
    if (typeof request !== "object" || request === null) {
      return true;
    }
    const who = actorFor(request)?.userId ?? clientAddress(request);
    const window = Math.floor(Date.now() / (rule.windowSeconds * 1000));
    const key = `tommember:rate:${rule.name}:${who}:${window}`;
    let count: number;
    try {
      count = await this.redis.increment(key, rule.windowSeconds + 1);
    } catch {
      // A missing Redis must not lock people out. The limit is a guard rail, not an auth check.
      return true;
    }
    if (count > rule.limit) {
      throw new DomainError("rate_limited");
    }
    return true;
  }
}

function clientAddress(request: object): string {
  if ("ip" in request && typeof request.ip === "string" && request.ip.length > 0) {
    return request.ip.slice(0, 64);
  }
  return "unknown";
}
