-- ============================================================================
-- HIDAMES SUPABASE SCHEMA (PostgreSQL + Row Level Security + Storage)
-- Safe & additive migration: preserves all existing tables and records.
-- Run this in your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. User Profiles (roles + permanent level/XP/history summary)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'player' check (role in ('player', 'developer', 'admin')),
  created_at timestamptz not null default now()
);

-- Safe additive columns for permanent user accounts & progression
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists level integer not null default 1 check (level >= 1);
alter table public.profiles add column if not exists xp integer not null default 0 check (xp >= 0);
alter table public.profiles add column if not exists total_games_played integer not null default 0 check (total_games_played >= 0);
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_profiles_unique_username
  on public.profiles (lower(username))
  where username is not null and btrim(username) <> '';

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Users can update own display_name" on public.profiles;
drop policy if exists "Users can update own profile fields" on public.profiles;
create policy "Users can update own profile fields"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Defense-in-depth trigger: blocks direct client tampering with role, XP, level & play count
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role
       or new.xp is distinct from old.xp
       or new.level is distinct from old.level
       or new.total_games_played is distinct from old.total_games_played then
      raise exception 'permission denied: privileged profile fields cannot be modified directly';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_columns on public.profiles;
create trigger trg_protect_profile_privileged_columns
  before update on public.profiles
  for each row execute procedure public.protect_profile_privileged_columns();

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
declare
  base_name text;
  clean_username text;
begin
  base_name := coalesce(
    nullif(btrim(new.raw_user_meta_data->>'username'), ''),
    nullif(btrim(new.raw_user_meta_data->>'display_name'), ''),
    split_part(new.email, '@', 1)
  );
  clean_username := nullif(regexp_replace(lower(base_name), '[^a-z0-9_]', '', 'g'), '');
  if clean_username is not null and exists (
    select 1 from public.profiles where lower(username) = clean_username
  ) then
    clean_username := clean_username || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;

  insert into public.profiles (id, display_name, username, role, level, xp, total_games_played)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data->>'display_name'), ''), base_name),
    clean_username,
    'player',
    1,
    0,
    0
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
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Seed default categories (additive upsert — keeps any custom admin categories)
insert into public.game_categories (slug, name, icon, description, display_order) values
  ('action', 'Action', '⚡', 'Fast-paced combat and reflex challenges.', 1),
  ('adventure', 'Adventure', '🧭', 'Explore worlds and uncover quests.', 2),
  ('arcade', 'Arcade', '🕹️', 'Classic high-score arcade hits.', 3),
  ('racing', 'Racing', '🏎️', 'High-speed tracks and drift challenges.', 4),
  ('puzzle', 'Puzzle', '🧩', 'Brain teasers, logic & image puzzles.', 5),
  ('sports', 'Sports', '🏅', 'Basketball, cricket, tennis & athletics.', 6),
  ('football', 'Football', '⚽', 'Soccer matches, free kicks & tournaments.', 7),
  ('multiplayer', 'Multiplayer', '🌐', 'Real-time rooms with friends online.', 8),
  ('shooting', 'Shooting', '🎯', 'Aim, tactical shooters & target battles.', 9),
  ('strategy', 'Strategy', '♟️', 'Tactical planning and smart moves.', 10),
  ('casual', 'Casual', '✨', 'Quick, relaxing pick-up-and-play fun.', 11),
  ('girls', 'Girls', '💖', 'Fashion, makeover, cooking & creative fun.', 12),
  ('simulation', 'Simulation', '🛠️', 'Build, manage, and simulate worlds.', 13),
  ('brain-games', 'Brain Games', '🧠', 'Memory, math, trivia & mind challenges.', 14),
  ('kids-games', 'Kids Games', '🎈', 'Fun, family-friendly browser games.', 15),
  ('two-player', 'Two Player', '👥', 'Pass & play or criss-cross duels.', 16),
  ('board-games', 'Board Games', '🎲', 'Classic tabletop favorites online.', 17)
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

drop policy if exists "Anyone can view approved games" on public.games;
create policy "Anyone can view approved games"
  on public.games for select
  using (status = 'approved');

drop policy if exists "Developers view own submissions" on public.games;
create policy "Developers view own submissions"
  on public.games for select
  to authenticated
  using (auth.uid() = developer_id);

drop policy if exists "Authenticated users can submit pending games" on public.games;
create policy "Authenticated users can submit pending games"
  on public.games for insert
  to authenticated
  with check (
    auth.uid() = developer_id
    and status = 'pending'
    and is_featured = false
    and is_popular = false
    and plays = 0
    and admin_feedback is null
  );

drop policy if exists "Admins full access to games" on public.games;
create policy "Admins full access to games"
  on public.games for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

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

-- 4. Permanent User Favorites
create table if not exists public.user_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_key text not null,
  game_title text not null,
  thumbnail_url text default '',
  category text default 'Arcade',
  play_url text default '',
  created_at timestamptz not null default now(),
  unique (user_id, game_key)
);

alter table public.user_favorites enable row level security;

drop policy if exists "Users read own favorites" on public.user_favorites;
create policy "Users read own favorites"
  on public.user_favorites for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own favorites" on public.user_favorites;
create policy "Users insert own favorites"
  on public.user_favorites for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own favorites" on public.user_favorites;
create policy "Users delete own favorites"
  on public.user_favorites for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Permanent User Gaming History (mutated ONLY via secure RPC)
create table if not exists public.user_game_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_key text not null,
  game_title text not null,
  thumbnail_url text default '',
  category text default 'Arcade',
  play_url text default '',
  play_count integer not null default 1 check (play_count >= 1),
  last_played_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, game_key)
);

alter table public.user_game_history enable row level security;

drop policy if exists "Users read own history" on public.user_game_history;
create policy "Users read own history"
  on public.user_game_history for select
  to authenticated
  using (auth.uid() = user_id);

-- 6. Game-Specific Progress Save Slots (for games with real save sync)
create table if not exists public.user_game_saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_key text not null,
  progress_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, game_key)
);

alter table public.user_game_saves enable row level security;

drop policy if exists "Users read own game saves" on public.user_game_saves;
create policy "Users read own game saves"
  on public.user_game_saves for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own game saves" on public.user_game_saves;
create policy "Users insert own game saves"
  on public.user_game_saves for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own game saves" on public.user_game_saves;
create policy "Users update own game saves"
  on public.user_game_saves for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 7. Secure Server-Side XP, Level & Play History RPC
-- Level curve: Level = floor(sqrt(xp / 100)) + 1
--   Lvl 1: 0 XP | Lvl 2: 100 XP | Lvl 3: 400 XP | Lvl 4: 900 XP | Lvl 5: 1600 XP
-- Cooldown: Awards +25 XP at most once every 30s per game to prevent XP farming.
create or replace function public.record_user_game_play(
  p_game_key text,
  p_game_title text,
  p_thumbnail_url text default '',
  p_category text default 'Arcade',
  p_play_url text default '',
  p_db_game_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_last_played timestamptz;
  v_play_count integer := 1;
  v_xp_gain integer := 25;
  v_new_xp integer;
  v_new_level integer;
  v_total_plays integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  if p_game_key is null or btrim(p_game_key) = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid_game_key');
  end if;

  -- Ensure profile row exists safely
  insert into public.profiles (id, display_name, role, level, xp, total_games_played)
  values (v_uid, 'Player', 'player', 1, 0, 0)
  on conflict (id) do nothing;

  -- Check previous play timestamp for anti-spam XP cooldown
  select last_played_at into v_last_played
  from public.user_game_history
  where user_id = v_uid and game_key = btrim(p_game_key);

  if v_last_played is not null and (now() - v_last_played) < interval '30 seconds' then
    v_xp_gain := 0;
  end if;

  -- Upsert game history
  insert into public.user_game_history (user_id, game_key, game_title, thumbnail_url, category, play_url, play_count, last_played_at)
  values (
    v_uid,
    btrim(p_game_key),
    left(coalesce(nullif(btrim(p_game_title), ''), 'HIDAMES Game'), 120),
    left(coalesce(p_thumbnail_url, ''), 600),
    left(coalesce(nullif(btrim(p_category), ''), 'Arcade'), 60),
    left(coalesce(p_play_url, ''), 400),
    1,
    now()
  )
  on conflict (user_id, game_key) do update set
    game_title = excluded.game_title,
    thumbnail_url = case when excluded.thumbnail_url <> '' then excluded.thumbnail_url else public.user_game_history.thumbnail_url end,
    category = excluded.category,
    play_url = case when excluded.play_url <> '' then excluded.play_url else public.user_game_history.play_url end,
    play_count = public.user_game_history.play_count + 1,
    last_played_at = now()
  returning play_count into v_play_count;

  -- Securely award XP, recompute level & increment total plays
  update public.profiles
  set
    xp = xp + v_xp_gain,
    level = floor(sqrt((xp + v_xp_gain)::numeric / 100.0))::integer + 1,
    total_games_played = total_games_played + 1,
    updated_at = now()
  where id = v_uid
  returning xp, level, total_games_played into v_new_xp, v_new_level, v_total_plays;

  -- Also increment public game counter if it's an approved DB game
  if p_db_game_id is not null and v_xp_gain > 0 then
    update public.games
    set plays = plays + 1
    where id = p_db_game_id and status = 'approved';
  end if;

  return jsonb_build_object(
    'ok', true,
    'xp', v_new_xp,
    'level', v_new_level,
    'xp_awarded', v_xp_gain,
    'total_games_played', v_total_plays,
    'game_play_count', v_play_count
  );
end;
$$;

-- Safe profile update RPC (validates username format & prevents role/xp/level tampering)
create or replace function public.update_user_profile(
  p_display_name text,
  p_username text,
  p_bio text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_display text := left(btrim(coalesce(p_display_name, '')), 40);
  v_bio text := left(btrim(coalesce(p_bio, '')), 200);
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Please sign in first.');
  end if;

  if v_username <> '' and v_username !~ '^[a-z0-9_]{3,24}$' then
    return jsonb_build_object('ok', false, 'error', 'Username must be 3–24 characters using only letters, numbers, and underscores.');
  end if;

  if v_username <> '' and exists (
    select 1 from public.profiles where lower(username) = v_username and id <> v_uid
  ) then
    return jsonb_build_object('ok', false, 'error', 'That username is already taken.');
  end if;

  update public.profiles
  set
    display_name = coalesce(nullif(v_display, ''), display_name),
    username = nullif(v_username, ''),
    bio = v_bio,
    updated_at = now()
  where id = v_uid;

  return jsonb_build_object('ok', true);
end;
$$;

-- 8. Storage Buckets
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

drop policy if exists "Admins manage all game zips" on storage.objects;
create policy "Admins manage all game zips"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'game-uploads' and public.is_admin())
  with check (bucket_id = 'game-uploads' and public.is_admin());

-- 8B. Secure Admin-Only User Management RPCs
create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  display_name text,
  username text,
  role text,
  level integer,
  xp integer,
  total_games_played integer,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden: admin role required' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    u.email::text,
    p.display_name,
    p.username,
    p.role,
    p.level,
    p.xp,
    p.total_games_played,
    p.created_at
  from public.profiles p
  left join auth.users u on u.id = p.id
  order by p.created_at desc
  limit 200;
end;
$$;

create or replace function public.admin_set_user_role(
  target_user_id uuid,
  new_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden: admin role required' using errcode = '42501';
  end if;

  if new_role not in ('player', 'developer', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'Invalid role specified.');
  end if;

  if target_user_id = auth.uid() and new_role <> 'admin' then
    return jsonb_build_object('ok', false, 'error', 'You cannot remove your own admin role.');
  end if;

  update public.profiles
  set role = new_role, updated_at = now()
  where id = target_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'User profile not found.');
  end if;

  return jsonb_build_object('ok', true, 'user_id', target_user_id, 'role', new_role);
end;
$$;

-- 9. Schema, Function & Table Grants (required by PostgREST before RLS policies run)
grant usage on schema public to anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.increment_game_plays(uuid) to anon, authenticated;
revoke execute on function public.record_user_game_play(text, text, text, text, text, uuid) from public, anon;
grant execute on function public.record_user_game_play(text, text, text, text, text, uuid) to authenticated;
revoke execute on function public.update_user_profile(text, text, text) from public, anon;
grant execute on function public.update_user_profile(text, text, text) to authenticated;
revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
revoke execute on function public.admin_set_user_role(uuid, text) from public, anon;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name, username, bio, avatar_url) on table public.profiles to authenticated;

revoke all on table public.user_favorites from anon, authenticated;
grant select, insert, delete on table public.user_favorites to authenticated;

revoke all on table public.user_game_history from anon, authenticated;
grant select on table public.user_game_history to authenticated;

revoke all on table public.user_game_saves from anon, authenticated;
grant select, insert, update on table public.user_game_saves to authenticated;

grant select on table public.game_categories to anon;
grant select, insert, update, delete on table public.game_categories to authenticated;

grant select on table public.games to anon;
grant select, insert, update, delete on table public.games to authenticated;

-- Refresh PostgREST schema cache
notify pgrst, 'reload schema';
