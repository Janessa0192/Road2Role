-- ============================================================================
-- 010_content_driven.sql  (content-driven learning: no AI at run time)
--
-- Everything the learner sees (MCQs, interview questions, voice lessons) now comes
-- from the roadmap content that is already stored in this database.
--
--   mcq_bank            practice MCQs built from the roadmap topic text by rules
--   mcq_answers         every answer a learner gives (feeds the "weak topics" view)
--   interview_questions interview Q&A with a model answer (real Q&A + topic text)
--   teacher_lessons     the spoken lesson of a topic, saved once and re-used
--
-- The old AI cache (ai_quiz_questions) is dropped: those questions were written
-- by an AI at run time, not by us.
--
-- "Deleting" a question from the admin panel only hides it (is_active = 0), so
-- re-running the generator never brings back something an admin removed.
-- ============================================================================

DROP TABLE IF EXISTS ai_quiz_questions;

CREATE TABLE mcq_bank (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  roadmap_slug  TEXT    NOT NULL REFERENCES roadmaps(slug) ON DELETE CASCADE,
  topic_key     TEXT    NOT NULL,
  topic_label   TEXT,
  kind          TEXT    NOT NULL DEFAULT 'definition' CHECK (kind IN ('definition', 'cloze')),
  question_text TEXT    NOT NULL CHECK (length(trim(question_text)) > 0),
  options_json  TEXT    NOT NULL,                       -- JSON array of 4 strings
  correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  explanation   TEXT,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (roadmap_slug, topic_key, question_text)
);
CREATE INDEX idx_mcq_topic ON mcq_bank(roadmap_slug, topic_key, is_active);

CREATE TABLE mcq_answers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id   INTEGER NOT NULL REFERENCES mcq_bank(id) ON DELETE CASCADE,
  roadmap_slug  TEXT    NOT NULL REFERENCES roadmaps(slug) ON DELETE CASCADE,
  topic_key     TEXT    NOT NULL,
  topic_label   TEXT,
  is_correct    INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  answered_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_mcq_answers_user ON mcq_answers(user_id, roadmap_slug, topic_key);

CREATE TABLE interview_questions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  roadmap_slug  TEXT    NOT NULL REFERENCES roadmaps(slug) ON DELETE CASCADE,
  topic_key     TEXT,                                    -- NULL for curated Q&A that is not tied to one topic
  level         TEXT    NOT NULL DEFAULT 'fresher' CHECK (level IN ('fresher', 'junior', 'mid')),
  question_text TEXT    NOT NULL CHECK (length(trim(question_text)) > 0),
  model_answer  TEXT    NOT NULL CHECK (length(trim(model_answer)) > 0),
  source        TEXT    NOT NULL DEFAULT 'topic' CHECK (source IN ('question_group', 'topic')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (roadmap_slug, question_text)
);
CREATE INDEX idx_interview_roadmap ON interview_questions(roadmap_slug, level, is_active);

CREATE TABLE teacher_lessons (
  roadmap_slug     TEXT    NOT NULL REFERENCES roadmaps(slug) ON DELETE CASCADE,
  topic_key        TEXT    NOT NULL,
  template_version INTEGER NOT NULL,
  segments_json    TEXT    NOT NULL,                     -- JSON array of short spoken sentences
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (roadmap_slug, topic_key)
);
