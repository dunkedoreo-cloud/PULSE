-- Replaces patch 001: lets the sign-up trigger link a new login to its roster row. Run once in the SQL Editor.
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
