import type { AppUser } from "./auth"
import type { PermissionAction, PermissionModule, SystemSettings } from "../types/domain"

export function can(
  user: AppUser,
  settings: SystemSettings,
  module: PermissionModule,
  action: PermissionAction = "view",
) {
  if (user.role === "super_admin") return true
  return Boolean(settings.rolePermissions[user.role]?.[module]?.[action])
}

export function permissionSummary(
  settings: SystemSettings,
  role: "employee" | "manager" | "admin",
) {
  return settings.rolePermissions[role]
}
