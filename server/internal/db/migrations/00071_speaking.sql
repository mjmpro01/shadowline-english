-- +goose Up
-- Luyện nói: a learner answers a speaking task out loud (a text to read, a
-- photo to describe, a question to answer). The scoring worker listens to the
-- recording and writes down what it heard; the API then marks it. The row is
-- its own queue: the worker claims what is still pending.
create table speakings (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null references users (id) on delete cascade,
    -- The task's id (tutor.SpeakingTasks).
    task       text not null check (length(task) between 1 and 40),
    kind       text not null check (kind in ('read', 'photo', 'answer')),
    title      text not null check (length(title) between 1 and 200),
    -- The task as it was set, so the answer still reads if the task changes.
    prompt     text not null,
    -- The text to read aloud, which the worker matches what it heard against.
    line       text not null default '',
    -- The recording, in the takes bucket.
    audio_key  text not null,
    -- pending: waiting to be listened to; heard: waiting to be marked.
    status     text not null default 'pending' check (status in ('pending', 'heard', 'marked', 'failed')),
    -- Why it failed: 'silent', 'unreadable', 'noTranscriber' or 'error'.
    error      text not null default '',
    -- The worker's claim, and the API's while the tutor is marking.
    attempts   int not null default 0,
    locked_at  timestamptz,
    marking_at timestamptz,
    -- What the worker heard: how long, the words, and for a text read aloud
    -- which of its words were heard (scoring/shadowline/words.py).
    seconds    double precision not null default 0,
    transcript text not null default '',
    words      jsonb,
    score      int check (score between 0 and 100),
    feedback   jsonb,
    created_at timestamptz not null default now()
);
create index speakings_user_time on speakings (user_id, created_at desc);
create index speakings_pending on speakings (created_at) where status = 'pending';

-- Sentences the tutor corrected and words not heard come back in Ôn lỗi sai.
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic', 'writing', 'speaking'));

-- +goose Down
delete from mistakes where source = 'speaking';
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic', 'writing'));
drop table speakings;
