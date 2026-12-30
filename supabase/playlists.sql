-- Playlists de cada usuário. Rode uma vez no Supabase: SQL Editor > New query > Run.
-- Pode ser executado de novo sem perder dados.

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create index if not exists playlists_user_id on public.playlists (user_id);

-- track_id é o caminho do arquivo no Azure (ex.: forro/musica.mp3).
create table if not exists public.playlist_tracks (
  id bigint generated always as identity primary key,
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  track_id text not null check (char_length(track_id) between 1 and 1024),
  unique (playlist_id, track_id)
);

-- O próprio banco garante que cada pessoa só vê e altera as playlists dela.
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;

drop policy if exists "dono da playlist" on public.playlists;
create policy "dono da playlist" on public.playlists for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "dono da playlist" on public.playlist_tracks;
create policy "dono da playlist" on public.playlist_tracks for all to authenticated
  using (playlist_id in (select id from public.playlists where user_id = (select auth.uid())))
  with check (playlist_id in (select id from public.playlists where user_id = (select auth.uid())));

revoke all on public.playlists, public.playlist_tracks from anon;
grant select, insert, update, delete on public.playlists, public.playlist_tracks to authenticated;

notify pgrst, 'reload schema';
