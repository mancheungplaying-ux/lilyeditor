-- Bảng đồng bộ của LilyEditor. Chạy một lần trong Supabase (SQL Editor); chạy lại cũng không mất dữ liệu.
-- Mỗi dòng là một bộ truyện hoặc một chương. Chỉ chủ tài khoản đọc và ghi được dòng của mình (RLS).

create table if not exists public.sync_items (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('stories', 'chapters')),
  id         text        not null check (length(id) between 1 and 64),
  data       jsonb,
  deleted    boolean     not null default false,
  rev        bigint      not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);
create index if not exists sync_items_rev on public.sync_items (user_id, rev);
create sequence if not exists public.sync_items_rev_seq;

alter table public.sync_items enable row level security;
drop policy if exists "chu tai khoan" on public.sync_items;
create policy "chu tai khoan" on public.sync_items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.sync_items from anon, authenticated;
grant select, insert, update on public.sync_items to authenticated;
revoke all on sequence public.sync_items_rev_seq from anon, authenticated;
grant usage on sequence public.sync_items_rev_seq to authenticated;

-- Ghi một nhóm thay đổi. Mỗi mục gửi kèm "base": số phiên bản mà máy đó đã thấy.
-- Nếu trên máy chủ đã có bản mới hơn thì không ghi đè mà trả bản đó về để máy tự gộp.
create or replace function public.sync_push(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it  jsonb;
  cur public.sync_items;
  r   bigint;
  out jsonb := '[]'::jsonb;
begin
  if uid is null then raise exception 'chua dang nhap' using errcode = '42501'; end if;
  -- Ghi lần lượt theo từng tài khoản, để số phiên bản luôn hiện ra đúng thứ tự.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));
  for it in select * from pg_catalog.jsonb_array_elements(items) loop
    select * into cur from public.sync_items s
      where s.user_id = uid and s.kind = it->>'kind' and s.id = it->>'id';
    if found and cur.rev <> coalesce((it->>'base')::bigint, 0) then
      out := out || pg_catalog.jsonb_build_object('kind', cur.kind, 'id', cur.id, 'ok', false,
        'row', pg_catalog.jsonb_build_object('kind', cur.kind, 'id', cur.id, 'data', cur.data, 'deleted', cur.deleted, 'rev', cur.rev));
      continue;
    end if;
    r := pg_catalog.nextval('public.sync_items_rev_seq');
    insert into public.sync_items (user_id, kind, id, data, deleted, rev, updated_at)
      values (uid, it->>'kind', it->>'id', nullif(it->'data', 'null'::jsonb), coalesce((it->>'deleted')::boolean, false), r, pg_catalog.now())
      on conflict (user_id, kind, id) do update
        set data = excluded.data, deleted = excluded.deleted, rev = excluded.rev, updated_at = excluded.updated_at;
    out := out || pg_catalog.jsonb_build_object('kind', it->>'kind', 'id', it->>'id', 'ok', true, 'rev', r);
  end loop;
  return out;
end $$;
revoke all on function public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;
