-- +goose Up
-- Which parts of the app a learner opened and used on a day, for the console's
-- Features page. Kept here, by our own server, and never sent anywhere. The
-- features are in internal/store/features.go.
create table feature_days (
    user_id uuid not null references users (id) on delete cascade,
    feature text not null,
    -- Vietnam's day, as everywhere a learner's day is counted.
    day     date not null,
    -- Times its screen was opened, and times something was done in it.
    opens   int  not null default 0 check (opens >= 0),
    uses    int  not null default 0 check (uses >= 0),
    primary key (user_id, feature, day)
);
create index feature_days_day_idx on feature_days (day);

-- What was done before this was counted, from what each feature keeps. Opening
-- a screen left no trace, so opens start at none. Some features keep only the
-- last time a thing was done, or one event a day: those come out low, never high.
insert into feature_days (user_id, feature, day, uses)
select user_id, feature, day, count(*)
from (
    select user_id, day, case kind
        when 'take' then 'shadowing'
        when 'dictation' then 'dictation'
        when 'dictation_review' then 'dictation'
        when 'dialogue_pass' then 'dialogues'
        when 'roleplay_turn' then 'roleplay'
        when 'review' then 'flashcards'
        when 'daily_words' then 'daily_words'
        when 'daily_dictation' then 'daily_dictation'
        when 'path_lesson' then 'path'
        when 'path_exam' then 'path'
        when 'mistake_review' then 'review'
        when 'toeic_words' then 'toeic_words'
        when 'toeic_part' then 'toeic_practice'
        when 'writing' then 'writing'
    end as feature
    from learning_events
    union all
    select t.user_id, (d.created_at at time zone 'Asia/Ho_Chi_Minh')::date, 'dub'
    from dub_jobs d join takes t on t.id = d.take_id
    union all
    select user_id, (taken_at at time zone 'Asia/Ho_Chi_Minh')::date, 'path' from path_placements
    union all
    select user_id, (answered_at at time zone 'Asia/Ho_Chi_Minh')::date, 'daily_question'
    from daily_questions where answered_at is not null
    union all
    select user_id, (created_at at time zone 'Asia/Ho_Chi_Minh')::date, 'phrasebook' from phrasebook
    union all
    select user_id, (created_at at time zone 'Asia/Ho_Chi_Minh')::date, 'vocabulary' from vocab_words where source = 'tap'
    union all
    select user_id, (created_at at time zone 'Asia/Ho_Chi_Minh')::date, 'follow' from series_follows
    union all
    select user_id, (created_at at time zone 'Asia/Ho_Chi_Minh')::date, 'reminders' from push_subscriptions
    union all
    select user_id, (asked_at at time zone 'Asia/Ho_Chi_Minh')::date, 'tutor' from tutor_questions
    union all
    select user_id, (finished_at at time zone 'Asia/Ho_Chi_Minh')::date, 'tests' from bank_attempts
    union all
    select user_id, (created_at at time zone 'Asia/Ho_Chi_Minh')::date, 'speaking' from speakings where mock_id is null
    union all
    select user_id, (marked_at at time zone 'Asia/Ho_Chi_Minh')::date, 'mocks' from mocks where marked_at is not null
    union all
    select user_id, (at at time zone 'Asia/Ho_Chi_Minh')::date, 'game_' || game from game_plays
    union all
    select user_id, (closed_at at time zone 'Asia/Ho_Chi_Minh')::date, 'game_detective' from case_files where closed_at is not null
    union all
    select user_id, (last_at at time zone 'Asia/Ho_Chi_Minh')::date, 'game_look' from look_units
    union all
    select user_id, (out_at at time zone 'Asia/Ho_Chi_Minh')::date, 'game_escape' from escapes where out_at is not null
    union all
    select user_id, day, 'game_quests' from game_quest_claims
    union all
    select user_id, (started_at at time zone 'Asia/Ho_Chi_Minh')::date, 'arena_' || kind from duels
    union all
    select user_id, day, 'arena_daily' from arena_quest_claims
    union all
    select user_id, day, 'arena_daily' from arena_checkins
) past
where feature is not null
group by user_id, feature, day;

-- +goose Down
drop table feature_days;
