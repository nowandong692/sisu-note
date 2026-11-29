-- 021: 공개 범위. 다른 궁사에게 무엇을 보일지 궁사마다 정한다
-- * 항목: 소속 활터(vis_range), 단(vis_dan), 등급·칭호(vis_grade), 순별 기록(vis_ends), 습사 시각(vis_time)
-- * 단계: 'all' 전체, 'club' 소속 활터가 같은 궁사만, 'none' 나만. 기본은 모두 'all'
-- * 닉네임과 기간 합계(순, 관중)는 늘 보인다. 랭킹이 이 숫자로 정해지기 때문이다. 이것까지 숨기려면 랭킹 참여를 그만둔다
-- * 숨김은 서버가 한다: period_totals, shared_memo_list, memo_comment_list가 보는 사람에게 허락되지 않은 값을 비워(null) 돌려준다.
--   우리 활터 글 거르기는 서버 안의 활터 이름을 그대로 써서 지금처럼 동작한다.
-- * my_visibility: 내 공개 범위를 읽는다. 새 기기에서 복구하면 서버에 둔 값을 받아 온다.
-- * archer_record: 기록 창용. 합계와 머리글(활터·단·등급·칭호), 순별 기록과 저장 시각을 공개 범위에 맞춰 돌려준다.
-- * archer_ends(예전 앱용)는 순별 기록이 전체 공개가 아니면 아무것도 돌려주지 않고, 습사 시각이 전체 공개가 아니면 시각을 그날 0시로 돌려준다.
-- 여러 번 실행해도 괜찮다. 015, 020을 먼저 실행해야 한다.

begin;

alter table public.archers add column if not exists vis_range text not null default 'all';
alter table public.archers add column if not exists vis_dan text not null default 'all';
alter table public.archers add column if not exists vis_grade text not null default 'all';
alter table public.archers add column if not exists vis_ends text not null default 'all';
alter table public.archers add column if not exists vis_time text not null default 'all';
alter table public.archers drop constraint if exists vis_levels;
alter table public.archers add constraint vis_levels check (
  vis_range in ('all', 'club', 'none') and vis_dan in ('all', 'club', 'none') and vis_grade in ('all', 'club', 'none')
  and vis_ends in ('all', 'club', 'none') and vis_time in ('all', 'club', 'none'));

-- 보는 사람(p_viewer, 소속 p_viewer_club)이 이 궁사(p_target, 소속 p_target_club)의 p_level 항목을 볼 수 있는지
create or replace function public._vis_ok(p_level text, p_viewer uuid, p_viewer_club text, p_target uuid, p_target_club text) returns boolean
language sql immutable as $$
  select p_viewer is not distinct from p_target and p_viewer is not null
      or p_level = 'all'
      or (p_level = 'club' and p_viewer_club is not null and p_target_club is not null and lower(p_viewer_club) = lower(p_target_club))
$$;

-- 내 공개 범위 올리기
create or replace function public.set_visibility(p_key text, p_range text, p_dan text, p_grade text, p_ends text, p_time text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  update archers set vis_range = p_range, vis_dan = p_dan, vis_grade = p_grade, vis_ends = p_ends, vis_time = p_time
  where id = _archer(p_key);
end $$;

-- 내 공개 범위 읽기 (새 기기에서 복구했을 때 서버에 둔 값을 받아 온다)
create or replace function public.my_visibility(p_key text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('range', vis_range, 'dan', vis_dan, 'grade', vis_grade, 'ends', vis_ends, 'time', vis_time)
  from archers where id = _archer(p_key)
$$;

-- 랭킹: 공개 범위에 맞춰 활터·단·등급·칭호를 비운다 (나머지는 015와 같다)
create or replace function public.period_totals(p_period text, p_date date, p_key text default null)
returns table (nickname text, range_name text, dan int, ends int, hits int, seq boolean[], me boolean, grade int, title text)
language sql stable security definer set search_path = public, extensions as $$
  with me as (
    select a.id, a.range_name from archers a where p_key is not null and a.key_hash = digest(p_key, 'sha256')
  ), span as (
    select case p_period
      when 'day' then p_date
      when 'week' then p_date - ((extract(isodow from p_date)::int) - 1)
      else date_trunc('month', p_date)::date end as d0,
    case p_period
      when 'day' then p_date
      when 'week' then p_date - ((extract(isodow from p_date)::int) - 1) + 6
      else (date_trunc('month', p_date) + interval '1 month - 1 day')::date end as d1
  ), picked as (
    select e.archer_id, e.hits, e.day, e.recorded_at from ends e, span where e.day between span.d0 and span.d1
  ), agg as (
    select archer_id, count(*)::int as shots, (count(*) filter (where h))::int as hits,
      (array_agg(h order by day, recorded_at, i))[1:50] as seq
    from picked, unnest(hits) with ordinality as u(h, i)
    group by archer_id
  )
  select a.nickname,
         case when _vis_ok(a.vis_range, me.id, me.range_name, a.id, a.range_name) then a.range_name end,
         case when _vis_ok(a.vis_dan, me.id, me.range_name, a.id, a.range_name) then a.dan::int end,
         g.shots / 5, g.hits, g.seq,
         (me.id is not null and a.id = me.id),
         case when _vis_ok(a.vis_grade, me.id, me.range_name, a.id, a.range_name) then a.grade::int end,
         case when _vis_ok(a.vis_grade, me.id, me.range_name, a.id, a.range_name) then a.title end
  from agg g join archers a on a.id = g.archer_id left join me on true
  where p_period in ('day', 'week', 'month')
    and (not a.hidden or a.id is not distinct from me.id)
$$;

-- 기록 창: 궁사 한 명의 한 기간 기록을 공개 범위에 맞춰 돌려준다
-- 돌려주는 것: {nickname, range_name, dan, grade, title, ends, hits, ends_hidden, time_hidden, list: [{day, at, hits}]}
--  * ends, hits: 기간 합계 (늘 보인다)
--  * 순별 기록을 못 보면 list의 hits가 null, 습사 시각을 못 보면 at이 null. 둘 다 못 보면 list가 비어 있다
-- 없는 궁사나 관리자가 숨긴 궁사면 null
create or replace function public.archer_record(p_nickname text, p_period text, p_date date, p_key text default null) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  with me as (
    select a.id, a.range_name from archers a where p_key is not null and a.key_hash = digest(p_key, 'sha256')
  ), t as (
    select a.*, _vis_ok(a.vis_ends, me.id, me.range_name, a.id, a.range_name) as see_ends,
           _vis_ok(a.vis_time, me.id, me.range_name, a.id, a.range_name) as see_time,
           me.id as me_id, me.range_name as me_club
    from archers a left join me on true
    where lower(a.nickname) = lower(p_nickname) and (not a.hidden or a.id is not distinct from me.id)
      and p_period in ('day', 'week', 'month')
  ), span as (
    select case p_period
      when 'day' then p_date
      when 'week' then p_date - ((extract(isodow from p_date)::int) - 1)
      else date_trunc('month', p_date)::date end as d0,
    case p_period
      when 'day' then p_date
      when 'week' then p_date - ((extract(isodow from p_date)::int) - 1) + 6
      else (date_trunc('month', p_date) + interval '1 month - 1 day')::date end as d1
  ), es as (
    select e.day, e.recorded_at, e.hits from ends e, t, span
    where e.archer_id = t.id and e.day between span.d0 and span.d1
    order by e.day, e.recorded_at
    limit 1500
  )
  select jsonb_build_object(
    'nickname', t.nickname,
    'range_name', case when _vis_ok(t.vis_range, t.me_id, t.me_club, t.id, t.range_name) then t.range_name end,
    'dan', case when _vis_ok(t.vis_dan, t.me_id, t.me_club, t.id, t.range_name) then t.dan end,
    'grade', case when _vis_ok(t.vis_grade, t.me_id, t.me_club, t.id, t.range_name) then t.grade end,
    'title', case when _vis_ok(t.vis_grade, t.me_id, t.me_club, t.id, t.range_name) then t.title end,
    'ends', (select count(*) from es),
    'hits', coalesce((select sum((select count(*) from unnest(es.hits) h where h)) from es), 0),
    'ends_hidden', not t.see_ends,
    'time_hidden', not t.see_time,
    'list', case when t.see_ends or t.see_time then coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', es.day,
        'at', case when t.see_time then es.recorded_at end,
        'hits', case when t.see_ends then to_jsonb(es.hits) end) order by es.day, es.recorded_at)
      from es), '[]'::jsonb) else '[]'::jsonb end)
  from t
$$;

-- 예전 앱의 기록 창: 순별 기록이 전체 공개일 때만, 습사 시각이 전체 공개가 아니면 그날 0시로 (나머지는 003과 같다)
create or replace function public.archer_ends(p_nickname text, p_period text, p_date date)
returns table (day date, recorded_at timestamptz, hits boolean[])
language sql stable security definer set search_path = public, extensions as $$
  with span as (
    select case p_period
      when 'day' then p_date
      when 'week' then p_date - ((extract(isodow from p_date)::int) - 1)
      else date_trunc('month', p_date)::date end as d0,
    case p_period
      when 'day' then p_date
      when 'week' then p_date - ((extract(isodow from p_date)::int) - 1) + 6
      else (date_trunc('month', p_date) + interval '1 month - 1 day')::date end as d1
  )
  select e.day,
         case when a.vis_time = 'all' then e.recorded_at else (e.day::timestamp at time zone 'Asia/Seoul') end,
         e.hits
  from ends e join archers a on a.id = e.archer_id, span
  where lower(a.nickname) = lower(p_nickname) and not a.hidden and a.vis_ends = 'all'
    and e.day between span.d0 and span.d1
    and p_period in ('day', 'week', 'month')
  order by e.day, e.recorded_at
  limit 1500
$$;

-- 공개 메모 목록: 공개 범위에 맞춰 활터·단·등급을 비운다 (나머지는 020과 같다)
drop function if exists public.shared_memo_list(text, text, bigint, int);
create function public.shared_memo_list(p_key text default null, p_filter text default 'all', p_before bigint default null, p_limit int default 30)
returns table (id bigint, nickname text, range_name text, dan int, day date, end_no int, hits boolean[], tags text[], memo text, scope text,
               created_at timestamptz, updated_at timestamptz, mine boolean, comments int, last_comment bigint,
               kind text, ends int, hit_count int, reactions jsonb, my_reactions text[], reaction_last jsonb, report_hidden boolean, grade int)
language plpgsql stable security definer set search_path = public, extensions as $fn$
declare
  me_id uuid;
  me_club text;
  me_range text;
  cond text;
begin
  if p_key is not null then
    select a.id, lower(a.range_name), a.range_name into me_id, me_club, me_range from archers a where a.key_hash = digest(p_key, 'sha256');
  end if;
  case coalesce(p_filter, 'all')
    when 'all' then
      cond := case when me_id is null then 'not a.hidden and m.scope = ''all'''
        else format('m.archer_id = %L or (not a.hidden and (m.scope = ''all''%s))', me_id,
          case when me_club is null then '' else format(' or lower(a.range_name) = %L', me_club) end) end;
    when 'club' then
      if me_club is null then return; end if;
      cond := format('lower(a.range_name) = %L and (m.archer_id = %L or not a.hidden)', me_club, me_id);
    when 'mine' then
      if me_id is null then return; end if;
      cond := format('m.archer_id = %L', me_id);
    else return;
  end case;
  return query execute format($q$
    with page as materialized (
      select m.id from shared_memos m join archers a on a.id = m.archer_id
      where (%s) and m.id < %s
        and (m.archer_id is not distinct from $1 or not _memo_report_hidden(m.id))
      order by m.id desc
      limit $2
    )
    select m.id, a.nickname,
           case when _vis_ok(a.vis_range, $1, $3, a.id, a.range_name) then a.range_name end,
           case when _vis_ok(a.vis_dan, $1, $3, a.id, a.range_name) then a.dan::int end,
           m.day, m.end_no::int, m.hits, m.tags, m.memo, m.scope,
           m.created_at, m.updated_at, ($1 is not null and m.archer_id = $1), cc.n, cc.last,
           m.kind, m.ends::int, m.hit_count::int,
           _memo_reaction_counts(m.id, $1),
           coalesce((select array_agg(r.kind order by r.kind) from memo_reactions r where r.memo_id = m.id and r.archer_id = $1), '{}'),
           case when m.archer_id = $1 then (
             select coalesce(jsonb_object_agg(t.kind, t.last), '{}'::jsonb) from (
               select r.kind, max(r.seq) as last from memo_reactions r join archers ra on ra.id = r.archer_id
               where r.memo_id = m.id and not ra.hidden group by r.kind
             ) t) end,
           (m.archer_id is not distinct from $1 and _memo_report_hidden(m.id)),
           case when _vis_ok(a.vis_grade, $1, $3, a.id, a.range_name) then m.grade::int end
    from page p
    join shared_memos m on m.id = p.id
    join archers a on a.id = m.archer_id
    left join lateral (
      select count(*)::int as n, max(c.id) filter (where c.archer_id <> m.archer_id) as last
      from memo_comments c join archers ca on ca.id = c.archer_id
      where c.memo_id = m.id and (c.archer_id is not distinct from $1 or (not ca.hidden and not _comment_report_hidden(c.id)))
    ) cc on true
    order by m.id desc
  $q$, cond, coalesce(p_before, 9223372036854775807)::text)
  using me_id, least(greatest(coalesce(p_limit, 30), 1), 50), me_range;
end $fn$;

-- 댓글 목록: 공개 범위에 맞춰 활터·단·등급을 비운다 (나머지는 020과 같다)
drop function if exists public.memo_comment_list(text, bigint, bigint, int);
create function public.memo_comment_list(p_key text, p_memo_id bigint, p_before bigint default null, p_limit int default 50)
returns table (id bigint, nickname text, range_name text, dan int, body text, created_at timestamptz, mine boolean, can_delete boolean, total int,
               reactions jsonb, my_reactions text[], report_hidden boolean, grade int)
language sql stable security definer set search_path = public, extensions as $$
  with me as (select a.id, a.range_name from archers a where p_key is not null and a.key_hash = digest(p_key, 'sha256')),
  visible as (
    select c.*, m.archer_id as memo_owner, a.nickname, a.range_name, a.dan,
           _vis_ok(a.vis_range, me.id, me.range_name, a.id, a.range_name) as see_range,
           _vis_ok(a.vis_dan, me.id, me.range_name, a.id, a.range_name) as see_dan,
           _vis_ok(a.vis_grade, me.id, me.range_name, a.id, a.range_name) as see_grade
    from memo_comments c
    join shared_memos m on m.id = c.memo_id
    join archers a on a.id = c.archer_id
    left join me on true
    where c.memo_id = p_memo_id
      and _can_see_memo(me.id, p_memo_id)
      and (c.archer_id = me.id or (not a.hidden and not _comment_report_hidden(c.id)))
  ),
  page as (
    select v.* from visible v
    where p_before is null or v.id < p_before
    order by v.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  )
  select p.id, p.nickname, case when p.see_range then p.range_name end, case when p.see_dan then p.dan::int end, p.body, p.created_at,
         (me.id is not null and p.archer_id = me.id),
         (me.id is not null and (p.archer_id = me.id or p.memo_owner = me.id)),
         (select count(*)::int from visible),
         _comment_reaction_counts(p.id, me.id),
         coalesce((select array_agg(r.kind order by r.kind) from comment_reactions r where r.comment_id = p.id and r.archer_id = me.id), '{}'),
         (me.id is not null and p.archer_id = me.id and _comment_report_hidden(p.id)),
         case when p.see_grade then p.grade::int end
  from page p left join me on true
  order by p.id
$$;

grant execute on function public.set_visibility(text, text, text, text, text, text), public.my_visibility(text), public.archer_record(text, text, date, text),
  public.period_totals(text, date, text), public.archer_ends(text, text, date),
  public.shared_memo_list(text, text, bigint, int), public.memo_comment_list(text, bigint, bigint, int) to anon;

commit;

notify pgrst, 'reload schema';
