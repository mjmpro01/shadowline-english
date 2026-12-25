-- +goose Up
-- The tutor's answers read aloud by a cloud voice: one row per piece read,
-- with how many characters it was, which is what the voice is paid by. The
-- daily allowances (TUTOR_VOICE_DAILY_CHARS_PER_LEARNER, TUTOR_VOICE_DAILY_CHARS_TOTAL) are
-- counted here, like the tutor's questions in tutor_questions.
create table tutor_speech (
    id         bigserial primary key,
    user_id    uuid not null references users (id) on delete cascade,
    chars      int not null check (chars > 0),
    model      text not null,
    created_at timestamptz not null default now()
);
create index tutor_speech_user_time on tutor_speech (user_id, created_at);
create index tutor_speech_time on tutor_speech (created_at);

-- +goose Down
drop table tutor_speech;
