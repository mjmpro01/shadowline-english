-- +goose Up
-- Video dialogues: a conversation video imported with its script becomes a
-- dialogue in Hội thoại, each line played from its own clip of the video.
--
-- Those clips are not part of the library, so they are kind 'dialogue', kept
-- out of the lists, the search and the studio like the word bank's; and the
-- dialogue remembers the recording it came from, so importing it again
-- updates it rather than adding a second.
alter table clips drop constraint clips_kind_check;
alter table clips add constraint clips_kind_check check (kind in ('library', 'wordbank', 'dialogue'));

alter table dialogues add column source_id uuid unique references clip_sources (id) on delete set null;

-- +goose Down
alter table dialogues drop column source_id;
delete from clips where kind = 'dialogue';
alter table clips drop constraint clips_kind_check;
alter table clips add constraint clips_kind_check check (kind in ('library', 'wordbank'));
