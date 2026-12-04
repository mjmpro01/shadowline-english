-- +goose Up
-- The writer agent: it writes a blog article from the most asked question
-- topic, in Vietnamese and English, checks it, and publishes it on a schedule.
-- Off until an admin turns it on.
create table writer_settings (
  id           boolean primary key default true check (id),
  enabled      boolean not null default false,
  per_week     int not null default 2 check (per_week between 1 and 3),
  -- ISO weekdays, Monday 1 to Sunday 7, on Vietnam's clock.
  publish_days int[] not null default '{2,5}',
  publish_hour int not null default 8 check (publish_hour between 0 and 23),
  auto_publish boolean not null default true,
  updated_at   timestamptz not null default now()
);
insert into writer_settings default values;

-- Every time it writes, or tries to: what about, how it went, what it cost.
create table writer_runs (
  id                bigserial primary key,
  -- The Vietnam day of a scheduled slot; null for one asked for by hand.
  slot              date,
  trigger           text not null check (trigger in ('schedule', 'manual')),
  status            text not null default 'running'
                    check (status in ('running', 'published', 'draft', 'failed', 'skipped')),
  topic_id          uuid references question_topics on delete set null,
  topic_title       text not null default '',
  article_pair      uuid,
  issues            jsonb not null default '[]',
  error             text not null default '',
  prompt_tokens     int not null default 0,
  completion_tokens int not null default 0,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz
);
create index writer_runs_started_idx on writer_runs (started_at desc);
-- A slot is written once: a failed try may be tried again.
create unique index writer_runs_slot_idx on writer_runs (slot) where slot is not null and status <> 'failed';

-- +goose Down
drop table writer_runs;
drop table writer_settings;
