import { Controller, Get, Header, Param, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { DomainError } from "@tommember/domain";
import { parseInput, shellSectionSchema } from "@tommember/validation";
import type { Request } from "express";
import { AccessGuard } from "../auth/access.guard.js";
import { actorFor } from "../auth/actor.js";
import { ShellService } from "./shell.service.js";
import type { ShellView } from "./shell.types.js";

@ApiTags("shell")
@Controller("api/v1")
export class ShellController {
  constructor(private readonly shell: ShellService) {}

  @Get("shell/:section")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Real rows for the signed-in shell section" })
  open(@Req() request: Request, @Param("section") section: string): Promise<ShellView> {
    const actor = actorFor(request);
    if (actor === undefined) {
      throw new DomainError("access_invalid");
    }
    return this.shell.view(actor, parseInput(shellSectionSchema, section));
  }
}
