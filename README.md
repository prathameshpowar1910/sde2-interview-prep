# SDE-2 Interview Prep

A static learning hub for a structured SDE-2 interview preparation programme.

## Learning tracks

- High-Level Design and architecture
- Low-Level Design, OOP, SOLID and design patterns
- Data structures and algorithms
- Java, JVM, Spring Boot and core computer science
- Distributed systems, messaging, reliability and cloud
- AI/ML and LLM engineering
- Fintech, payment processing, ledgers and reconciliation

## Local preview

Open `index.html` in a browser. The site has no build step or external runtime dependency.

## Publish with GitHub Pages

1. Open **Settings → Pages** in this repository.
2. Under **Build and deployment**, choose **GitHub Actions** as the source.
3. The workflow in `.github/workflows/pages.yml` deploys the static site on pushes to `main`.
4. After the first successful run, the Pages URL appears in the Pages settings.

The repository and published site are public. Do not add secrets, personal data, proprietary employer information or private interview material.

## Progress tracking

Guest lesson and practice progress is stored in browser local storage. Signed-in lesson and practice progress is stored in Supabase and loaded through the existing user-scoped tables. Planner checklists, flashcard review schedules and mock interview notes remain browser-local; they do not require additional database tables.

## Interview toolkit

Open `toolkit.html` for:

- A weekly planner that recommends unfinished lessons and unsolved practice exercises.
- Flashcards with adaptive review intervals based on the learner's rating.
- A searchable backend, fintech and system-design question bank.
- Structured mock interview scenarios with a four-part self-evaluation rubric and local review history.

The toolkit reads the existing lesson and practice progress sources. It does not execute code or depend on paid AI services.

## Curriculum roadmap

The [90-day SDE-2 roadmap](curriculum/90-day-roadmap.md) defines the planned learning sequence. Its structured counterpart is `curriculum/90-day-roadmap.json`; the Pages workflow validates day numbering and references to already-published lessons.

## Adding lessons

Add a Markdown lesson under `lessons/` and update `lessons/index.json`. Keep each lesson practical: concepts, diagrams, Java/SQL examples, failure modes, trade-offs, interview Q&A, a hands-on exercise and a recap. The Pages workflow validates both the lesson catalogue and toolkit behaviour before deployment.
