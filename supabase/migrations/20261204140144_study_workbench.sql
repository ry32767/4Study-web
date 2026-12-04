begin;

alter table public.questions
  drop constraint questions_prompt_check,
  drop constraint questions_answer_check,
  alter column max_points drop not null,
  alter column minutes drop not null,
  add constraint questions_text_and_scale check (
    length(prompt) <= 20000 and length(answer) <= 20000 and
    ((length(btrim(prompt)) > 0 and length(btrim(answer)) > 0 and max_points is not null and minutes is not null) or
    (status = 'needs_review' and length(btrim(source_id)) > 0 and length(btrim(source_page)) > 0 and length(btrim(source_question)) > 0))
  ),
  add column answer_format text not null default 'written' check (answer_format in ('written','short','memory')),
  add column context_ref text not null default '' check (context_ref = '' or context_ref ~ '^[A-Za-z0-9_-]{1,100}@[1-9][0-9]*$'),
  add column shared_context jsonb not null default '{}'
    check (jsonb_typeof(shared_context) = 'object' and pg_column_size(shared_context) < 850000);

create or replace function public.import_questions(p_questions jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare item jsonb; existing jsonb; wanted jsonb; row_value public.questions; n integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) > 2000 then raise exception 'Invalid input'; end if;
  for item in select value from jsonb_array_elements(p_questions) loop
    wanted := jsonb_build_object('choices','[]'::jsonb,'blanks','[]'::jsonb,'source_question','',
      'original_result','unknown','source_fidelity','unverified','answer_format','written',
      'context_ref','','shared_context','{}'::jsonb) || (item - 'user_id' - 'created_at');
    row_value := jsonb_populate_record(null::public.questions, wanted || jsonb_build_object('user_id', auth.uid(), 'created_at', now()));
    insert into public.questions select (row_value).* on conflict do nothing;
    select to_jsonb(q) - 'user_id' - 'created_at' into existing from public.questions q
      where q.user_id = auth.uid() and q.id = row_value.id and q.version = row_value.version;
    if existing is distinct from wanted then raise exception 'Version already exists with different content or invalid fields'; end if;
    n := n + 1;
  end loop;
  for item in select value from jsonb_array_elements(p_questions) loop
    if coalesce(item->>'context_ref','') <> '' and not exists (
      select 1 from public.questions q where q.user_id=auth.uid() and
      q.id || '@' || q.version::text = item->>'context_ref' and q.status='verified'
      and q.shared_context <> '{}'::jsonb
    ) then raise exception 'Unknown shared context'; end if;
  end loop;
  return n;
end $$;

alter table public.test_results
  alter column max_points drop not null,
  add column series text not null default '' check(length(series) <= 200),
  add column answer_source_id text not null default '' check(length(answer_source_id) <= 200),
  add column solution_source_id text not null default '' check(length(solution_source_id) <= 200),
  add column grading_source_id text not null default '' check(length(grading_source_id) <= 200),
  add column deviation numeric check(deviation between 0 and 150),
  add column deviation_source text not null default '' check(length(deviation_source) <= 200),
  add constraint deviation_provenance check(deviation is null or
    (length(btrim(series)) > 0 and length(btrim(deviation_source)) > 0)),
  add constraint test_score_bounds check(score between 0 and 10000),
  add constraint test_average_bounds check(average between 0 and 10000);

create or replace function public.validate_test_result() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare previous public.test_results;
begin
  if new.taken_on > (now() at time zone 'Asia/Tokyo')::date then raise exception 'Future test'; end if;
  if new.supersedes is not null then
    select * into strict previous from public.test_results where user_id = new.user_id and id = new.supersedes;
    if (previous.exam_title,previous.subject,previous.course) is distinct from
       (new.exam_title,new.subject,new.course) or
       (previous.taken_on is not null and previous.taken_on is distinct from new.taken_on) then
      raise exception 'Different test identity';
    end if;
  end if;
  return new;
end $$;

create table public.study_records (
  user_id uuid not null default auth.uid() references auth.users(id),
  id uuid not null,
  kind text not null check (kind in ('task','goal','plan','progress','paper','sheet','calendar','classroom','test_detail')),
  record_key text not null check (length(record_key) between 1 and 500),
  revision integer not null check (revision > 0),
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) < 1000000),
  primary key (user_id, id),
  unique (user_id, kind, record_key, revision)
);
alter table public.study_records enable row level security;
revoke all on public.study_records from public, anon, authenticated;
grant select, insert on public.study_records to authenticated;
create policy study_record_read on public.study_records for select to authenticated
  using ((select auth.uid()) = user_id);
create policy study_record_insert on public.study_records for insert to authenticated
  with check ((select auth.uid()) = user_id);

create function public.validate_study_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare prev public.study_records; latest integer;
begin
  if (select auth.uid()) is distinct from new.user_id then
    raise exception 'Invalid study owner' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(new.user_id,new.kind,new.record_key)::text,0));
  select * into prev from public.study_records where user_id=new.user_id and id=new.id;
  if found then
    if (prev.kind,prev.record_key,prev.revision,prev.payload)
       is distinct from (new.kind,new.record_key,new.revision,new.payload) then
      raise exception 'Study event identifier already used' using errcode = '23505';
    end if;
    return new;
  end if;
  select coalesce(max(revision),0) into latest from public.study_records
    where user_id=new.user_id and kind=new.kind and record_key=new.record_key;
  if new.revision <> latest+1 then
    raise exception 'Study revision conflict' using errcode = '23505';
  end if;
  return new;
end $$;
create trigger validate_study_revision before insert on public.study_records
  for each row execute function public.validate_study_revision();
revoke all on function public.validate_study_revision() from public, anon, authenticated;

alter table public.recall_events drop constraint recall_events_result_check;
alter table public.recall_events
  add column session_id uuid,
  add column supersedes uuid,
  add constraint recall_result
    check ((result in ('wrong','known') and supersedes is null) or
           (result='undo' and supersedes is not null and session_id is not null)),
  add constraint recall_correction_reference foreign key (user_id,supersedes)
    references public.recall_events(user_id,id),
  add constraint recall_correction_unique unique (user_id,supersedes);
create index recall_session_lookup on public.recall_events
  (user_id,question_id,question_version,blank_id,session_id)
  where session_id is not null;

create function public.validate_recall_session() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare active_id uuid; prev public.recall_events;
begin
  if (select auth.uid()) is distinct from new.user_id then
    raise exception 'Invalid recall owner' using errcode = '42501';
  end if;
  if new.session_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(
    new.user_id,new.question_id,new.question_version,new.blank_id,new.session_id
  )::text,0));
  select * into prev from public.recall_events where user_id=new.user_id and id=new.id;
  if found then
    if prev is distinct from new then
      raise exception 'Recall event identifier already used' using errcode = '23505';
    end if;
    return new;
  end if;
  select e.id into active_id from public.recall_events e
    where e.user_id=new.user_id and e.question_id=new.question_id
    and e.question_version=new.question_version and e.blank_id=new.blank_id
    and e.session_id=new.session_id and e.result='wrong'
    and not exists (select 1 from public.recall_events u where u.user_id=e.user_id and u.supersedes=e.id);
  if new.result='wrong' and active_id is not null or
     new.result='undo' and new.supersedes is distinct from active_id then
    raise exception 'Recall session conflict' using errcode = '23505';
  end if;
  return new;
end $$;
create trigger validate_recall_session before insert on public.recall_events
  for each row execute function public.validate_recall_session();
revoke all on function public.validate_recall_session() from public, anon, authenticated;

create table public.classroom_requests (
  user_id uuid not null default auth.uid() references auth.users(id),
  id uuid not null default gen_random_uuid(),
  status text not null check (status in ('waiting','running','success','failed')),
  requested_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (user_id,id)
);
create unique index classroom_one_open on public.classroom_requests(user_id)
  where status in ('waiting','running');
alter table public.classroom_requests enable row level security;
revoke all on public.classroom_requests from public, anon, authenticated;
grant select, insert, update on public.classroom_requests to authenticated;
create policy classroom_read on public.classroom_requests for select to authenticated
  using ((select auth.uid())=user_id);
create policy classroom_insert on public.classroom_requests for insert to authenticated
  with check ((select auth.uid())=user_id);
create policy classroom_update on public.classroom_requests for update to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create function public.request_classroom(p_manual boolean) returns public.classroom_requests
language plpgsql security invoker set search_path = '' as $$
declare existing public.classroom_requests; owner uuid := auth.uid();
begin
  if owner is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text,1));
  select * into existing from public.classroom_requests where user_id=owner
    and (status in ('waiting','running') or (not p_manual and
      (requested_at at time zone 'Asia/Tokyo')::date = (now() at time zone 'Asia/Tokyo')::date))
    order by (status in ('waiting','running')) desc, requested_at desc limit 1;
  if not found then
    insert into public.classroom_requests(user_id,status) values(owner,'waiting') returning * into existing;
  end if;
  return existing;
end $$;
revoke all on function public.request_classroom(boolean) from public, anon, authenticated;
grant execute on function public.request_classroom(boolean) to authenticated;
commit;
