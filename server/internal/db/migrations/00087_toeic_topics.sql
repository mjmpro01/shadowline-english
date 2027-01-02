-- +goose Up
-- Two more TOEIC topics: words for describing the photographs of Part 1, and
-- words that turn up in every part whatever it is about.
alter table toeic_words drop constraint toeic_words_topic_check;
alter table toeic_words add constraint toeic_words_topic_check
    check (topic in ('office', 'meetings', 'hiring', 'finance', 'marketing', 'shopping', 'shipping',
        'manufacturing', 'travel', 'dining', 'property', 'technology', 'photos', 'general'));

-- +goose Down
delete from toeic_words where topic in ('photos', 'general');
alter table toeic_words drop constraint toeic_words_topic_check;
alter table toeic_words add constraint toeic_words_topic_check
    check (topic in ('office', 'meetings', 'hiring', 'finance', 'marketing', 'shopping',
        'shipping', 'manufacturing', 'travel', 'dining', 'property', 'technology'));
