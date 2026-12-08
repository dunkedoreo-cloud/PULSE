-- Patch 004. Run once in the SQL Editor, after patch 003 (safe to run again).
-- Lets the registrar give a student or teacher a new temporary password from the admin portal.
-- Registrar accounts are never reset this way: change those in Authentication -> Users.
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
end
$$;
revoke execute on function public.admin_reset_password(text, text) from public, anon;
grant execute on function public.admin_reset_password(text, text) to authenticated;
