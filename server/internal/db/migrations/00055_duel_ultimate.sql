-- +goose Up
-- The ultimate: once a duel. Spent whether it lands or not.
alter table duels add column ultimate_used boolean not null default false;

-- +goose Down
alter table duels drop column ultimate_used;
