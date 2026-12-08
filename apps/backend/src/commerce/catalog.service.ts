import { Injectable } from "@nestjs/common";
import { DomainError } from "@tommember/domain";
import { platformLimit, recordStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import { audit, inTransaction, isUniqueViolation, requireStaff, type CommerceResult } from "./access.js";

export interface ServiceItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly unitPrice: string;
  readonly minQuantity: number;
  readonly maxQuantity: number;
  readonly active: boolean;
}

export interface ServiceCreateInput {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly unitPrice: bigint;
  readonly minQuantity: number;
  readonly maxQuantity: number;
}

export interface ServiceUpdateInput {
  readonly name?: string | undefined;
  readonly description?: string | null | undefined;
  readonly unitPrice?: bigint | undefined;
  readonly minQuantity?: number | undefined;
  readonly maxQuantity?: number | undefined;
  readonly active?: boolean | undefined;
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async list(actor: Actor): Promise<{ readonly items: readonly ServiceItem[] }> {
    const workspace = await this.auth.workspace(actor);
    const rows = await this.prisma.client.service.findMany({
      where: { tenantId: workspace.tenantId, ...(workspace.staff ? {} : { status: recordStatus.active }) },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: platformLimit.pageSizeMax,
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        unitPrice: true,
        minQuantity: true,
        maxQuantity: true,
        status: true,
      },
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        description: row.description,
        unitPrice: row.unitPrice.toString(),
        minQuantity: row.minQuantity,
        maxQuantity: row.maxQuantity,
        active: row.status === recordStatus.active,
      })),
    };
  }

  async create(actor: Actor, input: ServiceCreateInput): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    assertBounds(input.unitPrice, input.minQuantity, input.maxQuantity);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.service.create({
          data: {
            tenantId: workspace.tenantId,
            code: input.code,
            name: input.name,
            description: input.description,
            inputType: "phone",
            unitPrice: input.unitPrice,
            minQuantity: input.minQuantity,
            maxQuantity: input.maxQuantity,
            status: recordStatus.active,
            priceHistory: {
              create: {
                tenantId: workspace.tenantId,
                unitPrice: input.unitPrice,
                minQuantity: input.minQuantity,
                maxQuantity: input.maxQuantity,
                changedBy: workspace.actor.userId,
              },
            },
          },
          select: { id: true },
        });
        await audit(tx, {
          tenantId: workspace.tenantId,
          actorUserId: workspace.actor.userId,
          action: "service.create",
          entityType: "service",
          entityId: created.id,
        });
        return { id: created.id, replay: false };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DomainError("record_duplicate");
      }
      throw error;
    }
  }

  async update(actor: Actor, serviceId: string, input: ServiceUpdateInput): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    return inTransaction(this.prisma.client, async (tx) => {
      const service = await tx.service.findFirst({ where: { id: serviceId, tenantId: workspace.tenantId } });
      if (service === null) {
        throw new DomainError("service_not_found");
      }
      const unitPrice = input.unitPrice ?? service.unitPrice;
      const minQuantity = input.minQuantity ?? service.minQuantity;
      const maxQuantity = input.maxQuantity ?? service.maxQuantity;
      assertBounds(unitPrice, minQuantity, maxQuantity);
      await tx.service.update({
        where: { id: service.id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.description === undefined ? {} : { description: input.description }),
          unitPrice,
          minQuantity,
          maxQuantity,
          ...(input.active === undefined
            ? {}
            : { status: input.active ? recordStatus.active : recordStatus.inactive }),
        },
      });
      const priced =
        unitPrice !== service.unitPrice || minQuantity !== service.minQuantity || maxQuantity !== service.maxQuantity;
      if (priced) {
        await tx.servicePriceHistory.create({
          data: {
            serviceId: service.id,
            tenantId: workspace.tenantId,
            unitPrice,
            minQuantity,
            maxQuantity,
            changedBy: workspace.actor.userId,
          },
        });
      }
      await audit(tx, {
        tenantId: workspace.tenantId,
        actorUserId: workspace.actor.userId,
        action: "service.update",
        entityType: "service",
        entityId: service.id,
      });
      return { id: service.id, replay: false };
    });
  }
}

function assertBounds(unitPrice: bigint, minQuantity: number, maxQuantity: number): void {
  if (unitPrice <= 0n) {
    throw new DomainError("invalid_unit_price");
  }
  if (minQuantity < 1 || maxQuantity < minQuantity || maxQuantity > platformLimit.maxPhoneLinesPerOrder) {
    throw new DomainError("invalid_quantity");
  }
}
