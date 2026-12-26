-- +goose Up
-- Luyện theo Part: TOEIC items practised one part at a time, each checked as
-- soon as it is answered. A session is the items drawn for it; the learner's
-- record of each item decides what is drawn next (unseen first) and what waits
-- to be done again (last answered wrong). See docs/bank.md.
create table toeic_practice (
    id          bigserial primary key,
    user_id     uuid not null references users (id) on delete cascade,
    part        int not null check (part between 1 and 7),
    mode        text not null check (mode in ('new', 'wrong')),
    item_ids    text[] not null,
    created_at  timestamptz not null default now(),
    finished_at timestamptz
);
create index toeic_practice_user on toeic_practice (user_id, created_at desc);

-- One row per session item checked: the answers given and how many were right.
create table toeic_practice_checks (
    practice_id bigint not null references toeic_practice (id) on delete cascade,
    item_id     text not null,
    answers     jsonb not null,
    right_count int not null,
    asked       int not null,
    checked_at  timestamptz not null,
    primary key (practice_id, item_id)
);

create table toeic_practice_items (
    user_id    uuid not null references users (id) on delete cascade,
    item_id    text not null references bank_items (id) on delete cascade,
    part       int not null,
    asked      int not null default 0,
    right_count int not null default 0,
    last_right boolean not null,
    seen_at    timestamptz not null,
    primary key (user_id, item_id)
);
create index toeic_practice_items_part on toeic_practice_items (user_id, part);

alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic', 'toeic_part'));

-- +goose Down
delete from mistakes where source = 'toeic_part';
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic'));
drop table toeic_practice_items;
drop table toeic_practice_checks;
drop table toeic_practice;
