-- One reporter (a hashed address, no address kept) counts once per source or subtitle in 14 days,
-- so one device retrying a flaky source, or one caller repeating a report, cannot flag it for everyone.
create table if not exists public.health_votes (
  kind text not null,
  title text not null,
  item text not null,
  who text not null,
  at timestamptz not null default now(),
  primary key (kind, title, item, who)
);
alter table public.health_votes enable row level security;

create or replace function public.health_report(p_kind text, p_title text, p_item text, p_ok boolean, p_who text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  delete from public.health_votes where kind = p_kind and title = p_title and item = p_item and who = p_who and at < now() - interval '14 days';
  insert into public.health_votes (kind, title, item, who) values (p_kind, p_title, p_item, p_who) on conflict do nothing;
  if not found then return; end if; -- this reporter already counted for this item
  perform public.health_report(p_kind, p_title, p_item, p_ok);
  if random() < 0.01 then delete from public.health_votes where at < now() - interval '14 days'; end if;
end $$;
revoke all on function public.health_report(text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.health_report(text, text, text, boolean, text) to service_role;
