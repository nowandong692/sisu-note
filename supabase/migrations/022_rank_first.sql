-- 022: 랭킹 동시수의 마지막 기준, 그 기간의 첫 순을 먼저 쏜 궁사
-- * 평균, 순 수, 선다시수까지 모두 같으면 그 기간에 첫 순을 먼저 저장한 궁사가 앞선다. 습사량 랭킹도 순 수, 관중 수가 같으면 같은 기준으로 가린다.
-- * period_totals가 first_order 열을 더 돌려준다. 그 기간에 첫 순을 저장한 차례(1부터, 시각이 같으면 같은 번호)다.
--   시각 자체는 돌려주지 않는다. 습사 시각을 숨긴 궁사(vis_time)의 시각이 새지 않게, 누가 먼저였는지만 알린다.
-- * 돌려주는 열이 늘어나 함수를 지우고 다시 만든다. 예전 앱은 새 열을 무시하므로 그대로 동작한다.
-- 여러 번 실행해도 괜찮다. 021을 먼저 실행해야 한다.

begin;

drop function if exists public.period_totals(text, date, text);
-- 랭킹: 공개 범위에 맞춰 활터·단·등급·칭호를 비운다. first_order는 첫 순을 저장한 차례
create or replace function public.period_totals(p_period text, p_date date, p_key text default null)
returns table (nickname text, range_name text, dan int, ends int, hits int, seq boolean[], me boolean, grade int, title text, first_order int)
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
      (array_agg(h order by day, recorded_at, i))[1:50] as seq,
      min(recorded_at) as first_at
    from picked, unnest(hits) with ordinality as u(h, i)
    group by archer_id
  )
  select a.nickname,
         case when _vis_ok(a.vis_range, me.id, me.range_name, a.id, a.range_name) then a.range_name end,
         case when _vis_ok(a.vis_dan, me.id, me.range_name, a.id, a.range_name) then a.dan::int end,
         g.shots / 5, g.hits, g.seq,
         (me.id is not null and a.id = me.id),
         case when _vis_ok(a.vis_grade, me.id, me.range_name, a.id, a.range_name) then a.grade::int end,
         case when _vis_ok(a.vis_grade, me.id, me.range_name, a.id, a.range_name) then a.title end,
         -- 랭킹에 보이는 궁사 안에서 첫 순을 저장한 차례 (숨긴 궁사는 where에서 빠진 뒤 센다)
         (rank() over (order by g.first_at))::int
  from agg g join archers a on a.id = g.archer_id left join me on true
  where p_period in ('day', 'week', 'month')
    and (not a.hidden or a.id is not distinct from me.id)
$$;

grant execute on function public.period_totals(text, date, text) to anon;

commit;
