-- Supabase table for the readings that the ESP32 boards upload.
--
-- Run this once in the SQL Editor of the Supabase project.
--
-- The board sends one row a minute with the project's publishable key:
--   POST /rest/v1/readings   {"device_id":"E0:72:...","temperature":24.6,"humidity":48.0}
-- The names here must match uploadReading() in
-- firmware/esp32_climate_monitor/esp32_climate_monitor.ino.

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

-- The publishable key is on every board, so treat it as public. With it a
-- client may add rows and nothing else: it cannot read, change or delete them.
alter table public.readings enable row level security;

revoke all on table public.readings from anon, authenticated;
grant insert on table public.readings to anon;

create policy "Boards can add readings"
  on public.readings
  for insert
  to anon
  with check (true);
