export const tenantStatus = {
  active: "active",
  suspended: "suspended",
} as const;

export type TenantStatus = (typeof tenantStatus)[keyof typeof tenantStatus];

export const userStatus = {
  active: "active",
  blocked: "blocked",
} as const;

export type UserStatus = (typeof userStatus)[keyof typeof userStatus];

export const customerStatus = {
  active: "active",
  blocked: "blocked",
} as const;

export type CustomerStatus = (typeof customerStatus)[keyof typeof customerStatus];

export const recordStatus = {
  active: "active",
  inactive: "inactive",
} as const;

export type RecordStatus = (typeof recordStatus)[keyof typeof recordStatus];

export const orderStatus = {
  pending: "pending",
  queued: "queued",
  processing: "processing",
  paused: "paused",
  completed: "completed",
  partiallyCompleted: "partially_completed",
  failed: "failed",
  cancelled: "cancelled",
} as const;

export type OrderStatus = (typeof orderStatus)[keyof typeof orderStatus];

export const settlementStatus = {
  reserved: "reserved",
  captured: "captured",
  released: "released",
  partiallyCaptured: "partially_captured",
  refunded: "refunded",
} as const;

export type SettlementStatus = (typeof settlementStatus)[keyof typeof settlementStatus];

export const telegramSessionStatus = {
  pendingValidation: "pending_validation",
  active: "active",
  inactive: "inactive",
  invalid: "invalid",
  limited: "limited",
  banned: "banned",
} as const;

export type TelegramSessionStatus =
  (typeof telegramSessionStatus)[keyof typeof telegramSessionStatus];

export const paymentRequestStatus = {
  pending: "pending",
  approved: "approved",
  rejected: "rejected",
  expired: "expired",
} as const;

export type PaymentRequestStatus =
  (typeof paymentRequestStatus)[keyof typeof paymentRequestStatus];

export const ticketStatus = {
  open: "open",
  pendingCustomer: "pending_customer",
  pendingStaff: "pending_staff",
  closed: "closed",
} as const;

export type TicketStatus = (typeof ticketStatus)[keyof typeof ticketStatus];

export const ticketPriority = {
  low: "low",
  normal: "normal",
  high: "high",
} as const;

export type TicketPriority = (typeof ticketPriority)[keyof typeof ticketPriority];

export const workerRunStatus = {
  online: "online",
  stale: "stale",
  offline: "offline",
} as const;

export type WorkerRunStatus = (typeof workerRunStatus)[keyof typeof workerRunStatus];

export const permissionEffect = {
  allow: "allow",
  deny: "deny",
} as const;

export type PermissionEffect = (typeof permissionEffect)[keyof typeof permissionEffect];

export const serviceInputType = {
  phoneList: "phone_list",
} as const;

export type ServiceInputType = (typeof serviceInputType)[keyof typeof serviceInputType];

export const orderItemStatus = {
  pending: "pending",
  suppressed: "suppressed",
  rejected: "rejected",
  queued: "queued",
  done: "done",
  failed: "failed",
  skipped: "skipped",
} as const;

export type OrderItemStatus = (typeof orderItemStatus)[keyof typeof orderItemStatus];

export const suppressionStatus = {
  active: "active",
  lifted: "lifted",
} as const;

export type SuppressionStatus = (typeof suppressionStatus)[keyof typeof suppressionStatus];

export const serviceName = {
  backend: "backend",
  bot: "bot",
  workers: "workers",
  miniApp: "mini-app",
} as const;

export type ServiceName = (typeof serviceName)[keyof typeof serviceName];

export const platformLimit = {
  maxPhoneLinesPerOrder: 2000,
  maxConcurrentOrders: 10,
  initDataMaxAgeSeconds: 900,
  accessTokenMinutes: 15,
  refreshTokenDays: 7,
  pageSizeDefault: 50,
  pageSizeMax: 100,
  receiptMaxBytes: 1_500_000,
  ticketMessageMax: 4000,
} as const;
