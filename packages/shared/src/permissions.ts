export const permissionCode = {
  platformCrossTenant: "platform.cross_tenant",
  usersRead: "users.read",
  usersBlock: "users.block",
  rolesManage: "roles.manage",
  sessionsRead: "sessions.read",
  sessionsCreate: "sessions.create",
  sessionsDelete: "sessions.delete",
  proxiesManage: "proxies.manage",
  ordersRead: "orders.read",
  ordersManage: "orders.manage",
  ordersSettle: "orders.settle",
  walletRead: "wallet.read",
  walletAdjust: "wallet.adjust",
  paymentsReview: "payments.review",
  servicesManage: "services.manage",
  ticketsRead: "tickets.read",
  ticketsReply: "tickets.reply",
  reportsRead: "reports.read",
  settingsManage: "settings.manage",
  auditRead: "audit.read",
  apiKeysManage: "api_keys.manage",
} as const;

export type PermissionCode = (typeof permissionCode)[keyof typeof permissionCode];

export const permissionCatalog: readonly PermissionCode[] = Object.values(permissionCode);
