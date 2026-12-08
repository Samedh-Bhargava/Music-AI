-- Sonora cloud library.
--
-- Conflict rules (implemented in static/app.js `mergeCloudLibrary`):
--   * Each project carries its own `updatedAt` timestamp. When the same
--     project exists on two devices, the copy with the later `updatedAt` wins.
--   * Deletions are recorded as timestamped tombstones in `deleted_at`
--     ({ "<project-id>": "<iso-timestamp>" }). A tombstone suppresses a
--     project only when the tombstone is newer than the project's
--     `updatedAt`, so re-creating a deleted score (new id, or an edit that
--     post-dates the deletion) is never silently swallowed.
--   * `deleted_ids` is kept for backward compatibility with older clients;
--     new clients write `deleted_at` and read both.
--
-- One row per user. Row-level security below restricts every operation to
-- the row owner; see server/test_phase1.py for the automated checks.
create table if not exists public.sonora_libraries (
    user_id uuid primary key references auth.users (id) on delete cascade,
    projects jsonb not null default '[]'::jsonb check (jsonb_typeof(projects) = 'array'),
    deleted_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(deleted_ids) = 'array'),
    deleted_at jsonb not null default '{}'::jsonb check (jsonb_typeof(deleted_at) = 'object'),
    current_id text,
    note_names_visible boolean not null default false,
    updated_at timestamptz not null default now()
);

-- Upgrade path for libraries created before timestamped tombstones existed.
alter table public.sonora_libraries
    add column if not exists deleted_at jsonb not null default '{}'::jsonb;

alter table public.sonora_libraries enable row level security;

drop policy if exists "Users can read their own Sonora library" on public.sonora_libraries;
create policy "Users can read their own Sonora library"
    on public.sonora_libraries for select to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own Sonora library" on public.sonora_libraries;
create policy "Users can create their own Sonora library"
    on public.sonora_libraries for insert to authenticated
    with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own Sonora library" on public.sonora_libraries;
create policy "Users can update their own Sonora library"
    on public.sonora_libraries for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

grant select, insert, update on public.sonora_libraries to authenticated;
