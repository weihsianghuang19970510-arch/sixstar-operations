import { useState } from "react"
import { ArrowLeft, KeyRound, LockKeyhole, Mail } from "lucide-react"
import {
  resendVerification,
  sendPasswordReset,
  signIn,
  updatePassword,
  type AppUser,
} from "../data/auth"
import { supabaseConfigured } from "../lib/supabase"
import { PrimaryButton, SecondaryButton, inputClass } from "../components/ui"
import { DEFAULT_SETTINGS, type SystemSettings } from "../types/domain"

export default function AuthPage({
  onSignedIn,
  recoveryMode = false,
  settings = DEFAULT_SETTINGS,
  brandLogo,
}: {
  onSignedIn: (user: AppUser) => void
  recoveryMode?: boolean
  settings?: SystemSettings
  brandLogo: string
}) {
  const [mode, setMode] = useState<"login" | "forgot" | "reset">(recoveryMode ? "reset" : "login")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)

  const submitLogin = async () => {
    try {
      setLoading(true)
      setMessage("")
      const user = await signIn(email, password)
      onSignedIn(user)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "登入失敗")
    } finally {
      setLoading(false)
    }
  }
  const submitForgot = async () => {
    try {
      setLoading(true)
      await sendPasswordReset(email)
      setMessage("已寄出密碼重設信，請前往信箱確認。")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "寄送失敗")
    } finally {
      setLoading(false)
    }
  }
  const submitReset = async () => {
    if (password.length < 8) {
      setMessage("新密碼至少需要 8 碼")
      return
    }
    if (password !== confirmPassword) {
      setMessage("兩次密碼不一致")
      return
    }
    try {
      setLoading(true)
      await updatePassword(password)
      setMessage("密碼已更新，請重新登入。")
      setMode("login")
      setPassword("")
      setConfirmPassword("")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "更新失敗")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen overflow-hidden bg-black px-5 py-10 text-zinc-100">
      <div className="pointer-events-none fixed inset-0 opacity-40">
        <div className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/[0.015] blur-3xl" />
      </div>
      <div className="mx-auto flex min-h-[80vh] max-w-md items-center">
        <div className="auth-intro relative w-full overflow-hidden rounded-lg border border-zinc-800 bg-[#050505] p-7 shadow-[0_30px_90px_rgba(0,0,0,.45)]">
          <div className="logo-sweep relative mb-8 flex items-center gap-3 overflow-hidden">
            <div className="brand-mark brand-mark-login">
              <img src={brandLogo} alt="六星便當雞圖騰" />
            </div>
            <div>
              <div className="text-lg font-semibold text-white">{settings.companyName}</div>
              <div className="text-[10px] font-semibold tracking-[0.22em] text-zinc-600">
                {settings.loginUi.operationsLabel}
              </div>
            </div>
          </div>

          {mode === "login" && (
            <>
              <h1 className="text-2xl font-semibold text-white">{settings.loginUi.title}</h1>
              <p className="mt-2 text-sm text-zinc-500">{settings.loginUi.subtitle}</p>
              <div className="mt-7 space-y-4">
                <label className="auth-field block">
                  <span className="mb-2 flex items-center gap-2 text-xs text-zinc-400">
                    <Mail size={14} />
                    Email
                  </span>
                  <input
                    className={inputClass}
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                  />
                </label>
                <label className="auth-field block">
                  <span className="mb-2 flex items-center gap-2 text-xs text-zinc-400">
                    <LockKeyhole size={14} />
                    密碼
                  </span>
                  <input
                    className={inputClass}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </label>
              </div>
              <button
                onClick={() => {
                  setMode("forgot")
                  setMessage("")
                }}
                className="mt-4 text-xs text-white hover:text-zinc-200"
              >
                忘記密碼？
              </button>
              <PrimaryButton
                disabled={loading}
                onClick={submitLogin}
                className="mt-6 w-full overflow-hidden"
              >
                {loading ? (
                  <>
                    <span className="loading-sheen absolute inset-0" />
                    登入中...
                  </>
                ) : (
                  "登入"
                )}
              </PrimaryButton>
              {supabaseConfigured && (
                <button
                  onClick={async () => {
                    try {
                      await resendVerification(email)
                      setMessage("已重新寄送驗證信")
                    } catch (error) {
                      setMessage(error instanceof Error ? error.message : "寄送失敗")
                    }
                  }}
                  className="mt-3 w-full text-center text-xs text-zinc-500 hover:text-zinc-300"
                >
                  重新寄送 Email 驗證信
                </button>
              )}
              {!supabaseConfigured && import.meta.env.DEV && (
                <div className="mt-5 rounded-md border border-white/15 bg-white/[0.05] p-3 text-xs leading-5 text-zinc-300">
                  目前為本機預覽模式。可用任意 Email 與至少 6 碼密碼登入。
                </div>
              )}
            </>
          )}

          {mode === "forgot" && (
            <>
              <button
                onClick={() => {
                  setMode("login")
                  setMessage("")
                }}
                className="mb-5 inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-white"
              >
                <ArrowLeft size={16} />
                返回登入
              </button>
              <h1 className="text-2xl font-semibold text-white">找回密碼</h1>
              <p className="mt-2 text-sm text-zinc-500">輸入帳號 Email，我們會寄送重設連結。</p>
              <label className="mt-7 block">
                <span className="mb-2 block text-xs text-zinc-400">Email</span>
                <input
                  className={inputClass}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <PrimaryButton
                disabled={loading || !email}
                onClick={submitForgot}
                className="mt-6 w-full"
              >
                <Mail size={16} />
                寄送重設密碼連結
              </PrimaryButton>
            </>
          )}

          {mode === "reset" && (
            <>
              <h1 className="text-2xl font-semibold text-white">設定新密碼</h1>
              <p className="mt-2 text-sm text-zinc-500">請設定至少 8 碼的新密碼。</p>
              <div className="mt-7 space-y-4">
                <label className="block">
                  <span className="mb-2 block text-xs text-zinc-400">新密碼</span>
                  <input
                    className={inputClass}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs text-zinc-400">確認新密碼</span>
                  <input
                    className={inputClass}
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </label>
              </div>
              <PrimaryButton disabled={loading} onClick={submitReset} className="mt-6 w-full">
                <KeyRound size={16} />
                更新密碼
              </PrimaryButton>
              <SecondaryButton onClick={() => setMode("login")} className="mt-3 w-full">
                返回登入
              </SecondaryButton>
            </>
          )}

          {message && (
            <div className="status-pulse mt-5 rounded-md border border-zinc-700 bg-zinc-900/60 p-3 text-xs leading-5 text-zinc-300">
              {message}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
