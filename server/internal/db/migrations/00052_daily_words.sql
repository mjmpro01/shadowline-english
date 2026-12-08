-- +goose Up
-- "Từ mới hôm nay": every day a learner is given a few new words from the
-- word bank, learns them on cards, takes a short quiz, and the words go into
-- their vocabulary to be reviewed.

-- How many words a day, from which level up.
create table daily_word_prefs (
  user_id    uuid primary key references users(id) on delete cascade,
  per_day    int  not null default 10 check (per_day in (5, 10, 20)),
  level      text not null default 'A1' check (level in ('A1', 'A2', 'B1', 'B2')),
  chosen     boolean not null default false,
  updated_at timestamptz not null default now()
);

-- The words given on each day, in order. A word is given to a learner once.
create table daily_words (
  user_id  uuid not null references users(id) on delete cascade,
  day      date not null,
  position int  not null,
  word     text not null references wordbank(word) on delete cascade,
  primary key (user_id, day, position),
  unique (user_id, word)
);

-- A day's words learned and the quiz taken.
create table daily_word_days (
  user_id     uuid not null references users(id) on delete cascade,
  day         date not null,
  finished_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Where a card came from: a word tapped in a clip ('tap'), or the word bank
-- ('wordbank'), whose Vietnamese meaning the card keeps.
alter table vocab_words add column source text not null default 'tap';

-- +goose Down
alter table vocab_words drop column source;
drop table daily_word_days;
drop table daily_words;
drop table daily_word_prefs;
