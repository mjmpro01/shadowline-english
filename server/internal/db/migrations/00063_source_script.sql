-- +goose Up
-- The script a recording was made from, when there is one: a video generated
-- from a written dialogue, imported with its script beside it or pasted in the
-- console. Its clips are cut a line of the script each, with the script's own
-- words (and their translation) as captions rather than what the transcriber
-- heard. Null for a recording with no script, cut from its transcript as before.
alter table clip_sources add column script text;

-- +goose Down
alter table clip_sources drop column script;
