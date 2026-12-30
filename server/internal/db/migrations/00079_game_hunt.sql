-- +goose Up
-- Săn lỗi sai, the fourth one-minute game.
alter table game_plays drop constraint game_plays_game_check;
alter table game_plays add constraint game_plays_game_check check (game in ('catch', 'build', 'match', 'hunt'));
alter table game_rounds drop constraint game_rounds_game_check;
alter table game_rounds add constraint game_rounds_game_check check (game in ('catch', 'build', 'match', 'hunt'));

-- +goose Down
delete from game_rounds where game = 'hunt';
delete from game_plays where game = 'hunt';
alter table game_rounds drop constraint game_rounds_game_check;
alter table game_rounds add constraint game_rounds_game_check check (game in ('catch', 'build', 'match'));
alter table game_plays drop constraint game_plays_game_check;
alter table game_plays add constraint game_plays_game_check check (game in ('catch', 'build', 'match'));
