-- +goose Up
-- Thi thử TOEIC Nói và Viết: a whole paper (tutor.MockPapers) sat in one go
-- and marked in one go. A writing paper arrives with its texts; a speaking
-- paper's answers are rows of speakings, listened to by the worker like any
-- other, and marked together with the paper rather than one by one.
create table mocks (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null references users (id) on delete cascade,
    paper      text not null check (length(paper) between 1 and 40),
    skill      text not null check (skill in ('speaking', 'writing')),
    -- What was written, by question number.
    texts      jsonb not null default '{}',
    -- open: being answered, or waiting to be marked.
    status     text not null default 'open' check (status in ('open', 'marked')),
    marking_at timestamptz,
    -- Our estimate on the exam's scale.
    score      int check (score between 0 and 200),
    report     jsonb,
    created_at timestamptz not null default now(),
    marked_at  timestamptz
);
create index mocks_user_time on mocks (user_id, created_at desc);

alter table speakings add column mock_id uuid references mocks (id) on delete cascade;
alter table speakings add column mock_number int;
create unique index speakings_mock on speakings (mock_id, mock_number) where mock_id is not null;

-- info: answering from a page of information; opinion: giving one.
alter table speakings drop constraint speakings_kind_check;
alter table speakings add constraint speakings_kind_check
    check (kind in ('read', 'photo', 'answer', 'info', 'opinion'));

-- +goose Down
delete from speakings where mock_id is not null or kind in ('info', 'opinion');
alter table speakings drop constraint speakings_kind_check;
alter table speakings add constraint speakings_kind_check check (kind in ('read', 'photo', 'answer'));
alter table speakings drop column mock_number;
alter table speakings drop column mock_id;
drop table mocks;
