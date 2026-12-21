// test-results/test_question_tags_page.js
// Four tags (Subject / Chapter / Topic / Subtopic) in the browser, with mocked Supabase rows (made-up people and
// questions; no network to any real project):
//  1. Teacher report: chips from real question_bank rows, Chapter Priority, Revise First by topic, CSV columns,
//     at 1280 px and at 390 px (a long subtopic chip wraps inside its card, no sideways page scroll).
//  2. Question bank list: chips for the tags a question has, none for old rows.
//  3. CSV import: a new CSV sends chapter/topic/subtopic; an old CSV sends none of them; a database without the
//     columns gives a clear message.
// Needs Playwright: NODE_PATH=<folder with node_modules/playwright> node test-results/test_question_tags_page.js
// Optional: SHOTS=<folder> saves screenshots; CHROME=<path> picks the browser binary.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MOCK = 'https://mockschool.supabase.co';
const TEACHER = { id: '11111111-1111-4111-8111-111111111111', email: 'teacher@example.test' };
const QUIZ_ID = '22222222-2222-4222-8222-222222222222';
const RESULT_ID = '33333333-3333-4333-8333-333333333333';
const LONG_SUBTOPIC = 'Closure, commutativity and associativity of addition, subtraction, multiplication and division of rational numbers';

// [subject, chapter, topic, subtopic, text, options, key, answer, outcome]
const plan = [
  ['Mathematics', 'Rational Numbers', 'Properties of rational numbers', LONG_SUBTOPIC, 'Which property does (a + b) + c = a + (b + c) show?', ['Closure', 'Associativity', 'Commutativity', 'Identity'], 'B', 'C', 'wrong'],
  ['Mathematics', 'Rational Numbers', 'Rational numbers on the number line', 'Between two rational numbers', 'How many rational numbers lie between 1/2 and 3/4?', ['None', 'One', 'Ten', 'Infinitely many'], 'D', 'D', 'correct'],
  ['Mathematics', 'Linear Equations in One Variable', 'Solving equations with the variable on both sides', 'Integer coefficients', 'If 3x - 2 = x + 6, then x = ?', ['2', '3', '4', '5'], 'C', '', 'skipped'],
  ['Physics', 'Friction', 'Fluid friction', 'Streamlined shapes', 'Why are boats given a streamlined shape?', ['To look nice', 'To reduce drag', 'To float', 'To be heavy'], 'B', 'B', 'correct'],
  ['Physics', 'Friction', 'Fluid friction', 'Drag in liquids', 'The friction exerted by liquids is called', ['Drag', 'Static', 'Rolling', 'Sliding'], 'A', 'C', 'wrong'],
  ['Chemistry', 'Materials: Metals and Non-Metals', 'Physical properties of metals', 'Malleability', 'Which can be beaten into thin sheets?', ['Coal', 'Sulphur', 'Aluminium', 'Iodine'], 'C', 'C', 'correct'],
  ['Biology', 'Microorganisms: Friend and Foe', '', '', 'Yeast is a', ['Bacterium', 'Fungus', 'Virus', 'Alga'], 'B', 'A', 'wrong'],
  ['Biology', '', '', '', 'An old question saved before the four tags', ['One', 'Two', 'Three', 'Four'], 'A', 'A', 'correct'],
];
const MARK = { correct: 3, wrong: -1, skipped: 0 };
const bank = plan.map(([subject, chapter, topic, subtopic, text, opts, key], i) => {
  const row = { id: `q${i + 1}`, teacher_id: TEACHER.id, type: 'MCQ', syllabus_tag: subject, question_text: text,
    option_a: opts[0], option_b: opts[1], option_c: opts[2], option_d: opts[3], correct_option: key, created_at: `2026-12-2${i % 9}T10:00:00Z` };
  // The last row is an old row: no tag columns at all. The others have them (null when blank), like a DB after 012.
  if (i < plan.length - 1) Object.assign(row, { chapter: chapter || null, topic: topic || null, subtopic: subtopic || null });
  return row;
});
const snapshot = plan.map(([, , , , text, , key, answer, outcome], i) => ({
  quiz_id: QUIZ_ID, question_bank_id: bank[i].id, question_text: text, student_answer: answer, question_type: 'MCQ',
  question_order: i + 1, marks_assigned: MARK[outcome], omr_outcome: outcome, printed_option: answer, omr_correct_options: [key], attachments: [],
}));
const score = snapshot.reduce((sum, s) => sum + s.marks_assigned, 0);
const quiz = { id: QUIZ_ID, title: 'Four Tags Practice (made up)', teacher_id: TEACHER.id, access_code: 'MOCK4T', randomize_questions: false, is_random: false, question_count: plan.length };
const result = {
  id: RESULT_ID, quiz_id: QUIZ_ID, student_name: 'Test Student (made up)', admission_number: 'MOCK-0001', score, total_questions: plan.length,
  max_score: plan.length * 3, source: 'omr', response_snapshot: snapshot, completed_at: '2026-12-21T10:00:00Z', quizzes: quiz,
};

const inserts = [];
let failNextInsertWith = null;

function respond(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
}

async function mockSupabase(route) {
  const req = route.request();
  const url = new URL(req.url());
  if (req.method() === 'OPTIONS') {
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  }
  if (url.pathname.startsWith('/auth/v1/user')) return respond(route, TEACHER);
  const table = url.pathname.replace('/rest/v1/', '');
  if (table === 'question_bank' && req.method() === 'POST') {
    const body = JSON.parse(req.postData() || '[]');
    if (failNextInsertWith) {
      const err = failNextInsertWith; failNextInsertWith = null;
      return respond(route, err, 400);
    }
    inserts.push(body);
    return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' }, body: '' });
  }
  const single = (req.headers().accept || '').includes('vnd.pgrst.object');
  let rows = [];
  if (table === 'quizzes') rows = [quiz];
  else if (table === 'quiz_questions') rows = bank.map((b, i) => ({ id: i + 1, quiz_id: QUIZ_ID, question_bank: b }));
  else if (table === 'question_bank') rows = bank;
  else if (table === 'student_results') rows = [result];
  else if (table === 'quiz_omr_layouts') rows = [{ points_correct: 3, points_wrong: -1, points_skipped: 0 }];
  else if (table === 'quiz_section_assignments') rows = [{ academic_year: '2026-27', class: '8', section: 'A' }];
  return respond(route, single ? (rows[0] ?? null) : rows);
}

function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

let pass = 0;
let fail = 0;
function check(condition, message) {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${message}`);
  if (condition) pass++; else fail++;
}

async function newContext(browser, viewport) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  await context.route(`${MOCK}/**`, mockSupabase);
  await context.route(/^https?:\/\/(?!localhost)/, (route) => (route.request().url().startsWith(MOCK) ? route.fallback() : route.abort()));
  await context.route('http://localhost:3001/**', (route) => route.abort());
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJtb2NrIn0.mock', token_type: 'bearer', expires_in: 3600,
    expires_at: now + 3600, refresh_token: 'mock-refresh', user: { ...TEACHER, aud: 'authenticated', role: 'authenticated' },
  };
  await context.addInitScript(([url, s]) => {
    localStorage.setItem('SUPABASE_URL', url);
    localStorage.setItem('SUPABASE_ANON_KEY', 'mock-anon-key');
    localStorage.setItem('sb-mockschool-auth-token', JSON.stringify(s));
  }, [MOCK, session]);
  return context;
}

(async () => {
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
  const shots = process.env.SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const errors = [];

  // 1. Teacher report at 1280
  {
    const context = await newContext(browser, { width: 1280, height: 900 });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/report.html?result=${RESULT_ID}`);
    await page.waitForSelector('#report-questions article', { timeout: 15000 });
    await page.locator('label:has(#toggleOnlyRevise)').click();
    const chips = (no) => page.locator(`#report-questions article[data-question-no="${no}"] [data-tags] [data-tag]`);
    check(JSON.stringify(await chips(1).allInnerTexts()) === JSON.stringify(['Mathematics', 'Rational Numbers', 'Properties of rational numbers', LONG_SUBTOPIC]), 'Q1: 4 chips from the question_bank row');
    check(JSON.stringify(await chips(7).allInnerTexts()) === JSON.stringify(['Biology', 'Microorganisms: Friend and Foe']), 'Q7: subject and chapter only (null topic and subtopic)');
    check(JSON.stringify(await chips(8).allInnerTexts()) === JSON.stringify(['Biology']), 'Q8 (old row, no tag columns): one subject chip');
    const chapterNames = await page.locator('#report-chapters tbody tr td:first-child span:first-child').allInnerTexts();
    check(JSON.stringify(chapterNames) === JSON.stringify(['Microorganisms: Friend and Foe', 'Linear Equations in One Variable', 'Friction', 'Rational Numbers', 'Materials: Metals and Non-Metals']),
      `Chapter Priority: 5 chapters, lowest first (${chapterNames.join(' < ')})`);
    const ratLine = await page.locator('#report-chapters tbody tr', { hasText: 'Rational Numbers' }).locator('[data-chapter-topics]').innerText();
    check(ratLine === 'Mathematics · Properties of rational numbers, Rational numbers on the number line', `Chapter row lists its topics (${ratLine})`);
    check(!(await page.locator('#report-chapters').innerText()).includes('old question'), 'The untagged question has no chapter row');
    const revise = await page.locator('#report-revise-first li').evaluateAll((els) => els.map((e) => [e.dataset.revise, e.innerText.replace(/\s+/g, ' ').trim()]));
    // Topics: Properties -33%, Solving 0%; Biology (Q7 and Q8 have no topic: counted under the subject) 33%.
    check(JSON.stringify(revise.map((r) => r[0])) === '["topic","topic","subject"]', `Revise First: 2 topics, then a subject (${revise.map((r) => r[1]).join(' | ')})`);
    check(revise[0][1].startsWith('Properties of rational numbers Mathematics · Rational Numbers'), 'Revise First starts with the weakest topic, with subject and chapter');
    check(revise[2][1] === 'Biology 1', 'Questions without a topic count under their subject');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btnDownloadCsv')]);
    const csv = fs.readFileSync(await download.path(), 'utf8');
    check(csv.includes('"Subject","Chapter","Topic","Subtopic","Question"'), 'CSV header has Chapter, Topic, Subtopic');
    check(csv.includes(`"Mathematics","Rational Numbers","Properties of rational numbers","${LONG_SUBTOPIC}"`), 'CSV row has the tags');
    check(csv.includes('"8","Biology","","","","An old question'), 'CSV old row: three empty cells');
    if (shots) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(shots, 'teacher-report-1280.png'), fullPage: true });
    }
    await context.close();
  }

  // 1b. Teacher report at 390: the long subtopic chip wraps inside its card; the page does not scroll sideways
  {
    const context = await newContext(browser, { width: 390, height: 844 });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/report.html?result=${RESULT_ID}`);
    await page.waitForSelector('#report-questions article', { timeout: 15000 });
    const q1 = page.locator('#report-questions article[data-question-no="1"]');
    const box = await q1.evaluate((card) => {
      const chip = card.querySelector('[data-tag="subtopic"]');
      const c = card.getBoundingClientRect(), r = chip.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(chip).lineHeight);
      return { inside: r.left >= c.left - 0.5 && r.right <= c.right + 0.5, lines: Math.round((r.height - 4) / line), cardW: c.width };
    });
    check(box.inside, 'Long subtopic chip stays inside its card at 390 px');
    check(box.lines >= 2, `Long subtopic wraps onto ${box.lines} lines`);
    // The report itself fits. (The teacher header's Sign out button is wider than 390 px already before this
    // change, in js/auth.js, which this PR does not touch; only elements outside the header are checked.)
    const wide = await page.evaluate(() => [...document.querySelectorAll('#report-container *')]
      .filter((e) => !e.closest('.overflow-x-auto') && e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).length);
    check(wide === 0, `Report content fits 390 px without sideways scroll (${wide} wider elements)`);
    if (shots) {
      await page.screenshot({ path: path.join(shots, 'teacher-report-390.png'), fullPage: true });
      await q1.scrollIntoViewIfNeeded();
      await q1.screenshot({ path: path.join(shots, 'teacher-report-390-long-subtopic.png') });
    }
    await context.close();
  }

  // 2 + 3. Question bank list chips and CSV import
  {
    const context = await newContext(browser, { width: 1280, height: 900 });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    const dialogs = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
    await page.goto(`${base}/questions.html`);
    await page.waitForSelector('#questions-list [data-question-tags]', { timeout: 15000 });
    const cards = page.locator('#questions-list > div');
    const listTags = await cards.evaluateAll((els) => els.map((el) => [...el.querySelectorAll('[data-question-tags] [data-tag]')].map((t) => t.dataset.tag).join('+')));
    check(listTags.length === plan.length, `Question list shows all ${plan.length} questions`);
    check(listTags.filter((t) => t === 'chapter+topic+subtopic').length === 6, 'Six questions show Chapter, Topic and Subtopic chips');
    check(listTags.filter((t) => t === 'chapter').length === 1 && listTags.filter((t) => t === '').length === 1, 'Chapter-only row: one chip; old row: none');
    const ratCard = cards.filter({ hasText: 'Which property does' });
    check(JSON.stringify(await ratCard.locator('[data-tag]').allInnerTexts()) === JSON.stringify(['Rational Numbers', 'Properties of rational numbers', LONG_SUBTOPIC]), 'Chips show the tag text');
    if (shots) {
      await page.evaluate(() => window.scrollTo(0, document.querySelector('#questions-list').getBoundingClientRect().top + window.scrollY - 80));
      await page.screenshot({ path: path.join(shots, 'question-bank-chips.png'), fullPage: false });
    }

    await page.click('#toggle-add-form');
    check((await page.locator('#add-form-panel').innerText()).includes('Optional: chapter, topic, subtopic'), 'Help line names the optional columns');
    // After a successful import the page closes the form, so open it (and paste mode) again when needed.
    async function openPaste() {
      if (await page.locator('#add-form-panel').evaluate((el) => el.classList.contains('hidden'))) await page.click('#toggle-add-form');
      if (!(await page.locator('#csvPasteInput').isVisible())) await page.click('#toggle-mode-paste');
    }
    async function importCsv(text) {
      await openPaste();
      await page.fill('#csvPasteInput', text);
      await page.click('#import-csv-btn');
      await page.waitForFunction(() => !document.getElementById('import-csv-btn').disabled, null, { timeout: 10000 });
      await page.waitForTimeout(300);
    }
    // New CSV: header case and spaces like a spreadsheet export; blank tags become null.
    await importCsv('type,question,option1,option2,option3,option4,correct_option,subject, Chapter ,topic,subtopic\n'
      + 'MCQ,New one,a,b,c,d,A,Mathematics, Rational Numbers ,Properties of rational numbers,Closure\n'
      + 'MCQ,New two,a,b,c,d,B,Physics,Friction,,\n');
    const first = inserts[0] || [];
    check(first.length === 2 && first[0].chapter === 'Rational Numbers' && first[0].topic === 'Properties of rational numbers' && first[0].subtopic === 'Closure' && first[0].syllabus_tag === 'Mathematics',
      'New CSV: insert carries subject, chapter, topic and subtopic (trimmed)');
    check(first[1] && first[1].chapter === 'Friction' && first[1].topic === null && first[1].subtopic === null, 'New CSV: blank topic and subtopic are null');
    // Old CSV: no tag keys at all, so it also works on a database without the columns.
    await importCsv('type,question,option1,option2,option3,option4,correct_option,subject\nMCQ,Old one,a,b,c,d,C,Class 8 Maths\n');
    const second = inserts[1] || [];
    check(second.length === 1 && second[0].syllabus_tag === 'Class 8 Maths' && !('chapter' in second[0]) && !('topic' in second[0]) && !('subtopic' in second[0]), 'Old CSV: insert has no chapter/topic/subtopic keys');
    // Database without the columns: clear message.
    failNextInsertWith = { code: 'PGRST204', message: "Could not find the 'chapter' column of 'question_bank' in the schema cache", details: null, hint: null };
    dialogs.length = 0;
    await importCsv('type,question,option1,option2,option3,option4,correct_option,subject,chapter,topic,subtopic\nMCQ,Tagged,a,b,c,d,A,Physics,Friction,Fluid friction,Drag\n');
    check(dialogs.some((m) => m.includes('supabase_question_tags.sql')), `Missing columns: message names supabase_question_tags.sql (${dialogs.join(' | ').slice(0, 120)})`);
    check(inserts.length === 2, 'Failed import saved nothing');
    await context.close();
  }

  check(errors.length === 0, `No page errors ${errors.join(' | ')}`);
  await browser.close();
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
