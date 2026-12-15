-- Accès serveur aux clés Gemini du coffre (Supabase Vault). Aucune clé n'est écrite dans le dépôt.
-- Ajouter une clé : select vault.create_secret('<CLE>', 'cn_gemini_16', 'Clé Gemini Cahier numérique');
-- Les comptes démo (cn_demo_comptes) ne reçoivent jamais ces clés.
create or replace function public.cn_gemini_cles(p_user uuid)
returns setof text language sql security definer set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s
  where s.name like 'cn\_gemini\_%'
    and not exists (select 1 from public.cn_demo_comptes d where d.user_id = p_user)
  order by s.name
$$;
revoke all on function public.cn_gemini_cles(uuid) from public, anon, authenticated;
grant execute on function public.cn_gemini_cles(uuid) to service_role;
