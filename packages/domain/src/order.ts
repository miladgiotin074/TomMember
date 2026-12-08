import { orderStatus, settlementStatus, type OrderStatus, type SettlementStatus } from "@tommember/shared";
import { DomainError } from "./errors.js";

const orderTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  [orderStatus.pending]: [orderStatus.queued, orderStatus.cancelled],
  [orderStatus.queued]: [orderStatus.processing, orderStatus.cancelled],
  [orderStatus.processing]: [
    orderStatus.paused,
    orderStatus.completed,
    orderStatus.partiallyCompleted,
    orderStatus.failed,
    orderStatus.cancelled,
  ],
  [orderStatus.paused]: [orderStatus.processing, orderStatus.cancelled],
  [orderStatus.completed]: [],
  [orderStatus.partiallyCompleted]: [],
  [orderStatus.failed]: [],
  [orderStatus.cancelled]: [],
};

const settlementTransitions: Record<SettlementStatus, readonly SettlementStatus[]> = {
  [settlementStatus.reserved]: [
    settlementStatus.captured,
    settlementStatus.released,
    settlementStatus.partiallyCaptured,
  ],
  [settlementStatus.captured]: [settlementStatus.refunded],
  [settlementStatus.partiallyCaptured]: [settlementStatus.refunded],
  [settlementStatus.released]: [],
  [settlementStatus.refunded]: [],
};

export function transitionOrder(from: OrderStatus, to: OrderStatus): OrderStatus {
  const allowed = orderTransitions[from];
  if (!allowed.includes(to)) {
    throw new DomainError("invalid_order_transition");
  }
  return to;
}

export function transitionSettlement(from: SettlementStatus, to: SettlementStatus): SettlementStatus {
  const allowed = settlementTransitions[from];
  if (!allowed.includes(to)) {
    throw new DomainError("invalid_settlement_transition");
  }
  return to;
}

const openOrderStatuses: readonly string[] = [
  orderStatus.pending,
  orderStatus.queued,
  orderStatus.processing,
  orderStatus.paused,
];

/** True while staff can still settle or cancel the order: the money is reserved and no result is recorded. */
export function orderIsOpen(status: string, settlement: string): boolean {
  return openOrderStatuses.includes(status) && settlement === settlementStatus.reserved;
}

/** A customer may withdraw an order only before staff start working on it. */
export function customerMayCancel(status: string, settlement: string): boolean {
  return (status === orderStatus.pending || status === orderStatus.queued) && settlement === settlementStatus.reserved;
}

/** Refund is possible once per order and only after part of the reserve was captured. */
export function orderMayRefund(settlement: string, captured: bigint): boolean {
  return (
    (settlement === settlementStatus.captured || settlement === settlementStatus.partiallyCaptured) && captured > 0n
  );
}

export function cancelOrderStatus(from: OrderStatus): OrderStatus {
  return transitionOrder(from, orderStatus.cancelled);
}

export function calculateOrderTotal(validQuantity: number, unitPrice: bigint): bigint {
  if (!Number.isInteger(validQuantity) || validQuantity < 0) {
    throw new DomainError("invalid_quantity");
  }
  if (unitPrice < 0n) {
    throw new DomainError("invalid_unit_price");
  }
  return BigInt(validQuantity) * unitPrice;
}

export function quantityIsAllowed(quantity: number, minimum: number, maximum: number): boolean {
  return Number.isInteger(quantity) && quantity >= minimum && quantity <= maximum;
}

export interface SettlementSplit {
  readonly capture: bigint;
  readonly release: bigint;
  readonly nextStatus: SettlementStatus;
}

export function splitReservedAmount(input: {
  readonly reserved: bigint;
  readonly succeeded: number;
  readonly unitPrice: bigint;
}): SettlementSplit {
  if (input.reserved < 0n) {
    throw new DomainError("invalid_reserved_amount");
  }
  const capture = calculateOrderTotal(input.succeeded, input.unitPrice);
  if (capture > input.reserved) {
    throw new DomainError("capture_exceeds_reserve");
  }
  const release = input.reserved - capture;
  if (capture === 0n) {
    return { capture, release, nextStatus: settlementStatus.released };
  }
  if (release === 0n) {
    return { capture, release, nextStatus: settlementStatus.captured };
  }
  return { capture, release, nextStatus: settlementStatus.partiallyCaptured };
}
