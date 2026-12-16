-- +goose Up
-- A learner's mistakes, gathered from wherever they were made — a lesson's
-- quiz, a stage exam, the day's new words, an Arena duel, a dictation, a
-- shadowing take — for one short review a day, spaced out until each is
-- answered right three times in a row.
create table mistakes (
    id            bigserial primary key,
    user_id       uuid not null references users (id) on delete cascade,
    -- meaning: what a word means; line: a sentence put back in order;
    -- spell: a word written down; say: a word said aloud.
    kind          text not null check (kind in ('meaning', 'line', 'spell', 'say')),
    -- The word, lowercased, or the English line.
    item          text not null check (length(item) between 1 and 300),
    detail        jsonb not null default '{}',
    source        text not null check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take')),
    misses        int not null default 1 check (misses >= 1),
    -- Right answers in a row in the review; three and it is learned.
    streak        int not null default 0 check (streak >= 0),
    due_at        timestamptz not null,
    first_at      timestamptz not null,
    last_wrong_at timestamptz not null,
    resolved_at   timestamptz,
    unique (user_id, kind, item)
);
create index mistakes_due on mistakes (user_id, due_at) where resolved_at is null;

-- +goose Down
drop table mistakes;
