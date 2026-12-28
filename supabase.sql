-- Run once in Supabase → SQL Editor.
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, used int not null default 0, paid_until date);
create table public.payments (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, txn text not null unique check (length(txn) between 5 and 60), created_at timestamptz not null default now());
alter table public.profiles enable row level security;
alter table public.payments enable row level security;
create policy own_profile on public.profiles for select using (auth.uid() = id);
create policy send_payment on public.payments for insert with check (auth.uid() = user_id);
create policy own_payments on public.payments for select using (auth.uid() = user_id);
create function public.use_download() returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  insert into profiles (id) values (auth.uid()) on conflict do nothing;
  if exists (select 1 from profiles where id = auth.uid() and paid_until >= current_date) then return true; end if;
  update profiles set used = used + 1 where id = auth.uid() and used < 1;
  return found;
end $$;
-- To approve a payment (after you see the money), put the user's id from the payments table here:
-- insert into profiles (id, paid_until) values ('USER_ID', current_date + 30) on conflict (id) do update set paid_until = current_date + 30;
