-- Supabase table for the readings that the ESP32 boards upload and the app
-- shows on its dashboard.
--
-- Run this once in the SQL Editor of a new Supabase project. A project whose
-- table was created before the app had a dashboard needs only
-- add_app_read_access.sql.
--
-- The board sends one row a minute with the project's publishable key:
--   POST /rest/v1/readings   {"device_id":"E0:72:...","temperature":24.6,"humidity":48.0}
-- The app reads the newest rows with the same key:
--   GET /rest/v1/readings?select=device_id,temperature,humidity,created_at&order=created_at.desc
-- The names here must match uploadReading() in
-- firmware/esp32_climate_monitor/esp32_climate_monitor.ino and
-- src/cloud/parseReadings.ts in the app.

create table public.readings (
  id bigint generated always as identity primary key,
  -- The board's Bluetooth address.
  device_id text not null check (char_length(device_id) between 1 and 64),
  -- Degrees Celsius and percent. The limits are the DHT22's range, so a
  -- request with nonsense values is refused.
  temperature real not null check (temperature between -40 and 80),
  humidity real not null check (humidity between 0 and 100),
  -- Set by the database. The board has no clock.
  created_at timestamptz not null default now()
);

create index readings_device_time on public.readings (device_id, created_at desc);
-- For the dashboard, which asks for the newest rows of all boards.
create index readings_time on public.readings (created_at desc);

-- The publishable key is on every board and in the app, so treat it as
-- public. With it a client may add rows and read them, and nothing else: it
-- cannot change or delete them. Anyone who has the key can read every reading.
alter table public.readings enable row level security;

revoke all on table public.readings from anon, authenticated;
grant insert, select on table public.readings to anon;

create policy "Boards can add readings"
  on public.readings
  for insert
  to anon
  with check (true);

create policy "The app can read readings"
  on public.readings
  for select
  to anon
  using (true);
