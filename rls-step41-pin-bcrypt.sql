-- step41: PINs stored as bcrypt (security scan 17 Dec 2026, finding 2).
--
-- Until now players.pin held the plain SHA-256 of the 6-digit PIN: a leaked table
-- (or a backup) turns back into every PIN in seconds. Same method as State 3044:
-- the app keeps sending the SHA-256 (no site change), the database stores
-- bcrypt(sha256, own salt, cost 10) and only the login function may compare.
--
-- Run in two parts, with the new login function deployed in between, so nobody
-- is locked out for a moment:
--   PART A  -> deploy edge-functions/login (v5, uses check_pin) -> PART B
-- VERIFY queries at the end.

-- ═════════════════════════════ PART A ═════════════════════════════
-- check_pin understands both formats while the rows are being converted.
create or replace function public.check_pin(p_name text, p_hash text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce((
    select case
             when p.pin like '$2%' then p.pin = extensions.crypt(p_hash, p.pin)
             when p.pin ~ '^[a-f0-9]{64}$' then p.pin = lower(p_hash)
             else false
           end
      from players p where p.name = p_name), false);
$$;
revoke all on function public.check_pin(text, text) from public, anon, authenticated;
grant execute on function public.check_pin(text, text) to service_role;

-- ═════════════════════════════ PART B ═════════════════════════════
begin;

-- Every new or changed PIN (signup insert, admin_reset_pin, own update) arrives
-- as a SHA-256 hex and is turned into bcrypt here. Anything else is refused,
-- so nobody can plant a hash of their own.
create or replace function public.players_pin_bcrypt() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.pin ~ '^[a-f0-9]{64}$' then
    new.pin := extensions.crypt(new.pin, extensions.gen_salt('bf', 10));
  elsif tg_op = 'UPDATE' and new.pin = old.pin then
    null;
  else
    raise exception 'Bad PIN format';
  end if;
  return new;
end;
$$;
revoke all on function public.players_pin_bcrypt() from public, anon, authenticated;
drop trigger if exists players_pin_bcrypt on public.players;
create trigger players_pin_bcrypt before insert or update of pin on public.players
  for each row execute function public.players_pin_bcrypt();

-- Convert the existing rows (the trigger does the work; audit_log gets
-- "PIN changed" by system for each, the value itself is never logged).
update public.players set pin = pin where pin ~ '^[a-f0-9]{64}$';

-- Only bcrypt from now on.
create or replace function public.check_pin(p_name text, p_hash text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce((select p.pin like '$2%' and p.pin = extensions.crypt(p_hash, p.pin)
                     from players p where p.name = p_name), false);
$$;
revoke all on function public.check_pin(text, text) from public, anon, authenticated;
grant execute on function public.check_pin(text, text) to service_role;

commit;

-- ═════════════════════════════ VERIFY ═════════════════════════════
-- 1. every PIN is bcrypt, none left as SHA-256
-- select count(*) total, count(*) filter (where pin like '$2%') bcrypt,
--        count(*) filter (where pin ~ '^[a-f0-9]{64}$') sha from players;
-- 2. only the service role may call check_pin
-- select has_function_privilege('anon','public.check_pin(text,text)','execute') anon,
--        has_function_privilege('authenticated','public.check_pin(text,text)','execute') auth,
--        has_function_privilege('service_role','public.check_pin(text,text)','execute') service;
-- 3. anon still cannot read the pin column
-- select has_column_privilege('anon','public.players','pin','select');
