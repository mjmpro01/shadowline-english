-- +goose Up
-- A real voice for the word bank's example sentences, and practice with them.
--
-- The worker reads every example aloud (Piper, an open voice) and keeps each as
-- a clip, so the sentences can be shadowed and scored like any line of the
-- library. Those clips are not part of the library: `kind` keeps them out of
-- the lists, the search and the studio.

alter table clips add column kind text not null default 'library'
  check (kind in ('library', 'wordbank'));
create index clips_kind_idx on clips (kind) where kind <> 'library';

-- Which clip reads a word's example. `example_hash` is the md5 of the sentence
-- it was made from: an edited sentence is read again. The clip of the old one
-- stays, because takes may point at it.
create table wordbank_audio (
  word         text primary key references wordbank(word) on delete cascade,
  clip_id      uuid not null references clips(id) on delete cascade,
  example_hash text not null,
  voice        text not null,
  created_at   timestamptz not null default now()
);

-- When the learner wrote the day's sentences down, so that counts once a day.
alter table daily_word_days add column dictated_at timestamptz;

-- +goose Down
alter table daily_word_days drop column dictated_at;
drop table wordbank_audio;
delete from clips where kind = 'wordbank';
drop index clips_kind_idx;
alter table clips drop column kind;
