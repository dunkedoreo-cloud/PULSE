-- PULSE database: one row per student with their details, linked grades, and Row Level Security on every table.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste this file -> Run. Safe to run again.
-- Then run every file in supabase/patches, in number order. If you ever run this file again, run the patches again after it.
-- Passwords never live in these tables; Supabase Auth owns them. A user's role comes from the roster row
-- their account is linked to (students / teachers / admins), never from anything the browser sends.

-- ---------------------------------------------------------------- tables
create table if not exists public.school_settings (
  id int primary key default 1 check (id = 1),
  name text not null,
  short text,
  year text,
  term text,
  current_term text,
  open_term text check (open_term in ('midterm', 'final')),
  period text,
  address text,
  domain text not null
);

create table if not exists public.terms (
  id text primary key,
  label text not null
);

create table if not exists public.teachers (
  id text primary key,
  auth_id uuid unique references auth.users (id) on delete set null,
  name text not null,
  email text not null unique check (email = lower(email)),
  dept text,
  advisory text not null default '',
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  schedule jsonb,
  schedule_saved text,
  created_at timestamptz not null default now()
);

create table if not exists public.admins (
  id text primary key,
  auth_id uuid unique references auth.users (id) on delete set null,
  name text not null,
  email text not null unique check (email = lower(email)),
  title text,
  status text not null default 'Active' check (status in ('Active', 'Inactive'))
);

-- One row per student, holding that student's details.
create table if not exists public.students (
  id text primary key check (id ~ '^\d{2,4}(-\d{2,6}){1,3}$'),
  auth_id uuid unique references auth.users (id) on delete set null,
  name text not null,
  email text not null unique check (email = lower(email)),
  age int check (age between 15 and 99),
  year text,
  program text,
  college text,
  section text not null default 'To be assigned',
  status text not null default 'Pending' check (status in ('Enrolled', 'Pending', 'Inactive')),
  guardian text not null default '',
  contact text not null default '',
  address text not null default '',
  attendance jsonb not null default '{"days": 0, "present": 0, "absent": 0, "tardy": 0}',
  schedule jsonb,
  schedule_saved text,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  code text not null,
  term text not null references public.terms (id),
  name text not null,
  units numeric(3, 1) not null check (units > 0 and units <= 6),
  teacher text references public.teachers (id) on delete set null,
  section text not null,
  days text[] not null default '{}',
  start_time text not null default '',
  end_time text not null default '',
  room text not null default '',
  added_by text references public.teachers (id) on delete set null,
  primary key (code, term)
);

-- Each student's grades, one row per subject.
create table if not exists public.grades (
  student_id text not null references public.students (id) on delete cascade,
  subject_code text not null,
  midterm numeric(2, 1) check (midterm between 1 and 5),
  final numeric(2, 1) check (final between 1 and 5),
  reexam numeric(2, 1) check (reexam between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (student_id, subject_code)
);

create table if not exists public.announcements (
  id bigint primary key,
  date text not null,
  audience text not null check (audience in ('all', 'students', 'teachers')),
  section text,
  posted_by text,
  author text not null,
  title text not null,
  body text not null
);

create table if not exists public.events (
  id int primary key,
  date text not null,
  end_date text,
  title text not null
);

create table if not exists public.applications (
  id text primary key,
  name text not null,
  grade text,
  track text,
  date text,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Declined'))
);

create table if not exists public.activity (
  id bigserial primary key,
  date text not null,
  who text not null,
  what text not null
);

create table if not exists public.attendance_log (
  key text primary key, -- "<subject code>:<yyyy-mm-dd>"
  log jsonb not null default '{}'
);

-- ---------------------------------------------------------------- who is signed in
-- security definer + fixed search_path: policies can call these without recursing into their own table's policies.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where auth_id = auth.uid() and status = 'Active')
$$;

create or replace function public.my_teacher_id() returns text
language sql stable security definer set search_path = public as $$
  select id from teachers where auth_id = auth.uid() and status = 'Active'
$$;

create or replace function public.my_student_id() returns text
language sql stable security definer set search_path = public as $$
  select id from students where auth_id = auth.uid() and status <> 'Inactive'
$$;

create or replace function public.my_section() returns text
language sql stable security definer set search_path = public as $$
  select section from students where auth_id = auth.uid() and status <> 'Inactive'
$$;

-- Sections a teacher handles this or any term, plus their advisory class.
create or replace function public.teacher_sections() returns setof text
language sql stable security definer set search_path = public as $$
  select section from subjects where teacher = my_teacher_id()
  union
  select advisory from teachers where id = my_teacher_id() and advisory <> ''
$$;

create or replace function public.teaches(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from subjects where code = p_code and teacher = my_teacher_id())
$$;

-- A teacher may grade a student only for their own class in that student's section.
create or replace function public.can_grade(p_student text, p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from subjects s join students st on st.section = s.section
    where s.code = p_code and s.teacher = my_teacher_id() and st.id = p_student)
$$;

-- ---------------------------------------------------------------- sign-in helpers callable before login
-- Staff sign in with an Employee ID; Auth needs the email behind it.
create or replace function public.login_email(p_id text) returns text
language sql stable security definer set search_path = public as $$
  select email from (
    select email from teachers where id = upper(p_id)
    union all
    select email from admins where id = upper(p_id)) x
  limit 1
$$;

-- Lets the sign-up and set-up forms say what is wrong before an account is created.
-- shortcut: tells callers whether an email or student ID is registered; acceptable for a school roster, rate-limit it if it becomes public-facing.
create or replace function public.account_check(p_email text, p_student_id text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from students where email = lower(p_email) and id = p_student_id and auth_id is null and status <> 'Inactive') then 'claimable'
    when exists (select 1 from students where email = lower(p_email) and id = p_student_id and auth_id is not null) then 'claimed'
    when exists (select 1 from students where email = lower(p_email) and id = p_student_id) then 'inactive'
    when exists (select 1 from students where email = lower(p_email)) then 'email_taken'
    when exists (select 1 from students where id = p_student_id) then 'id_taken'
    else 'new'
  end
$$;

grant execute on function public.login_email(text), public.account_check(text, text) to anon, authenticated;

-- ---------------------------------------------------------------- new Auth account -> roster row
-- Links a new login to an existing roster row (email + ID must match) or, for a new student, creates their row as Pending.
-- The role always comes from which table the row is in; metadata only carries the ID to match and the sign-up details.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  e text := lower(new.email);
  sid text := nullif(m ->> 'student_id', '');
  eid text := upper(nullif(m ->> 'employee_id', ''));
begin
  if eid is not null then
    -- Admin rows are never claimed by sign-up; the registrar's login is linked by hand (see the end of this file).
    update teachers set auth_id = new.id where email = e and id = eid and auth_id is null;
    if found then return new; end if;
    raise exception 'No faculty record matches this email and employee ID';
  end if;

  if sid is null then
    return new; -- an account with no roster row sees nothing
  end if;

  update students set auth_id = new.id
  where email = e and id = sid and auth_id is null and status <> 'Inactive';
  if found then return new; end if;

  if m ->> 'mode' = 'setup' or exists (select 1 from students where email = e or id = sid) then
    raise exception 'No unclaimed student record matches this email and student ID';
  end if;

  insert into students (id, auth_id, name, email, age, year, program, college, section, status)
  values (sid, new.id, coalesce(nullif(m ->> 'name', ''), e), e, nullif(m ->> 'age', '')::int,
          m ->> 'year', m ->> 'program', m ->> 'college', 'To be assigned', 'Pending');
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- column guards
-- Students may edit only their contact details and scanned schedule; the registrar's fields stay locked.
create or replace function public.guard_student_update() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Not security definer, so current_user is whoever made the change: browser accounts are anon/authenticated;
  -- the sign-up trigger and the SQL Editor run as the database owner and may link logins.
  if current_user not in ('anon', 'authenticated') or is_admin() then return new; end if;
  if (new.id, new.auth_id, new.name, new.email, new.age, new.year, new.program, new.college, new.section, new.status, new.attendance)
     is distinct from
     (old.id, old.auth_id, old.name, old.email, old.age, old.year, old.program, old.college, old.section, old.status, old.attendance) then
    raise exception 'Only the registrar can change this part of a student record';
  end if;
  return new;
end
$$;
drop trigger if exists guard_student_update on public.students;
create trigger guard_student_update before update on public.students
for each row execute function public.guard_student_update();

-- Teachers may edit only their own scanned schedule.
create or replace function public.guard_teacher_update() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Not security definer, so current_user is whoever made the change: browser accounts are anon/authenticated;
  -- the sign-up trigger and the SQL Editor run as the database owner and may link logins.
  if current_user not in ('anon', 'authenticated') or is_admin() then return new; end if;
  if (new.id, new.auth_id, new.name, new.email, new.dept, new.advisory, new.status)
     is distinct from (old.id, old.auth_id, old.name, old.email, old.dept, old.advisory, old.status) then
    raise exception 'Only the registrar can change this part of a faculty record';
  end if;
  return new;
end
$$;
drop trigger if exists guard_teacher_update on public.teachers;
create trigger guard_teacher_update before update on public.teachers
for each row execute function public.guard_teacher_update();

-- ---------------------------------------------------------------- Row Level Security
alter table public.school_settings enable row level security;
alter table public.terms enable row level security;
alter table public.teachers enable row level security;
alter table public.admins enable row level security;
alter table public.students enable row level security;
alter table public.subjects enable row level security;
alter table public.grades enable row level security;
alter table public.announcements enable row level security;
alter table public.events enable row level security;
alter table public.applications enable row level security;
alter table public.activity enable row level security;
alter table public.attendance_log enable row level security;

-- school settings and terms: public (shown on the sign-in pages); only the registrar edits
drop policy if exists "settings read" on public.school_settings;
create policy "settings read" on public.school_settings for select to anon, authenticated using (true);
drop policy if exists "settings admin" on public.school_settings;
create policy "settings admin" on public.school_settings for update to authenticated using (is_admin()) with check (is_admin());

drop policy if exists "terms read" on public.terms;
create policy "terms read" on public.terms for select to anon, authenticated using (true);
drop policy if exists "terms admin" on public.terms;
create policy "terms admin" on public.terms for all to authenticated using (is_admin()) with check (is_admin());

-- students: a student sees only their own row; teachers see their sections; the registrar sees all
drop policy if exists "students read" on public.students;
create policy "students read" on public.students for select to authenticated
  using (auth_id = auth.uid() or is_admin() or section in (select teacher_sections()));
drop policy if exists "students update" on public.students;
create policy "students update" on public.students for update to authenticated
  using (auth_id = auth.uid() or is_admin()) with check (auth_id = auth.uid() or is_admin());
drop policy if exists "students insert" on public.students;
create policy "students insert" on public.students for insert to authenticated with check (is_admin());
drop policy if exists "students delete" on public.students;
create policy "students delete" on public.students for delete to authenticated using (is_admin());

-- teachers: names are shown to students as instructors
drop policy if exists "teachers read" on public.teachers;
create policy "teachers read" on public.teachers for select to authenticated using (true);
drop policy if exists "teachers update" on public.teachers;
create policy "teachers update" on public.teachers for update to authenticated
  using (auth_id = auth.uid() or is_admin()) with check (auth_id = auth.uid() or is_admin());
drop policy if exists "teachers insert" on public.teachers;
create policy "teachers insert" on public.teachers for insert to authenticated with check (is_admin());
drop policy if exists "teachers delete" on public.teachers;
create policy "teachers delete" on public.teachers for delete to authenticated using (is_admin());

drop policy if exists "admins read" on public.admins;
create policy "admins read" on public.admins for select to authenticated using (auth_id = auth.uid() or is_admin());

-- subjects: students see their section's classes; teachers see all (for clash checks); teachers add/remove their own
drop policy if exists "subjects read" on public.subjects;
create policy "subjects read" on public.subjects for select to authenticated
  using (is_admin() or my_teacher_id() is not null or section = my_section());
drop policy if exists "subjects insert" on public.subjects;
create policy "subjects insert" on public.subjects for insert to authenticated
  with check (is_admin() or (teacher = my_teacher_id() and added_by = my_teacher_id()));
drop policy if exists "subjects update" on public.subjects;
create policy "subjects update" on public.subjects for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "subjects delete" on public.subjects;
create policy "subjects delete" on public.subjects for delete to authenticated
  using (is_admin() or added_by = my_teacher_id());

-- grades: a student reads only their own; a teacher reads and writes only their classes
drop policy if exists "grades read" on public.grades;
create policy "grades read" on public.grades for select to authenticated
  using (student_id = my_student_id() or is_admin() or teaches(subject_code));
drop policy if exists "grades insert" on public.grades;
create policy "grades insert" on public.grades for insert to authenticated
  with check (is_admin() or can_grade(student_id, subject_code));
drop policy if exists "grades update" on public.grades;
create policy "grades update" on public.grades for update to authenticated
  using (is_admin() or can_grade(student_id, subject_code)) with check (is_admin() or can_grade(student_id, subject_code));
drop policy if exists "grades delete" on public.grades;
create policy "grades delete" on public.grades for delete to authenticated
  using (is_admin() or teaches(subject_code));

-- announcements: same audience rules as the portal shows
drop policy if exists "announcements read" on public.announcements;
create policy "announcements read" on public.announcements for select to authenticated
  using (
    is_admin()
    or (my_teacher_id() is not null and (audience <> 'students' or posted_by = my_teacher_id()))
    or (my_student_id() is not null and audience <> 'teachers' and (coalesce(section, '') = '' or section = my_section())));
drop policy if exists "announcements insert" on public.announcements;
create policy "announcements insert" on public.announcements for insert to authenticated
  with check (is_admin() or (posted_by = my_teacher_id() and audience = 'students' and section in (select teacher_sections())));
drop policy if exists "announcements update" on public.announcements;
create policy "announcements update" on public.announcements for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "announcements delete" on public.announcements;
create policy "announcements delete" on public.announcements for delete to authenticated
  using (is_admin() or posted_by = my_teacher_id());

drop policy if exists "events read" on public.events;
create policy "events read" on public.events for select to authenticated using (true);
drop policy if exists "events admin" on public.events;
create policy "events admin" on public.events for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists "applications admin" on public.applications;
create policy "applications admin" on public.applications for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists "activity read" on public.activity;
create policy "activity read" on public.activity for select to authenticated using (is_admin());
drop policy if exists "activity insert" on public.activity;
create policy "activity insert" on public.activity for insert to authenticated
  with check (is_admin() or my_teacher_id() is not null or my_student_id() is not null);

drop policy if exists "attendance teacher" on public.attendance_log;
create policy "attendance teacher" on public.attendance_log for all to authenticated
  using (is_admin() or teaches(split_part(key, ':', 1))) with check (is_admin() or teaches(split_part(key, ':', 1)));

-- ---------------------------------------------------------------- table access (RLS above still decides which rows)
grant select on public.school_settings, public.terms to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ---------------------------------------------------------------- live updates
-- Realtime sends each change only to users whose read policy allows that row.
do $$
declare t text;
begin
  foreach t in array array['announcements', 'grades', 'subjects'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------- registrar login (do once, by hand)
-- 1. Authentication -> Users -> Add user -> Create new user: the registrar's email, a password you choose, Auto Confirm on.
-- 2. Then run (with that email):
--   update public.admins set auth_id = (select id from auth.users where email = 'angel.mae@universityofbohol.edu.ph')
--   where id = 'ADM-01';
