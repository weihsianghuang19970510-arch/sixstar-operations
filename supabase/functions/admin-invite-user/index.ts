import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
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
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: corsHeaders,
      })

    const { data: isOwner } = await callerClient.rpc("is_super_admin")
    const { data: mayCreate, error: permissionError } = await callerClient.rpc("has_permission", {
      p_module_key: "permissions_admin",
      p_action_key: "create",
    })
    if (permissionError || (!isOwner && !mayCreate))
      return new Response(JSON.stringify({ error: "沒有建立帳號的權限" }), {
        status: 403,
        headers: corsHeaders,
      })
    const adminClient = createClient(supabaseUrl, serviceRole)

    const { email, password, role, storeIds = [] } = await req.json()
    if (
      !email ||
      typeof password !== "string" ||
      password.length < 8 ||
      !["admin", "manager", "employee"].includes(role)
    ) {
      return new Response(JSON.stringify({ error: "Invalid payload" }), {
        status: 400,
        headers: corsHeaders,
      })
    }
    if (
      !Array.isArray(storeIds) ||
      storeIds.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) ||
      (!isOwner && storeIds.length === 0)
    ) {
      return new Response(JSON.stringify({ error: "請至少指定一間授權門市" }), {
        status: 400,
        headers: corsHeaders,
      })
    }
    for (const storeId of storeIds) {
      const { data: canAssign, error: scopeError } = await callerClient.rpc("can_access_store", {
        p_store_id: storeId,
        p_module_key: "permissions_admin",
        p_action_key: "create",
      })
      if (scopeError || !canAssign)
        return new Response(JSON.stringify({ error: "不能指定權限範圍外的門市" }), {
          status: 403,
          headers: corsHeaders,
        })
    }

    const { data, error } = await adminClient.auth.admin.createUser({
      email: email.trim(),
      password,
      email_confirm: true,
      app_metadata: { role },
    })
    if (error) throw error
    if (data.user) {
      const { data: roleRow, error: roleError } = await adminClient
        .from("roles")
        .select("id")
        .eq("code", role)
        .is("deleted_at", null)
        .single()
      if (roleError || !roleRow) {
        await adminClient.auth.admin.deleteUser(data.user.id)
        throw roleError ?? new Error("找不到指定身分")
      }
      const { error: profileError } = await adminClient.from("profiles").upsert({
        id: data.user.id,
        full_name: email.split("@")[0],
        role_id: roleRow.id,
        is_active: true,
        deleted_at: null,
      })
      if (profileError) {
        await adminClient.auth.admin.deleteUser(data.user.id)
        throw profileError
      }
      if (storeIds.length) {
        const { error: storeError } = await adminClient.from("profile_store_access").insert(
          storeIds.map((storeId: string, index: number) => ({
            profile_id: data.user!.id,
            store_id: storeId,
            is_primary: index === 0,
          })),
        )
        if (storeError) {
          await adminClient.auth.admin.deleteUser(data.user.id)
          throw storeError
        }
      }
    }
    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders })
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: corsHeaders },
    )
  }
})
