import fs from 'node:fs';

const roadmap = JSON.parse(fs.readFileSync('curriculum/90-day-roadmap.json', 'utf8'));
const catalogue = JSON.parse(fs.readFileSync('lessons/index.json', 'utf8'));
const fail = message => {
  console.error('Curriculum validation failed: ' + message);
  process.exitCode = 1;
};

if (roadmap.duration_days !== 90 || roadmap.days?.length !== 90) {
  fail('Expected exactly 90 roadmap days.');
}
const dayNumbers = roadmap.days.map(day => day.day);
if (new Set(dayNumbers).size !== 90 || dayNumbers.some((day, index) => day !== index + 1)) {
  fail('Roadmap days must be unique and sequential from 1 to 90.');
}
for (const day of roadmap.days) {
  if (!day.title || !day.track || !day.type || !day.outcome) {
    fail('Day ' + day.day + ' is missing required curriculum fields.');
  }
  if (day.existing_lesson_slug) {
    const lesson = catalogue.lessons.find(item => item.slug === day.existing_lesson_slug);
    if (!lesson) fail('Day ' + day.day + ' references an unknown lesson slug.');
    else if (lesson.title !== day.title) fail('Day ' + day.day + ' title does not match the published lesson.');
  }
}
if (!fs.existsSync('curriculum/90-day-roadmap.md')) {
  fail('Human-readable roadmap document is missing.');
}
if (!process.exitCode) console.log('Curriculum validation passed: 90 sequential days and existing lesson references are valid.');
