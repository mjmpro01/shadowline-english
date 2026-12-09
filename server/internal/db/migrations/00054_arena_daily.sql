-- +goose Up
-- The Arena's day: three quests, and a check-in that pays more for every day
-- in a row.

-- What a duel did that some quests count: specials landed, fast answers.
alter table duels add column specials int not null default 0;
alter table duels add column fast int not null default 0;

-- A quest's reward taken, once a day; quest 'chest' is the bonus for all three.
create table arena_quest_claims (
  user_id    uuid not null references users(id) on delete cascade,
  day        date not null,
  quest      text not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, day, quest)
);

-- A day checked in, and how many days running it made.
create table arena_checkins (
  user_id uuid not null references users(id) on delete cascade,
  day     date not null,
  streak  int  not null check (streak >= 1),
  primary key (user_id, day)
);

-- +goose Down
drop table arena_checkins;
drop table arena_quest_claims;
alter table duels drop column fast;
alter table duels drop column specials;
