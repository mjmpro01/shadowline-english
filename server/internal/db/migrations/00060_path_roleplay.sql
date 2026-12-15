-- +goose Up
-- A role-play with the tutor can be a learning-path lesson's conversation:
-- the tutor plays one side of the lesson's dialogue and the learner the other.
alter table roleplays drop constraint roleplays_scenario_check;
alter table roleplays add constraint roleplays_scenario_check
  check (scenario in ('interview', 'presentation', 'dialogue', 'lesson'));
alter table roleplays add column path_lesson text references path_lessons (id) on delete set null;

-- +goose Down
alter table roleplays drop column path_lesson;
delete from roleplays where scenario = 'lesson';
alter table roleplays drop constraint roleplays_scenario_check;
alter table roleplays add constraint roleplays_scenario_check
  check (scenario in ('interview', 'presentation', 'dialogue'));
