import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const fail = (message) => {
  console.error('FORGE toolkit validation failed: ' + message);
  process.exitCode = 1;
};

const toolkit = read('toolkit.html');
const learningHub = read('index.html');
const practicePage = read('practice.html');
const lessonCatalogue = JSON.parse(read('lessons/index.json'));
const practiceCatalogue = JSON.parse(read('practice/index.json'));
const scriptStart = toolkit.lastIndexOf('<script>');
const scriptEnd = toolkit.lastIndexOf('</script>');

if (scriptStart < 0 || scriptEnd <= scriptStart) {
  fail('Could not locate the toolkit application script.');
} else {
  const script = toolkit.slice(scriptStart + '<script>'.length, scriptEnd);
  try {
    new Function(script);
  } catch (error) {
    fail('Toolkit JavaScript syntax error: ' + error.message);
  }

  const intervalSource = script.match(/function nextReviewInterval\([^)]*\)\s*\{[^}]*\}/);
  if (!intervalSource) {
    fail('Spaced-repetition interval function is missing.');
  } else {
    const nextInterval = new Function(intervalSource[0] + '; return nextReviewInterval;')();
    const cases = [
      ['again', 10, 1],
      ['hard', 4, 5],
      ['good', 4, 7],
      ['easy', 4, 10],
      ['good', 0, 4]
    ];
    for (const [grade, previous, expected] of cases) {
      if (nextInterval(grade, previous) !== expected) {
        fail('Unexpected spaced-repetition interval for ' + grade + '.');
      }
    }
  }

  for (const feature of [
    'function buildPlanDays()',
    'learnerLessons',
    'learnerPractice',
    'function renderAnalytics()',
    'Review saved · ',
    'user_lesson_progress',
    'user_practice_progress',
    'forge-progress-v2',
    'forge-practice-progress-v1'
  ]) {
    if (!script.includes(feature)) fail('Missing toolkit feature or progress integration: ' + feature);
  }

  const systemDesignScenarios = (script.match(/c:'System design'/g) || []).length;
  if (systemDesignScenarios < 4) fail('Expected at least four system-design scenarios.');
}

for (const [name, html] of [['learning hub', learningHub], ['practice page', practicePage]]) {
  const scripts = [...html.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  for (const source of scripts) {
    try {
      new Function(source);
    } catch (error) {
      fail(name + ' JavaScript syntax error: ' + error.message);
    }
  }
}
if (!learningHub.includes("event.target.closest('[data-open-lesson]')") ||
    !learningHub.includes('async function navigateLesson') ||
    !learningHub.includes('navigateLesson(lessonCatalog[index-1].slug)') ||
    !learningHub.includes('navigateLesson(lessonCatalog[index+1].slug)')) {
  fail('Lesson list, previous and next navigation must use the shared lesson navigator.');
}
for (const [name, source, marker] of [
  ['lesson library', learningHub, '.lesson-list{max-height:min(64vh,620px)'],
  ['learning roadmap', learningHub, '.roadmap-card{max-height:min(64vh,620px)'],
  ['practice list', practicePage, '.list{max-height:calc(100vh - 210px)'],
  ['toolkit question bank', toolkit, '#qBank{max-height:min(68vh,650px)'],
  ['toolkit weekly plan', toolkit, '#planDays{max-height:min(56vh,520px)']
]) {
  if (!source.includes(marker)) fail(name + ' must use a bounded internal scroll region.');
}

if (!Array.isArray(lessonCatalogue.lessons) || lessonCatalogue.lessons.length < 1) {
  fail('Lesson catalogue is empty or invalid.');
}
if (!Array.isArray(practiceCatalogue.exercises) || practiceCatalogue.exercises.length < 1) {
  fail('Practice catalogue is empty or invalid.');
}
const exerciseIds = new Set();
for (const exercise of practiceCatalogue.exercises) {
  if (!exercise.id || exerciseIds.has(exercise.id)) fail('Practice exercise IDs must be present and unique.');
  exerciseIds.add(exercise.id);
  for (const field of ['title', 'topic', 'prompt', 'solution']) {
    if (typeof exercise[field] !== 'string' || !exercise[field].trim()) {
      fail('Practice exercise ' + exercise.id + ' is missing ' + field + '.');
    }
  }
}

for (const removedPath of [
  'coding.html',
  'java-runner-worker.js',
  'runtime/src/ForgeRunner.java',
  'supabase/functions/run-java/index.ts'
]) {
  if (existsSync(resolve(root, removedPath))) fail('Removed code execution asset reappeared: ' + removedPath);
}

if (!process.exitCode) {
  console.log('Validated FORGE toolkit, ' + lessonCatalogue.lessons.length +
    ' lessons, ' + practiceCatalogue.exercises.length + ' practice exercises and spaced-repetition rules.');
}
