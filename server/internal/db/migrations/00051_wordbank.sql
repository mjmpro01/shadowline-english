-- +goose Up
-- The standard word bank: about 3,000 common words, levelled A1 to B2 and
-- given a topic, each with a Vietnamese meaning and an example sentence. The
-- rows come from data/wordbank.tsv, loaded by the API on start whenever the
-- file changes (seed_wordbank.go); IPA is joined from glosses at read time.
create table wordbank (
  word       text primary key,
  pos        text not null,
  level      text not null check (level in ('A1', 'A2', 'B1', 'B2')),
  topic      text not null,
  rank       int not null,
  meaning_vi text not null,
  example    text not null,
  example_vi text not null
);
create index wordbank_level_rank on wordbank (level, rank);

-- +goose Down
drop table wordbank;
