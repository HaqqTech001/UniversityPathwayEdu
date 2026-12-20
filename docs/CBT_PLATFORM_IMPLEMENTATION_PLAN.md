# CBT Platform Rebuild — Implementation Plan

## Product boundaries

The student CBT area has two experiences only:
1. Personal Practice: student-controlled subject selection, timed/untimed sessions, immediate results.
2. Scheduled Examinations: admin-created, assigned, timed and monitored examinations; scores remain hidden until authorised publication.

The student navigation must not expose a Question Bank, Past Questions, provider names, API configuration, or internal assessment-builder terminology.

## Personal Practice

- Select one or more subjects.
- Choose timed or untimed mode.
- Choose question count or duration; duration-based selection uses 1.5 minutes per question (30 minutes = 20 questions).
- Untimed sessions have no countdown.
- Fetch questions from configured external providers through the backend.
- Exclude previously attempted questions by canonical content fingerprint, including duplicates across providers.
- Never silently repeat questions when the unique pool is insufficient. Explain the shortage and offer an alternate year/provider or explicit revision mode.
- Persist the paper snapshot, answers, current question, subject progress, flags, and session status in the database.
- Autosave answer changes and navigation progress; recover the same session after refresh, browser closure, network interruption, or device restart.
- Personal practice can be paused and resumed by the student.
- On submission, calculate and immediately display each subject score out of 100, overall performance, corrections and available explanations.
- Keep practice history and analytics separate from formal examination results.

## Scheduled examinations

- Admin configures title, exam type, subjects, question counts, source/provider filters, year, schedule, duration, cohort/eligibility, instructions, subject navigation, timer model, shuffle rules, interruption policy, monitoring, auto-submission and result-release policy.
- Questions are fetched and validated before publication, deduplicated, and stored as an immutable versioned paper snapshot.
- Publishing is blocked if the configured unique question counts cannot be met or provider/licensing checks are unresolved.
- Candidates receive the same underlying paper; question and option order may be deterministically shuffled per candidate while preserving answer-key mapping.
- Do not fetch questions from providers when a live exam starts.
- Multi-subject JAMB-style sessions support an aggregate server-authoritative timer and configured per-subject allocations. Students can return to unfinished subjects when the exam rules permit; completed subjects remain completed.
- Autosave answers and progress to the database. Recover the exact same attempt after disruption.
- The timer is server-authoritative. An admin-configured grace/pause policy governs eligible disruptions; every interruption and resume is logged. No unlimited time extension.
- Submit automatically when the authoritative deadline expires or all required subjects are completed, according to the exam configuration.
- Calculate and store results immediately on the server, but do not expose scores/corrections until the admin publishes them.
- Admin can publish results and corrections according to the configured release policy.

## Monitoring and integrity

- Admin monitoring desk shows candidate, exam, subject, current question, remaining time, connection, save/submission and camera status.
- Individual candidate view can show live camera and browser screen-share only after clear disclosure and explicit browser permission.
- Log focus changes, disconnects, reconnects, camera/screen-share state and other configured events for human review; do not automatically label every event as cheating.
- Secure recordings, restrict authorised staff access, and define retention/deletion rules.
- Keep server-side answer keys private until permitted release.

## Responsive UI acceptance criteria

- Support narrow phones, larger phones, tablets, laptops and wide desktops.
- No horizontal page overflow, clipped content, overlapping controls, hidden buttons, or accidental nested scrolling.
- Touch targets are comfortably usable on mobile; question text and answer options remain readable without zooming.
- Use consistent spacing, typography, brand colours, alignment, card treatment and button hierarchy across student and admin screens.
- Modals, drawers, subject navigation, question palette, tables, forms and monitoring cards adapt to viewport size.
- Use clear loading, empty, error, offline/reconnecting, saved, submitted and confirmation states.
- Avoid fake metrics, hardcoded subject statistics, invented schedules, dead controls, redundant actions, native alert dialogs and technical provider terminology in student UI.
- Preserve accessible labels, keyboard operation, visible focus states, contrast, and reduced-motion preferences.
- Validate the exam experience itself on small screens, not only the dashboard.

## Architecture and safety

- One backend question-provider service normalises ALOC Station and SdashAPI into a canonical question schema.
- Provider credentials remain server-side.
- Canonical fingerprints use normalised prompt and answer-option content; provider IDs are provenance, not identity.
- Persist student-question history and enforce no-repeat selection transactionally.
- Persist papers, attempts, answers, answer-key mappings, timer state, interruptions, result-release state and audit events.
- Preserve the separate institution-authored question bank for institution-authored assessments; do not make API-powered practice/exams depend on it.
- Verify provider terms for storage, caching, redistribution and examination use before enabling publication.
- Add migration files to the branch only; do not apply migrations or alter the live Supabase project without explicit approval.

## Delivery sequence

1. Audit existing CBT routes, migrations, provider adapters, auth/eligibility and current UI.
2. Build canonical provider, deduplication and question-history services.
3. Build database-backed personal practice and autosave/recovery.
4. Build admin scheduled-exam configuration, preflight, paper snapshot and publishing.
5. Build multi-subject delivery, authoritative aggregate timer and interruption recovery.
6. Build scoring, student result visibility and admin publication controls.
7. Build live monitoring and consent-based camera/screen sharing.
8. Rebuild student and admin UI to the responsive acceptance criteria.
9. Run API tests, type checks, production builds and viewport/accessibility checks before merge.

## Existing issues found during initial audit

- Student CBT currently exposes separate Practice, JAMB Historical Past Questions and Institutional Assessments tabs, contrary to the two-experience model.
- Student dashboard contains hardcoded subject question counts/timings and placeholder subject averages.
- Practice history currently reads institutional assessment results and labels them as generic practice history.
- The current personal-practice wizard still uses browser-local history/session persistence for its sample path and fetches provider questions directly into the client workflow.
- Current institutional assessment attempts are tied to the internal teacher-question bank and do not yet represent the required external-provider snapshot workflow.
- Existing assessment attempt persistence/expiry and telemetry migrations provide useful foundations, but do not implement the full autosave, aggregate multi-subject timer, grace policy, question fingerprinting or live camera/screen monitoring requirements.
