-- +goose Up
-- Questions learners ask about English, gathered for the blog to answer:
-- Reddit and Stack Exchange titles, the site's own Search Console queries, and
-- questions an admin pastes (from Facebook groups, say). Only the text is kept,
-- never who asked, and it is never published: it is a topic to write about.
-- Questions that ask the same thing share a topic, ranked for the writer.
create table question_topics (
  id           uuid primary key default gen_random_uuid(),
  key          text not null,
  lang         text not null check (lang in ('vi', 'en')),
  title        text not null,
  state        text not null default 'new' check (state in ('new', 'pinned', 'skipped', 'used')),
  score        real not null default 0,
  questions    int not null default 0,
  article_pair uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (lang, key)
);
create index question_topics_rank_idx on question_topics (lang, state, score desc);

create table questions (
  id          uuid primary key default gen_random_uuid(),
  source      text not null check (source in ('reddit', 'stackexchange', 'searchconsole', 'manual')),
  external_id text not null,
  text        text not null,
  lang        text not null check (lang in ('vi', 'en')),
  url         text not null default '',
  score       int not null default 0,
  comments    int not null default 0,
  views       int not null default 0,
  impressions int not null default 0,
  clicks      int not null default 0,
  position    real not null default 0,
  topic_id    uuid references question_topics on delete set null,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  unique (source, external_id)
);
create index questions_topic_idx on questions (topic_id);

-- Each gather, per source, for the console to say how it went.
create table question_runs (
  id      bigserial primary key,
  source  text not null,
  ran_at  timestamptz not null default now(),
  ok      boolean not null,
  fetched int not null default 0,
  added   int not null default 0,
  error   text not null default ''
);
create index question_runs_source_idx on question_runs (source, ran_at desc);

-- +goose Down
drop table question_runs;
drop table questions;
drop table question_topics;
