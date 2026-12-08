import { Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { DomainError } from "@tommember/domain";
import { rememberActor } from "./actor.js";
import { AuthService } from "./auth.service.js";
import { readHeader } from "./request.js";

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request: unknown = context.switchToHttp().getRequest();
    if (typeof request !== "object" || request === null) {
      throw new DomainError("access_invalid");
    }
    const actor = await this.auth.authenticate(readHeader(request, "authorization"));
    rememberActor(request, actor);
    return true;
  }
}
