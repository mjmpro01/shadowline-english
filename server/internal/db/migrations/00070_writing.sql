-- +goose Up
-- Luyện viết: a learner writes to a task (an email to answer, an opinion to
-- give, a topic of their own) and the tutor marks it. Kept to be read again:
-- what was asked, what was written, and the tutor's marks and corrections.
create table writings (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null references users (id) on delete cascade,
    -- The task's id (tutor.WritingTasks), "free" for the learner's own topic.
    task       text not null check (length(task) between 1 and 40),
    kind       text not null check (kind in ('email', 'opinion', 'free')),
    title      text not null check (length(title) between 1 and 200),
    -- The task as it was set, so the writing still reads if the task changes.
    prompt     text not null,
    body       text not null check (length(body) between 1 and 4000),
    words      int not null check (words > 0),
    score      int not null check (score between 0 and 100),
    feedback   jsonb not null,
    created_at timestamptz not null default now()
);
create index writings_user_time on writings (user_id, created_at desc);

-- A sentence the tutor corrected comes back in Ôn lỗi sai, to put in order.
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic', 'writing'));

-- +goose Down
delete from mistakes where source = 'writing';
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic'));
drop table writings;
