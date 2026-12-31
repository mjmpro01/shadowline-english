# Feature usage

The console's **Features** page (`/admin/features`) says which parts of the app
learners use, and which they never find. Everything is counted by our own API
into our own database: no analytics service is involved, which is what the
privacy policy promises.

## What is counted

One row in `feature_days` for each learner, feature and Vietnam day:

- **opens**: arrivals at the feature's screen. The app says so
  (`app/src/lib/features.ts`, `POST /api/opened`). Moving between a feature's
  own screens is one arrival.
- **uses**: something done in it. The API counts these itself, each time a
  route marked `s.used("…")` in `internal/api/api.go` answers without an error.

A feature is one of three kinds (`internal/store/features.go`): `do` has
something to do on its screen; `view` is only to look at, so opening it is using
it; `inline` is done from other screens, so nothing says who saw it.

Admin accounts are recorded but left out of every figure.

## Reading the page

| Column | Meaning |
| --- | --- |
| Learners using it | Who used it, and what share of the period's active learners that is |
| Change | Learners more or fewer than in as many days before; `—` when that was not being counted |
| Opened it | Who came to its screen, whether or not they did anything |
| Times used | Every use |
| Came back | Who used it on two days or more |

**Opened, not used** is worth looking at first: people found it and left.
**Nobody** is either hard to find or not wanted.

Migration 00086 brought in earlier use from what each feature had kept. Some
keep only the last time or one event a day, so those days can read low. Opens
and word look-ups left no trace, and start on the day of the deploy.

## Adding a feature

1. Add it to `Features` in `server/internal/store/features.go`.
2. Mark the route that is its use with `r.With(s.used("key"))`.
3. Map its screens in `app/src/lib/features.ts`.
4. Name it (`feature.key`) in `app-admin/src/i18n/en.ts` and `vi.ts`.

`app/test/features.test.ts` fails when a screen, a feature or a name is missing.
Step 2 has no such check.
