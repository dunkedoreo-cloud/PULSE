-- Patch 005. Run once in the SQL Editor, after patch 004 (safe to run again).
-- Keeps the password the registrar issues to a student or teacher so the registrar can see it on Users & access.
-- Only the registrar can read it. It is removed the moment the person changes their password themselves:
-- passwords people choose are never stored or shown.
create table if not exists public.issued_passwords (
  email text primary key,
  password text not null,
  issued_at timestamptz not null default now(),
  issued_by text
);
alter table public.issued_passwords enable row level security;
drop policy if exists "issued passwords admin" on public.issued_passwords;
create policy "issued passwords admin" on public.issued_passwords for select to authenticated using (is_admin());
grant select on public.issued_passwords to authenticated;

-- A password change by anyone other than the registrar's reset makes the stored copy stale: drop it.
create or replace function public.forget_issued_password() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    delete from issued_passwords where email = lower(new.email);
  end if;
  return new;
end
$$;
drop trigger if exists forget_issued_password on auth.users;
create trigger forget_issued_password after update of encrypted_password on auth.users
for each row execute function public.forget_issued_password();

-- Registrar sets a password: change the login, then keep a copy (the trigger above runs first and clears the old one).
create or replace function public.admin_reset_password(p_email text, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  if not is_admin() then raise exception 'Only the registrar can reset passwords'; end if;
  if length(p_password) < 8 then raise exception 'The new password must have at least 8 characters'; end if;
  if not exists (select 1 from students where email = lower(p_email) and auth_id is not null
                 union all select 1 from teachers where email = lower(p_email) and auth_id is not null) then
    raise exception 'No student or teacher login uses that email';
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
  where email = lower(p_email);
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'No login found for that email'; end if;
  insert into issued_passwords (email, password, issued_by) values (lower(p_email), p_password, actor_name())
  on conflict (email) do update set password = excluded.password, issued_at = now(), issued_by = excluded.issued_by;
end
$$;
revoke execute on function public.admin_reset_password(text, text) from public, anon;
grant execute on function public.admin_reset_password(text, text) to authenticated;

-- The demo logins' passwords are already public in the project code, so list them too.
insert into public.issued_passwords (email, password, issued_by)
select u.email, v.pw, 'Demo setup'
from (values ('juan.delacruz@universityofbohol.edu.ph', 'student123'), ('maria.santos@universityofbohol.edu.ph', 'student123'),
             ('ramon.bautista@universityofbohol.edu.ph', 'teacher123'), ('lourdes.alcala@universityofbohol.edu.ph', 'teacher123'),
             ('jose.galang@universityofbohol.edu.ph', 'teacher123'), ('teresa.villareal@universityofbohol.edu.ph', 'teacher123')) v(email, pw)
join auth.users u on u.email = v.email
where u.encrypted_password = extensions.crypt(v.pw, u.encrypted_password) -- only if still unchanged
on conflict (email) do nothing;
