import type { Session, User } from "@supabase/supabase-js"
import { supabase, supabaseConfigured } from "../lib/supabase"
import type { UserRole } from "../types/domain"
import { readJSON, writeJSON } from "./storage"

const DEV_KEY = "sixstar_dev_session_v1"

export interface AppUser {
  id: string
  email: string
  role: UserRole
  emailVerified: boolean
}

function devUser(): AppUser | null {
  return readJSON<AppUser | null>(DEV_KEY, null)
}

async function roleForUser(user: User): Promise<UserRole> {
  if (!supabase) return "super_admin"

  const { data: contextData, error: contextError } = await supabase.rpc("get_my_app_context")
  if (!contextError && contextData && typeof contextData === "object") {
    const value = String((contextData as Record<string, unknown>).role ?? "")
    if (value === "super_admin" || value === "admin" || value === "manager" || value === "employee")
      return value
  }

  const { data } = await supabase
    .from("profiles")
    .select("role_id,roles!inner(code)")
    .eq("id", user.id)
    .maybeSingle()
  const roleJoin = data?.roles as unknown as { code?: string } | { code?: string }[] | undefined
  const value = Array.isArray(roleJoin) ? roleJoin[0]?.code : roleJoin?.code
  if (value === "super_admin" || value === "admin" || value === "manager" || value === "employee")
    return value
  return "employee"
}

async function toAppUser(user: User): Promise<AppUser> {
  return {
    id: user.id,
    email: user.email ?? "",
    role: await roleForUser(user),
    emailVerified: Boolean(user.email_confirmed_at),
  }
}

export async function getCurrentUser(): Promise<AppUser | null> {
  if (!supabaseConfigured || !supabase) return import.meta.env.DEV ? devUser() : null
  const { data } = await supabase.auth.getUser()
  return data.user ? toAppUser(data.user) : null
}

export async function signIn(email: string, password: string): Promise<AppUser> {
  if (!supabaseConfigured || !supabase) {
    if (!import.meta.env.DEV) throw new Error("尚未設定 Supabase Auth")
    if (!email.trim() || password.length < 6) throw new Error("請輸入 Email 與至少 6 碼密碼")
    const user: AppUser = {
      id: "dev-super-admin",
      email: email.trim(),
      role: "super_admin",
      emailVerified: true,
    }
    writeJSON(DEV_KEY, user)
    return user
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  if (!data.user) throw new Error("登入失敗")
  const user = await toAppUser(data.user)
  if (!user.emailVerified) throw new Error("Email 尚未驗證，請先完成信箱驗證")
  return user
}

export async function signOut(): Promise<void> {
  if (supabaseConfigured && supabase) await supabase.auth.signOut()
  writeJSON(DEV_KEY, null)
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    if (import.meta.env.DEV) return
    throw new Error("尚未設定 Supabase Auth")
  }
  const redirectTo =
    (import.meta.env.VITE_AUTH_REDIRECT_URL as string | undefined) || `${window.location.origin}/`
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
  if (error) throw error
}

export async function resendVerification(email: string): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    if (import.meta.env.DEV) return
    throw new Error("尚未設定 Supabase Auth")
  }
  const { error } = await supabase.auth.resend({ type: "signup", email })
  if (error) throw error
}

export async function updatePassword(password: string): Promise<void> {
  if (!supabaseConfigured || !supabase) throw new Error("尚未設定 Supabase Auth")
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

export function subscribeAuth(
  callback: (user: AppUser | null, event?: string) => void,
): () => void {
  if (!supabaseConfigured || !supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange(async (event, session: Session | null) => {
    callback(session?.user ? await toAppUser(session.user) : null, event)
  })
  return () => data.subscription.unsubscribe()
}
