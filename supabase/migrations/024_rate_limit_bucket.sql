-- Distributed (cross-Vercel-instance) rate limiting, reusing the Supabase Postgres connection
-- every other durable pattern in this codebase already depends on -- no new infrastructure,
-- credential, or third-party service (Redis/Upstash/etc.) needed. Checked this round: no such
-- package or env var exists anywhere in this repo, so Postgres is genuinely the only durable,
-- cross-instance-safe backend already available to build this on, and it's a perfectly fine one
-- at this traffic scale (a handful of requests per route per minute, not a high-throughput API).
--
-- Fixed-window counter, not a sliding window or token bucket -- a deliberate simplification: this
-- is ABUSE MITIGATION (stop a script from hammering the contact form or brute-forcing the admin
-- password), not a security boundary with a precise guarantee. A fixed window allows up to 2x the
-- stated limit across a window boundary in the worst case; that's an acceptable, well-understood
-- tradeoff for this purpose, not a bug.
create table if not exists "RateLimitBucket" (
  key text not null,
  "windowStart" timestamptz not null,
  count integer not null default 0,
  primary key (key, "windowStart")
);

-- Old windows for inactive keys accumulate rows indefinitely -- at this traffic scale the table
-- stays small regardless (one row per distinct key per window actually hit), so no cleanup job is
-- wired up this round. This index is what a future cleanup ("delete where windowStart < now() -
-- interval '1 day'") would use; deliberately prepared, not activated, same posture as
-- ChitChatsShippingQuote_cleanup_idx (010_chit_chats_shipping_quotes.sql).
create index if not exists "RateLimitBucket_windowStart_idx" on "RateLimitBucket" ("windowStart");

alter table "RateLimitBucket" enable row level security;

-- Single atomic UPSERT-and-count, SECURITY INVOKER (default) -- callable only by service_role, the
-- same posture as every other RPC in this schema. p_now defaults to the real clock but can be
-- overridden for deterministic tests (pglite) without needing to fake Postgres's own now().
create function check_rate_limit(
  p_key text,
  p_max_count integer,
  p_window_seconds integer,
  p_now timestamptz default now()
)
returns table (
  allowed boolean,
  current_count integer,
  window_start timestamptz,
  retry_after_seconds integer
)
language plpgsql
as $$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  -- Buckets p_now into the current fixed window: e.g. with a 60s window, 14:32:07 and 14:32:53
  -- both land in the window starting at 14:32:00.
  v_window_start := to_timestamp(floor(extract(epoch from p_now) / p_window_seconds) * p_window_seconds);

  insert into "RateLimitBucket" (key, "windowStart", count)
  values (p_key, v_window_start, 1)
  on conflict (key, "windowStart") do update set count = "RateLimitBucket".count + 1
  returning count into v_count;

  return query select
    v_count <= p_max_count,
    v_count,
    v_window_start,
    greatest(0, ceil(extract(epoch from (v_window_start + (p_window_seconds || ' seconds')::interval - p_now)))::integer);
end;
$$;

revoke all on function check_rate_limit(text, integer, integer, timestamptz) from public;
revoke all on function check_rate_limit(text, integer, integer, timestamptz) from anon;
revoke all on function check_rate_limit(text, integer, integer, timestamptz) from authenticated;
grant execute on function check_rate_limit(text, integer, integer, timestamptz) to service_role;

alter function check_rate_limit(text, integer, integer, timestamptz) set search_path = public, pg_temp;

-- Rollback:
--   drop function if exists check_rate_limit(text, integer, integer, timestamptz);
--   drop table if exists "RateLimitBucket";
