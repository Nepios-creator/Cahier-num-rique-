-- Cahier numérique — profil d'étude (faculté + niveau LMD), règle « RDC uniquement » et quota IA commun (10 par jour, reset à 5h30).
-- À coller dans Supabase > SQL Editor > Run. Sans danger si on l'exécute deux fois.

-- 1) Profil d'étude : une ligne par compte. Les comptes existants sont créés SANS faculté ni niveau :
--    ils devront les renseigner à leur prochaine connexion. rdc_ok = compte enregistré en RDC (utilisable partout ensuite).
create table if not exists public.cn_profil_etude (
  user_id uuid primary key references auth.users(id) on delete cascade,
  faculte text,
  niveau text,
  rdc_ok boolean not null default false,
  maj timestamptz not null default now()
);
alter table public.cn_profil_etude enable row level security;   -- aucune policy : seule la fonction cn-profil (service role) y accède
insert into public.cn_profil_etude (user_id, rdc_ok)
  select p.user_id, true from public.cn_profils p
  where exists (select 1 from auth.users u where u.id = p.user_id)
  on conflict (user_id) do nothing;

-- 2) Quota IA commun : 10 utilisations par jour pour TOUTES les fonctions IA, quel que soit l'outil.
--    Le « jour » change à 5h30 (heure de Kinshasa). L'administrateur est exempté par les fonctions elles-mêmes.
create or replace function public.cn_jour_ia() returns date language sql stable as $$
  select ((now() at time zone 'Africa/Kinshasa') - interval '5 hours 30 minutes')::date
$$;

create table if not exists public.cn_carnet_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  jour date not null, cle text not null, n int not null default 0,
  primary key (user_id, jour, cle)
);
alter table public.cn_carnet_usage enable row level security;

-- p_delta = +1 réserve, -1 rembourse. Retourne le nombre RESTANT, ou -1 si les 10 sont utilisées. p_key et p_max sont ignorés (plafond unique).
create or replace function public.cn_carnet_quota(p_user uuid, p_key text, p_delta int, p_max int)
returns int language plpgsql security definer set search_path = public as $$
declare d date := public.cn_jour_ia(); cur int; lim constant int := 10;
begin
  insert into public.cn_carnet_usage (user_id, jour, cle, n) values (p_user, d, 'ia', 0) on conflict do nothing;
  select n into cur from public.cn_carnet_usage where user_id = p_user and jour = d and cle = 'ia' for update;
  if p_delta > 0 and cur + p_delta > lim then return -1; end if;
  update public.cn_carnet_usage set n = greatest(0, cur + p_delta) where user_id = p_user and jour = d and cle = 'ia';
  return lim - greatest(0, cur + p_delta);
end $$;

-- Anciennes fonctions « Demande », « Cartes », « TFC » : même compteur commun.
create or replace function public.cn_demande_prendre(p_user uuid, p_nb text, p_max int)
returns int language plpgsql security definer set search_path = public as $$
declare r int;
begin
  r := public.cn_carnet_quota(p_user, 'ia', 1, 10);
  if r = -1 then return -1; end if;
  return 10 - r;                    -- nombre déjà utilisé, comme avant
end $$;
create or replace function public.cn_demande_rendre(p_user uuid, p_nb text)
returns void language plpgsql security definer set search_path = public as $$
begin perform public.cn_carnet_quota(p_user, 'ia', -1, 10); end $$;
create or replace function public.cn_demande_restant(p_user uuid, p_nb text, p_max int)
returns int language sql security definer set search_path = public as $$
  select greatest(10 - coalesce((select n from public.cn_carnet_usage where user_id = p_user and jour = public.cn_jour_ia() and cle = 'ia'), 0), 0)
$$;

-- Le client peut lire son propre solde (affichage « il vous reste X »).
create or replace function public.cn_ia_solde()
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object('restant', greatest(10 - coalesce((select n from public.cn_carnet_usage where user_id = auth.uid() and jour = public.cn_jour_ia() and cle = 'ia'), 0), 0), 'max', 10)
$$;
revoke all on function public.cn_ia_solde() from public, anon;
grant execute on function public.cn_ia_solde() to authenticated;

revoke all on function public.cn_carnet_quota(uuid, text, int, int) from public, anon, authenticated;
revoke all on function public.cn_demande_prendre(uuid, text, int) from public, anon, authenticated;
revoke all on function public.cn_demande_rendre(uuid, text) from public, anon, authenticated;
revoke all on function public.cn_demande_restant(uuid, text, int) from public, anon, authenticated;
grant execute on function public.cn_carnet_quota(uuid, text, int, int) to service_role;
grant execute on function public.cn_demande_prendre(uuid, text, int) to service_role;
grant execute on function public.cn_demande_rendre(uuid, text) to service_role;
grant execute on function public.cn_demande_restant(uuid, text, int) to service_role;
