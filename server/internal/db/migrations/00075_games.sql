-- +goose Up
-- Trò chơi: every play of a one-minute game, with the score the server worked
-- out from its answers. play_key is made by the browser when a game starts,
-- so a result sent twice is one play.
create table game_plays (
    id       bigserial primary key,
    user_id  uuid not null references users (id) on delete cascade,
    play_key uuid not null,
    game     text not null check (game in ('catch', 'build', 'match')),
    level    text not null check (level in ('A1', 'A2', 'B1', 'B2')),
    score    int not null check (score >= 0),
    right_n  int not null,
    wrong_n  int not null,
    streak   int not null,
    at       timestamptz not null default now(),
    unique (user_id, play_key)
);
create index game_plays_user on game_plays (user_id, game, level, score desc);

-- What a game got wrong comes back in Ôn lỗi sai.
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic', 'writing', 'speaking', 'game'));

-- +goose Down
delete from mistakes where source = 'game';
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic', 'writing', 'speaking'));
drop table game_plays;
