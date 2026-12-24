-- +goose Up
-- Câu hỏi hôm nay: one grammar or vocabulary question from the bank a day for
-- each learner, at their path's level, answered once. The item is the bank's
-- id, without a key: a reseed may drop it, and the day's question is then
-- drawn again. See docs/bank.md.
create table daily_questions (
    user_id     uuid not null references users (id) on delete cascade,
    day         date not null,
    item_id     text not null,
    chosen      int,
    answered_at timestamptz,
    primary key (user_id, day)
);

-- +goose Down
drop table daily_questions;
