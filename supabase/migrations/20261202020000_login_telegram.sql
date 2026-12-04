-- =====================================================================
-- Tasca dos Greens · contas com login do Telegram (sem enviar emails)
-- Correr DEPOIS de 20261202000000_contas.sql (Supabase > SQL Editor > Run).
-- É seguro voltar a correr.
--
-- O que muda:
--   - a conta é o Telegram (verificado pelo servidor); o email é opcional e não é confirmado;
--   - "email" no perfil passa a ser o email de contacto que a pessoa escreveu (pode ficar vazio);
--   - o utilizador pode mudar o email e o consentimento, mas não o Telegram.
-- =====================================================================

-- 1. Email opcional
alter table public.profiles    alter column email drop not null;
alter table public.consent_log alter column email drop not null;

alter table public.profiles drop constraint if exists email_format;
alter table public.profiles add constraint email_format
  check (email is null or email ~* '^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$');

-- 2. O que o utilizador pode alterar na sua linha: só o email de contacto e o consentimento.
revoke update on public.profiles from authenticated;
grant update (email, marketing_consent) on public.profiles to authenticated;

-- 3. Novo perfil: o Telegram vem de app_metadata (só o servidor consegue escrever lá),
--    o resto vem do formulário de registo (user_metadata).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  app     jsonb   := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  meta    jsonb   := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  consent boolean := coalesce((meta ->> 'marketing_consent')::boolean, false);
  tg_id   bigint  := nullif(app ->> 'telegram_id', '')::bigint;
  tg      text    := nullif(regexp_replace(coalesce(app ->> 'telegram_username', ''), '^@', ''), '');
  mail    text    := lower(trim(coalesce(meta ->> 'contact_email', '')));
begin
  if tg is not null and tg !~ '^[A-Za-z0-9_]{5,32}$' then tg := null; end if;
  if mail = '' or mail !~* '^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$' then mail := null; end if;

  insert into public.profiles (
    id, email, telegram_id, telegram_username, telegram_verified_at,
    marketing_consent, marketing_consent_at, age_terms_accepted_at,
    source_page, utm_source, utm_medium, utm_campaign, referrer
  ) values (
    new.id, mail, tg_id, tg, case when tg_id is not null then now() end,
    consent, now(),
    case when coalesce((meta ->> 'age_terms')::boolean, false) then now() end,
    left(meta ->> 'source_page', 200),
    left(meta ->> 'utm_source', 100),
    left(meta ->> 'utm_medium', 100),
    left(meta ->> 'utm_campaign', 100),
    left(meta ->> 'referrer', 300)
  )
  on conflict (id) do nothing;

  insert into public.consent_log (user_id, email, consent, source)
  values (new.id, mail, consent, 'registo');

  return new;
end;
$$;

-- O email de login interno (tg123@...) não é o email de contacto: deixa de ser copiado.
drop trigger if exists on_auth_user_email_changed on auth.users;
drop function if exists public.handle_user_email_change();

-- 4. Antes de cada alteração: limpa o email, regista mudanças de consentimento, atualiza updated_at.
create or replace function public.profiles_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := nullif(lower(trim(coalesce(new.email, ''))), '');
  new.telegram_username := nullif(regexp_replace(coalesce(new.telegram_username, ''), '^@', ''), '');

  if new.marketing_consent is distinct from old.marketing_consent then
    new.marketing_consent_at := now();
    insert into public.consent_log (user_id, email, consent, source)
    values (new.id, new.email, new.marketing_consent, 'conta');
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.handle_new_user()        from public, anon, authenticated;
revoke all on function public.profiles_before_update() from public, anon, authenticated;

-- 5. Exportação para anúncios (só no SQL Editor, não está exposto à API)
drop view if exists admin.marketing_export;
drop view if exists admin.todos_utilizadores;

-- Quem disse SIM a receber marketing. O email pode estar vazio (só Telegram).
create view admin.marketing_export as
select
  p.email,
  case when p.telegram_username is not null then '@' || p.telegram_username end as telegram,
  p.telegram_id,
  p.marketing_consent_at as consentimento_em,
  p.created_at           as registo_em,
  p.source_page          as pagina,
  p.utm_source, p.utm_medium, p.utm_campaign
from public.profiles p
where p.marketing_consent
order by p.created_at desc;

-- Todos (contagens, acesso ao VIP). NÃO usar para marketing a quem não deu consentimento.
create view admin.todos_utilizadores as
select
  p.email,
  case when p.telegram_username is not null then '@' || p.telegram_username end as telegram,
  p.telegram_id,
  p.marketing_consent    as aceita_marketing,
  p.created_at           as registo_em,
  u.last_sign_in_at      as ultimo_login,
  p.source_page          as pagina,
  p.utm_source, p.utm_medium, p.utm_campaign
from public.profiles p
join auth.users u on u.id = p.id
order by p.created_at desc;

revoke all on admin.marketing_export   from public, anon, authenticated;
revoke all on admin.todos_utilizadores from public, anon, authenticated;
