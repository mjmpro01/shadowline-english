-- +goose Up
-- The question bank: questions by level (A1 to B2) in four skills, and the
-- full tests made from them, seeded from server/internal/db/data/bank. Every
-- feature that asks about English rather than about one word draws from it.
-- See docs/bank.md.
create table bank_items (
    id       text primary key,
    level    text not null check (level in ('A1', 'A2', 'B1', 'B2')),
    type     text not null check (type in ('gv', 'reading', 'listening', 'speaking')),
    skill    text not null default '',
    tag      text not null default '',
    content  jsonb not null,
    position int not null
);
create index bank_items_level on bank_items (level, type);

create table bank_tests (
    id       text primary key,
    level    text not null check (level in ('A1', 'A2', 'B1', 'B2')),
    position int not null,
    title    text not null,
    minutes  int not null check (minutes > 0),
    sections jsonb not null
);

-- A listening script read aloud by the worker, one clip each; read again when
-- the script changes.
create table bank_audio (
    item_id     text primary key references bank_items (id) on delete cascade,
    clip_id     uuid not null references clips (id) on delete cascade,
    script_hash text not null,
    voice       text not null,
    created_at  timestamptz not null default now()
);

-- A test taken: the answers, marked. The key, made by the browser when the
-- test starts, makes finishing twice one attempt.
create table bank_attempts (
    id          bigserial primary key,
    user_id     uuid not null references users (id) on delete cascade,
    test_id     text not null,
    attempt_key uuid not null,
    started_at  timestamptz,
    finished_at timestamptz not null default now(),
    answers     jsonb not null,
    marked      jsonb not null,
    total       int not null,
    unique (user_id, attempt_key)
);
create index bank_attempts_user on bank_attempts (user_id, test_id, finished_at desc);

-- The audio clips are not part of the library.
alter table clips drop constraint clips_kind_check;
alter table clips add constraint clips_kind_check check (kind in ('library', 'wordbank', 'dialogue', 'bank'));

-- A bank question answered wrong comes back in Ôn lỗi sai, from a test.
alter table mistakes drop constraint mistakes_kind_check;
alter table mistakes add constraint mistakes_kind_check check (kind in ('meaning', 'line', 'spell', 'say', 'bank'));
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test'));

-- +goose Down
delete from mistakes where kind = 'bank' or source = 'test';
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take'));
alter table mistakes drop constraint mistakes_kind_check;
alter table mistakes add constraint mistakes_kind_check check (kind in ('meaning', 'line', 'spell', 'say'));
delete from clips where kind = 'bank';
alter table clips drop constraint clips_kind_check;
alter table clips add constraint clips_kind_check check (kind in ('library', 'wordbank', 'dialogue'));
drop table bank_attempts;
drop table bank_audio;
drop table bank_tests;
drop table bank_items;
