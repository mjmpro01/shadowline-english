-- +goose Up
-- Nhìn là hiểu: the lessons a learner has finished. The lessons themselves are
-- in internal/look.
create table look_units (
    user_id uuid not null references users (id) on delete cascade,
    unit_id text not null,
    -- The best it was done, and when it was last done.
    stars   int not null check (stars between 1 and 3),
    plays   int not null default 1,
    last_at timestamptz not null default now(),
    primary key (user_id, unit_id)
);

-- +goose Down
drop table look_units;
