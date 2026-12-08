-- Migration 017: One chat room per participant pair when no job is attached.
-- The UNIQUE(job_id, participant_one, participant_two) constraint from 009 does not
-- apply when job_id IS NULL because NULLs are distinct in Postgres.
-- Collapse existing duplicates first, keeping the oldest room.
DELETE FROM chat_rooms a
USING chat_rooms b
WHERE a.job_id IS NULL
  AND b.job_id IS NULL
  AND LEAST(a.participant_one, a.participant_two) = LEAST(b.participant_one, b.participant_two)
  AND GREATEST(a.participant_one, a.participant_two) = GREATEST(b.participant_one, b.participant_two)
  AND (a.created_at, a.id) > (b.created_at, b.id);

CREATE UNIQUE INDEX unique_chat_room_no_job
    ON chat_rooms (LEAST(participant_one, participant_two), GREATEST(participant_one, participant_two))
    WHERE job_id IS NULL;
