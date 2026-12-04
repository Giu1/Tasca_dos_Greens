# Contas no site · guia de instalação

As contas da Tasca são feitas **com o Telegram**: a pessoa carrega em **"Log in with Telegram"**, confirma no telemóvel
e a conta fica criada. O **Telegram é obrigatório** e o **email é opcional** (fica guardado para mais tarde).

**Tudo grátis:** o Supabase não envia nenhum email (nem confirmação, nem palavra-passe), por isso não precisas de
serviço de email pago nem do Supabase Pro. O Cloudflare Pages também é grátis.

Tempo total: cerca de 40 minutos. Faz os passos pela ordem.

O que já está feito no código:

- Botão **Entrar** no topo da v3 e da v4 (no telemóvel aparece só o ícone de pessoa).
- **Entrar** = botão do Telegram. Se a pessoa já tem conta, entra logo. Se é nova, aparece **"Falta só isto"**:
  - email (**opcional**);
  - caixa **obrigatória** "Tenho 18 anos ou mais e aceito a Política de Privacidade";
  - caixa **opcional e desmarcada** para marketing (RGPD).
- Cada conta guarda: ID e @ do Telegram (verificados pelo Telegram, ninguém consegue inventar), email se o deu,
  consentimento de marketing com data e histórico, página de registo e origem do anúncio (`utm_source`, `utm_campaign`…).
- **A minha conta:** ver o @, pôr/mudar/apagar o email, ligar/desligar as ofertas, sair, apagar a conta.
- Página `/privacidade/` (tem campos a amarelo para preencheres com o teu nome/NIF e email).
- Sem palavras-passe: para entrar outra vez, é o mesmo botão do Telegram.

Ficheiros:

| Ficheiro | Para quê |
|---|---|
| `conta/config.js` | **Tu editas:** endereço e chave pública do Supabase, nome do bot |
| `conta/conta.js`, `conta/conta.css` | O código da janela de contas (não precisas de mexer) |
| `supabase/migrations/20261202000000_contas.sql` | 1.º script: cria as tabelas e a segurança |
| `supabase/migrations/20261202020000_login_telegram.sql` | 2.º script: passa para login com Telegram e email opcional |
| `functions/api/telegram-login.js` | Corre no Cloudflare: confirma o Telegram e cria/abre a conta |
| `privacidade/index.html` | Política de Privacidade |

---

## 1. Bot do Telegram (2 minutos)

No Telegram, fala com **@BotFather**:

1. `/newbot` > nome `Tasca dos Greens` > username, ex: `TascaDosGreensBot`.
   Guarda o **token** que ele te dá (é secreto). Também podes usar o bot dos boletins, se já existir.
2. `/setdomain` > escolhe o bot > escreve **só o domínio**, ex: `teudominio.pt` (sem `https://` e sem `/v4`).
   - Cada bot só aceita **um** domínio. Enquanto não tens o domínio pronto, põe o endereço do Cloudflare
     (ex: `tasca-dos-greens.pages.dev`, passo 3) e troca depois.
3. Em `conta/config.js` põe `telegramBot: "TascaDosGreensBot"` (sem @).

---

## 2. Supabase (base de dados e contas)

1. Entra em <https://supabase.com> > **New project** (plano **Free**).
   - Nome: `tasca-dos-greens`
   - Região: **Central EU (Frankfurt)** ou **West EU (Ireland)**, para os dados ficarem na Europa.
   - Guarda a password da base de dados num sítio seguro (não vai para o site).
2. **Criar as tabelas:** **SQL Editor** > **New query**. Cola o conteúdo de
   `supabase/migrations/20261202000000_contas.sql` e carrega em **Run**. Depois **New query** outra vez,
   cola `supabase/migrations/20261202020000_login_telegram.sql` e **Run**. Os dois devem dizer *Success*.
   (Se já tinhas corrido o primeiro, corre só o segundo.)
3. **Regras do login:** **Authentication** > **Sign In / Providers**:
   - *Allow new users to sign up*: **DESLIGADO**. Muito importante: as contas só são criadas pelo servidor,
     depois de o Telegram confirmar quem é a pessoa. Assim ninguém cria contas falsas.
   - **Email** (em *Auth Providers*): deixa **ligado** (é usado por dentro para abrir a sessão, mas não envia emails).
   - *Confirm email*: **desligado**.
4. **Copiar as chaves:** **Project Settings** > **Data API** (ou **API Keys**):
   - **Project URL** (ex: `https://abcdefgh.supabase.co`)
   - **anon public** key (pode aparecer como *publishable key*). É pública, pode ir para o site.
   - **service_role** key (pode aparecer como *secret key*). É **SECRETA**: só vai para o Cloudflare (passo 3),
     **nunca** para o `config.js` nem para o GitHub.
5. Abre `conta/config.js` e cola o **Project URL** e a **anon key** nos sítios `COLA_AQUI…`.
   Faz commit e push (com o `telegramBot` do passo 1).

---

## 3. Cloudflare Pages (alojamento)

1. Entra em <https://dash.cloudflare.com> > **Workers & Pages** > **Create** > separador **Pages** >
   **Connect to Git** (Importar repositório existente).
2. Liga a tua conta GitHub e escolhe **Tasca_dos_Greens**. Podes dar acesso só a este repositório.
3. Configuração do build:
   - *Production branch*: `main`
   - *Framework preset*: **None**
   - *Build command*: deixar **vazio**
   - *Build output directory*: `/` (ou deixar vazio)
4. **Save and Deploy**. Ao fim de 1 minuto tens um endereço tipo `https://tasca-dos-greens.pages.dev`.
5. **Variáveis secretas:** no projeto > **Settings** > **Variables and Secrets** > **Add**, ambiente *Production*:

   | Nome | Valor | Tipo |
   |---|---|---|
   | `SUPABASE_URL` | o Project URL | Text |
   | `SUPABASE_SERVICE_ROLE_KEY` | a service_role key | **Secret** |
   | `TELEGRAM_BOT_TOKEN` | o token do bot (passo 1) | **Secret** |

6. Depois de adicionares as variáveis: **Deployments** > no último deploy, **⋯** > **Retry deployment**
   (as variáveis só entram em vigor num deploy novo).

A partir daqui, **cada push para `main` publica o site sozinho** em 1 minuto.

O endereço `/` continua a mostrar o site principal antigo; a v4 está em `/v4/`. Se quiseres que o domínio abra
logo a v4, cria um ficheiro `_redirects` na raiz do repositório com a linha `/  /v4/  302`.

### Tornar o repositório privado

Só **depois** de o site abrir no Cloudflare: GitHub > **Tasca_dos_Greens** > **Settings** > **General** >
*Danger Zone* > **Change visibility** > **Make private**. O link antigo `giu1.github.io/Tasca_dos_Greens` deixa
de funcionar (o GitHub Pages grátis só serve repositórios públicos), mas o Cloudflare continua a funcionar.

---

## 4. Domínio próprio

1. No Cloudflare: **Add a domain** (Adicionar site), escreve o teu domínio, plano **Free**.
2. O Cloudflare mostra 2 *nameservers* (ex: `ana.ns.cloudflare.com`). Vai ao sítio onde compraste o domínio
   (PTisp, GoDaddy, Namecheap…) e troca os nameservers por esses dois. Pode demorar de minutos até 24 horas.
3. Quando o domínio aparecer como **Active**: projeto Pages > **Custom domains** > **Set up a custom domain** >
   `teudominio.pt` e depois `www.teudominio.pt`. O HTTPS é criado sozinho.
4. No **@BotFather**: `/setdomain` > o bot > `teudominio.pt` (troca o `pages.dev` que puseste no passo 1).
5. (Opcional) Supabase > **Authentication** > **URL Configuration** > *Site URL*: `https://teudominio.pt/v4/`.
   Como não há emails, isto só vai importar quando ligares os emails (ver passo 7).

(Se não quiseres mudar os nameservers: no teu fornecedor cria um registo **CNAME** `www` → `tasca-dos-greens.pages.dev`.
Assim só funciona o `www.`, e é esse que pões no `/setdomain`.)

---

## 5. Testar (5 minutos)

No endereço que puseste no `/setdomain` (ex: `https://teudominio.pt/v4/`):

1. **Entrar** > aparece o botão azul **Log in with Telegram**. (Se não aparecer, o domínio no `/setdomain`
   não é o mesmo que tens aberto no browser.)
2. Carrega, confirma no Telegram. Como é a primeira vez, aparece **"Falta só isto"** com o teu @.
3. Marca o 18+, põe ou não o email, **Criar conta**. Tem de abrir **A minha conta** com **✓ Verificado**.
4. **Sair** e voltar a **Entrar**: desta vez entra logo, sem formulário.
5. No Supabase > **Table Editor** > `profiles`: a tua linha com @, ID do Telegram, email e consentimento.
6. Se algo falhar, o Cloudflare mostra os erros em projeto > **Functions** > **Real-time logs**.

---

## 6. Exportar contactos para anúncios

Supabase > **SQL Editor** > **New query**:

```sql
select * from admin.marketing_export;
```

**Run** > **Export** > **Download CSV**. Dá-te: email (se deu), @telegram, ID do Telegram, data do consentimento,
data de registo, página e origem do anúncio.

- Esta lista **só tem quem marcou a caixa de marketing**. É a que podes usar para mensagens de ofertas e para
  públicos personalizados (Meta/Facebook, Google, TikTok).
- Para ver **toda a gente** (contagens, ou dar acesso ao VIP): `select * from admin.todos_utilizadores;`
  **Não** uses esta para marketing: quem não deu consentimento não pode receber.
- Registos por campanha:
  `select utm_source, utm_campaign, count(*) from public.profiles group by 1, 2 order by 3 desc;`
- **Mensagens pelo Telegram (grátis):** quem entrou com o Telegram autorizou o bot a escrever-lhe
  (é o `telegram_id`). O bot dos boletins pode usar essa lista para mandar ofertas a quem deu consentimento.

Estas listas **não estão acessíveis pelo site**: só tu, dentro do Supabase, as consegues ver.

---

## 7. Mais tarde: ligar os emails (quando quiseres pagar)

Não é preciso mexer no código das contas. Quando quiseres mandar emails às pessoas que os deram:

1. Cria conta num serviço de email (ex: **Brevo**, **Resend**, **Mailchimp**).
2. Exporta `admin.marketing_export`, filtra as linhas com email, e importa a lista nesse serviço.
3. Como os emails não foram confirmados, o primeiro envio deve ser um **"confirma que queres continuar a receber"**:
   assim limpas os emails errados e ficas com prova de consentimento.

---

## Segurança e limites (ler 1 vez)

- A **service_role key** e o **token do bot** só existem no Cloudflare. Se algum dia aparecerem no GitHub,
  gera chaves novas no Supabase / BotFather.
- *Allow new users to sign up* tem de ficar **desligado** (passo 2.3). As contas só nascem depois de o servidor
  confirmar a assinatura do Telegram.
- Cada pessoa só consegue ler e alterar a **sua** linha (RLS ligado), e só o email e o consentimento.
  O Telegram, as datas e a origem não se mudam a partir do site.
- Cada vez que alguém liga ou desliga o marketing, fica registado com data na tabela `consent_log` (prova para o RGPD).
- Por dentro, cada conta tem um email técnico do tipo `tg12345@tg.tascadosgreens.invalid`. Não é real, não recebe
  nada e não aparece nas exportações.
- **Supabase grátis:** o projeto é posto em pausa ao fim de 7 dias **sem nenhuma atividade**. Com pessoas a entrar
  no site isso não acontece; se ficar em pausa, entra no painel e carrega em *Restore*. Até 50.000 utilizadores
  ativos por mês no plano grátis.
- **Cloudflare Pages grátis:** tráfego ilimitado, 100.000 pedidos por dia às funções (o login usa 1 por entrada).
- Preenche os campos amarelos em `privacidade/index.html` (nome ou empresa responsável, NIF, email de contacto).
