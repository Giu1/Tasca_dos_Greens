-- =====================================================================
-- Tasca dos Greens · contas de utilizador (Supabase)
-- Correr UMA vez em: Supabase > SQL Editor > New query > colar > Run.
-- É seguro voltar a correr (usa "if not exists" / "or replace").
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perfis: uma linha por utilizador, criada automaticamente no registo
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  email                  text not null,
  telegram_username      text,                 -- escrito pelo utilizador (sem @)
  telegram_id            bigint unique,        -- só preenchido quando o Telegram é verificado
  telegram_verified_at   timestamptz,          -- quando foi verificado pelo botão do Telegram
  marketing_consent      boolean not null default false,
  marketing_consent_at   timestamptz,          -- data/hora do último "sim" ou "não"
  age_terms_accepted_at  timestamptz,          -- confirmou 18+ e aceitou termos/privacidade
  source_page            text,                 -- página onde se registou (ex: /v4/)
  utm_source             text,
  utm_medium             text,
  utm_campaign           text,
  referrer               text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint telegram_username_format
    check (telegram_username is null or telegram_username ~ '^[A-Za-z0-9_]{5,32}$')
);

create index if not exists profiles_created_at_idx on public.profiles (created_at desc);
create index if not exists profiles_marketing_idx  on public.profiles (marketing_consent) where marketing_consent;

-- ---------------------------------------------------------------------
-- 2. Registo de consentimentos (prova para o RGPD). Só se acrescenta,
--    nunca se apaga nem altera a partir do site.
-- ---------------------------------------------------------------------
create table if not exists public.consent_log (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  email       text not null,
  consent     boolean not null,
  source      text not null,          -- 'registo' ou 'conta'
  created_at  timestamptz not null default now()
);
create index if not exists consent_log_user_idx on public.consent_log (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- 3. Segurança (RLS): cada pessoa só vê e altera a sua própria linha.
-- ---------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.consent_log enable row level security;

drop policy if exists "ler o proprio perfil"     on public.profiles;
drop policy if exists "alterar o proprio perfil" on public.profiles;
drop policy if exists "ler os proprios consentimentos" on public.consent_log;

create policy "ler o proprio perfil" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

create policy "alterar o proprio perfil" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "ler os proprios consentimentos" on public.consent_log
  for select to authenticated using ((select auth.uid()) = user_id);

-- Visitantes sem conta não têm acesso nenhum.
revoke all on public.profiles    from anon;
revoke all on public.consent_log from anon;

-- Utilizadores com sessão: podem ler a sua linha e mudar SÓ estas colunas.
-- (email, telegram_id, datas e origem ficam protegidos.)
revoke all on public.profiles    from authenticated;
revoke all on public.consent_log from authenticated;
grant select on public.profiles    to authenticated;
grant update (telegram_username, marketing_consent) on public.profiles to authenticated;
grant select on public.consent_log to authenticated;

-- ---------------------------------------------------------------------
-- 4. Gatilhos
-- ---------------------------------------------------------------------

-- 4a. Ao criar conta (auth.users), cria o perfil com os dados do formulário.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta    jsonb   := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  consent boolean := coalesce((meta ->> 'marketing_consent')::boolean, false);
  tg      text    := nullif(regexp_replace(coalesce(meta ->> 'telegram_username', ''), '^@', ''), '');
begin
  if tg is not null and tg !~ '^[A-Za-z0-9_]{5,32}$' then
    tg := null;   -- formato inválido: guarda vazio em vez de falhar o registo
  end if;

  insert into public.profiles (
    id, email, telegram_username, marketing_consent, marketing_consent_at,
    age_terms_accepted_at, source_page, utm_source, utm_medium, utm_campaign, referrer
  ) values (
    new.id, new.email, tg, consent, now(),
    case when coalesce((meta ->> 'age_terms')::boolean, false) then now() end,
    left(meta ->> 'source_page', 200),
    left(meta ->> 'utm_source', 100),
    left(meta ->> 'utm_medium', 100),
    left(meta ->> 'utm_campaign', 100),
    left(meta ->> 'referrer', 300)
  )
  on conflict (id) do nothing;

  insert into public.consent_log (user_id, email, consent, source)
  values (new.id, new.email, consent, 'registo');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4b. Se o email mudar em auth.users, atualiza o perfil.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- 4c. Antes de cada alteração ao perfil:
--     - marca a data do consentimento e guarda-o no registo;
--     - se a pessoa trocar o @ à mão, deixa de estar "verificado";
--     - atualiza updated_at.
create or replace function public.profiles_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.telegram_username := nullif(regexp_replace(coalesce(new.telegram_username, ''), '^@', ''), '');

  if new.marketing_consent is distinct from old.marketing_consent then
    new.marketing_consent_at := now();
    insert into public.consent_log (user_id, email, consent, source)
    values (new.id, new.email, new.marketing_consent, 'conta');
  end if;

  -- O servidor (função do Cloudflare) muda o @ e a data de verificação juntos.
  -- Se só o @ mudou, foi o utilizador a escrever: deixa de contar como verificado.
  if new.telegram_username is distinct from old.telegram_username
     and new.telegram_verified_at is not distinct from old.telegram_verified_at then
    new.telegram_verified_at := null;
    new.telegram_id := null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_before_update on public.profiles;
create trigger profiles_before_update
  before update on public.profiles
  for each row execute function public.profiles_before_update();

-- ---------------------------------------------------------------------
-- 5. "Apagar a minha conta" (direito ao esquecimento do RGPD)
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'sem sessão';
  end if;
  delete from auth.users where id = auth.uid();   -- perfil e consentimentos vão atrás (cascade)
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- As funções dos gatilhos não devem ser chamadas pela API.
revoke all on function public.handle_new_user()          from public, anon, authenticated;
revoke all on function public.handle_user_email_change() from public, anon, authenticated;
revoke all on function public.profiles_before_update()   from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Exportação para anúncios. Fica no esquema "admin", que NÃO está
--    exposto à API: só se consegue ler no SQL Editor do Supabase.
-- ---------------------------------------------------------------------
create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;

-- Só quem disse SIM a receber marketing e confirmou o email.
create or replace view admin.marketing_export as
select
  p.email,
  case when p.telegram_username is not null then '@' || p.telegram_username end as telegram,
  (p.telegram_verified_at is not null) as telegram_verificado,
  p.marketing_consent_at                as consentimento_em,
  p.created_at                          as registo_em,
  p.source_page                         as pagina,
  p.utm_source, p.utm_medium, p.utm_campaign
from public.profiles p
join auth.users u on u.id = p.id
where p.marketing_consent
  and u.email_confirmed_at is not null
order by p.created_at desc;

-- Todos os utilizadores (para contagens e para o bot do Telegram).
-- NÃO usar para enviar marketing a quem não deu consentimento.
create or replace view admin.todos_utilizadores as
select
  p.email,
  case when p.telegram_username is not null then '@' || p.telegram_username end as telegram,
  p.telegram_id,
  (p.telegram_verified_at is not null) as telegram_verificado,
  (u.email_confirmed_at is not null)   as email_confirmado,
  p.marketing_consent                  as aceita_marketing,
  p.created_at                         as registo_em,
  u.last_sign_in_at                    as ultimo_login,
  p.source_page                        as pagina,
  p.utm_source, p.utm_medium, p.utm_campaign
from public.profiles p
join auth.users u on u.id = p.id
order by p.created_at desc;

revoke all on admin.marketing_export   from public, anon, authenticated;
revoke all on admin.todos_utilizadores from public, anon, authenticated;
