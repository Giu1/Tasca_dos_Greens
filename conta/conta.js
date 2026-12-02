/* Tasca dos Greens · contas de utilizador (Telegram + Supabase).
   Inclui-se numa página com:
     <link rel="stylesheet" href="../conta/conta.css">
     <script src="../conta/config.js"></script>
     <script src="../conta/conta.js" defer></script>
   Acrescenta o botão "Entrar" ao topo (header .nav) e a janela de login / registo / conta.

   Como funciona (100% grátis, o Supabase não envia emails):
   1. A pessoa carrega em "Log in with Telegram" (obrigatório).
   2. O servidor (functions/api/telegram-login.js) confirma a assinatura do Telegram.
   3. Se for nova, mostramos o formulário: email (opcional), 18+ (obrigatório), marketing (opcional).
   4. O servidor cria/encontra a conta e devolve um código de uso único, que aqui vira sessão. */
(function () {
  "use strict";
  var CFG = window.TASCA_CONTA || {};
  if (CFG.ativo === false) return;

  var SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.js";
  var TG_WIDGET = "https://telegram.org/js/telegram-widget.js?22";

  // Pasta raiz do site (onde está /conta/), para links e para a API do Cloudflare.
  var me = document.currentScript || document.querySelector('script[src*="conta/conta.js"]');
  var ROOT = new URL("../", me ? me.src : location.href).href;
  var API = ROOT + "api/telegram-login";

  var sbReady = /^https:\/\/.+/.test(CFG.supabaseUrl || "") && (CFG.supabaseAnonKey || "").length > 20 &&
    !/COLA_AQUI/.test(CFG.supabaseAnonKey);
  var botReady = /^[A-Za-z0-9_]{5,32}$/.test(CFG.telegramBot || "");

  var sb = null, session = null, profile = null, view = "entrar", pendingTg = null;
  var LOGO = (document.querySelector(".logo img") || {}).src || "";

  // ---------- origem do registo (para anúncios) ----------
  var SRC_KEY = "tasca_origem";
  try {
    var q = new URLSearchParams(location.search);
    if (q.get("utm_source") && !sessionStorage.getItem(SRC_KEY)) {
      sessionStorage.setItem(SRC_KEY, JSON.stringify({
        utm_source: q.get("utm_source"), utm_medium: q.get("utm_medium"), utm_campaign: q.get("utm_campaign")
      }));
    }
    if (sessionStorage.getItem(SRC_KEY + "_ref") === null) {
      sessionStorage.setItem(SRC_KEY + "_ref", document.referrer && document.referrer.indexOf(location.host) < 0 ? document.referrer : "");
    }
  } catch (e) {}
  function origem() {
    var o = {};
    try { o = JSON.parse(sessionStorage.getItem(SRC_KEY) || "{}"); o.referrer = sessionStorage.getItem(SRC_KEY + "_ref") || ""; } catch (e) {}
    o.source_page = location.pathname;
    return o;
  }

  // ---------- helpers ----------
  function $(s, r) { return (r || document).querySelector(s); }
  function el(html) { var t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; }
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("on"); }, 2600);
  }
  function validEmail(v) { return /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(v); }

  var ERR = [
    [/email_invalido|email_format/i, "Esse email não parece válido."],
    [/assinatura_telegram_invalida|dados_telegram_em_falta/, "Não deu para confirmar o Telegram. Tenta outra vez."],
    [/login_telegram_expirado|otp_expired|expired/i, "O login do Telegram expirou. Carrega outra vez no botão."],
    [/servidor_nao_configurado/, "O login ainda não está ativo no servidor (faltam as chaves no Cloudflare)."],
    [/rate limit|too many|429/i, "Demasiadas tentativas. Espera um minuto e tenta outra vez."],
    [/failed to fetch|network/i, "Sem ligação. Verifica a internet e tenta outra vez."]
  ];
  function msgFor(err) {
    var m = (err && (err.message || err.error || err)) + "";
    for (var i = 0; i < ERR.length; i++) if (ERR[i][0].test(m)) return ERR[i][1];
    return "Algo correu mal. Tenta outra vez daqui a pouco.";
  }

  // ---------- botão no topo ----------
  var ICON = '<svg class="ct-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
  var btn = el('<button type="button" class="btn ghost ct-btn" aria-haspopup="dialog">' + ICON + '<span class="ct-txt">Entrar</span></button>');
  var nav = $("header .nav");
  if (nav) nav.insertBefore(btn, nav.querySelector(".btn") || null);
  function paintBtn() {
    var on = !!session;
    btn.classList.toggle("on", on);
    btn.querySelector(".ct-txt").textContent = on ? "A minha conta" : "Entrar";
    btn.setAttribute("aria-label", on ? "A minha conta" : "Entrar ou criar conta");
  }
  paintBtn();
  btn.addEventListener("click", function () { open(session ? "conta" : "entrar"); });

  // Qualquer link com data-conta abre a janela (ex: <a href="#" data-conta>Criar conta</a>)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-conta]");
    if (!a) return;
    e.preventDefault();
    open(session ? "conta" : "entrar");
  });

  // ---------- janela ----------
  var PRIV = ROOT + "privacidade/";
  var box = el(
    '<div class="ct" id="conta" hidden>' +
      '<div class="ct-bg" data-ct-close></div>' +
      '<div class="ct-card" role="dialog" aria-modal="true" aria-labelledby="ctTitle">' +
        '<button class="ct-x" type="button" data-ct-close aria-label="Fechar">×</button>' +
        '<div class="ct-head">' + (LOGO ? '<img src="' + LOGO + '" alt="" width="46" height="46">' : "") +
          '<div><h2 id="ctTitle">Entra na Tasca</h2><p class="ct-sub" id="ctSub"></p></div></div>' +
        '<div id="ctBody"></div>' +
      '</div>' +
    '</div>');
  document.body.appendChild(box);
  box.addEventListener("click", function (e) { if (e.target.closest("[data-ct-close]")) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !box.hidden) close(); });

  var lastFocus = null;
  function open(v) {
    lastFocus = document.activeElement;
    box.hidden = false;
    document.documentElement.style.overflow = "hidden";
    render(v);
  }
  function close() {
    box.hidden = true;
    document.documentElement.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function setHead(title, sub) { $("#ctTitle").textContent = title; $("#ctSub").textContent = sub || ""; }

  function notReady() {
    var miss = [];
    if (!sbReady) miss.push("o endereço e a chave do Supabase");
    if (!botReady) miss.push("o nome do bot do Telegram");
    return miss.length ? '<p class="ct-msg warn">Contas ainda não ligadas: falta pôr ' + miss.join(" e ") + ' em <b>conta/config.js</b>.</p>' : "";
  }

  function render(v) {
    view = v;
    var body = $("#ctBody"), html = "";
    if (v === "entrar") {
      setHead("Entra na Tasca", "Com o teu Telegram. Um clique, sem palavras-passe.");
      html = notReady() +
        '<div style="display:grid;gap:14px">' +
          '<ul class="ct-perks"><li>Acesso ao VIP e às promoções ligado ao teu Telegram</li><li>Primeira vez? É o mesmo botão: a conta é criada na hora</li></ul>' +
          '<div class="ct-tg" id="ctTgWidget"></div>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<p class="ct-sub" style="font-size:.78rem">O Telegram pede-te para confirmar no telemóvel. Só recebemos o teu nome, @username e ID do Telegram, nunca o teu número.</p>' +
        '</div>';
    } else if (v === "registo") {
      var who = pendingTg && pendingTg.username ? "@" + pendingTg.username : (pendingTg && pendingTg.first_name) || "";
      setHead("Falta só isto", "");
      html =
        '<form id="ctForm" novalidate>' +
          '<div class="ct-box"><div class="ct-kv"><span>Telegram</span><b id="ctWho"></b></div></div>' +
          '<div class="ct-f"><label for="ctEmail">Email <i style="font-weight:500">(opcional)</i></label><input id="ctEmail" type="email" autocomplete="email" inputmode="email" placeholder="o_teu@email.pt"><small>Para te avisarmos de ofertas e do VIP se o Telegram falhar.</small></div>' +
          '<label class="ct-chk"><input type="checkbox" id="ctAge" required><span><b>Tenho 18 anos ou mais</b> e aceito a <a href="' + PRIV + '" target="_blank" rel="noopener">Política de Privacidade</a>.</span></label>' +
          '<label class="ct-chk"><input type="checkbox" id="ctMkt"><span>Quero receber por Telegram e email as tips, promoções e ofertas das casas parceiras da Tasca dos Greens, e ver publicidade da Tasca nas redes sociais. Posso cancelar quando quiser. <i>(opcional)</i></span></label>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<button class="btn green" type="submit">Criar conta</button>' +
          '<button type="button" class="ct-link" data-go="entrar">Usar outro Telegram</button>' +
        '</form>';
      body.innerHTML = html;
      $("#ctWho").textContent = who;
      wire(v);
      return;
    } else if (v === "conta") {
      setHead("A minha conta", "");
      html =
        '<div style="display:grid;gap:14px">' +
          '<div class="ct-box"><div class="ct-row"><h3>Telegram</h3><span class="ct-badge ok">✓ Verificado</span></div>' +
            '<div class="ct-kv"><span>Conta</span><b id="ctMe">…</b></div></div>' +
          '<form class="ct-box" id="ctMailForm" novalidate><div class="ct-f"><label for="ctEmail">Email <i style="font-weight:500">(opcional)</i></label>' +
            '<input id="ctEmail" type="email" autocomplete="email" inputmode="email" placeholder="o_teu@email.pt"></div>' +
            '<button class="btn ghost" type="submit">Guardar email</button></form>' +
          '<div class="ct-box"><label class="ct-chk"><input type="checkbox" id="ctMkt"><span>Quero receber tips, promoções e ofertas por Telegram e email, e ver publicidade da Tasca nas redes sociais.</span></label></div>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<div class="ct-foot"><button type="button" class="btn ghost" id="ctOut" style="width:auto">Sair</button>' +
            '<button type="button" class="ct-link ct-danger" id="ctDel">Apagar a minha conta</button></div>' +
        '</div>';
    }
    body.innerHTML = html;
    wire(v);
  }

  function say(text, kind) {
    var m = $("#ctMsg"); if (!m) return;
    m.hidden = !text; m.className = "ct-msg " + (kind || "err"); m.textContent = text || "";
  }
  function busy(form, on, label) {
    var b = form.querySelector('button[type="submit"]');
    if (!b) return;
    if (on) { b.dataset.l = b.textContent; b.textContent = label || "Um momento…"; b.disabled = true; }
    else { b.textContent = b.dataset.l || b.textContent; b.disabled = false; }
  }

  function wire(v) {
    var body = $("#ctBody");
    body.querySelectorAll("[data-go]").forEach(function (b) { b.addEventListener("click", function () { render(b.getAttribute("data-go")); }); });

    if (v === "entrar" && botReady) mountTelegram($("#ctTgWidget"));

    if (v === "registo") $("#ctForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var form = e.target, email = $("#ctEmail").value.trim();
      if (email && !validEmail(email)) return say("Esse email não parece válido.");
      if (!$("#ctAge").checked) return say("Tens de confirmar que tens 18 anos ou mais e aceitar a Política de Privacidade.");
      busy(form, true, "A criar conta…"); say("");
      var reg = Object.assign(origem(), { age_terms: true, email: email || null, marketing_consent: $("#ctMkt").checked });
      var ok = await loginWith(pendingTg, reg);
      busy(form, false);
      if (ok) toast("Conta criada. Bem-vindo à Tasca!");
    });

    if (v === "conta") wireAccount();
  }

  // ---------- Telegram ----------
  function mountTelegram(slot) {
    if (!slot) return;
    var s = document.createElement("script");
    s.async = true; s.src = TG_WIDGET;
    s.setAttribute("data-telegram-login", CFG.telegramBot);
    s.setAttribute("data-size", "large");
    s.setAttribute("data-radius", "12");
    s.setAttribute("data-userpic", "false");
    s.setAttribute("data-request-access", "write"); // deixa o bot mandar-lhe mensagens (ofertas, acesso VIP)
    s.setAttribute("data-onauth", "TascaConta.onTelegram(user)");
    slot.appendChild(s);
  }

  async function onTelegram(user) {
    pendingTg = user;
    say("A entrar…", "warn");
    var ok = await loginWith(user, null);
    if (ok) toast("Bem-vindo de volta" + (user.first_name ? ", " + user.first_name : "") + "!");
  }

  // Pede ao servidor para entrar (ou criar conta com "reg"). Devolve true quando há sessão.
  async function loginWith(tg, reg) {
    if (!sb) { say(sbReady ? "A carregar… tenta outra vez dentro de 2 segundos." : "As contas ainda não estão ligadas (falta configurar o Supabase)."); return false; }
    try {
      var res = await fetch(API, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reg ? { tg: tg, registo: reg } : { tg: tg })
      });
      var j = await res.json().catch(function () { return {}; });
      if (!res.ok) { say(msgFor(j.error || res.status)); return false; }
      if (j.novo) { render("registo"); return false; }
      var r = await sb.auth.verifyOtp({ token_hash: j.token_hash, type: "magiclink" });
      if (r.error) { say(msgFor(r.error)); return false; }
      return true; // onAuthStateChange abre "A minha conta"
    } catch (e) { say(msgFor(e)); return false; }
  }

  // ---------- a minha conta ----------
  async function loadProfile() {
    if (!sb || !session) { profile = null; return; }
    var r = await sb.from("profiles").select("email,telegram_username,telegram_id,marketing_consent").eq("id", session.user.id).maybeSingle();
    profile = r.data || null;
  }

  async function wireAccount() {
    if (!session) return render("entrar");
    await loadProfile();
    if (view !== "conta") return;
    var p = profile || {};
    $("#ctMe").textContent = p.telegram_username ? "@" + p.telegram_username : (p.telegram_id ? "ID " + p.telegram_id : "…");
    $("#ctEmail").value = p.email || "";
    $("#ctMkt").checked = !!p.marketing_consent;
    if (!p.telegram_username) say("Dica: cria um @username no Telegram (Definições) e volta a entrar, para te encontrarmos mais depressa.", "warn");

    $("#ctMailForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var email = $("#ctEmail").value.trim();
      if (email && !validEmail(email)) return say("Esse email não parece válido.");
      busy(e.target, true); say("");
      var r = await sb.from("profiles").update({ email: email || null }).eq("id", session.user.id);
      busy(e.target, false);
      if (r.error) return say(msgFor(r.error));
      toast(email ? "Email guardado." : "Email removido.");
    });

    $("#ctMkt").addEventListener("change", async function (e) {
      var on = e.target.checked;
      var r = await sb.from("profiles").update({ marketing_consent: on }).eq("id", session.user.id);
      if (r.error) { e.target.checked = !on; return say(msgFor(r.error)); }
      toast(on ? "Subscrição ativada." : "Já não vais receber ofertas.");
    });

    $("#ctOut").addEventListener("click", async function () {
      await sb.auth.signOut(); close(); toast("Saíste da conta.");
    });

    $("#ctDel").addEventListener("click", async function () {
      if (!window.confirm("Apagar a conta de vez? Os teus dados são removidos e não dá para desfazer.")) return;
      var r = await sb.rpc("delete_my_account");
      if (r.error) return say(msgFor(r.error));
      await sb.auth.signOut({ scope: "local" }); close(); toast("Conta apagada.");
    });
  }

  window.TascaConta = { open: open, close: close, onTelegram: onTelegram };

  // ---------- arrancar o Supabase ----------
  if (!sbReady) return;
  function boot() {
    if (!window.supabase || !window.supabase.createClient) return;
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    sb.auth.onAuthStateChange(function (event, s) {
      session = s; paintBtn();
      if (event === "SIGNED_IN" && !box.hidden && (view === "entrar" || view === "registo")) {
        setTimeout(function () { render("conta"); }, 0);
      }
      if (event === "SIGNED_OUT" && !box.hidden && view === "conta") close();
    });
  }
  var tag = document.createElement("script");
  tag.src = SUPABASE_JS; tag.async = true; tag.onload = boot;
  tag.onerror = function () { console.warn("[conta] não deu para carregar o supabase-js"); };
  document.head.appendChild(tag);
})();
