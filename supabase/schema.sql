-- Per-user preferences. One row per auth user.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  chart_overlays text[] not null default array['supertrend','trend_200d','adx'],
  decision_indicators text[] not null default array['supertrend','trend_200d','adx'],
  combine_method text not null default 'all'
    check (combine_method in ('all','majority','tiebreak')),
  onboarded boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "own profile read"  on public.profiles for select using (auth.uid() = id);
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id);

-- Auto-create a default profile row when a new auth user signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Future: personal watchlist (not used in v1 UI, table ready for later).
create table if not exists public.watchlist (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null,
  created_at timestamptz not null default now(),
  unique (user_id, symbol)
);
alter table public.watchlist enable row level security;
create policy "own watchlist" on public.watchlist for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
