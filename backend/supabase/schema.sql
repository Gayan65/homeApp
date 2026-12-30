-- Supabase table for the readings that the ESP32 boards upload and the app
-- shows on its dashboard.
--
-- Run this once in the SQL Editor of a new Supabase project. A project whose
-- table was created before boards had a secret ID needs
-- add_board_secret.sql instead.
--
-- The board sends one row a minute with the project's publishable key:
--   POST /rest/v1/readings   {"device_id":"<board ID>","temperature":24.6,"humidity":48.0}
-- The app reads one board's rows with the same key and that board's ID:
--   POST /rest/v1/rpc/board_readings   {"board_id":"<board ID>","max_rows":500}
-- The names here must match uploadReading() in
-- firmware/esp32_climate_monitor/esp32_climate_monitor.ino and
-- src/cloud/parseReadings.ts in the app.

create table public.readings (
  id bigint generated always as identity primary key,
  -- The board's secret ID: 32 random characters.
  device_id text not null check (char_length(device_id) between 1 and 64),
  -- Degrees Celsius and percent. The limits are the DHT22's range, so a
  -- request with nonsense values is refused.
  temperature real not null check (temperature between -40 and 80),
  humidity real not null check (humidity between 0 and 100),
  -- Set by the database. The board has no clock.
  created_at timestamptz not null default now()
);

create index readings_device_time on public.readings (device_id, created_at desc);

-- The publishable key is on every board and in the app, so treat it as
-- public. With it a client may add rows, and read those of a board whose ID it
-- knows. It cannot list the table, or change or delete rows.
alter table public.readings enable row level security;

revoke all on table public.readings from anon, authenticated;
grant insert on table public.readings to anon;

create policy "Boards can add readings"
  on public.readings
  for insert
  to anon
  with check (true);

-- The readings of one board, newest first. The ID works like a password: it is
-- 32 random characters that only the board and the phone that set it up know.
-- Shorter IDs (the Bluetooth addresses of earlier) are never answered, because
-- a board broadcasts its address.
create or replace function public.board_readings(
  board_id text,
  since timestamptz default '-infinity',
  after_id bigint default 0,
  before_id bigint default 9223372036854775807,
  max_rows integer default 500
)
returns setof public.readings
language sql
stable
security definer
set search_path = ''
as $$
  select r.*
  from public.readings as r
  where char_length(board_id) >= 32
    and r.device_id = board_id
    and r.created_at >= since
    and r.id > after_id
    and r.id < before_id
  order by r.created_at desc, r.id desc
  limit least(greatest(max_rows, 1), 1000);
$$;

revoke execute on function public.board_readings from public, anon, authenticated;
grant execute on function public.board_readings to anon;
