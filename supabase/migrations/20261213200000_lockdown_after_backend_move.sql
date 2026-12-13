-- Login, roles and money now live in the Studentpay backend. This locks down the old
-- Supabase tables so they can't be used to gain a role or undo a suspension.
-- Nothing is deleted; existing rows stay as they are.

-- 1. Sign-up can no longer pick a role. Vendors are created by a Studentpay admin in the
--    backend, and admins are never self-assigned. Everyone who signs up here is a parent.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    new.raw_user_meta_data->>'phone'
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'parent')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 2. Users may only edit harmless profile fields. They can no longer change
--    "suspended", business_name, student_id or school on their own row.
revoke update on public.profiles from authenticated;
grant update (
  full_name,
  phone,
  avatar_url,
  address,
  occupation,
  emergency_name,
  emergency_phone,
  preferred_language,
  date_of_birth
) on public.profiles to authenticated;

-- Profiles are created by the trigger above, never directly by the browser.
revoke insert on public.profiles from authenticated;
drop policy if exists "Users insert own profile" on public.profiles;

-- 3. Roles can only be changed with the service role (server side), not from a browser
--    session, even an admin one.
drop policy if exists "Admins insert roles" on public.user_roles;
drop policy if exists "Admins delete roles" on public.user_roles;
revoke insert, update, delete on public.user_roles from authenticated;
