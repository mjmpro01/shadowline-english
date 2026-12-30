-- +goose Up
-- Thám tử: how far a learner is with each mystery. The mysteries themselves
-- are in internal/cases.
create table case_files (
    user_id   uuid not null references users (id) on delete cascade,
    case_id   text not null,
    misses    int not null default 0 check (misses >= 0),
    -- Null while open; 0 when it was closed unsolved.
    stars     int check (stars between 0 and 3),
    closed_at timestamptz,
    primary key (user_id, case_id)
);

-- +goose Down
drop table case_files;
