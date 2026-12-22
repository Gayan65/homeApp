-- Lets the app's dashboard read the readings.
--
-- Run this once in the SQL Editor of a Supabase project whose `readings` table
-- was created before the app had a dashboard. A new project gets the same
-- from schema.sql and does not need this file.
--
-- After this, anyone who has the publishable key can read every reading. They
-- still cannot change or delete them.

grant select on table public.readings to anon;

create policy "The app can read readings"
  on public.readings
  for select
  to anon
  using (true);

-- For the dashboard, which asks for the newest rows of all boards.
create index if not exists readings_time on public.readings (created_at desc);
