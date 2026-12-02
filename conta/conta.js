/* Tasca dos Greens · contas de utilizador (Supabase).
   Inclui-se numa página com:
     <link rel="stylesheet" href="../conta/conta.css">
     <script src="../conta/config.js"></script>
     <script src="../conta/conta.js" defer></script>
   Acrescenta o botão "Entrar" ao topo (header .nav) e a janela de registo / login / conta.
   Configuração em conta/config.js. */
(function () {
  "use strict";
  var CFG = window.TASCA_CONTA || {};
  if (CFG.ativo === false) return;

  var SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.js";
  var TG_WIDGET = "https://telegram.org/js/telegram-widget.js?22";

  // Pasta raiz do site (onde está /conta/), para links e para a API do Cloudflare.
  var me = document.currentScript || document.querySelector('script[src*="conta/conta.js"]');
  var ROOT = new URL("../", me ? me.src : location.href).href;

  var configured = /^https:\/\/.+/.test(CFG.supabaseUrl || "") && (CFG.supabaseAnonKey || "").length > 20 &&
    !/COLA_AQUI/.test(CFG.supabaseAnonKey);

  var sb = null, session = null, profile = null, view = "registo";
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
    if (!sessionStorage.getItem(SRC_KEY + "_ref")) {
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
  function cleanTg(v) { return String(v || "").trim().replace(/^@+/, "").replace(/^https?:\/\/t\.me\//i, ""); }
  function validTg(v) { return /^[A-Za-z0-9_]{5,32}$/.test(v); }

  var ERR = [
    [/invalid login credentials/i, "Email ou palavra-passe errados."],
    [/email not confirmed/i, "Ainda não confirmaste o email. Abre o link que te enviámos (vê também o spam)."],
    [/user already registered|already been registered/i, "Já existe uma conta com este email. Usa \"Entrar\"."],
    [/password should be at least|password.*(short|characters)/i, "A palavra-passe tem de ter pelo menos 8 caracteres."],
    [/weak.?password|pwned|leaked/i, "Essa palavra-passe é fraca ou já apareceu em fugas de dados. Escolhe outra."],
    [/rate limit|too many|security purposes/i, "Demasiadas tentativas. Espera um minuto e tenta outra vez."],
    [/unable to validate email|invalid.*email|email.*invalid/i, "Esse email não parece válido."],
    [/failed to fetch|network/i, "Sem ligação. Verifica a internet e tenta outra vez."],
    [/same.?password|different from the old/i, "A nova palavra-passe tem de ser diferente da antiga."],
    [/telegram_ja_ligado/, "Esse Telegram já está ligado a outra conta."],
    [/assinatura_telegram_invalida|login_telegram_expirado/, "Não deu para confirmar o Telegram. Tenta outra vez."],
    [/servidor_nao_configurado/, "A verificação do Telegram ainda não está ativa no servidor."]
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
  if (nav) {
    var tgBtn = nav.querySelector(".btn");
    nav.insertBefore(btn, tgBtn || null);
  }
  function paintBtn() {
    var on = !!session;
    btn.classList.toggle("on", on);
    btn.querySelector(".ct-txt").textContent = on ? "A minha conta" : "Entrar";
    btn.setAttribute("aria-label", on ? "A minha conta" : "Entrar ou criar conta");
  }
  paintBtn();
  btn.addEventListener("click", function () { open(session ? "conta" : "registo"); });

  // Qualquer link com data-conta abre a janela (ex: <a href="#" data-conta="registo">Criar conta</a>)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-conta]");
    if (!a) return;
    e.preventDefault();
    open(session ? "conta" : (a.getAttribute("data-conta") || "registo"));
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
  function tabs(active) {
    return '<div class="ct-tabs" role="tablist">' +
      '<button type="button" role="tab" data-go="registo" aria-selected="' + (active === "registo") + '">Criar conta</button>' +
      '<button type="button" role="tab" data-go="entrar" aria-selected="' + (active === "entrar") + '">Entrar</button></div>';
  }
  var notReady = configured ? "" :
    '<p class="ct-msg warn">Contas ainda não ligadas: falta pôr o endereço e a chave do Supabase em <b>conta/config.js</b>.</p>';

  function render(v) {
    view = v;
    var body = $("#ctBody");
    var html = "";
    if (v === "registo") {
      setHead("Cria a tua conta", "Grátis. Guardamos o teu lugar na mesa.");
      html = tabs("registo") + notReady +
        '<form id="ctForm" novalidate>' +
          '<div class="ct-f"><label for="ctEmail">Email</label><input id="ctEmail" type="email" autocomplete="email" inputmode="email" required></div>' +
          '<div class="ct-f"><label for="ctPass">Palavra-passe</label><div class="ct-in"><input id="ctPass" type="password" autocomplete="new-password" minlength="8" required><button type="button" class="ct-eye" data-eye>Mostrar</button></div><small>Pelo menos 8 caracteres.</small></div>' +
          '<div class="ct-f"><label for="ctTg">Username do Telegram</label><div class="ct-in"><span class="at">@</span><input id="ctTg" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="o_teu_username"></div><small>É assim que te damos acesso ao VIP. Encontras em Telegram &gt; Definições.</small></div>' +
          '<label class="ct-chk"><input type="checkbox" id="ctAge" required><span><b>Tenho 18 anos ou mais</b> e aceito a <a href="' + PRIV + '" target="_blank" rel="noopener">Política de Privacidade</a>.</span></label>' +
          '<label class="ct-chk"><input type="checkbox" id="ctMkt"><span>Quero receber por email e Telegram as tips, promoções e ofertas das casas parceiras da Tasca dos Greens, e ver publicidade da Tasca nas redes sociais. Posso cancelar quando quiser. <i>(opcional)</i></span></label>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<button class="btn green" type="submit">Criar conta</button>' +
        '</form>';
    } else if (v === "entrar") {
      setHead("Bem-vindo de volta", "Entra com o teu email.");
      html = tabs("entrar") + notReady +
        '<form id="ctForm" novalidate>' +
          '<div class="ct-f"><label for="ctEmail">Email</label><input id="ctEmail" type="email" autocomplete="email" inputmode="email" required></div>' +
          '<div class="ct-f"><label for="ctPass">Palavra-passe</label><div class="ct-in"><input id="ctPass" type="password" autocomplete="current-password" required><button type="button" class="ct-eye" data-eye>Mostrar</button></div></div>' +
          '<div class="ct-row"><button type="button" class="ct-link" data-go="recuperar">Esqueci-me da palavra-passe</button></div>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<button class="btn solid" type="submit">Entrar</button>' +
        '</form>';
    } else if (v === "recuperar") {
      setHead("Recuperar acesso", "Enviamos-te um link para criares uma nova palavra-passe.");
      html = notReady +
        '<form id="ctForm" novalidate>' +
          '<div class="ct-f"><label for="ctEmail">Email da conta</label><input id="ctEmail" type="email" autocomplete="email" inputmode="email" required></div>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<button class="btn solid" type="submit">Enviar link</button>' +
          '<button type="button" class="ct-link" data-go="entrar">Voltar a entrar</button>' +
        '</form>';
    } else if (v === "nova-pass") {
      setHead("Nova palavra-passe", "Escolhe uma palavra-passe nova.");
      html =
        '<form id="ctForm" novalidate>' +
          '<div class="ct-f"><label for="ctPass">Nova palavra-passe</label><div class="ct-in"><input id="ctPass" type="password" autocomplete="new-password" minlength="8" required><button type="button" class="ct-eye" data-eye>Mostrar</button></div><small>Pelo menos 8 caracteres.</small></div>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<button class="btn green" type="submit">Guardar</button>' +
        '</form>';
    } else if (v === "confirmar") {
      setHead("Falta só um passo", "");
      html = '<div class="ct-big"><span class="em">📩</span><p>Enviámos um email para <b id="ctSentTo"></b>.<br>Abre o link para confirmar a conta.</p><p class="ct-sub">Não chegou? Vê a pasta de spam ou promoções.</p>' +
        '<button type="button" class="btn ghost" data-ct-close>Fechar</button></div>';
    } else if (v === "conta") {
      setHead("A minha conta", "");
      html =
        '<div style="display:grid;gap:14px">' +
          '<div class="ct-box"><div class="ct-kv"><span>Email</span><b id="ctMe"></b></div></div>' +
          '<div class="ct-box"><div class="ct-row"><h3>Telegram</h3><span id="ctTgBadge"></span></div>' +
            '<form id="ctTgForm" class="ct-f" novalidate><label for="ctTg">O teu username</label><div class="ct-in"><span class="at">@</span><input id="ctTg" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="o_teu_username"></div>' +
              '<button class="btn ghost" type="submit" style="margin-top:6px">Guardar username</button></form>' +
            '<div id="ctTgVerify" hidden><small class="ct-sub">Confirma que és mesmo tu (1 clique, abre o Telegram):</small><div class="ct-tg" id="ctTgWidget"></div></div>' +
          '</div>' +
          '<div class="ct-box"><label class="ct-chk"><input type="checkbox" id="ctMkt"><span>Quero receber tips, promoções e ofertas por email e Telegram, e ver publicidade da Tasca nas redes sociais.</span></label></div>' +
          '<p class="ct-msg" id="ctMsg" hidden></p>' +
          '<div class="ct-foot"><button type="button" class="btn ghost" id="ctOut" style="width:auto">Sair</button>' +
            '<button type="button" class="ct-link ct-danger" id="ctDel">Apagar a minha conta</button></div>' +
        '</div>';
    }
    body.innerHTML = html;
    wire(v);
    var first = body.querySelector("input,button");
    if (first && window.matchMedia("(min-width:821px)").matches) first.focus();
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
  function needSb(form) {
    if (sb) return true;
    say(configured ? "A carregar… tenta outra vez dentro de 2 segundos." : "As contas ainda não estão ligadas (falta configurar o Supabase).", "warn");
    return false;
  }

  function wire(v) {
    var body = $("#ctBody");
    body.querySelectorAll("[data-go]").forEach(function (b) { b.addEventListener("click", function () { render(b.getAttribute("data-go")); }); });
    body.querySelectorAll("[data-eye]").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = b.previousElementSibling; var show = i.type === "password";
        i.type = show ? "text" : "password"; b.textContent = show ? "Esconder" : "Mostrar";
      });
    });
    var form = $("#ctForm");

    if (v === "registo") form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var email = $("#ctEmail").value.trim(), pass = $("#ctPass").value, tg = cleanTg($("#ctTg").value);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say("Esse email não parece válido.");
      if (pass.length < 8) return say("A palavra-passe tem de ter pelo menos 8 caracteres.");
      if (tg && !validTg(tg)) return say("O username do Telegram só tem letras, números e _ (5 a 32 caracteres).");
      if (!$("#ctAge").checked) return say("Tens de confirmar que tens 18 anos ou mais e aceitar a Política de Privacidade.");
      if (!needSb()) return;
      busy(form, true, "A criar conta…"); say("");
      var meta = Object.assign(origem(), { telegram_username: tg || null, marketing_consent: $("#ctMkt").checked, age_terms: true });
      var r = await sb.auth.signUp({ email: email, password: pass, options: { data: meta, emailRedirectTo: location.origin + location.pathname } });
      busy(form, false);
      if (r.error) return say(msgFor(r.error));
      // Supabase devolve um utilizador sem "identities" quando o email já existe (para não revelar contas).
      if (r.data && r.data.user && r.data.user.identities && r.data.user.identities.length === 0) {
        return say("Já existe uma conta com este email. Usa \"Entrar\".");
      }
      if (r.data && r.data.session) { toast("Conta criada. Bem-vindo à Tasca!"); return; } // confirmação de email desligada
      render("confirmar"); $("#ctSentTo").textContent = email;
    });

    if (v === "entrar") form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!needSb()) return;
      busy(form, true, "A entrar…"); say("");
      var r = await sb.auth.signInWithPassword({ email: $("#ctEmail").value.trim(), password: $("#ctPass").value });
      busy(form, false);
      if (r.error) return say(msgFor(r.error));
      toast("Bem-vindo de volta!");
    });

    if (v === "recuperar") form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!needSb()) return;
      busy(form, true); say("");
      var r = await sb.auth.resetPasswordForEmail($("#ctEmail").value.trim(), { redirectTo: location.origin + location.pathname });
      busy(form, false);
      if (r.error) return say(msgFor(r.error));
      say("Se existir uma conta com esse email, vais receber o link dentro de minutos.", "ok");
    });

    if (v === "nova-pass") form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var p = $("#ctPass").value;
      if (p.length < 8) return say("A palavra-passe tem de ter pelo menos 8 caracteres.");
      busy(form, true); say("");
      var r = await sb.auth.updateUser({ password: p });
      busy(form, false);
      if (r.error) return say(msgFor(r.error));
      toast("Palavra-passe atualizada."); render("conta");
    });

    if (v === "conta") wireAccount();
  }

  // ---------- a minha conta ----------
  async function loadProfile() {
    if (!sb || !session) { profile = null; return; }
    var r = await sb.from("profiles").select("email,telegram_username,telegram_verified_at,marketing_consent").eq("id", session.user.id).maybeSingle();
    profile = r.data || null;
  }

  async function wireAccount() {
    if (!session) return render("entrar");
    $("#ctMe").textContent = session.user.email;
    await loadProfile();
    if (view !== "conta") return;
    var p = profile || {};
    var tgIn = $("#ctTg"), badge = $("#ctTgBadge");
    tgIn.value = p.telegram_username || "";
    badge.innerHTML = p.telegram_verified_at ? '<span class="ct-badge ok">✓ Verificado</span>'
      : (p.telegram_username ? '<span class="ct-badge no">Por verificar</span>' : '<span class="ct-badge no">Em falta</span>');
    $("#ctMkt").checked = !!p.marketing_consent;

    if (CFG.telegramBot && !p.telegram_verified_at) mountTelegram();

    $("#ctTgForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var tg = cleanTg(tgIn.value);
      if (tg && !validTg(tg)) return say("O username do Telegram só tem letras, números e _ (5 a 32 caracteres).");
      busy(e.target, true); say("");
      var r = await sb.from("profiles").update({ telegram_username: tg || null }).eq("id", session.user.id);
      busy(e.target, false);
      if (r.error) return say(msgFor(r.error));
      toast("Username guardado."); render("conta");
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

  function mountTelegram() {
    var wrap = $("#ctTgVerify"), slot = $("#ctTgWidget");
    if (!wrap || !slot) return;
    wrap.hidden = false;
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
    if (!session) return;
    say("A confirmar o Telegram…", "warn");
    try {
      var res = await fetch(ROOT + "api/telegram-link", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify(user)
      });
      var j = await res.json().catch(function () { return {}; });
      if (!res.ok) return say(msgFor(j.error || res.status));
      if (!j.telegram_username) {
        toast("Telegram ligado. Dica: cria um @username no Telegram para te encontrarmos mais depressa.");
      } else toast("Telegram @" + j.telegram_username + " verificado!");
      render("conta");
    } catch (e) { say(msgFor(e)); }
  }

  window.TascaConta = { open: open, close: close, onTelegram: onTelegram };

  // ---------- arrancar o Supabase ----------
  if (!configured) return;
  function boot() {
    if (!window.supabase || !window.supabase.createClient) return;
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
    });
    var fromLink = /(^|[#&?])(access_token|type=|error_description)/.test(location.hash + location.search);
    sb.auth.onAuthStateChange(function (event, s) {
      session = s; paintBtn();
      if (event === "PASSWORD_RECOVERY") { open("nova-pass"); return; }
      if (event === "SIGNED_IN") {
        setTimeout(function () {
          if (fromLink) { fromLink = false; toast("Email confirmado. Bem-vindo à Tasca!"); open("conta"); }
          else if (!box.hidden && (view === "entrar" || view === "registo")) render("conta");
        }, 0);
      }
      if (event === "SIGNED_OUT" && !box.hidden && view === "conta") close();
    });
    // Erro no link do email (ex: link expirado)
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get("error_description")) {
      setTimeout(function () { open("entrar"); say("O link expirou ou já foi usado. Entra com o email e a palavra-passe ou pede um novo link."); }, 50);
    }
  }
  var tag = document.createElement("script");
  tag.src = SUPABASE_JS; tag.async = true; tag.onload = boot;
  tag.onerror = function () { console.warn("[conta] não deu para carregar o supabase-js"); };
  document.head.appendChild(tag);
})();
