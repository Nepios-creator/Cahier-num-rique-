-- Cahier numérique : Claude réservé aux abonnements payés à partir du 1er janvier 2027,
-- 10 appels par jour et par utilisateur, remise à zéro à 6 h (Kinshasa).
-- Additif. À exécuter dans le SQL Editor du projet pivaqcvrzwxplqtznliw.

create table if not exists public.cn_claude_jour (
  user_id uuid not null,
  jour    date not null,
  n       int  not null default 0,
  primary key (user_id, jour)
);
alter table public.cn_claude_jour enable row level security;

-- La « journée » commence à 6 h, heure de Kinshasa.
create or replace function public.cn_claude_date()
returns date language sql stable as $$
  select ((now() at time zone 'Africa/Kinshasa') - interval '6 hours')::date;
$$;

-- Éligible : paiement Cahier confirmé depuis le 01/01/2027 et encore en cours.
-- Essais, démos, comptes offerts et anciens abonnements n'ont pas un tel paiement.
create or replace function public.cn_claude_abonne(p_user uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare r record; fin timestamptz;
begin
  for r in
    select completed_at, months from cn_fondeka_payments
     where user_id = p_user and status = 'completed' and espace = 'cahier' and amount > 0
       and completed_at >= timestamptz '2027-01-01 00:00:00+01'
     order by completed_at
  loop
    fin := greatest(coalesce(fin, r.completed_at), r.completed_at) + make_interval(days => 30 * r.months);
  end loop;
  return coalesce(fin > now(), false);
end $$;

-- -2 = pas éligible ; -1 = limite atteinte ; sinon numéro de l'appel du jour.
create or replace function public.cn_claude_prendre(p_user uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not public.cn_claude_abonne(p_user) then return -2; end if;
  insert into cn_claude_jour(user_id, jour, n) values (p_user, public.cn_claude_date(), 1)
  on conflict (user_id, jour)
  do update set n = cn_claude_jour.n + 1 where cn_claude_jour.n < 10
  returning n into v;
  return coalesce(v, -1);
end $$;

-- -2 = pas éligible ; sinon nombre d'appels restants aujourd'hui.
create or replace function public.cn_claude_restant(p_user uuid)
returns int language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cn_claude_abonne(p_user) then return -2; end if;
  return greatest(10 - coalesce((select n from cn_claude_jour
    where user_id = p_user and jour = public.cn_claude_date()), 0), 0);
end $$;

create or replace function public.cn_claude_rendre(p_user uuid)
returns void language sql security definer set search_path = public as $$
  update cn_claude_jour set n = greatest(n - 1, 0)
   where user_id = p_user and jour = public.cn_claude_date();
$$;

revoke all on function public.cn_claude_abonne(uuid)  from public, anon, authenticated;
revoke all on function public.cn_claude_prendre(uuid) from public, anon, authenticated;
revoke all on function public.cn_claude_restant(uuid) from public, anon, authenticated;
revoke all on function public.cn_claude_rendre(uuid)  from public, anon, authenticated;
grant execute on function public.cn_claude_abonne(uuid)  to service_role;
grant execute on function public.cn_claude_prendre(uuid) to service_role;
grant execute on function public.cn_claude_restant(uuid) to service_role;
grant execute on function public.cn_claude_rendre(uuid)  to service_role;

notify pgrst, 'reload schema';
