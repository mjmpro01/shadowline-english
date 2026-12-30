-- +goose Up
-- Tai thính, the sixth quick game.
alter table game_plays drop constraint game_plays_game_check;
alter table game_plays add constraint game_plays_game_check check (game in ('catch', 'build', 'match', 'hunt', 'cafe', 'ear'));
alter table game_rounds drop constraint game_rounds_game_check;
alter table game_rounds add constraint game_rounds_game_check check (game in ('catch', 'build', 'match', 'hunt', 'cafe', 'ear'));

-- +goose Down
delete from game_rounds where game = 'ear';
delete from game_plays where game = 'ear';
alter table game_rounds drop constraint game_rounds_game_check;
alter table game_rounds add constraint game_rounds_game_check check (game in ('catch', 'build', 'match', 'hunt', 'cafe'));
alter table game_plays drop constraint game_plays_game_check;
alter table game_plays add constraint game_plays_game_check check (game in ('catch', 'build', 'match', 'hunt', 'cafe'));
