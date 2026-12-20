-- Leaderboards for JEZUSROOMSON v3 (one board per menu record; ids in src/game/boards.ts).
-- Run once in the Supabase SQL editor, then paste supabase/boards_seed.sql (`npm run boards:sql`).
-- Only signed-in players post (jr_post); anyone can read a board (jr_board).
-- Scores are integers: points / counts as is, times (kind 'lo') in tenths of a second.

create table if not exists jr_boards (
  board text primary key,
  kind text not null check (kind in ('hi', 'lo', 'count')),
  min_score bigint not null default 0,
  max_score bigint not null,
  step integer not null default 0
);
create table if not exists jr_lb (
  uid uuid not null references auth.users on delete cascade,
  board text not null references jr_boards on delete cascade,
  score bigint not null,
  name text not null,
  at timestamptz not null default now(),
  primary key (uid, board)
);
create index if not exists jr_lb_board_score on jr_lb (board, score);

alter table jr_boards enable row level security;
alter table jr_lb enable row level security;
drop policy if exists jr_boards_read on jr_boards;
create policy jr_boards_read on jr_boards for select using (true);
-- no direct reads of jr_lb (account ids stay private): use jr_board()

-- display name of the caller: own nick, else the provider's name (never the e-mail)
create or replace function jr__name(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select left(coalesce(nullif(trim(m->>'nick'), ''), nullif(trim(m->>'name'), ''), nullif(trim(m->>'full_name'), ''), 'Игрок'), 16)
  from (select raw_user_meta_data as m from auth.users where id = u) x
$$;

-- post my score: kept only when better than my previous one (counters: when bigger, growth limited)
create or replace function jr_post(p_board text, p_score bigint) returns json
language plpgsql security definer set search_path = public as $$
declare
  u uuid := auth.uid();
  b jr_boards%rowtype;
  prev jr_lb%rowtype;
  better boolean;
begin
  if u is null then raise exception 'auth'; end if;
  select * into b from jr_boards where board = p_board;
  if not found then raise exception 'board'; end if;
  if p_score < b.min_score or p_score > b.max_score then return json_build_object('ok', false, 'why', 'range'); end if;
  select * into prev from jr_lb where uid = u and board = p_board;
  if not found then
    if b.kind = 'count' and p_score > 200 then return json_build_object('ok', false, 'why', 'rate'); end if;
    insert into jr_lb (uid, board, score, name) values (u, p_board, p_score, jr__name(u));
    return json_build_object('ok', true, 'best', true);
  end if;
  better := case b.kind when 'lo' then p_score < prev.score else p_score > prev.score end;
  if better and b.kind = 'count'
     and p_score > prev.score + 1 + floor(extract(epoch from now() - prev.at) / 60 * b.step) then
    return json_build_object('ok', false, 'why', 'rate');
  end if;
  if better and now() - prev.at < interval '3 seconds' then return json_build_object('ok', false, 'why', 'gap'); end if;
  update jr_lb set name = jr__name(u),
    score = case when better then p_score else score end,
    at = case when better then now() else at end
    where uid = u and board = p_board;
  return json_build_object('ok', true, 'best', better);
end $$;

-- top N of a board + the caller's own place (if signed in and on the board)
create or replace function jr_board(p_board text, p_n integer default 20) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  u uuid := auth.uid();
  k text;
  res json;
begin
  select kind into k from jr_boards where board = p_board;
  if k is null then raise exception 'board'; end if;
  with r as (
    select uid, name, score, at,
      rank() over (order by case when k = 'lo' then score else -score end, at) as pos
    from jr_lb where board = p_board
  )
  select json_build_object(
    'kind', k,
    'total', (select count(*) from r),
    'top', coalesce((select json_agg(json_build_object('r', pos, 'n', name, 's', score, 'me', uid = u) order by pos)
                     from (select * from r order by pos limit least(greatest(p_n, 1), 50)) t), '[]'::json),
    'me', (select json_build_object('r', pos, 's', score) from r where uid = u)
  ) into res;
  return res;
end $$;

revoke execute on function jr__name(uuid) from public, anon, authenticated;
revoke execute on function jr_post(text, bigint), jr_board(text, integer) from public;
grant execute on function jr_post(text, bigint) to authenticated;
grant execute on function jr_board(text, integer) to anon, authenticated;
