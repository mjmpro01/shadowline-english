-- +goose Up
-- Telling search engines about the blog: every public URL, whether it is
-- live, when it changed and when search engines were last told, and what
-- Google says it has done with it. IndexNow's key is made here once.
create table indexing_settings (
  id           int primary key default 1 check (id = 1),
  indexnow_key text not null
);

create table indexed_urls (
  url             text primary key,
  lang            text not null check (lang in ('vi', 'en')),
  article_id      uuid references articles (id) on delete set null,
  title           text not null default '',
  live            boolean not null default true,
  changed_at      timestamptz not null default now(),
  notified_at     timestamptz,
  google_verdict  text not null default '',
  google_coverage text not null default '',
  last_crawl      timestamptz,
  inspected_at    timestamptz,
  error           text not null default ''
);
create index indexed_urls_pending_idx on indexed_urls (changed_at) where notified_at is null;

create table indexing_runs (
  id      bigserial primary key,
  ran_at  timestamptz not null default now(),
  channel text not null check (channel in ('sitemap', 'indexnow', 'inspect')),
  ok      boolean not null,
  count   int not null default 0,
  error   text not null default ''
);
create index indexing_runs_channel_idx on indexing_runs (channel, ran_at desc);

-- +goose Down
drop table indexing_runs;
drop table indexed_urls;
drop table indexing_settings;
