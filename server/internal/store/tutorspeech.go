package store

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// SpeechAllowance is how many characters the cloud voice reads in any 24
// hours, per learner and for everybody; zero turns a cap off.
type SpeechAllowance struct {
	Daily      int
	TotalDaily int
}

// SpeakTutor records a piece of an answer to be read aloud if the allowances
// have room for its characters, and answers with the row's id — or with which
// allowance is used up. Counted under a lock on the learner's row, as
// AskTutor does, so two pieces sent at once cannot both be the last allowed.
func (s *Store) SpeakTutor(ctx context.Context, userID uuid.UUID, chars int, model string, a SpeechAllowance) (id int64, refused TutorRefusal, err error) {
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `select 1 from users where id = $1 for update`, userID); err != nil {
			return err
		}
		used := func(mine bool) (int, error) {
			var who any
			if mine {
				who = userID
			}
			var total int
			err := tx.QueryRow(ctx, `
				select coalesce(sum(chars), 0) from tutor_speech
				where ($1::uuid is null or user_id = $1) and created_at > now() - interval '24 hours'`, who).Scan(&total)
			return total, err
		}
		for _, allowance := range []struct {
			limit int
			mine  bool
			why   TutorRefusal
		}{
			{a.Daily, true, TutorDayUsed},
			{a.TotalDaily, false, TutorAllUsed},
		} {
			if allowance.limit <= 0 {
				continue
			}
			total, err := used(allowance.mine)
			if err != nil {
				return err
			}
			if total+chars > allowance.limit {
				refused = allowance.why
				return nil
			}
		}
		return tx.QueryRow(ctx, `
			insert into tutor_speech (user_id, chars, model) values ($1, $2, $3) returning id`,
			userID, chars, model).Scan(&id)
	})
	return id, refused, err
}

// UnspeakTutor takes back a piece the voice failed to read, so a failure is
// not paid for out of the learner's allowance.
func (s *Store) UnspeakTutor(ctx context.Context, id int64) error {
	_, err := s.pool.Exec(ctx, `delete from tutor_speech where id = $1`, id)
	return err
}
