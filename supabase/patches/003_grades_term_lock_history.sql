-- Patch 003. Run once in the SQL Editor (safe to run again).
-- 1. Grades belong to a school term, so reusing a subject code next year never overwrites old grades.
-- 2. The database enforces the grading period: past terms locked, midterm/final locked by the registrar's setting,
--    re-exam grades registrar-only. (Before, only the page enforced this.)
-- 3. Every grade change is recorded: who, when, old and new values.
-- 4. The activity log's name and time are filled in by the database, so nobody can post as someone else.

-- ---------------------------------------------------------------- 1. term on grades
alter table public.grades add column if not exists term text references public.terms (id);
update public.grades g set term = s.term
from public.subjects s join public.students st on st.section = s.section
where g.term is null and s.code = g.subject_code and st.id = g.student_id;
update public.grades set term = (select current_term from public.school_settings where id = 1) where term is null;
alter table public.grades alter column term set not null;
do $$
begin
  if (select count(*) from information_schema.key_column_usage where table_schema = 'public' and table_name = 'grades' and constraint_name = 'grades_pkey') = 2 then
    alter table public.grades drop constraint grades_pkey;
    alter table public.grades add primary key (student_id, subject_code, term);
  end if;
end
$$;

create or replace function public.teaches_term(p_code text, p_term text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from subjects where code = p_code and term = p_term and teacher = my_teacher_id())
$$;

create or replace function public.can_grade_term(p_student text, p_code text, p_term text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from subjects s join students st on st.section = s.section
    where s.code = p_code and s.term = p_term and s.teacher = my_teacher_id() and st.id = p_student)
$$;

drop policy if exists "grades read" on public.grades;
create policy "grades read" on public.grades for select to authenticated
  using (student_id = my_student_id() or is_admin() or teaches_term(subject_code, term));
drop policy if exists "grades insert" on public.grades;
create policy "grades insert" on public.grades for insert to authenticated
  with check (is_admin() or can_grade_term(student_id, subject_code, term));
drop policy if exists "grades update" on public.grades;
create policy "grades update" on public.grades for update to authenticated
  using (is_admin() or can_grade_term(student_id, subject_code, term)) with check (is_admin() or can_grade_term(student_id, subject_code, term));
drop policy if exists "grades delete" on public.grades;
create policy "grades delete" on public.grades for delete to authenticated
  using (is_admin() or teaches_term(subject_code, term));

-- ---------------------------------------------------------------- 2. grading-period lock
-- Not security definer: current_user tells browser accounts (anon/authenticated) apart from the database itself.
create or replace function public.guard_grade() returns trigger
language plpgsql set search_path = public as $$
declare
  cur text;
  open_t text;
begin
  if current_user not in ('anon', 'authenticated') or is_admin() then
    return coalesce(new, old);
  end if;
  select current_term, open_term into cur, open_t from school_settings where id = 1;

  if tg_op = 'DELETE' then
    if old.term <> cur then raise exception 'Grades from past terms are locked'; end if;
    return old;
  end if;

  if new.term <> cur then raise exception 'Grades from past terms are locked'; end if;

  if tg_op = 'INSERT' then
    if new.reexam is not null then raise exception 'Only the registrar can record re-exam grades'; end if;
    if open_t = 'midterm' and new.final is not null then raise exception 'Final grades open after the midterm period'; end if;
    if open_t = 'final' and new.midterm is not null then raise exception 'Midterm grades are locked'; end if;
    return new;
  end if;

  -- UPDATE
  if old.term <> cur then raise exception 'Grades from past terms are locked'; end if;
  if (new.student_id, new.subject_code, new.term) is distinct from (old.student_id, old.subject_code, old.term) then
    raise exception 'A grade cannot be moved to another student, subject or term';
  end if;
  if new.reexam is distinct from old.reexam then raise exception 'Only the registrar can record re-exam grades'; end if;
  if open_t = 'midterm' and new.final is distinct from old.final then raise exception 'Final grades open after the midterm period'; end if;
  if open_t = 'final' and new.midterm is distinct from old.midterm then raise exception 'Midterm grades are locked'; end if;
  new.updated_at := now();
  return new;
end
$$;
drop trigger if exists guard_grade on public.grades;
create trigger guard_grade before insert or update or delete on public.grades
for each row execute function public.guard_grade();

-- ---------------------------------------------------------------- 3. grade history
create table if not exists public.grade_history (
  id bigserial primary key,
  at timestamptz not null default now(),
  by_user uuid,
  by_name text,
  op text not null,
  student_id text not null,
  subject_code text not null,
  term text not null,
  old jsonb,
  new jsonb
);
alter table public.grade_history enable row level security;
drop policy if exists "grade history admin" on public.grade_history;
create policy "grade history admin" on public.grade_history for select to authenticated using (is_admin());

create or replace function public.actor_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select name from admins where auth_id = auth.uid()),
    (select name from teachers where auth_id = auth.uid()),
    (select name from students where auth_id = auth.uid()),
    case when auth.uid() is null then 'Database' else 'Unknown account' end)
$$;

create or replace function public.log_grade() returns trigger
language plpgsql security definer set search_path = public as $$
declare r grades := coalesce(new, old);
begin
  insert into grade_history (by_user, by_name, op, student_id, subject_code, term, old, new)
  values (auth.uid(), actor_name(), lower(tg_op), r.student_id, r.subject_code, r.term,
          case when tg_op <> 'INSERT' then jsonb_build_object('midterm', old.midterm, 'final', old.final, 'reexam', old.reexam) end,
          case when tg_op <> 'DELETE' then jsonb_build_object('midterm', new.midterm, 'final', new.final, 'reexam', new.reexam) end);
  return null;
end
$$;
drop trigger if exists log_grade on public.grades;
create trigger log_grade after insert or update or delete on public.grades
for each row execute function public.log_grade();

-- ---------------------------------------------------------------- 4. trusted activity log
create or replace function public.stamp_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.who := actor_name();
    new.date := to_char(now() at time zone 'Asia/Manila', 'YYYY-MM-DD HH24:MI');
  end if;
  return new;
end
$$;
drop trigger if exists stamp_activity on public.activity;
create trigger stamp_activity before insert on public.activity
for each row execute function public.stamp_activity();

grant select on public.grade_history to authenticated;
grant usage, select on all sequences in schema public to authenticated;
