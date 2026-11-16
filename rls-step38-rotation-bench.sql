-- rls-step38-rotation-bench.sql
-- Rotation Top 6 rules, switchable back to Classic at any time.
-- bench_order holds the alliances that are not in this month's selection list.
-- They keep their reps and colours and still show in state_alliances, so the
-- public minister form keeps listing them.
-- rot_rules holds the rule mode: classic or top6, the first week of top6, and a
-- copy of the classic Top and Bot lists so "Back to Classic" can restore them.
-- Empty rot_rules means Classic, the same behaviour as today.
-- Policies and grants are unchanged: rotation_state is already super admin write only,
-- and the audit trigger on rotation_state already covers these columns.
--
-- Run once in the Supabase SQL editor after rls-step37, then run the VERIFY query at the bottom and paste the ROWS back.

-- ─────────────────────────────────────────────
-- 1. New columns
-- ─────────────────────────────────────────────
alter table rotation_state
  add column if not exists bench_order jsonb not null default '[]'::jsonb;

alter table rotation_state
  add column if not exists rot_rules jsonb;

-- ─────────────────────────────────────────────
-- 2. state_alliances also lists the bench, after Top and Bot
-- ─────────────────────────────────────────────
create or replace function state_alliances()
returns table (alliance text, color text)
language sql security definer stable
set search_path = public
as $$
  select a.tag, coalesce(c.color, '#a3b3c2')
  from rotation_state r
  cross join lateral (
    select t.tag, t.ord from jsonb_array_elements_text(coalesce(to_jsonb(r.top4_order), '[]'::jsonb)) with ordinality as t(tag, ord)
    union all
    select t.tag, 100 + t.ord from jsonb_array_elements_text(coalesce(to_jsonb(r.bot5_order), '[]'::jsonb)) with ordinality as t(tag, ord)
    union all
    select t.tag, 200 + t.ord from jsonb_array_elements_text(coalesce(to_jsonb(r.bench_order), '[]'::jsonb)) with ordinality as t(tag, ord)
  ) a
  left join alliance_colors c on c.alliance = a.tag
  where r.id = 1
  order by a.ord;
$$;

revoke all on function state_alliances() from public;
grant execute on function state_alliances() to anon, authenticated;

-- ─────────────────────────────────────────────
-- VERIFY: run these and paste the ROWS back
-- ─────────────────────────────────────────────
-- expect 2 rows: bench_order jsonb NO, rot_rules jsonb YES
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'rotation_state'
  and column_name in ('bench_order', 'rot_rules')
order by column_name;

-- expect the alliances exactly as Rotation shows them today, same order, nothing missing
select alliance, color from state_alliances();
