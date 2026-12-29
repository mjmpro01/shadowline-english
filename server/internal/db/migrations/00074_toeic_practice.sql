-- +goose Up
-- Luyện từng Part: each of the mini tests' items a learner has practised, and
-- how it went the last time. The items are the bank's, which a deploy may
-- replace, so their ids are kept without a reference, as bank_attempts does.
create table toeic_practice (
    user_id uuid not null references users (id) on delete cascade,
    item_id text not null,
    got     int not null,
    asked   int not null check (asked > 0 and got between 0 and asked),
    times   int not null default 1,
    last_at timestamptz not null default now(),
    primary key (user_id, item_id)
);

-- +goose Down
drop table toeic_practice;
