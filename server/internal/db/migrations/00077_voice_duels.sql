-- +goose Up
-- Đấu giọng nói: a tower duel whose questions are said aloud.
alter table duels add column voice boolean not null default false;

-- +goose Down
update duels set state = 'fled', ended_at = now() where state = 'active' and voice;
alter table duels drop column voice;
