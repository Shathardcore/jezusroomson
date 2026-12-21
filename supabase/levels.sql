-- Player-made levels from the city workshop (race tracks, plane rings, laser puzzles).
-- Run once in the Supabase SQL editor. Signed-in players share (jr_level_put), anyone browses (jr_levels).
create table if not exists jr_levels (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('track', 'rings', 'laser')),
  name text not null,
  author text not null,
  data jsonb not null,
  plays integer not null default 0,
  at timestamptz not null default now()
);
create index if not exists jr_levels_kind_at on jr_levels (kind, at desc);
alter table jr_levels enable row level security;
-- no direct access: the functions below only

-- share (or update my own with the same name): at most 30 levels per player, 12 KB each
create or replace function jr_level_put(p_kind text, p_name text, p_data jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare
  u uuid := auth.uid();
  n text := left(trim(p_name), 32);
  lid uuid;
begin
  if u is null then raise exception 'auth'; end if;
  if p_kind not in ('track', 'rings', 'laser') then return json_build_object('ok', false, 'why', 'kind'); end if;
  if n = '' or length(p_data::text) > 12000 then return json_build_object('ok', false, 'why', 'size'); end if;
  select id into lid from jr_levels where uid = u and kind = p_kind and name = n;
  if found then
    update jr_levels set data = p_data, author = jr__name(u), at = now() where id = lid;
  else
    if (select count(*) from jr_levels where uid = u) >= 30 then return json_build_object('ok', false, 'why', 'limit'); end if;
    if exists (select 1 from jr_levels where uid = u and at > now() - interval '20 seconds') then return json_build_object('ok', false, 'why', 'rate'); end if;
    insert into jr_levels (uid, kind, name, author, data) values (u, p_kind, n, jr__name(u), p_data) returning id into lid;
  end if;
  return json_build_object('ok', true, 'id', lid);
end $$;

-- newest 40 levels of a kind (most played first among equals is not needed: plays shown)
create or replace function jr_levels(p_kind text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', id, 'name', name, 'author', author, 'data', data, 'plays', plays, 'mine', uid = auth.uid()) order by at desc), '[]'::json)
  from (select * from jr_levels where kind = p_kind order by at desc limit 40) x
$$;

create or replace function jr_level_play(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update jr_levels set plays = plays + 1 where id = p_id
$$;

create or replace function jr_level_del(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from jr_levels where id = p_id and uid = auth.uid()
$$;

grant execute on function jr_level_put(text, text, jsonb), jr_level_del(uuid) to authenticated;
grant execute on function jr_levels(text), jr_level_play(uuid) to anon, authenticated;
