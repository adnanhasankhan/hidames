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

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can update own display_name" on public.profiles;
create policy "Users can update own display_name"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Helper: securely checks if the current authenticated user is an admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Automatically create a profile row when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    'player'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Game Categories
create table if not exists public.game_categories (
  slug text primary key,
  name text not null,
  icon text default '🎮',
  description text default '',
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.game_categories enable row level security;

drop policy if exists "Public can read categories" on public.game_categories;
create policy "Public can read categories"
  on public.game_categories for select
  using (true);

drop policy if exists "Admins can manage categories" on public.game_categories;
create policy "Admins can manage categories"
  on public.game_categories for all
  using (public.is_admin())
  with check (public.is_admin());

-- Seed default 16 categories
insert into public.game_categories (slug, name, icon, description, display_order) values
  ('action', 'Action', '⚡', 'Fast-paced combat and reflex challenges.', 1),
  ('adventure', 'Adventure', '🧭', 'Explore worlds and uncover quests.', 2),
  ('racing', 'Racing', '🏎️', 'High-speed tracks and drift challenges.', 3),
  ('sports', 'Sports', '🏅', 'Basketball, cricket, tennis & athletics.', 4),
  ('football', 'Football', '⚽', 'Soccer matches, free kicks & tournaments.', 5),
  ('shooting', 'Shooting', '🎯', 'Aim, tactical shooters & target battles.', 6),
  ('puzzle', 'Puzzle', '🧩', 'Brain teasers, logic & image puzzles.', 7),
  ('multiplayer', 'Multiplayer', '🌐', 'Real-time rooms with friends online.', 8),
  ('arcade', 'Arcade', '🕹️', 'Classic high-score arcade hits.', 9),
  ('strategy', 'Strategy', '♟️', 'Tactical planning and smart moves.', 10),
  ('casual', 'Casual', '✨', 'Quick, relaxing pick-up-and-play fun.', 11),
  ('brain-games', 'Brain Games', '🧠', 'Memory, math, trivia & mind challenges.', 12),
  ('kids-games', 'Kids Games', '🎈', 'Fun, family-friendly browser games.', 13),
  ('two-player', 'Two Player', '👥', 'Pass & play or criss-cross duels.', 14),
  ('board-games', 'Board Games', '🎲', 'Classic tabletop favorites online.', 15),
  ('simulation', 'Simulation', '🛠️', 'Build, manage, and simulate worlds.', 16)
on conflict (slug) do update set
  name = excluded.name,
  icon = excluded.icon,
  description = excluded.description,
  display_order = excluded.display_order;

-- 3. Games Table (Admin, GameMonetize & Community Games)
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid references auth.users(id) on delete set null,
  developer_name text not null default 'HIDAMES',
  title text not null,
  slug text unique,
  description text not null,
  instructions text,
  category text not null,
  source text not null default 'community' check (source in ('hidames', 'gamemonetize', 'community')),
  thumbnail_url text,
  hosting_method text not null default 'iframe' check (hosting_method in ('iframe', 'zip', 'internal')),
  game_url text not null,
  mobile_compatible boolean not null default true,
  status text not null default 'pending' check (status in ('draft', 'pending', 'approved', 'rejected', 'changes_requested')),
  admin_feedback text,
  is_featured boolean not null default false,
  is_popular boolean not null default false,
  display_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  plays integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.games enable row level security;

-- Public can ONLY read published/approved games
drop policy if exists "Anyone can view approved games" on public.games;
create policy "Anyone can view approved games"
  on public.games for select
  using (status = 'approved');

-- Developers can view their own submissions regardless of status
drop policy if exists "Developers view own submissions" on public.games;
create policy "Developers view own submissions"
  on public.games for select
  using (auth.uid() = developer_id);

-- Developers can submit new games (forced to pending status)
drop policy if exists "Authenticated users can submit pending games" on public.games;
create policy "Authenticated users can submit pending games"
  on public.games for insert
  with check (auth.uid() = developer_id and status = 'pending');

-- Admins have full control over all games
drop policy if exists "Admins full access to games" on public.games;
create policy "Admins full access to games"
  on public.games for all
  using (public.is_admin())
  with check (public.is_admin());

-- Prevent duplicate playable URLs across games (case-insensitive)
create unique index if not exists idx_games_unique_url
  on public.games (lower(game_url))
  where game_url is not null and btrim(game_url) <> '';

-- Safe RPC for incrementing real play counts on approved games
create or replace function public.increment_game_plays(target_game_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_plays integer;
begin
  update public.games
  set plays = plays + 1
  where id = target_game_id
    and status = 'approved'
  returning plays into updated_plays;

  return coalesce(updated_plays, 0);
end;
$$;

-- 4. Storage Buckets
insert into storage.buckets (id, name, public)
values ('game-thumbnails', 'game-thumbnails', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('game-uploads', 'game-uploads', false)
on conflict (id) do nothing;

drop policy if exists "Authenticated upload thumbnails" on storage.objects;
create policy "Authenticated upload thumbnails"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'game-thumbnails' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Admins manage all thumbnails" on storage.objects;
create policy "Admins manage all thumbnails"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'game-thumbnails' and public.is_admin())
  with check (bucket_id = 'game-thumbnails' and public.is_admin());

drop policy if exists "Public read thumbnails" on storage.objects;
create policy "Public read thumbnails"
  on storage.objects for select
  using (bucket_id = 'game-thumbnails');

drop policy if exists "Authenticated upload game zips" on storage.objects;
create policy "Authenticated upload game zips"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'game-uploads' and (storage.foldername(name))[1] = auth.uid()::text);

-- 5. Schema, Function & Table Grants (required by PostgREST before RLS policies run)
grant usage on schema public to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.increment_game_plays(uuid) to anon, authenticated;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;

grant select on table public.game_categories to anon;
grant select, insert, update, delete on table public.game_categories to authenticated;

grant select on table public.games to anon;
grant select, insert, update, delete on table public.games to authenticated;

-- Refresh PostgREST schema cache
notify pgrst, 'reload schema';
