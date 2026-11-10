import { supabase, supabaseConfigured } from "../lib/supabase"
import type { UserRole } from "../types/domain"

export interface AccountAdminRow {
  id: string
  email: string
  role: UserRole
  active: boolean
  employeeId?: string
  storeIds: string[]
}

export async function createUser(
  email: string,
  password: string,
  role: UserRole,
  storeIds: string[] = [],
): Promise<void> {
  if (!email.trim()) throw new Error("請輸入 Email")
  if (password.length < 8) throw new Error("初始密碼至少需要 8 個字元")
  if (role === "super_admin") throw new Error("超級管理員是唯一帳號，不能指派給其他人")
  if (!supabaseConfigured || !supabase) {
    if (import.meta.env.DEV) return
    throw new Error("尚未設定 Supabase")
  }
  const { error } = await supabase.functions.invoke("admin-invite-user", {
    body: { email: email.trim(), password, role, storeIds },
  })
  if (error) throw error
}

export async function getAccounts(): Promise<AccountAdminRow[]> {
  if (!supabaseConfigured || !supabase) return []
  const { data, error } = await supabase.rpc("admin_list_accounts")
  if (error) throw error
  return (Array.isArray(data) ? data : []).map((row) => {
    const r = row as Record<string, unknown>
    return {
      id: String(r.id),
      email: String(r.email ?? ""),
      role: String(r.role || "employee") as UserRole,
      active: Boolean(r.active),
      employeeId: r.employee_id ? String(r.employee_id) : undefined,
      storeIds: Array.isArray(r.store_ids) ? r.store_ids.map(String) : [],
    }
  })
}

export async function saveAccount(account: AccountAdminRow): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error("正式帳號管理需要連線 Supabase")
  if (account.role === "super_admin") throw new Error("唯一超級管理員帳號不能從一般帳號設定修改")
  const { error } = await supabase.rpc("admin_save_account", {
    p_user_id: account.id,
    p_role_code: account.role,
    p_active: account.active,
    p_employee_id: account.employeeId ?? null,
    p_store_ids: account.storeIds,
  })
  if (error) throw error
}

export async function deleteAccount(accountId: string): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    if (import.meta.env.DEV) return
    throw new Error("正式帳號刪除需要連線 Supabase")
  }
  const { error } = await supabase.rpc("admin_delete_account", { p_user_id: accountId })
  if (error) throw error
}
