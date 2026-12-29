-- +goose Up
-- What a learner is aiming at in the TOEIC, and when they sit it. The scores
-- themselves are in bank_attempts and mocks.
create table toeic_goals (
    user_id           uuid primary key references users (id) on delete cascade,
    listening_reading int check (listening_reading between 10 and 990),
    speaking          int check (speaking between 10 and 200),
    writing           int check (writing between 10 and 200),
    exam_on           date,
    updated_at        timestamptz not null default now()
);

-- +goose Down
drop table toeic_goals;
