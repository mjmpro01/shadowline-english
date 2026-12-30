-- +goose Up
-- Nhiệm vụ Trò chơi: a quest's reward taken, once a day; quest 'chest' is the
-- bonus for all three.
create table game_quest_claims (
    user_id    uuid not null references users (id) on delete cascade,
    day        date not null,
    quest      text not null,
    claimed_at timestamptz not null default now(),
    primary key (user_id, day, quest)
);

-- +goose Down
drop table game_quest_claims;
