import { Controller, Get, Header, Param, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { listQuerySchema, parseInput, shellSectionSchema } from "@tommember/validation";
import type { Request } from "express";
import { AccessGuard } from "../auth/access.guard.js";
import { actorOf, queryValue } from "../commerce/http.js";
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
  @ApiOperation({ summary: "Rows of one section for the signed-in shell; ?filter= and ?cursor= page the list" })
  open(@Req() request: Request, @Param("section") section: string): Promise<ShellView> {
    const query = parseInput(listQuerySchema, {
      cursor: queryValue(request, "cursor"),
      filter: queryValue(request, "filter"),
    });
    return this.shell.view(actorOf(request), parseInput(shellSectionSchema, section), query);
  }
}
