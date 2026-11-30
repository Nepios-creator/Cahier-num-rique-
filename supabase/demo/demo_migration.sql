-- Comptes DÉMO du Cahier numérique — migration 100 % ADDITIVE.
-- Ne modifie AUCUNE table, fonction ni politique existante (cn_profils, cn_has_premium_access, cn-demande... restent intacts).

create table if not exists public.cn_demo_comptes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'ambassadeur' check (role in ('ambassadeur','manager')),
  source text not null default 'adg' check (source in ('adg','admin')),
  desactive_par_admin boolean not null default false,   -- seul l'administrateur peut le mettre à true / false
  debut timestamptz not null default now(),
  expire_le timestamptz not null default (now() + interval '30 days'),
  renouvele_le timestamptz,
  cree_le timestamptz not null default now()
);
alter table public.cn_demo_comptes enable row level security;
drop policy if exists cn_demo_lecture_perso on public.cn_demo_comptes;
create policy cn_demo_lecture_perso on public.cn_demo_comptes for select using (user_id = auth.uid());

create table if not exists public.cn_demo_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  jour date not null,
  n integer not null default 0,
  primary key (user_id, jour)
);
alter table public.cn_demo_usage enable row level security;   -- aucune politique : accès réservé au service

-- Compte démo actif ? (non désactivé par l'admin et non expiré)
create or replace function public.cn_demo_actif(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.cn_demo_comptes
                where user_id = uid and not desactive_par_admin and expire_le > now());
$$;

-- Statut pour l'application (le compte connecté uniquement)
create or replace function public.cn_demo_statut() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object(
           'demo', (not desactive_par_admin and expire_le > now()),
           'role', role, 'expire_le', expire_le,
           'desactive', desactive_par_admin,
           'jours_restants', greatest(ceil(extract(epoch from (expire_le - now())) / 86400), 0))
         from public.cn_demo_comptes where user_id = auth.uid()),
         jsonb_build_object('demo', false));
$$;

-- Quota IA démo (séparé de cn_demandes_jour des comptes payants)
create or replace function public.cn_demo_prendre(p_user uuid, p_max integer) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n int; v_jour date := (now() at time zone 'Africa/Kinshasa')::date;
begin
  insert into cn_demo_usage(user_id, jour, n) values (p_user, v_jour, 1)
  on conflict (user_id, jour) do update set n = cn_demo_usage.n + 1 where cn_demo_usage.n < p_max
  returning n into v_n;
  return coalesce(v_n, -1);
end $$;

create or replace function public.cn_demo_rendre(p_user uuid) returns void
language sql security definer set search_path = public as $$
  update cn_demo_usage set n = greatest(n - 1, 0)
  where user_id = p_user and jour = (now() at time zone 'Africa/Kinshasa')::date;
$$;

-- Enregistrement automatique (appelé par le service après vérification ADG, ou par l'admin). Ne réactive JAMAIS un compte désactivé.
create or replace function public.cn_demo_enregistrer(p_email text, p_role text, p_source text default 'adg') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_uid uuid;
begin
  select id into v_uid from auth.users where lower(email) = lower(p_email) limit 1;
  if v_uid is null then return null; end if;
  if exists (select 1 from cn_profils where user_id = v_uid and est_admin) then return null; end if;
  insert into cn_demo_comptes(user_id, email, role, source) values (v_uid, lower(p_email), p_role, p_source)
  on conflict (user_id) do update set role = excluded.role, email = excluded.email;   -- n'altère ni expire_le ni desactive_par_admin
  return v_uid;
end $$;

-- ADMIN : renouveler 30 jours (tous les comptes actifs si p_ids est null, sinon seulement ceux choisis)
create or replace function public.cn_admin_demo_renouveler(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not public.cn_uid_admin(auth.uid()) then raise exception 'interdit'; end if;
  update cn_demo_comptes set expire_le = now() + interval '30 days', renouvele_le = now()
  where not desactive_par_admin and (p_ids is null or user_id = any(p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ADMIN : désactiver / réactiver manuellement un compte démo
create or replace function public.cn_admin_demo_desactiver(p_id uuid, p_off boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cn_uid_admin(auth.uid()) then raise exception 'interdit'; end if;
  update cn_demo_comptes set desactive_par_admin = p_off where user_id = p_id;
end $$;

-- ADMIN : liste
create or replace function public.cn_admin_demo_liste() returns setof public.cn_demo_comptes
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cn_uid_admin(auth.uid()) then raise exception 'interdit'; end if;
  return query select * from cn_demo_comptes order by cree_le desc;
end $$;

-- Droits : rien d'ouvert par défaut
revoke all on function public.cn_demo_actif(uuid), public.cn_demo_prendre(uuid,integer), public.cn_demo_rendre(uuid),
  public.cn_demo_enregistrer(text,text,text), public.cn_demo_statut(), public.cn_admin_demo_renouveler(uuid[]),
  public.cn_admin_demo_desactiver(uuid,boolean), public.cn_admin_demo_liste() from public, anon, authenticated;
grant execute on function public.cn_demo_statut(), public.cn_admin_demo_renouveler(uuid[]),
  public.cn_admin_demo_desactiver(uuid,boolean), public.cn_admin_demo_liste() to authenticated;   -- les 3 admin refusent les non-admin
-- cn_demo_actif / prendre / rendre / enregistrer : service_role uniquement (edge function)
