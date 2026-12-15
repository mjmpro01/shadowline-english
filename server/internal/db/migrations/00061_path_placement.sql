-- +goose Up
-- The placement test: a few questions per stage, stopping at the first stage
-- answered below the mark, which is the stage it recommends starting at. Kept
-- to see how learners place; taking it changes nothing on its own.
create table path_placements (
  id          bigserial primary key,
  user_id     uuid not null references users (id) on delete cascade,
  taken_at    timestamptz not null default now(),
  scores      jsonb not null,
  recommended text not null references path_stages (id) on delete cascade
);
create index path_placements_user on path_placements (user_id, taken_at desc);

-- +goose Down
drop table path_placements;
