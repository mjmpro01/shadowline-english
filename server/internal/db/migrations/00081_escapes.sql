-- +goose Up
-- Thoát khỏi phòng: how far a learner is out of each room. The rooms
-- themselves are in internal/escape.
create table escapes (
    user_id uuid not null references users (id) on delete cascade,
    room_id text not null,
    -- The locks opened, and one entry for each hint taken: the lock it is for.
    opened  text[] not null default '{}',
    hints   text[] not null default '{}',
    misses  int not null default 0 check (misses >= 0),
    -- Null until the door is open.
    stars   int check (stars between 1 and 3),
    out_at  timestamptz,
    primary key (user_id, room_id)
);

-- +goose Down
drop table escapes;
