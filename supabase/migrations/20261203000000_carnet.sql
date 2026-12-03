-- =====================================================================
-- Carnet intelligent (espace « bureau ») — abonnement séparé du Cahier
-- À EXÉCUTER SEULEMENT AU MOMENT DE LA FUSION (rien n'a été appliqué à la base en production).
-- 100 % additif, sauf une opération réversible : la fonction cn_fondeka_complete est renommée en
-- cn_fondeka_complete_cahier (son code actuel, quel qu'il soit, est conservé tel quel) et une nouvelle
-- cn_fondeka_complete aiguille : paiement « carnet » -> abonnement Carnet ; tout le reste -> ancienne fonction.
-- =====================================================================

-- 1) Abonnement Carnet (même logique que cn_subscriptions, sans essai gratuit)
create table if not exists public.cn_carnet_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'active',
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.cn_carnet_subscriptions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='cn_carnet_subscriptions' and policyname='cn_carnet_sub_select_own') then
    create policy cn_carnet_sub_select_own on public.cn_carnet_subscriptions for select using (auth.uid() = user_id);
  end if;
end $$;

-- 2) Données du carnet (textes, transcriptions, PV, agenda). Les fichiers audio restent sur l'appareil.
create table if not exists public.cn_carnet_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  maj bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.cn_carnet_data enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='cn_carnet_data' and policyname='cn_carnet_data_select') then
    create policy cn_carnet_data_select on public.cn_carnet_data for select using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='cn_carnet_data' and policyname='cn_carnet_data_insert') then
    create policy cn_carnet_data_insert on public.cn_carnet_data for insert with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='cn_carnet_data' and policyname='cn_carnet_data_update') then
    create policy cn_carnet_data_update on public.cn_carnet_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

-- 3) Quotas IA du Carnet (jour de Kinshasa). p_delta = +1 réserve, -1 rembourse ; retourne -1 si la limite est atteinte.
create table if not exists public.cn_carnet_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  jour date not null,
  cle text not null,
  n int not null default 0,
  primary key (user_id, jour, cle)
);
alter table public.cn_carnet_usage enable row level security;
create or replace function public.cn_carnet_quota(p_user uuid, p_key text, p_delta int, p_max int)
returns int language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Africa/Kinshasa')::date; cur int;
begin
  insert into public.cn_carnet_usage (user_id, jour, cle, n) values (p_user, d, p_key, 0) on conflict do nothing;
  select n into cur from public.cn_carnet_usage where user_id = p_user and jour = d and cle = p_key for update;
  if p_delta > 0 and cur + p_delta > p_max then return -1; end if;
  update public.cn_carnet_usage set n = greatest(0, cur + p_delta) where user_id = p_user and jour = d and cle = p_key;
  return p_max - greatest(0, cur + p_delta);
end $$;
revoke all on function public.cn_carnet_quota(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.cn_carnet_quota(uuid, text, int, int) to service_role;

-- 4) Accès au Carnet
create or replace function public.cn_carnet_has_access(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cn_carnet_subscriptions s where s.user_id = uid and s.status = 'active' and coalesce(s.current_period_end, now()) > now())
$$;
revoke all on function public.cn_carnet_has_access(uuid) from public, anon, authenticated;
grant execute on function public.cn_carnet_has_access(uuid) to service_role;

create or replace function public.cn_carnet_acces()
returns json language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); adm boolean := false; fin timestamptz;
begin
  if uid is null then return json_build_object('actif', false, 'raison', 'connexion'); end if;
  select coalesce(est_admin, false) into adm from public.cn_profils where user_id = uid;
  adm := coalesce(adm, false);
  select current_period_end into fin from public.cn_carnet_subscriptions where user_id = uid and status = 'active';
  return json_build_object('actif', adm or (fin is not null and fin > now()), 'admin', adm, 'acces_jusqu', fin);
end $$;
revoke all on function public.cn_carnet_acces() from public, anon;
grant execute on function public.cn_carnet_acces() to authenticated;

-- 5) Paiements : colonne « espace » (par défaut « cahier » : les paiements existants ne changent pas)
alter table public.cn_fondeka_payments add column if not exists espace text not null default 'cahier';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cn_fondeka_payments_espace_chk') then
    alter table public.cn_fondeka_payments add constraint cn_fondeka_payments_espace_chk check (espace in ('cahier','carnet'));
  end if;
end $$;

-- 6) Aiguillage de la validation du paiement (appelée par le webhook Fondeka, inchangé)
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'cn_fondeka_complete')
     and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'cn_fondeka_complete_cahier') then
    alter function public.cn_fondeka_complete(text, text, text) rename to cn_fondeka_complete_cahier;
  end if;
end $$;
create or replace function public.cn_fondeka_complete(p_order text, p_fondeka_ref text, p_event text)
returns text language plpgsql security definer set search_path = public as $$
declare p public.cn_fondeka_payments; base timestamptz;
begin
  select * into p from public.cn_fondeka_payments where order_reference = p_order for update;
  if not found then return 'inconnu'; end if;
  if p.espace is distinct from 'carnet' then
    return public.cn_fondeka_complete_cahier(p_order, p_fondeka_ref, p_event);   -- comportement actuel, intact
  end if;
  if p.status = 'completed' then return 'deja_traite'; end if;
  update public.cn_fondeka_payments
     set status = 'completed', fondeka_reference = coalesce(fondeka_reference, p_fondeka_ref), event_id = p_event, completed_at = now()
   where id = p.id;
  select greatest(now(), coalesce(current_period_end, now())) into base from public.cn_carnet_subscriptions where user_id = p.user_id and status = 'active';
  if base is null then base := now(); end if;
  insert into public.cn_carnet_subscriptions (user_id, status, current_period_end, updated_at)
  values (p.user_id, 'active', base + make_interval(days => 30 * p.months), now())
  on conflict (user_id) do update set status = 'active', current_period_end = excluded.current_period_end, updated_at = now();
  return 'applique';
end $$;
revoke all on function public.cn_fondeka_complete(text, text, text) from public, anon, authenticated;
grant execute on function public.cn_fondeka_complete(text, text, text) to service_role;
