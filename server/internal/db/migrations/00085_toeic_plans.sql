-- +goose Up
-- Kế hoạch ôn TOEIC: what a learner was given to do each day, kept so that a
-- day's tasks stay put while they are being done.
alter table toeic_goals add column daily_minutes int check (daily_minutes in (15, 30, 60));

create table toeic_plans (
    user_id uuid not null references users (id) on delete cascade,
    day     date not null,
    tasks   jsonb not null,
    -- How many of them have been done.
    done    int not null default 0,
    primary key (user_id, day)
);

-- +goose Down
drop table toeic_plans;
alter table toeic_goals drop column daily_minutes;
