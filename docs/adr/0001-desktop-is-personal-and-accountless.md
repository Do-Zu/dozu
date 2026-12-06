# The Desktop App is personal, open source and has no accounts

The Desktop App is for one Learner on their own machine and is released as open source, so it drops everything that exists to serve many people or to charge them: sign up, sign in, refresh tokens, email verification and password recovery; classes, teachers, students and their activities, quizzes and assignments; plans, subscriptions, feature gating and payments (every feature is unlocked). Admin screens remain only as Developer Admin tools. The Website is no longer shipped to production and is kept as a development build.

## Consequences

- Data that today is keyed to an authenticated user belongs to the single Learner; code that reads identity from a token needs a replacement.
- Reintroducing multi-user, classroom or paid features later would be new work, not a toggle.
- One Learner per machine: there are no profiles, and the Learner is the one local identity every record belongs to.
- The Desktop App starts with an empty database; data from the former production Website is not imported.
- A separate Website without login, authentication or classes is planned only after the Desktop App is done.
