-- PREPARED, NOT YET APPLIED ANYWHERE (including staging) -- per this round's directive to
-- "prepare a safe privilege-hardening fix if warranted," not to apply anything beyond the
-- explicitly authorized migrations 021-026. Needs its own explicit go-ahead before running.
--
-- Investigated Supabase's own security advisor flagging `public.rls_auto_enable()` as a
-- SECURITY DEFINER function executable by anon/authenticated. Confirmed live against staging
-- (not assumed): it is an EVENT TRIGGER function (`returns event_trigger`) -- calling it directly,
-- exactly what an anon/authenticated RPC call would do, fails immediately with Postgres's own
-- "trigger functions can only be called as triggers" (error 0A000). It is NOT exploitable as a
-- privilege-escalation vector; its real logic (auto-enabling RLS on newly created tables) only
-- ever runs when Postgres itself invokes it as a genuine DDL event trigger, which anon/
-- authenticated cannot trigger (they have no CREATE privilege on the public schema).
--
-- This function predates this engagement's own migration files -- it does not appear in any
-- 001-020 migration, so it was created directly against the project (staging bootstrap or a
-- Supabase-platform default). Revoking its public EXECUTE grant is purely defensive hardening
-- (the grant currently serves no legitimate purpose -- nothing should ever call this directly) --
-- zero functional risk, since the function already cannot do anything when called this way.

revoke execute on function public.rls_auto_enable() from anon;
revoke execute on function public.rls_auto_enable() from authenticated;
revoke execute on function public.rls_auto_enable() from public;

-- Rollback (restores today's observed state exactly):
--   grant execute on function public.rls_auto_enable() to anon;
--   grant execute on function public.rls_auto_enable() to authenticated;
