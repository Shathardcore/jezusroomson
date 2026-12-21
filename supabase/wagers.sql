-- JEZUSROOMSON v3: server-refereed multiplayer matches and wagers. Run in the Supabase SQL editor AFTER
-- economy.sql (it alters its tables and replaces its wager functions), then run economy_seed.sql
-- (it fills jr_modes and jr_stake_levels). Safe to run again.
--
-- Why: before, the match host told the server who won (jr_settle), so a cheating host could pay any pot to
-- himself. Now nobody decides alone:
--   1. jr_open: one signed-in player registers the match: mode, stake (only the allowed sizes) and the
--      roster of account ids. A roster is 2..max players of that mode.
--   2. jr_stake: every roster member pays the stake (only within 45 s of the opening, before any result).
--      Only the account that signs the request can stake for itself.
--   3. jr_report: every staked player reports the winners (and the top half) as they saw it, from their
--      own referee (the client re-counts knockouts from the victims' own announcements, bounds damage per
--      weapon and tracks health, so a host lying about the score gets outvoted). Reports earlier than the
--      shortest plausible match of the mode are refused.
--   4. The server settles when one result has more than half of the staked players' votes. If all voted
--      and nobody has a majority, everyone is refunded. When the match's time runs out (mode max + 2 min)
--      the result with more than half of the votes that came wins; else refund.
--   5. The server also pays the multiplayer rewards (mp.win / mp.top / mp.play) to everyone who stayed
--      and reported; jr_earn refuses mp.* claims from the browser.
-- What this still can't stop: a majority of the players agreeing to lie together (collusion), since there
-- is no server simulation of the match.

create table if not exists jr_modes (
  mode text primary key,
  min_s integer not null,
  max_s integer not null,
  max_n integer not null
);
create table if not exists jr_stake_levels (amount integer primary key check (amount between 0 and 1000));
alter table jr_modes enable row level security;
alter table jr_stake_levels enable row level security;
drop policy if exists jr_modes_read on jr_modes;
create policy jr_modes_read on jr_modes for select using (true);
drop policy if exists jr_stake_levels_read on jr_stake_levels;
create policy jr_stake_levels_read on jr_stake_levels for select using (true);

alter table jr_matches
  add column if not exists roster uuid[] not null default '{}',
  add column if not exists ends_at timestamptz,
  add column if not exists outcome text,
  add column if not exists winners uuid[],
  add column if not exists pot integer;
alter table jr_stakes
  add column if not exists vote_win uuid[],
  add column if not exists vote_top uuid[],
  add column if not exists voted_at timestamptz,
  add column if not exists reward_src text,
  add column if not exists reward integer not null default 0;
create index if not exists jr_matches_open on jr_matches (created_at) where settled_at is null;
create index if not exists jr_stakes_uid on jr_stakes (uid);

-- the old trust-the-host functions go away
drop function if exists jr_settle(text, uuid[]);
drop function if exists jr_open(text, integer, text);

-- ---------------------------------------------------------------------------------------------
-- internal: give one account tokens for a source, with all the rules (caps, gap, plausible score, bests)
create or replace function jr__grant(u uuid, p_src text, p_score bigint default 0) returns json
language plpgsql security definer set search_path = public as $$
declare
  r jr_rules%rowtype;
  today date := (now() at time zone 'utc')::date;
  cnt integer; famsum integer; famcap integer; last timestamptz; prev bigint;
  got integer; isbest boolean := false; b integer;
begin
  insert into jr_wallet (uid) values (u) on conflict do nothing;
  select bal into b from jr_wallet where uid = u for update;
  select * into r from jr_rules where src = p_src;
  if not found then return json_build_object('got', 0, 'bal', b, 'why', 'bad'); end if;
  if r.max_score is not null and (p_score <= 0 or p_score > r.max_score) then
    return json_build_object('got', 0, 'bal', b, 'why', 'bad');
  end if;
  select n into cnt from jr_earned where uid = u and src = p_src and day = today;
  if coalesce(cnt, 0) >= r.cap_n then return json_build_object('got', 0, 'bal', b, 'why', 'cap'); end if;
  select at into last from jr_last where uid = u and src = p_src;
  if last is not null and last > now() - make_interval(secs => r.gap_s) then
    return json_build_object('got', 0, 'bal', b, 'why', 'fast');
  end if;
  got := r.amount;
  if r.max_score is not null then
    select score into prev from jr_best where uid = u and src = p_src;
    if prev is null or p_score > prev then
      isbest := true;
      got := got + r.bonus;
      insert into jr_best (uid, src, score) values (u, p_src, p_score)
        on conflict (uid, src) do update set score = excluded.score, at = now();
    end if;
  end if;
  select coalesce(sum(e.total), 0) into famsum from jr_earned e join jr_rules q on q.src = e.src
    where e.uid = u and e.day = today and q.fam = r.fam;
  select cap into famcap from jr_fams where fam = r.fam;
  got := greatest(0, least(got, coalesce(famcap, 0) - famsum));
  insert into jr_earned (uid, src, day, n, total) values (u, p_src, today, 1, got)
    on conflict (uid, src, day) do update set n = jr_earned.n + 1, total = jr_earned.total + got;
  insert into jr_last (uid, src, at) values (u, p_src, now()) on conflict (uid, src) do update set at = now();
  update jr_wallet set bal = bal + got where uid = u returning bal into b;
  if got > 0 then insert into jr_ledger (uid, delta, reason) values (u, got, 'earn:' || p_src); end if;
  return json_build_object('got', got, 'bal', b, 'best', isbest, 'why', case when got = 0 then 'cap' end);
end $$;

-- claim tokens for play (browser). Multiplayer rewards are paid by the referee only.
create or replace function jr_earn(p_src text, p_score bigint default 0) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := jr__me();
begin
  if exists (select 1 from jr_rules where src = p_src and fam = 'mp') then
    return json_build_object('got', 0, 'bal', (select bal from jr_wallet where uid = u), 'why', 'srv');
  end if;
  return jr__grant(u, p_src, p_score);
end $$;

-- internal: decide a match if its votes allow it (p_final = time is up, decide with what we have)
create or replace function jr__resolve(p_match text, p_final boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  m jr_matches%rowtype; n integer; nv integer; best uuid[]; bestc integer := 0;
  decided boolean := false; win uuid[] := '{}'; v_pot integer; share integer; s record; topc integer; src text; g json;
begin
  select * into m from jr_matches where id = p_match for update;
  if m.id is null or m.settled_at is not null then return; end if;
  select count(*), count(voted_at) into n, nv from jr_stakes where match = p_match;
  select vote_win, count(*) into best, bestc from jr_stakes where match = p_match and voted_at is not null
    group by vote_win order by count(*) desc limit 1;
  bestc := coalesce(bestc, 0);
  if bestc * 2 > n then decided := true;
  elsif nv = n or p_final then decided := nv > 0 and bestc * 2 > nv;
  else return; -- wait for more votes
  end if;
  if not decided then best := '{}'; end if;
  win := array(select uid from jr_stakes where match = p_match and uid = any (coalesce(best, '{}')) order by uid);
  select coalesce(sum(amount), 0) into v_pot from jr_stakes where match = p_match;

  if n >= 2 and cardinality(win) > 0 then
    share := v_pot / cardinality(win);
    for s in select uid from jr_stakes where match = p_match and uid = any (win) loop
      update jr_wallet set bal = bal + share where uid = s.uid;
      update jr_stakes set paid = share where match = p_match and uid = s.uid;
      if share > 0 then insert into jr_ledger (uid, delta, reason) values (s.uid, share, 'pot:' || p_match); end if;
    end loop;
    update jr_matches set outcome = 'win' where id = p_match;
  else
    for s in select uid, amount from jr_stakes where match = p_match loop
      update jr_wallet set bal = bal + s.amount where uid = s.uid;
      update jr_stakes set paid = s.amount where match = p_match and uid = s.uid;
      if s.amount > 0 then insert into jr_ledger (uid, delta, reason) values (s.uid, s.amount, 'refund:' || p_match); end if;
    end loop;
    update jr_matches set outcome = case when n < 2 then 'void' when nv = 0 then 'expired' else 'refund' end where id = p_match;
  end if;

  -- rewards for everyone who played it out (reported), only in real matches between people
  if n >= 2 then
    for s in select uid from jr_stakes where match = p_match and voted_at is not null loop
      if s.uid = any (win) then src := 'mp.win';
      else
        select count(*) into topc from jr_stakes where match = p_match and voted_at is not null and s.uid = any (vote_top);
        src := case when topc * 2 > nv then 'mp.top' else 'mp.play' end;
      end if;
      g := jr__grant(s.uid, src, 0);
      update jr_stakes set reward_src = src, reward = coalesce((g ->> 'got')::integer, 0) where match = p_match and uid = s.uid;
    end loop;
  end if;
  update jr_matches set settled_at = now(), winners = win, pot = v_pot where id = p_match;
end $$;

-- internal: settle matches whose time ran out (players left, crash). Old matches without ends_at: 30 min.
create or replace function jr__expire() returns void
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  for m in select id from jr_matches
    where settled_at is null and coalesce(ends_at, created_at + interval '30 minutes') < now()
    order by created_at limit 20 for update skip locked loop
    perform jr__resolve(m.id, true);
  end loop;
end $$;

-- balance + owned items (expiry first: it locks matches before wallets, like every function here)
create or replace function jr_state() returns json
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  perform jr__expire();
  u := jr__me();
  return json_build_object(
    'bal', (select bal from jr_wallet where uid = u),
    'owned', coalesce((select json_agg(item) from jr_owned where uid = u), '[]'::json));
end $$;

-- register a match: {ok, why}
create or replace function jr_open(p_match text, p_stake integer, p_mode text, p_roster uuid[]) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid; md jr_modes%rowtype; r uuid[];
begin
  perform jr__expire();
  u := jr__me();
  select * into md from jr_modes where mode = p_mode;
  if md.mode is null then return json_build_object('ok', false, 'why', 'mode'); end if;
  if not exists (select 1 from jr_stake_levels where amount = p_stake) then return json_build_object('ok', false, 'why', 'stake'); end if;
  if p_match is null or p_match !~ '^[A-Za-z0-9_.:-]{6,40}$' then return json_build_object('ok', false, 'why', 'id'); end if;
  r := array(select distinct x from unnest(coalesce(p_roster, '{}')) x where x is not null);
  if cardinality(r) < 2 or cardinality(r) > md.max_n or not (u = any (r)) then return json_build_object('ok', false, 'why', 'roster'); end if;
  if exists (select 1 from jr_matches where host = u and created_at > now() - interval '15 seconds') then
    return json_build_object('ok', false, 'why', 'fast');
  end if;
  insert into jr_matches (id, host, stake, mode, roster, ends_at)
    values (p_match, u, p_stake, p_mode, r, now() + make_interval(secs => md.max_s + 120))
    on conflict do nothing;
  if not found then return json_build_object('ok', false, 'why', 'taken'); end if;
  return json_build_object('ok', true);
end $$;

-- join a registered match and pay its stake: {ok, bal, why}
create or replace function jr_stake(p_match text) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m jr_matches%rowtype; b integer;
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select * into m from jr_matches where id = p_match for update;
  perform jr__me();
  select bal into b from jr_wallet where uid = u;
  if m.id is null then return json_build_object('ok', false, 'bal', b, 'why', 'none'); end if;
  if exists (select 1 from jr_stakes where match = p_match and uid = u) then return json_build_object('ok', true, 'bal', b); end if;
  if m.settled_at is not null or m.created_at < now() - interval '45 seconds'
    or exists (select 1 from jr_stakes where match = p_match and voted_at is not null) then
    return json_build_object('ok', false, 'bal', b, 'why', 'closed');
  end if;
  if not (u = any (m.roster)) then return json_build_object('ok', false, 'bal', b, 'why', 'roster'); end if;
  if b < m.stake then return json_build_object('ok', false, 'bal', b, 'why', 'funds'); end if;
  update jr_wallet set bal = bal - m.stake where uid = u returning bal into b;
  insert into jr_stakes (match, uid, amount) values (p_match, u, m.stake);
  if m.stake > 0 then insert into jr_ledger (uid, delta, reason) values (u, -m.stake, 'stake:' || p_match); end if;
  return json_build_object('ok', true, 'bal', b);
end $$;

-- my view of the result: winners + the top half (account ids). {ok, why}
create or replace function jr_report(p_match text, p_win uuid[], p_top uuid[]) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m jr_matches%rowtype; md jr_modes%rowtype; voted timestamptz; staked uuid[];
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select * into m from jr_matches where id = p_match for update;
  if m.id is null then return json_build_object('ok', false, 'why', 'none'); end if;
  if m.settled_at is not null then return json_build_object('ok', false, 'why', 'closed'); end if;
  select voted_at into voted from jr_stakes where match = p_match and uid = u;
  if not found then return json_build_object('ok', false, 'why', 'nostake'); end if;
  if voted is not null then return json_build_object('ok', true); end if;
  select * into md from jr_modes where mode = m.mode;
  if now() < m.created_at + make_interval(secs => coalesce(md.min_s, 60)) then return json_build_object('ok', false, 'why', 'early'); end if;
  staked := array(select uid from jr_stakes where match = p_match);
  update jr_stakes set
    vote_win = array(select distinct x from unnest(coalesce(p_win, '{}')) x where x = any (staked) order by x),
    vote_top = array(select distinct x from unnest(coalesce(p_top, '{}')) x where x = any (m.roster) order by x limit 8),
    voted_at = now()
    where match = p_match and uid = u;
  perform jr__resolve(p_match, false);
  return json_build_object('ok', true);
end $$;

-- how a match ended for me: {settled, outcome, stake, paid, src, reward, bal}
create or replace function jr_result(p_match text) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); m jr_matches%rowtype; s jr_stakes%rowtype;
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  perform jr__expire();
  select * into m from jr_matches where id = p_match;
  select * into s from jr_stakes where match = p_match and uid = u;
  return json_build_object('settled', m.settled_at is not null, 'outcome', m.outcome, 'stake', s.amount,
    'paid', s.paid, 'src', s.reward_src, 'reward', s.reward, 'bal', (select bal from jr_wallet where uid = u));
end $$;

revoke all on function jr__grant(uuid, text, bigint) from public, anon, authenticated;
revoke all on function jr__resolve(text, boolean) from public, anon, authenticated;
revoke all on function jr__expire() from public, anon, authenticated;
revoke execute on function jr_state(), jr_earn(text, bigint), jr_open(text, integer, text, uuid[]), jr_stake(text), jr_report(text, uuid[], uuid[]), jr_result(text) from public, anon;
grant execute on function jr_state(), jr_earn(text, bigint), jr_open(text, integer, text, uuid[]), jr_stake(text), jr_report(text, uuid[], uuid[]), jr_result(text) to authenticated;
