-- ============================================================================
-- HIDAMES SUPABASE SCHEMA (PostgreSQL + Row Level Security + Storage)
-- Run this in your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. User Profiles (tracks roles: player, developer, admin)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'player' check (role in ('player', 'developer', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own display_name"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Automatically create a profile row when a user signs up
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    'player'
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Games Table (Community Developer Submissions & Approved Games)
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null references auth.users(id) on delete cascade,
  developer_name text not null,
  title text not null,
  description text not null,
  instructions text,
  category text not null,
  thumbnail_url text,
  hosting_method text not null check (hosting_method in ('iframe', 'zip')),
  game_url text not null,
  mobile_compatible boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'changes_requested')),
  admin_feedback text,
  is_featured boolean not null default false,
  is_popular boolean not null default false,
  plays integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.games enable row level security;

-- Public can ONLY read approved games
create policy "Anyone can view approved games"
  on public.games for select
  using (status = 'approved');

-- Developers can view their own submissions regardless of status
create policy "Developers view own submissions"
  on public.games for select
  using (auth.uid() = developer_id);

-- Developers can submit new games (forced to pending status)
create policy "Authenticated users can submit pending games"
  on public.games for insert
  with check (auth.uid() = developer_id and status = 'pending');

-- Admins can view and moderate all games
create policy "Admins full access to games"
  on public.games for all
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

-- 3. Storage Buckets (run in SQL Editor or create in Storage UI)
insert into storage.buckets (id, name, public)
values ('game-thumbnails', 'game-thumbnails', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('game-uploads', 'game-uploads', false)
on conflict (id) do nothing;

-- Allow authenticated developers to upload thumbnails & ZIP builds into their own folder
create policy "Authenticated upload thumbnails"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'game-thumbnails' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Public read thumbnails"
  on storage.objects for select
  using (bucket_id = 'game-thumbnails');

create policy "Authenticated upload game zips"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'game-uploads' and (storage.foldername(name))[1] = auth.uid()::text);
