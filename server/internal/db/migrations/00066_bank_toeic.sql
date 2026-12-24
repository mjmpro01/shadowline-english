-- +goose Up
-- The question bank's TOEIC practice: mini tests in the seven parts of the
-- TOEIC Listening and Reading test, written for Shadowline and seeded from
-- server/internal/db/data/bank/toeic.json. Parts 1, 2 and 6 are item types of
-- their own; the others are the bank's listening, gv and reading items with
-- their part. See docs/bank.md.
alter table bank_items drop constraint bank_items_level_check;
alter table bank_items add constraint bank_items_level_check check (level in ('A1', 'A2', 'B1', 'B2', 'TOEIC'));
alter table bank_items drop constraint bank_items_type_check;
alter table bank_items add constraint bank_items_type_check
    check (type in ('gv', 'reading', 'listening', 'speaking', 'p1', 'p2', 'p6'));
alter table bank_tests drop constraint bank_tests_level_check;
alter table bank_tests add constraint bank_tests_level_check check (level in ('A1', 'A2', 'B1', 'B2', 'TOEIC'));

-- +goose Down
delete from bank_attempts where test_id in (select id from bank_tests where level = 'TOEIC');
delete from bank_tests where level = 'TOEIC';
delete from bank_items where level = 'TOEIC';
delete from schema_migrations where name like '00065_bank:%';
alter table bank_tests drop constraint bank_tests_level_check;
alter table bank_tests add constraint bank_tests_level_check check (level in ('A1', 'A2', 'B1', 'B2'));
alter table bank_items drop constraint bank_items_type_check;
alter table bank_items add constraint bank_items_type_check check (type in ('gv', 'reading', 'listening', 'speaking'));
alter table bank_items drop constraint bank_items_level_check;
alter table bank_items add constraint bank_items_level_check check (level in ('A1', 'A2', 'B1', 'B2'));
