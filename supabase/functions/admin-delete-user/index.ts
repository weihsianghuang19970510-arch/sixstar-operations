import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

Deno.serve(async (req) => {
  try {
    const authHeader = req.headers.get("Authorization") ?? ""
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: caller } = await callerClient.auth.getUser()
    if (!caller.user)
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 })

    const adminClient = createClient(supabaseUrl, serviceRole)
    const { data: profile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", caller.user.id)
      .single()
    if (profile?.role !== "super_admin")
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 })

    const { userId } = await req.json()
    if (!userId || userId === caller.user.id)
      return new Response(JSON.stringify({ error: "不可刪除目前登入中的超級管理員帳號" }), {
        status: 400,
      })

    const { error } = await adminClient.auth.admin.deleteUser(userId)
    if (error) throw error
    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" },
    })
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    )
  }
})
