-- Run in Supabase SQL Editor. Never expose the service_role key in the browser.
create type public.member_role as enum ('member','admin');
create type public.membership_state as enum ('pending','approved','rejected','suspended');
create type public.membership_level as enum ('Silver','Gold','Diamond');

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null,
 age integer check (age is null or age between 1 and 120),
 city text not null default '',
 phone text not null default '',
 username text not null unique,
 role public.member_role not null default 'member',
 membership_tier public.membership_level not null default 'Silver',
 membership_status public.membership_state not null default 'pending',
 created_at timestamptz not null default now()
);
create table public.messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.profiles(id) on delete cascade,
 receiver_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check (char_length(body) between 1 and 5000),
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create table public.announcements (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references public.profiles(id),
 title text not null,
 body text not null,
 created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.messages enable row level security;
alter table public.announcements enable row level security;

-- Users can read their own profile; admins can read all. A member cannot promote themselves.
create policy "profiles read self or admin" on public.profiles for select to authenticated
 using (id = auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "member profile insert self" on public.profiles for insert to authenticated
 with check (id=auth.uid() and role='member' and membership_status='pending');
create policy "profile updates admin only" on public.profiles for update to authenticated
 using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
 with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

-- Only the sender or receiver can read a conversation; members can message admins only
-- after approval. Admins can message members.
create policy "messages read participants" on public.messages for select to authenticated
 using (sender_id=auth.uid() or receiver_id=auth.uid());
create policy "messages send allowed" on public.messages for insert to authenticated
 with check (
   sender_id=auth.uid() and
   exists(select 1 from public.profiles s where s.id=auth.uid() and (
     s.role='admin' or (s.role='member' and s.membership_status='approved')
   )) and
   exists(select 1 from public.profiles r where r.id=receiver_id and
     ((r.role='admin' and (select role from public.profiles where id=auth.uid())='member')
       or (r.role='member' and (select role from public.profiles where id=auth.uid())='admin')))
 );
create policy "admin update message read status" on public.messages for update to authenticated
 using (receiver_id=auth.uid()) with check (receiver_id=auth.uid());
create policy "announcements read authenticated" on public.announcements for select to authenticated using (true);
create policy "admin manage announcements" on public.announcements for all to authenticated
 using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
 with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

-- Enable Realtime for chat updates in Supabase Dashboard > Database > Publications.
alter publication supabase_realtime add table public.messages;

-- IMPORTANT: After registering your own account, promote it once from the SQL editor:
-- update public.profiles set role='admin', membership_status='approved' where id='YOUR_AUTH_USER_UUID';
-- Find the UUID in Authentication > Users. Do this only for your own account.
