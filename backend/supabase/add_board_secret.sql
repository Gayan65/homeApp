-- For a project whose table was created before boards had a secret ID. Run it
-- once in the SQL Editor. New projects need only schema.sql.
--
-- Before this, anyone with the publishable key could read every reading. From
-- now on the only way to read is board_readings(), which needs a board's ID.
--
-- An app from before this change can no longer show readings: install the new
-- one. Boards with the old sketch keep storing readings, but nobody can read
-- those: upload the new sketch too.

begin;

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

-- No direct reading of the table any more.
drop policy if exists "The app can read readings" on public.readings;
revoke select on table public.readings from anon, authenticated;

commit;

-- Tell the API about the new function at once.
notify pgrst, 'reload schema';
