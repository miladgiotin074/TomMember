import { Injectable } from "@nestjs/common";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import { requireStaff } from "./access.js";

@Injectable()
export class ReportsService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async ordersCsv(actor: Actor): Promise<string> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const rows = await this.prisma.client.order.findMany({
      where: { tenantId: workspace.tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 5000,
      select: {
        id: true,
        status: true,
        settlementStatus: true,
        quantityValid: true,
        quantitySucceeded: true,
        totalPrice: true,
        capturedAmount: true,
        createdAt: true,
        customer: { select: { displayName: true } },
        service: { select: { name: true } },
      },
    });
    const header = ["id", "customer", "service", "status", "settlement", "valid", "succeeded", "total", "captured", "createdAt"];
    const lines = [header.join(",")];
    for (const row of rows) {
      lines.push(
        [
          cell(row.id),
          cell(row.customer.displayName),
          cell(row.service.name),
          cell(row.status),
          cell(row.settlementStatus),
          cell(String(row.quantityValid)),
          cell(String(row.quantitySucceeded)),
          cell(row.totalPrice.toString()),
          cell(row.capturedAmount.toString()),
          cell(row.createdAt.toISOString()),
        ].join(","),
      );
    }
    return `﻿${lines.join("\n")}`;
  }
}

/** Quotes a CSV cell and defuses spreadsheet formulas. */
export function cell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${guarded.replaceAll('"', '""')}"`;
}
