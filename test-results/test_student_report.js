// test-results/test_student_report.js
// Run: node test-results/test_student_report.js
const assert = require('assert');
const R = require('../js/report-core.js');

console.log('=== Single-Student Report Test Suite ===\n');

const bank = new Map([
  ['q1', { id: 'q1', syllabus_tag: 'Maths', question_text: '2 + 2 = ?', option_a: '3', option_b: '4', option_c: '5', option_d: '6' }],
  ['q2', { id: 'q2', syllabus_tag: 'Maths', question_text: 'Pick the even numbers', option_a: '2', option_b: '4', option_c: '7', option_d: '9' }],
  ['q3', { id: 'q3', syllabus_tag: 'Physics', question_text: 'Unit of force?', option_a: 'Joule', option_b: 'Newton', option_c: 'Watt', option_d: 'Volt' }],
  ['q4', { id: 'q4', syllabus_tag: 'Physics', question_text: 'Unit of power?', option_a: 'Joule', option_b: 'Newton', option_c: 'Watt', option_d: 'Volt' }],
  ['q5', { id: 'q5', syllabus_tag: 'Biology', question_text: 'Main organ of breathing?', option_a: 'Heart', option_b: 'Lungs', option_c: 'Liver', option_d: 'Skin' }],
]);
const snap = (order, id, answer, key, outcome, marks) => ({
  question_bank_id: id, question_order: order, student_answer: answer, omr_correct_options: key,
  omr_outcome: outcome, marks_assigned: marks, question_type: 'MCQ',
});
const omrResult = {
  source: 'omr', score: 4, max_score: 15, total_questions: 5,
  response_snapshot: [
    snap(3, 'q3', 'B', ['B'], 'correct', 3),
    snap(1, 'q1', 'A', ['B'], 'wrong', -1),
    snap(2, 'q2', 'AB', ['A', 'B'], 'correct', 3),
    snap(4, 'q4', '', ['C'], 'skipped', 0),
    snap(5, 'q5', 'C', ['B'], 'wrong', -1),
  ],
};
const points = R.pointsFor(omrResult, { points_correct: 3, points_wrong: -1, points_skipped: 0 });

// 1. Items follow printed question order and keep multi-answer keys
const items = R.buildItems(omrResult, bank);
assert.deepStrictEqual(items.map((i) => i.no), [1, 2, 3, 4, 5]);
assert.deepStrictEqual(items[1].yourAnswer, ['A', 'B']);
assert.deepStrictEqual(items[1].correctAnswer, ['A', 'B']);
assert.strictEqual(items[1].status, 'correct');
assert.strictEqual(R.answerLabel(items[1].correctAnswer, items[1].options), 'A. 2; B. 4');
console.log('PASS [1/7]: OMR items in printed order, multi-answer keys kept.');

// 2. Tiles; headline is correct/total (2/5 = 40%), marks % matches the Reports row (score / max_score, rounded)
const counts = R.countStatuses(items);
assert.deepStrictEqual([counts.correct, counts.wrong, counts.skipped, counts.total], [2, 2, 1, 5]);
const overall = R.overall(omrResult, counts);
assert.deepStrictEqual([overall.correct, overall.total, overall.correctPercent], [2, 5, 40]);
assert.deepStrictEqual([overall.score, overall.max, overall.marksPercent], [4, 15, 27]);
// Sir's example: 46/60 correct = 77%. Not-counted answers stay out of the total.
assert.strictEqual(R.overall({ score: 0, max_score: 0 }, { correct: 46, total: 60 }).correctPercent, 77);
assert.strictEqual(R.overall({}, { correct: 0, total: 0 }).correctPercent, 0);
console.log('PASS [2/7]: Counts, correct-answer headline % and marks %.');

// 3. Subjects use the +3/-1/0 marks and come lowest first
const subjects = R.subjectRows(items, points);
assert.deepStrictEqual(subjects.map((s) => s.subject), ['Biology', 'Maths', 'Physics']);
assert.strictEqual(Math.round(subjects[0].percent * 10) / 10, -33.3); // 1 wrong of 1: -1/3
assert.strictEqual(Math.round(subjects[1].percent * 10) / 10, 33.3); // 1 correct + 1 wrong: 2/6
assert.strictEqual(subjects[2].percent, 50); // 1 correct + 1 skipped: 3/6
assert.deepStrictEqual(R.reviseFirst(subjects).map((s) => [s.subject, s.toRevise]), [['Biology', 1], ['Maths', 1], ['Physics', 1]]);
console.log('PASS [3/7]: Subject Priority lowest first with marks-based percentage.');

// 4. Questions to revise: wrong and skipped first; attempt-limit answers are not counted
assert.deepStrictEqual(R.orderForRevision(items, true).map((i) => i.no), [1, 4, 5]);
assert.deepStrictEqual(R.orderForRevision(items, false).map((i) => i.no), [1, 4, 5, 2, 3]);
const limited = R.buildItems({ source: 'omr', response_snapshot: [snap(1, 'q1', 'B', ['B'], 'over_limit', 0)] }, bank);
assert.strictEqual(limited[0].status, 'not_counted');
assert.strictEqual(R.countStatuses(limited).total, 0);
console.log('PASS [4/7]: Revision order and not-counted answers.');

// 5. Online results: letter or option text answers, 1 point per correct answer
const online = R.buildItems({
  source: 'online',
  response_snapshot: [
    { question_bank_id: 'q1', student_answer: '4', question_type: 'MCQ' },
    { question_bank_id: 'q3', student_answer: 'a', question_type: 'MCQ' },
    { question_bank_id: 'q5', student_answer: '', question_type: 'MCQ' },
  ],
}, new Map([...bank].map(([k, v]) => [k, { ...v, correct_option: 'B' }])));
assert.deepStrictEqual(online.map((i) => i.status), ['correct', 'wrong', 'skipped']);
assert.deepStrictEqual(R.pointsFor({ source: 'online' }, null), { correct: 1, wrong: 0, skipped: 0, known: true });
console.log('PASS [5/7]: Online MCQ answers graded by letter or option text.');

// 6. CSV: one row per question, quoted, formulas neutralised, negative marks kept as numbers
const csv = R.buildCsv({ studentName: 'Asha "Test"', admissionNumber: 'T-01', classSection: 'Class 8 - A (2026-27)', quizTitle: '=HYPERLINK("x")', date: '20 Dec 2026' }, items);
const lines = csv.split('\r\n');
assert.strictEqual(lines.length, 6);
assert.ok(lines[0].startsWith('"Student","Admission No","Class","Quiz","Date","Q No"'));
assert.ok(lines[1].includes('"Asha ""Test"""'));
assert.ok(lines[1].includes(`"'=HYPERLINK(""x"")"`));
assert.ok(lines[1].endsWith('"-1"'));
assert.ok(lines[2].includes('"A, B","A, B"'));
console.log('PASS [6/7]: CSV rows, quoting and formula guard.');

// 7. Tags: questions saved today have only a subject (one chip, no topic table); tagged questions get all four
assert.deepStrictEqual(R.tagsOf(items[0]), [{ label: 'Subject', value: 'Maths' }]);
assert.deepStrictEqual(R.topicRows(items, points), []);
const tagged = R.buildItems({ source: 'omr', response_snapshot: [
  snap(1, 't1', 'A', 'A', 'correct', 3), snap(2, 't2', 'B', 'A', 'wrong', -1), snap(3, 't3', '', 'C', 'skipped', 0),
] }, new Map([
  ['t1', { id: 't1', syllabus_tag: 'Mathematics', chapter: 'Rational Numbers', topic: 'Inequalities', subtopic: 'Solving a simple inequality' }],
  ['t2', { id: 't2', syllabus_tag: 'Mathematics', chapter: 'Rational Numbers', topic: 'Inequalities', subtopic: '' }],
  ['t3', { id: 't3', syllabus_tag: 'Physics', chapter: 'Sound' }],
]));
assert.deepStrictEqual(R.tagsOf(tagged[0]).map((t) => `${t.label}=${t.value}`),
  ['Subject=Mathematics', 'Chapter=Rational Numbers', 'Topic=Inequalities', 'Subtopic=Solving a simple inequality']);
assert.deepStrictEqual(R.tagsOf(tagged[1]).map((t) => t.label), ['Subject', 'Chapter', 'Topic']);
const topics = R.topicRows(tagged, { correct: 3, wrong: -1, skipped: 0 });
assert.deepStrictEqual(topics.map((t) => [t.name, t.subject, t.chapter, t.correct, t.wrong, t.skipped]),
  [['Sound', 'Physics', '', 0, 0, 1], ['Inequalities', 'Mathematics', 'Rational Numbers', 1, 1, 0]]);
console.log('PASS [7/7]: Tag chips and Topic Priority (chapter used when a question has no topic).');

console.log('\nAll single-student report tests passed.');
