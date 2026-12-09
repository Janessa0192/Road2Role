# Voice teacher

Every roadmap page has a **Voice teacher** panel under the diagram. The learner picks a topic (or clicks a box in the
diagram), presses *Start lesson*, and the teacher explains the topic out loud. They can pause, skip, change speed,
and ask doubts by voice or by typing. Everything the teacher says comes from **the roadmap's own content stored in
our database**. No AI service is called at run time. English only.

## How it works

| Part | Where | Job |
|------|-------|-----|
| Speaking + listening | browser (Web Speech API) | free, no key. `speechSynthesis` speaks, `SpeechRecognition` listens |
| `GET /api/v1/teacher/lesson` | `backend/src/routes/v1/teacher.js` | returns the lesson as short spoken segments (`?stream=true` sends them as NDJSON events) |
| Lesson builder | `backend/src/services/lessons.js` | fixed template + the topic's own text; saved in the `teacher_lessons` table |
| `POST /api/v1/teacher/ask` | same route file | answers a doubt (login required) |
| Doubt search | `backend/src/services/retrieval.js` | TF-IDF search over the roadmap's topics, answers with the best topic's own text |
| UI | `frontend/components/VoiceTeacher/VoiceTeacher.jsx`, `frontend/hooks/useSpeech.js` | |

### The lesson template

1. Hello + topic name and roadmap (fixed sentence)
2. The topic's own text, cut into short segments
3. The sub-topics inside it (from the roadmap diagram)
4. How many free resources are listed below the topic
5. Goodbye (fixed sentence)

The finished lesson is stored in `teacher_lessons` (and in a memory cache), so it is built once per topic. If the
template changes, bump `TEMPLATE_VERSION` in `lessons.js` and old lessons are rebuilt automatically.

### Doubts

The question is split into words (common words removed, endings trimmed). Every topic of the roadmap is scored by how
much of the question's word weight it contains (rare words weigh more, a match in the topic *name* counts extra, the
topic the learner is on gets a small bonus). If at least half of the question's real words are found, the teacher reads
the first sentences of that topic. Otherwise it honestly says it could not find the answer in the notes.

The teacher can therefore only say what the roadmap content says: no invented facts.

## Run it

```
cd backend
npm run seed      # first time: loads roadmaps + builds the questions
npm start
```

No API keys are needed. Voice features work in Chrome, Edge and Safari (Firefox can speak but cannot listen).
