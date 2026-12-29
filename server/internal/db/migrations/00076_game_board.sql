-- +goose Up
-- Bảng xếp hạng Trò chơi. A round given out, until it is played: a result has
-- to answer the words of a round the server drew, no quicker than a person can.
create table game_rounds (
    id      uuid primary key default gen_random_uuid(),
    user_id uuid not null references users (id) on delete cascade,
    game    text not null check (game in ('catch', 'build', 'match')),
    level   text not null check (level in ('A1', 'A2', 'B1', 'B2')),
    words   text[] not null,
    at      timestamptz not null default now()
);
create index game_rounds_user on game_rounds (user_id, at);

-- What a play is worth on the week's board: its score, more for a higher
-- level. Plays from before rounds were checked are worth nothing there.
alter table game_plays add column points int not null default 0 check (points >= 0);
create index game_plays_week on game_plays (at) where points > 0;

-- +goose Down
drop index game_plays_week;
alter table game_plays drop column points;
drop table game_rounds;
