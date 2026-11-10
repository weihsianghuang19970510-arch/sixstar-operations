/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, type ReactNode } from "react"
import type { AppUser } from "../data/auth"
import type { PermissionModule, PermissionSet, SystemSettings } from "../types/domain"

const all: PermissionSet = { view: true, create: true, update: true, delete: true, export: true }
const none: PermissionSet = {
  view: false,
  create: false,
  update: false,
  delete: false,
  export: false,
}

const PermissionContext = createContext<{ user: AppUser | null; settings: SystemSettings | null }>({
  user: null,
  settings: null,
})

export function PermissionProvider({
  user,
  settings,
  children,
}: {
  user: AppUser
  settings: SystemSettings
  children: ReactNode
}) {
  return (
    <PermissionContext.Provider value={{ user, settings }}>{children}</PermissionContext.Provider>
  )
}

export function useModulePermissions(module: PermissionModule): PermissionSet {
  const { user, settings } = useContext(PermissionContext)
  if (!user || !settings) return none
  if (user.role === "super_admin") return all
  return settings.rolePermissions[user.role]?.[module] ?? none
}
