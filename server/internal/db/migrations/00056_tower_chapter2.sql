-- +goose Up
-- The tower grows to thirty floors. A fighter who had cleared the top of the
-- first fifteen was kept at floor 15, the last there was; the next is open now.
update fighters f set floor = 16
where f.floor = 15 and exists (select 1 from duel_clears c where c.user_id = f.user_id and c.floor = 15);

-- +goose Down
update fighters set floor = 15 where floor > 15;
