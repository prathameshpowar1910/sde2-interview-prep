# FORGE lesson authoring

The website is a small static application. Its frontend, authentication and progress system are shared; lesson content is data-driven.

## Repository contract

- `index.html` is the shared application shell. Do not edit it when adding an ordinary lesson.
- `lessons/index.json` is the published lesson catalogue.
- Each catalogue entry points to one Markdown file under `lessons/`.
- Per-user completion and exercise state use the stable catalogue `slug` in Supabase/local guest storage. Never rename an existing slug after learners have progress.
- The website reads the catalogue and Markdown files at runtime. A push to `main` deploys the updated static site.

## Add a lesson

1. Create a new file such as `lessons/day-02-transactional-outbox.md`.
2. Write the complete lesson in Markdown. Use standard headings, lists, tables, fenced code blocks and fenced Mermaid blocks.
3. Add one entry to the `lessons` array in `lessons/index.json`.
4. Give it a unique slug, day number, title, category, difficulty, duration, file path, summary, tags and exercise definitions.
5. Give every exercise a stable, unique key within that lesson. Existing exercise keys must not be changed after publication.
6. Commit both files. The validation workflow checks the catalogue and file references before deployment.

Example catalogue entry:

```json
{
  "slug": "day-02-transactional-outbox",
  "day": 2,
  "title": "Transactional outbox: reliable events without dual writes",
  "category": "Distributed systems · Messaging",
  "difficulty": "Intermediate",
  "duration_minutes": 20,
  "file": "lessons/day-02-transactional-outbox.md",
  "summary": "Publish database changes reliably without unsafe dual writes.",
  "tags": ["outbox", "messaging", "reliability"],
  "exercises": [
    { "key": "a", "label": "Explain the dual-write failure window." },
    { "key": "b", "label": "Design the outbox schema and polling strategy." }
  ]
}
```

## Visuals and formatting

- Put a short **Visual map** near the beginning of each lesson.
- Use 2–4 meaningful, topic-specific visuals when the topic supports them.
- Prefer Mermaid for sequence, flow, state and architecture diagrams. Use a fenced block labelled `mermaid`.
- Use tables for trade-offs and comparisons; use code fences with a language for code.
- Keep diagrams readable on narrow screens. Avoid very wide diagrams with many parallel branches.
- The frontend renders Markdown through Marked, sanitizes the generated HTML with DOMPurify, and renders Mermaid diagrams separately.

## Progress and identity rules

- The catalogue slug is the permanent lesson identity shared by the website and database.
- The exercise key is the permanent identity for one checklist item within a lesson.
- Do not reuse a slug for a different topic or reuse an exercise key for a different task.
- Do not add user progress to Markdown or the public catalogue. Progress belongs to the authenticated learner's Supabase rows.
- Do not place OAuth secrets or Supabase service-role keys in this repository.

## Daily publishing automation

For each new daily lesson, publish the Markdown file and update `lessons/index.json`. Do not rewrite `index.html` or generate a new frontend. Preserve all existing catalogue entries and stable slugs. If a commit or deployment cannot be completed, still deliver the lesson in ChatGPT and clearly report the publishing issue.
