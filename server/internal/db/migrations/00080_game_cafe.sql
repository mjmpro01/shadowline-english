-- +goose Up
-- Quán cà phê, the fifth quick game.
alter table game_plays drop constraint game_plays_game_check;
alter table game_plays add constraint game_plays_game_check check (game in ('catch', 'build', 'match', 'hunt', 'cafe'));
alter table game_rounds drop constraint game_rounds_game_check;
alter table game_rounds add constraint game_rounds_game_check check (game in ('catch', 'build', 'match', 'hunt', 'cafe'));

-- +goose Down
delete from game_rounds where game = 'cafe';
delete from game_plays where game = 'cafe';
alter table game_rounds drop constraint game_rounds_game_check;
alter table game_rounds add constraint game_rounds_game_check check (game in ('catch', 'build', 'match', 'hunt'));
alter table game_plays drop constraint game_plays_game_check;
alter table game_plays add constraint game_plays_game_check check (game in ('catch', 'build', 'match', 'hunt'));
