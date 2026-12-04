/**
 * Cloudflare Pages Function: POST /api/telegram-login
 *
 * Login e registo com o Telegram (grátis: o Supabase não envia nenhum email).
 *
 * O browser envia o que o botão "Log in with Telegram" devolveu:
 *   { tg: { id, first_name, last_name?, username?, photo_url?, auth_date, hash } }
 * e, só no registo de uma conta nova:
 *   { registo: { age_terms: true, email?: "...", marketing_consent?: bool,
 *                source_page?, utm_source?, utm_medium?, utm_campaign?, referrer? } }
 *
 * Respostas:
 *   { novo: true, telegram_username }   -> ainda não há conta: o site mostra o formulário de registo
 *   { token_hash }                      -> o site troca isto por uma sessão (supabase.auth.verifyOtp)
 *
 * Variáveis de ambiente (Cloudflare > Pages > Settings > Variables and Secrets):
 *   SUPABASE_URL                 ex: https://abcd.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY    SECRETA: só aqui, nunca no site
 *   TELEGRAM_BOT_TOKEN           SECRETO: token do bot do botão de login
 */

const MAX_AGE_SECONDS = 24 * 60 * 60;          // dados do Telegram com mais de 24h são recusados
const AUTH_EMAIL_DOMAIN = "tg.tascadosgreens.invalid"; // email interno, nunca recebe nada (.invalid não existe)
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/;

export async function onRequestPost({ request, env }) {
  const missing = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "TELEGRAM_BOT_TOKEN"].filter((k) => !env[k]);
  if (missing.length) return json({ error: "servidor_nao_configurado", missing }, 500);

  let body;
  try { body = await request.json(); } catch { return json({ error: "pedido_invalido" }, 400); }
  const tg = body && body.tg;

  const check = await verifyTelegram(tg, env.TELEGRAM_BOT_TOKEN);
  if (!check.ok) return json({ error: check.error }, 400);

  const sb = admin(env);
  const telegramId = Number(tg.id);
  const username = tg.username ? String(tg.username) : null;
  const authEmail = "tg" + telegramId + "@" + AUTH_EMAIL_DOMAIN;

  // 1. Já existe conta com este Telegram?
  let userId = null;
  const found = await sb("GET", "/rest/v1/profiles?select=id&telegram_id=eq." + telegramId);
  if (!found.ok) return json({ error: "erro_supabase", step: "procurar", status: found.status }, 502);
  if (found.data.length) userId = found.data[0].id;

  if (userId) {
    // Mantém o @ atualizado (a pessoa pode ter mudado de username no Telegram).
    await sb("PATCH", "/rest/v1/profiles?id=eq." + userId, {
      telegram_username: username, telegram_verified_at: new Date().toISOString(),
    });
  } else {
    // 2. Conta nova: precisa do formulário de registo (18+ obrigatório).
    const reg = body.registo;
    if (!reg || reg.age_terms !== true) return json({ novo: true, telegram_username: username });

    const email = reg.email ? String(reg.email).trim().toLowerCase() : "";
    if (email && !EMAIL_RE.test(email)) return json({ error: "email_invalido" }, 400);

    const created = await sb("POST", "/auth/v1/admin/users", {
      email: authEmail,
      email_confirm: true,   // não envia email de confirmação
      // app_metadata só pode ser escrito pelo servidor: é daqui que a base de dados lê o Telegram verificado.
      app_metadata: { provider: "telegram", telegram_id: telegramId, telegram_username: username },
      user_metadata: {
        contact_email: email || null,
        marketing_consent: reg.marketing_consent === true,
        age_terms: true,
        first_name: tg.first_name ? String(tg.first_name).slice(0, 64) : null,
        source_page: str(reg.source_page, 200),
        utm_source: str(reg.utm_source, 100),
        utm_medium: str(reg.utm_medium, 100),
        utm_campaign: str(reg.utm_campaign, 100),
        referrer: str(reg.referrer, 300),
      },
    });
    if (!created.ok && created.status !== 422) {
      return json({ error: "erro_supabase", step: "criar", status: created.status }, 502);
    }
    // 422 = já existia (dois cliques seguidos): continua e faz login.
  }

  // 3. Gera um link de login "mágico" sem enviar email e devolve só o código ao browser.
  const link = await sb("POST", "/auth/v1/admin/generate_link", { type: "magiclink", email: authEmail });
  if (!link.ok) return json({ error: "erro_supabase", step: "sessao", status: link.status }, 502);
  const tokenHash = link.data.hashed_token || (link.data.properties && link.data.properties.hashed_token);
  if (!tokenHash) return json({ error: "erro_supabase", step: "sessao_sem_token" }, 502);

  return json({ token_hash: tokenHash, telegram_username: username });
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

function admin(env) {
  const base = env.SUPABASE_URL.replace(/\/+$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return async (method, path, payload) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { ok: res.ok, status: res.status, data };
  };
}

function str(v, max) {
  return v === undefined || v === null || v === "" ? null : String(v).slice(0, max);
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
