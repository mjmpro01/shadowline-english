-- +goose Up
-- The blog: articles about learning English, read on the public site under
-- /blog/. An article is written in Vietnamese and in English; the two share a
-- pair_id and link to each other. Written by hand in the console for now, and
-- by the writer agent later (source).
create table articles (
  id           uuid primary key default gen_random_uuid(),
  pair_id      uuid not null default gen_random_uuid(),
  lang         text not null check (lang in ('vi', 'en')),
  slug         text not null,
  title        text not null,
  description  text not null default '',
  body_md      text not null default '',
  faq          jsonb not null default '[]',
  keyword      text not null default '',
  topic        text not null default '',
  status       text not null default 'draft' check (status in ('draft', 'published', 'unpublished')),
  source       text not null default 'manual' check (source in ('manual', 'agent')),
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (lang, slug),
  unique (pair_id, lang)
);
create index articles_published_idx on articles (lang, published_at desc) where status = 'published';

-- +goose Down
drop table articles;
