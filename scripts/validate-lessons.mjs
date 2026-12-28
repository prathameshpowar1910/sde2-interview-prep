import { existsSync, readFileSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';

const root = process.cwd();
const cataloguePath = resolve(root, 'lessons/index.json');
const fail = (message) => {
  console.error('Lesson catalogue validation failed: ' + message);
  process.exitCode = 1;
};

if (!existsSync(cataloguePath)) {
  fail('lessons/index.json does not exist.');
  process.exit();
}

let catalogue;
try {
  catalogue = JSON.parse(readFileSync(cataloguePath, 'utf8'));
} catch (error) {
  fail('lessons/index.json is not valid JSON: ' + error.message);
  process.exit();
}

if (catalogue.version !== 1 || !Array.isArray(catalogue.lessons)) {
  fail('Expected { version: 1, lessons: [] }.');
  process.exit();
}

const slugs = new Set();
const days = new Set();

for (const [index, lesson] of catalogue.lessons.entries()) {
  const label = 'lessons[' + index + ']';
  if (!lesson || typeof lesson !== 'object') {
    fail(label + ' must be an object.');
    continue;
  }
  if (typeof lesson.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lesson.slug)) {
    fail(label + ' has an invalid slug.');
  } else if (slugs.has(lesson.slug)) {
    fail('Duplicate lesson slug: ' + lesson.slug);
  } else {
    slugs.add(lesson.slug);
  }
  if (!Number.isInteger(lesson.day) || lesson.day < 1) {
    fail(label + ' must have a positive integer day.');
  } else if (days.has(lesson.day)) {
    fail('Duplicate lesson day: ' + lesson.day);
  } else {
    days.add(lesson.day);
  }
  for (const field of ['title', 'category', 'difficulty', 'summary']) {
    if (typeof lesson[field] !== 'string' || !lesson[field].trim()) {
      fail(label + ' is missing ' + field + '.');
    }
  }
  if (!Number.isInteger(lesson.duration_minutes) || lesson.duration_minutes < 1) {
    fail(label + ' must have a positive duration_minutes value.');
  }
  if (typeof lesson.file !== 'string' || !lesson.file.startsWith('lessons/') || !lesson.file.endsWith('.md') || lesson.file.includes('..')) {
    fail(label + ' file must be a Markdown path inside lessons/.');
  } else {
    const filePath = resolve(root, lesson.file);
    const rel = relative(root, filePath);
    if (rel.startsWith('..' + sep) || !existsSync(filePath)) {
      fail(label + ' references a missing or out-of-repository file: ' + lesson.file);
    } else if (!readFileSync(filePath, 'utf8').trim()) {
      fail(label + ' references an empty Markdown file: ' + lesson.file);
    }
  }
  if (!Array.isArray(lesson.tags)) fail(label + ' tags must be an array.');
  if (!Array.isArray(lesson.exercises)) {
    fail(label + ' exercises must be an array.');
  } else {
    const keys = new Set();
    for (const [exerciseIndex, exercise] of lesson.exercises.entries()) {
      if (!exercise || typeof exercise.key !== 'string' || !/^[a-z0-9_-]+$/.test(exercise.key)) {
        fail(label + ' exercise ' + exerciseIndex + ' has an invalid key.');
      } else if (keys.has(exercise.key)) {
        fail(label + ' has duplicate exercise key: ' + exercise.key);
      } else {
        keys.add(exercise.key);
      }
      if (typeof exercise.label !== 'string' || !exercise.label.trim()) {
        fail(label + ' exercise ' + exerciseIndex + ' is missing a label.');
      }
    }
  }
}

if (!process.exitCode) {
  console.log('Validated ' + catalogue.lessons.length + ' FORGE lesson(s).');
}
