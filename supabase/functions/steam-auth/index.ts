// Supabase Edge Function steam-auth: Steam OpenID 2.0 -> Supabase session. Verify JWT must be OFF.
// Copy of the function deployed in project keatnvvybupiauqysouj (shared with the classic game).
// The only change against the classic version: ALLOWED also accepts the remaster's address.
// Deploy: Supabase dashboard → Edge Functions → steam-auth → Code → paste → Deploy updates.
// It ends with a magic link whose redirect must also be in Auth → URL Configuration → Redirect URLs.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED = [/^https:\/\/shathardcore\.github\.io\/(komnata|jezusroomson)\/?$/, /^http:\/\/localhost(:\d+)?\//];
const BASE = Deno.env.get("SUPABASE_URL")!;
const SELF = BASE + "/functions/v1/steam-auth";
const OP = "https://steamcommunity.com/openid/login";
const NS = "http://specs.openid.net/auth/2.0";

function bad(msg: string, r?: string) {
  if (r) return Response.redirect(r + "#error_description=" + encodeURIComponent(msg), 302);
  return new Response(msg, { status: 400 });
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const r = u.searchParams.get("r") || "";
  if (!ALLOWED.some((re) => re.test(r))) return bad("bad redirect");
  const ret = SELF + "?r=" + encodeURIComponent(r);
  const mode = u.searchParams.get("openid.mode");

  if (!mode) {
    const p = new URLSearchParams({
      "openid.ns": NS,
      "openid.mode": "checkid_setup",
      "openid.return_to": ret,
      "openid.realm": BASE,
      "openid.identity": NS + "/identifier_select",
      "openid.claimed_id": NS + "/identifier_select",
    });
    return Response.redirect(OP + "?" + p.toString(), 302);
  }
  if (mode !== "id_res") return bad("Вход через Steam отменён", r);
  if (u.searchParams.get("openid.return_to") !== ret) return bad("Ошибка входа через Steam", r);

  const check = new URLSearchParams();
  for (const [k, v] of u.searchParams) if (k.startsWith("openid.")) check.set(k, v);
  check.set("openid.mode", "check_authentication");
  const vr = await fetch(OP, { method: "POST", body: check, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  const vt = await vr.text();
  if (!/is_valid\s*:\s*true/.test(vt)) return bad("Steam не подтвердил вход", r);
  const m = (u.searchParams.get("openid.claimed_id") || "").match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (!m) return bad("Ошибка входа через Steam", r);
  const sid = m[1];
  let name = "Steam " + sid.slice(-4), avatar = "";
  try {
    const x = await (await fetch("https://steamcommunity.com/profiles/" + sid + "/?xml=1")).text();
    const n = x.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/);
    if (n && n[1].trim()) name = n[1].trim().slice(0, 32);
    const a = x.match(/<avatarMedium><!\[CDATA\[([\s\S]*?)\]\]><\/avatarMedium>/);
    if (a) avatar = a[1];
  } catch (_) { /* private profile */ }
  const admin = createClient(BASE, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const email = "steam_" + sid + "@steam.komnata.invalid";
  const meta = { steam_id: sid, name, avatar_url: avatar };
  const cu = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: meta });
  if (cu.error) {
    // уже есть: сначала обновляем имя/аватар, и только потом делаем ссылку (иначе обновление делает её недействительной)
    const g0 = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (g0.data?.user) await admin.auth.admin.updateUserById(g0.data.user.id, { user_metadata: meta });
  }
  const gl = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: r } });
  if (gl.error || !gl.data?.properties?.action_link) return bad("Не получилось войти (" + (gl.error?.message || "link") + ")", r);
  return Response.redirect(gl.data.properties.action_link, 302);
});
