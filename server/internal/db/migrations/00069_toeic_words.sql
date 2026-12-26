-- +goose Up
-- "Từ vựng TOEIC": 600 words of the word bank in 12 business topics, learnt a
-- set at a time. The rows come from data/toeic_words.tsv, loaded by the API on
-- start whenever that file or the word bank changes (seed_toeic_words.go).
create table toeic_words (
    word     text primary key references wordbank (word) on delete cascade,
    topic    text not null check (topic in ('office', 'meetings', 'hiring', 'finance', 'marketing', 'shopping',
        'shipping', 'manufacturing', 'travel', 'dining', 'property', 'technology')),
    position int not null
);
create index toeic_words_topic on toeic_words (topic, position);

-- A word got wrong in a TOEIC set comes back in Ôn lỗi sai.
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test', 'toeic'));

-- +goose Down
delete from mistakes where source = 'toeic';
alter table mistakes drop constraint mistakes_source_check;
alter table mistakes add constraint mistakes_source_check
    check (source in ('path', 'exam', 'daily', 'duel', 'dictation', 'take', 'test'));
drop table toeic_words;
