# Contas no site · guia de instalação

Este guia liga o registo e login (email + palavra-passe) do site à base de dados **Supabase**, põe o site no ar no
**Cloudflare Pages** com o teu domínio e ativa o botão **"Log in with Telegram"** para confirmar o @ de cada pessoa.

Tempo total: cerca de 45 minutos. Faz os passos pela ordem.

O que já está feito no código:

- Botão **Entrar** no topo da v3 e da v4 (no telemóvel aparece só o ícone de pessoa).
- Janela com **Criar conta**, **Entrar**, **Esqueci-me da palavra-passe** e **A minha conta**.
- No registo: email, palavra-passe, @ do Telegram, caixa obrigatória **18+ e Política de Privacidade**, e caixa
  **opcional e desmarcada** para marketing (RGPD).
- Cada conta guarda: email, @ do Telegram, se o Telegram foi verificado, consentimento de marketing com data,
  página onde se registou e a origem do anúncio (`utm_source`, `utm_campaign`…).
- Em "A minha conta" a pessoa muda o @, liga/desliga as ofertas, sai ou apaga a conta.
- Página `/privacidade/` (tem campos a amarelo para preencheres com o teu nome/NIF e email).

Ficheiros:

| Ficheiro | Para quê |
|---|---|
| `conta/config.js` | **Tu editas:** endereço e chave pública do Supabase, nome do bot |
| `conta/conta.js`, `conta/conta.css` | O código da janela de contas (não precisas de mexer) |
| `supabase/migrations/20261202000000_contas.sql` | Cria as tabelas e a segurança no Supabase (correr 1 vez) |
| `functions/api/telegram-link.js` | Corre no Cloudflare: confirma o login do Telegram |
| `privacidade/index.html` | Política de Privacidade |

---

## 1. Supabase (base de dados e contas)

1. Entra em <https://supabase.com> e cria um projeto: **New project**.
   - Nome: `tasca-dos-greens`
   - Região: **Central EU (Frankfurt)** ou **West EU (Ireland)**, para os dados ficarem na Europa.
   - Guarda a password da base de dados num sítio seguro (não vai para o site).
2. **Criar as tabelas:** menu da esquerda **SQL Editor** > **New query**. Abre o ficheiro
   `supabase/migrations/20261202000000_contas.sql`, copia tudo, cola e carrega em **Run**. Deve dizer *Success*.
3. **Copiar as chaves:** **Project Settings** > **Data API** (ou **API**):
   - **Project URL** (ex: `https://abcdefgh.supabase.co`)
   - **anon public** key (pode aparecer como *publishable key*). Esta é pública, pode ir para o site.
   - **service_role** key. Esta é **SECRETA**: só vai para o Cloudflare (passo 3), **nunca** para o `config.js`.
4. Abre `conta/config.js` e cola o **Project URL** e a **anon key** nos sítios `COLA_AQUI…`. Faz commit e push.
5. **Regras do login:** **Authentication** > **Sign In / Providers** > **Email**:
   - *Enable Email provider*: ligado
   - *Confirm email*: **ligado** (só contas com email real; a exportação para anúncios só inclui emails confirmados)
   - *Minimum password length*: **8**
6. **Emails (importante antes de fazer anúncios):** o servidor de email grátis do Supabase só envia
   **poucos emails por hora**, o que não chega quando entrar tráfego de anúncios.
   Em **Authentication** > **Emails** > **SMTP Settings**, liga um serviço de email grátis, por exemplo
   **Brevo** (300 emails/dia grátis) ou **Resend** (3.000/mês grátis). Cada um dá-te os dados SMTP para colar lá.
7. **Textos dos emails em português:** **Authentication** > **Emails** > **Templates**. Em *Confirm signup* põe, por exemplo:
   - Assunto: `Confirma a tua conta na Tasca dos Greens`
   - Corpo: `<h2>Bem-vindo à Tasca!</h2><p>Carrega no botão para confirmar o teu email:</p><p><a href="{{ .ConfirmationURL }}">Confirmar conta</a></p>`
   - Em *Reset password*: assunto `Nova palavra-passe · Tasca dos Greens` e o mesmo género de texto com `{{ .ConfirmationURL }}`.

O passo 8 (endereços de redirecionamento) faz-se no fim do passo 4, quando já tiveres o domínio.

---

## 2. Tornar o repositório privado

No GitHub: repositório **Tasca_dos_Greens** > **Settings** > **General** > fim da página (*Danger Zone*) >
**Change visibility** > **Make private**.

> Atenção: com o repositório privado, o link antigo `giu1.github.io/Tasca_dos_Greens` **deixa de funcionar**
> (o GitHub Pages grátis só serve repositórios públicos). Faz este passo só depois do passo 3 estar a funcionar,
> e a partir daí o site passa a viver no Cloudflare.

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
5. **Variáveis secretas** (para a verificação do Telegram): no projeto > **Settings** > **Variables and Secrets** >
   **Add**, ambiente *Production*:

   | Nome | Valor | Tipo |
   |---|---|---|
   | `SUPABASE_URL` | o Project URL | Text |
   | `SUPABASE_ANON_KEY` | a anon key | Text |
   | `SUPABASE_SERVICE_ROLE_KEY` | a service_role key | **Secret** |
   | `TELEGRAM_BOT_TOKEN` | o token do bot (passo 5) | **Secret** |

6. Depois de adicionares as variáveis: **Deployments** > no último deploy, **⋯** > **Retry deployment**
   (as variáveis só entram em vigor num deploy novo).

A partir daqui, **cada push para `main` publica o site sozinho** em 1 minuto.

O endereço `/` continua a mostrar o site principal antigo; a v4 está em `/v4/`. Se quiseres que o domínio abra
logo a v4, cria um ficheiro `_redirects` na raiz do repositório com a linha `/  /v4/  302`.

---

## 4. Domínio próprio

A forma mais simples (e que funciona também com `dominio.pt` sem `www`):

1. No Cloudflare: **Add a domain** (Adicionar site), escreve o teu domínio, plano **Free**.
2. O Cloudflare mostra 2 *nameservers* (ex: `ana.ns.cloudflare.com`). Vai ao sítio onde compraste o domínio
   (PTisp, GoDaddy, Namecheap…) e troca os nameservers por esses dois. Pode demorar de minutos até 24 horas.
3. Quando o domínio aparecer como **Active**: projeto Pages > **Custom domains** > **Set up a custom domain** >
   escreve `teudominio.pt` e depois repete para `www.teudominio.pt`. O Cloudflare cria os registos e o certificado
   HTTPS sozinho.

(Se não quiseres mudar os nameservers: no teu fornecedor cria um registo **CNAME** `www` → `tasca-dos-greens.pages.dev`.
Assim só funciona o `www.`.)

### 4b. Dizer ao Supabase qual é o domínio (obrigatório)

Sem isto, os links de confirmação e de "esqueci-me da palavra-passe" mandam as pessoas para `localhost`.

Supabase > **Authentication** > **URL Configuration**:

- **Site URL**: `https://teudominio.pt/v4/`
- **Redirect URLs** > *Add URL*, uma de cada vez:
  - `https://teudominio.pt/**`
  - `https://www.teudominio.pt/**`
  - `https://tasca-dos-greens.pages.dev/**` (para testares antes do domínio estar pronto)

---

## 5. Botão "Log in with Telegram" (confirmar o @)

Serve para ter o **@ verdadeiro** e o **ID do Telegram** de cada pessoa (ninguém consegue inventar o @ de outra pessoa),
e dá autorização ao bot para lhe enviar mensagens.

1. No Telegram, fala com **@BotFather**:
   - `/newbot` > nome `Tasca dos Greens` > username, ex: `TascaDosGreensBot`. Guarda o **token** que ele te dá.
     (Também podes usar o bot dos boletins, se já existir.)
   - `/setdomain` > escolhe o bot > escreve **só o domínio**, ex: `teudominio.pt` (sem `https://` e sem `/v4`).
     Cada bot só aceita **um** domínio.
2. Em `conta/config.js` põe `telegramBot: "TascaDosGreensBot"` (sem @). Commit e push.
3. No Cloudflare põe o token em `TELEGRAM_BOT_TOKEN` (passo 3.5) e faz *Retry deployment*.

Como funciona para o utilizador: cria conta com email, escreve o @, e em **A minha conta** aparece o botão azul do
Telegram. Um clique, confirma no Telegram, e o perfil fica com **✓ Verificado**. Se alguém mudar o @ à mão depois,
volta a ficar "Por verificar".

> O botão do Telegram só aparece no domínio que puseste no `/setdomain`. No endereço `.pages.dev` não aparece,
> é normal.

---

## 6. Testar (5 minutos)

No domínio, em `https://teudominio.pt/v4/`:

1. **Entrar** > **Criar conta** com um email teu. Tem de aparecer "Falta só um passo".
2. Abre o email e carrega no link. Tens de voltar ao site com a janela **A minha conta** aberta (não `localhost`).
3. Carrega no botão do Telegram. Tem de aparecer **✓ Verificado**.
4. **Sair** e voltar a **Entrar**. Experimenta "Esqueci-me da palavra-passe".
5. No Supabase > **Table Editor** > `profiles`: tens de ver a tua linha com email, @ e consentimento.
6. O cadeado do browser tem de estar fechado (https) e a consola sem erros vermelhos.

---

## 7. Exportar emails e @ do Telegram para anúncios

Supabase > **SQL Editor** > **New query**:

```sql
select * from admin.marketing_export;
```

Carrega em **Run** e depois em **Export** > **Download CSV**. Dá-te: email, @telegram, se o Telegram foi verificado,
data do consentimento, data de registo, página e origem do anúncio.

- Esta lista **só tem quem marcou a caixa de marketing e confirmou o email**. É esta que podes usar para
  newsletters e para públicos personalizados (Meta/Facebook, Google, TikTok).
- Para ver **toda a gente** (contagens, ou para o bot do Telegram dar acesso ao VIP):
  `select * from admin.todos_utilizadores;`
  **Não** uses esta para enviar marketing: quem não deu consentimento não pode receber.
- Contar registos por campanha:
  `select utm_source, utm_campaign, count(*) from public.profiles group by 1, 2 order by 3 desc;`
- O Telegram não deixa um bot escrever a quem nunca falou com ele. Quem verificou o Telegram no site
  já deu essa autorização ao bot (é o `telegram_id` na lista).

Estas listas **não estão acessíveis pelo site**: só tu, dentro do Supabase, as consegues ver.

---

## Segurança e limites (ler 1 vez)

- A **service_role key** e o **token do bot** só existem no Cloudflare. Se algum dia aparecerem no GitHub,
  gera chaves novas no Supabase / BotFather.
- Cada pessoa só consegue ler e alterar a **sua** linha (RLS ligado). Ninguém consegue alterar o email, a data
  do consentimento ou o "verificado" a partir do site.
- Cada vez que alguém liga ou desliga o marketing, fica registado com data na tabela `consent_log`
  (prova para o RGPD).
- **Supabase grátis:** o projeto é posto em pausa ao fim de 7 dias **sem nenhuma atividade**. Com pessoas a entrar
  no site isso não acontece; se ficar em pausa, entra no painel e carrega em *Restore*.
- **Cloudflare Pages grátis:** tráfego ilimitado, 500 deploys por mês, uso comercial permitido.
- Preenche os campos amarelos em `privacidade/index.html` (nome ou empresa responsável, NIF, email de contacto).
