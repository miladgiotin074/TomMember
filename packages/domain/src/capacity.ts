import { orderStatus, platformLimit, type OrderStatus } from "@tommember/shared";
import { DomainError } from "./errors.js";
import { transitionOrder } from "./order.js";

const activeOrderStatuses: readonly OrderStatus[] = [
  orderStatus.pending,
  orderStatus.queued,
  orderStatus.processing,
  orderStatus.paused,
];

export function activeOrderStatusList(): readonly OrderStatus[] {
  return activeOrderStatuses;
}

export function assertOrderCapacity(active: number, max = platformLimit.maxConcurrentOrders): void {
  if (!Number.isInteger(active) || active < 0 || !Number.isInteger(max) || max < 1) {
    throw new DomainError("order_capacity");
  }
  if (active >= max) {
    throw new DomainError("order_capacity");
  }
}

export function settleOrderStatus(from: OrderStatus, succeeded: number, valid: number): OrderStatus {
  if (!Number.isInteger(succeeded) || succeeded < 0 || succeeded > valid) {
    throw new DomainError("invalid_quantity");
  }
  const processing =
    from === orderStatus.queued || from === orderStatus.paused
      ? transitionOrder(from, orderStatus.processing)
      : from;
  if (processing !== orderStatus.processing) {
    throw new DomainError("invalid_order_transition");
  }
  if (succeeded === 0) {
    return transitionOrder(processing, orderStatus.failed);
  }
  if (succeeded === valid) {
    return transitionOrder(processing, orderStatus.completed);
  }
  return transitionOrder(processing, orderStatus.partiallyCompleted);
}
