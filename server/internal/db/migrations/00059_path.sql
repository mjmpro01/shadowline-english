-- +goose Up
-- The learning path, zero to hero: stages (Zero, A1 … Hero) of lessons, read
-- from data/path.json on start (db/seed_path.go), and each learner's way along
-- it: where they chose to start, the lessons they passed and their stars, and
-- the stage exams they took.
create table path_stages (
  id       text primary key,
  position int  not null,
  level    text not null,
  title_vi text not null,
  title_en text not null,
  about_vi text not null default '',
  about_en text not null default ''
);

create table path_lessons (
  id       text primary key,
  stage_id text not null references path_stages (id) on delete cascade,
  position int  not null,
  content  jsonb not null
);
create index path_lessons_stage on path_lessons (stage_id, position);

create table path_learners (
  user_id     uuid primary key references users (id) on delete cascade,
  start_stage text not null references path_stages (id) on delete cascade,
  chosen_at   timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table path_done (
  user_id    uuid not null references users (id) on delete cascade,
  lesson_id  text not null references path_lessons (id) on delete cascade,
  stars      int  not null check (stars between 1 and 3),
  best_score int  not null check (best_score between 0 and 100),
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table path_exams (
  user_id    uuid not null references users (id) on delete cascade,
  stage_id   text not null references path_stages (id) on delete cascade,
  best_score int  not null default 0 check (best_score between 0 and 100),
  attempts   int  not null default 0,
  passed_at  timestamptz,
  primary key (user_id, stage_id)
);

-- +goose Down
drop table path_exams;
drop table path_done;
drop table path_learners;
drop table path_lessons;
drop table path_stages;
