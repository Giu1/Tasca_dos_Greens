/**
 * Cloudflare Pages Function: POST /api/telegram-link
 *
 * Liga a conta do Telegram (verificada) à conta do site.
 * O browser envia:
 *   - Authorization: Bearer <access_token do Supabase>   (quem está logado)
 *   - body JSON: os dados que o botão "Log in with Telegram" devolveu
 *     { id, first_name, last_name?, username?, photo_url?, auth_date, hash }
 *
 * Aqui no servidor:
 *   1. confirma a assinatura do Telegram com o token do bot (prova que o @ é real);
 *   2. confirma a sessão do Supabase (descobre o id do utilizador);
 *   3. grava telegram_id + @username + data no perfil, com a chave service_role.
 *
 * Variáveis de ambiente (Cloudflare > Pages > Settings > Variables and Secrets):
 *   SUPABASE_URL                 ex: https://abcd.supabase.co
 *   SUPABASE_ANON_KEY            a chave pública (anon / publishable)
 *   SUPABASE_SERVICE_ROLE_KEY    SECRETA: só aqui, nunca no site
 *   TELEGRAM_BOT_TOKEN           SECRETO: token do bot do botão de login
 */

const MAX_AGE_SECONDS = 24 * 60 * 60; // dados do Telegram com mais de 24h são recusados

export async function onRequestPost({ request, env }) {
  const missing = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "TELEGRAM_BOT_TOKEN"]
    .filter((k) => !env[k]);
  if (missing.length) return json({ error: "servidor_nao_configurado", missing }, 500);

  const auth = request.headers.get("Authorization") || "";
  const accessToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!accessToken) return json({ error: "sem_sessao" }, 401);

  let tg;
  try { tg = await request.json(); } catch { return json({ error: "pedido_invalido" }, 400); }

  const check = await verifyTelegram(tg, env.TELEGRAM_BOT_TOKEN);
  if (!check.ok) return json({ error: check.error }, 400);

  const base = env.SUPABASE_URL.replace(/\/+$/, "");

  // Quem é o utilizador? (o Supabase valida o token por nós)
  const userRes = await fetch(base + "/auth/v1/user", {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + accessToken },
  });
  if (!userRes.ok) return json({ error: "sessao_invalida" }, 401);
  const user = await userRes.json();
  if (!user || !user.id) return json({ error: "sessao_invalida" }, 401);

  const username = tg.username ? String(tg.username) : null;
  const patch = {
    telegram_id: Number(tg.id),
    telegram_username: username,
    telegram_verified_at: new Date().toISOString(),
  };

  const upd = await fetch(base + "/rest/v1/profiles?id=eq." + encodeURIComponent(user.id), {
    method: "PATCH",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(patch),
  });

  if (upd.status === 409) return json({ error: "telegram_ja_ligado" }, 409); // este Telegram já está noutra conta
  if (!upd.ok) return json({ error: "erro_ao_gravar", status: upd.status }, 502);
  const rows = await upd.json();
  if (!rows.length) return json({ error: "perfil_nao_encontrado" }, 404);

  return json({ ok: true, telegram_username: username, telegram_id: patch.telegram_id });
}

export function onRequest() {
  return json({ error: "metodo_nao_permitido" }, 405);
}

/**
 * Verificação oficial do Telegram Login Widget:
 *   secret = SHA256(bot_token)
 *   data_check_string = "chave=valor" de todos os campos menos "hash", por ordem alfabética, separados por \n
 *   hash esperado = HEX(HMAC_SHA256(secret, data_check_string))
 * https://core.telegram.org/widgets/login#checking-authorization
 */
export async function verifyTelegram(data, botToken, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!data || typeof data !== "object" || !data.hash || !data.id || !data.auth_date) {
    return { ok: false, error: "dados_telegram_em_falta" };
  }
  const allowed = ["id", "first_name", "last_name", "username", "photo_url", "auth_date"];
  const dataCheckString = Object.keys(data)
    .filter((k) => allowed.includes(k) && data[k] !== undefined && data[k] !== null)
    .sort()
    .map((k) => k + "=" + data[k])
    .join("\n");

  const enc = new TextEncoder();
  const secret = await crypto.subtle.digest("SHA-256", enc.encode(botToken));
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(dataCheckString));
  const expected = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");

  if (!timingSafeEqual(expected, String(data.hash).toLowerCase())) {
    return { ok: false, error: "assinatura_telegram_invalida" };
  }
  if (nowSeconds - Number(data.auth_date) > MAX_AGE_SECONDS) {
    return { ok: false, error: "login_telegram_expirado" };
  }
  return { ok: true };
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
