// test-results/test_student_report_page.js
// Browser check for report.html with mocked Supabase data (made-up people; no network to any real project).
// Needs Playwright: NODE_PATH=<folder with node_modules/playwright> node test-results/test_student_report_page.js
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
const OTHER_RESULT_ID = '44444444-4444-4444-8444-444444444444';

// 12 questions, 4 subjects. Q9 has four correct options, Q10 three ("all needed"; the student marked two).
const plan = [
  ['Class 8 Maths', 'What is 7 x 8?', ['54', '56', '58', '64'], ['B'], 'B', 'correct'],
  ['Class 8 Maths', 'Solve x + 5 = 12', ['5', '6', '7', '8'], ['C'], 'A', 'wrong'],
  ['Class 8 Maths', 'Square root of 144?', ['10', '11', '14', '12'], ['D'], '', 'skipped'],
  ['Class 8 Physics', 'SI unit of force?', ['Newton', 'Joule', 'Watt', 'Pascal'], ['A'], 'A', 'correct'],
  ['Class 8 Physics', 'Sound cannot travel through', ['Air', 'Water', 'Vacuum', 'Steel'], ['C'], 'C', 'correct'],
  ['Class 8 Physics', 'Friction always acts', ['Along motion', 'Against motion', 'Upwards', 'Sideways'], ['B'], 'D', 'wrong'],
  ['Class 8 Chemistry', 'Symbol of sodium?', ['Na', 'S', 'So', 'Sd'], ['A'], 'A', 'correct'],
  ['Class 8 Chemistry', 'Which is a metal?', ['Sulphur', 'Carbon', 'Copper', 'Oxygen'], ['C'], 'C', 'correct'],
  ['Class 8 Chemistry', 'Choose the correct options: fossil fuels', ['Coal', 'Petroleum', 'Natural gas', 'Coke from coal'], ['A', 'B', 'C', 'D'], 'ABCD', 'correct'],
  ['Class 8 Biology', 'Choose the correct options: microorganisms', ['Bacteria', 'Fungi', 'Protozoa', 'Earthworm'], ['A', 'B', 'C'], 'AB', 'wrong'],
  ['Class 8 Biology', 'Cell wall is found in', ['Animal cells', 'Plant cells', 'Red blood cells', 'Nerve cells'], ['B'], '', 'skipped'],
  ['Class 8 Biology', 'Powerhouse of the cell', ['Nucleus', 'Ribosome', 'Mitochondria', 'Vacuole'], ['C'], 'C', 'correct'],
];
const MARK = { correct: 3, wrong: -1, skipped: 0 };
const bank = plan.map(([tag, text, opts], i) => ({
  id: `q${String(i + 1).padStart(2, '0')}`, teacher_id: TEACHER.id, type: 'MCQ', syllabus_tag: tag, question_text: text,
  option_a: opts[0], option_b: opts[1], option_c: opts[2], option_d: opts[3], correct_option: plan[i][3][0],
}));
const snapshot = plan.map(([, text, , key, answer, outcome], i) => ({
  quiz_id: QUIZ_ID, question_bank_id: bank[i].id, question_text: text, student_answer: answer, question_type: 'MCQ',
  question_order: i + 1, marks_assigned: MARK[outcome], omr_outcome: outcome, printed_option: answer,
  omr_correct_options: key, attachments: [],
}));
const score = snapshot.reduce((sum, s) => sum + s.marks_assigned, 0); // 7*3 - 3 = 18
const quiz = { id: QUIZ_ID, title: 'Class 8 Practice Test (mock)', teacher_id: TEACHER.id, access_code: 'MOCK8', randomize_questions: false, is_random: false, question_count: 12 };
const result = {
  id: RESULT_ID, quiz_id: QUIZ_ID, student_name: 'Asha Verma', admission_number: 'MOCK-801', score, total_questions: 12,
  max_score: 36, source: 'omr', response_snapshot: snapshot, completed_at: '2026-12-19T10:00:00Z', quizzes: quiz,
};
const otherResult = { ...result, id: OTHER_RESULT_ID, quizzes: { ...quiz, teacher_id: 'someone-else' } };

function respond(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
}

async function mockSupabase(route) {
  const req = route.request();
  const url = new URL(req.url());
  if (req.method() === 'OPTIONS') {
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  }
  if (url.pathname.startsWith('/auth/v1/user')) return respond(route, TEACHER);
  const table = url.pathname.replace('/rest/v1/', '');
  const single = (req.headers().accept || '').includes('vnd.pgrst.object');
  const idFilter = url.searchParams.get('id');
  let rows = [];
  if (table === 'profiles') rows = [];
  else if (table === 'quizzes') rows = [quiz];
  else if (table === 'quiz_questions') rows = bank.map((b, i) => ({ id: i + 1, quiz_id: QUIZ_ID, question_bank: b }));
  else if (table === 'student_results') rows = [result, otherResult].filter((r) => !idFilter || idFilter === `eq.${r.id}`);
  else if (table === 'quiz_omr_layouts') rows = [{ points_correct: 3, points_wrong: -1, points_skipped: 0 }];
  else if (table === 'quiz_section_assignments') rows = [{ academic_year: '2026-27', class: '8', section: 'A' }];
  else if (table === 'student_responses') rows = [];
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

(async () => {
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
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

  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('  pageerror:', e.message));
  const shots = process.env.SHOTS;

  // Reports row has a Report button that opens this result
  await page.goto(`${base}/reports.html`);
  await page.waitForSelector('.btn-student-report', { timeout: 15000 });
  const href = await page.locator('.btn-student-report').first().getAttribute('href');
  check(href === `report.html?result=${RESULT_ID}` || href === `report.html?result=${OTHER_RESULT_ID}`, `Reports row links to the report (${href})`);
  const rowText = await page.locator('tbody tr', { hasText: 'Asha Verma' }).first().innerText();
  check(rowText.includes('18') && rowText.includes('/ 36') && rowText.includes('50%'), 'Reports row shows 18 / 36 and 50%');

  await page.goto(`${base}/report.html?result=${RESULT_ID}`);
  await page.waitForSelector('#report-questions article', { timeout: 15000 });

  // Header
  check(await page.locator('#report-student').innerText() === 'Asha Verma', 'Header shows the student name');
  const details = await page.locator('#report-details').innerText();
  check(details.includes('Class 8 - A (2026-27)') && details.includes('Class 8 Practice Test (mock)') && details.includes('19 Dec 2026'), `Header shows class-section, quiz and date (${details})`);
  const headline = await page.locator('#report-headline').innerText();
  check(headline === '7/12 correct, 58%', `Big headline is correct answers: ${headline}`);
  check(await page.locator('#report-percent').innerText() === '58%', 'Headline % is 7/12 = 58%');
  const headSize = await page.locator('#report-headline').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const marksSize = await page.locator('#report-marks').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  check(marksSize < headSize, `Marks line is smaller than the headline (${marksSize}px < ${headSize}px)`);
  const marks = await page.locator('#report-marks').innerText();
  check(marks.includes('Marks: 18 / 36') && marks.includes('Marks %: 50%'), `Marks 18 / 36 and marks % 50% (same as Reports row), labelled (${marks})`);
  check((await page.locator('#report-rule').innerText()).includes('+3 correct, −1 wrong, 0 skipped'), 'Marking rule +3 / −1 / 0');

  // Tiles
  const tile = (name) => page.locator(`[data-tile="${name}"] [data-tile-value]`).innerText();
  check(await tile('correct') === '7' && await tile('wrong') === '3' && await tile('skipped') === '2', 'Tiles: 7 correct, 3 wrong, 2 skipped');
  check(await page.locator('#report-meaning-title').innerText() === 'Needs regular revision', 'Simple meaning for 50% marks');

  // Subject order: lowest marks % first (Biology and Maths tie at 22.2%, then by name)
  const subjects = await page.locator('#report-subjects tbody tr td:first-child').allInnerTexts();
  check(JSON.stringify(subjects) === JSON.stringify(['Class 8 Biology', 'Class 8 Maths', 'Class 8 Physics', 'Class 8 Chemistry']), `Subject order ${subjects.join(' < ')}`);
  check(await page.locator('#report-subjects-pct-head').innerText() === 'MARKS %', 'Subject column is labelled Marks %');
  check((await page.locator('#report-subjects-note').innerText()).includes('+3 correct, −1 wrong, 0 skipped'), 'Subject note states the marking used');
  const firstPct = await page.locator('#report-subjects tbody tr').first().locator('td').last().innerText();
  check(firstPct === '22.2%', `Lowest subject 22.2% (${firstPct})`);
  const revise = await page.locator('#report-revise-first li').allInnerTexts();
  check(revise.length === 3 && revise[0].includes('Class 8 Biology') && revise[0].includes('2'), 'Revise first lists the 3 weakest subjects with counts');

  // Questions to revise and the toggle
  const shown = () => page.locator('#report-questions article').evaluateAll((els) => els.map((e) => Number(e.dataset.questionNo)));
  check(JSON.stringify(await shown()) === JSON.stringify([2, 3, 6, 10, 11]), 'Only wrong and skipped by default (Q2, Q3, Q6, Q10, Q11)');
  const q10 = page.locator('[data-question-no="10"]');
  check((await q10.locator('[data-your-answer]').innerText()) === 'A. Bacteria; B. Fungi', 'Q10 your answer shows both marked options');
  check((await q10.locator('[data-correct-answer]').innerText()) === 'A. Bacteria; B. Fungi; C. Protozoa', 'Q10 shows all three correct options');
  check((await q10.textContent()).includes('Correct answers'), 'Multi-answer label says "Correct answers"');
  check(await q10.locator('li').count() === 4, 'Q10 lists the four options');
  if (shots) await page.screenshot({ path: path.join(shots, 'w2-report-top.png'), fullPage: false });
  await page.locator('label:has(#toggleOnlyRevise)').click();
  const all = await shown();
  check(all.length === 12 && JSON.stringify(all.slice(0, 5)) === JSON.stringify([2, 3, 6, 10, 11]), 'Switch off: all 12, wrong and skipped first');
  await page.locator('label:has(#toggleOnlyRevise)').click();
  check((await shown()).length === 5, 'Switch on again: back to 5');
  if (shots) {
    await page.locator('#questions-to-revise').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(shots, 'w2-report-questions.png'), fullPage: false });
  }

  // Print
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.locator('#btnPrintReport').click();
  check(await page.evaluate(() => window.__printed) === 1, 'Print button calls window.print');
  await page.emulateMedia({ media: 'print' });
  check(!(await page.locator('#btnPrintReport').isVisible()) && !(await page.locator('#header-container').isVisible()), 'Print CSS hides buttons and the app header');
  check(await page.locator('#report-subjects').isVisible(), 'Print CSS keeps the report content');
  if (shots) await page.screenshot({ path: path.join(shots, 'w2-report-print.png'), fullPage: true });
  await page.emulateMedia({ media: 'screen' });

  // CSV
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btnDownloadCsv').click()]);
  const csv = fs.readFileSync(await download.path(), 'utf8').replace(/^\ufeff/, '');
  const lines = csv.split('\r\n');
  check(download.suggestedFilename() === 'report-Asha-Verma-Class-8-Practice-Test-mock.csv', `CSV file name ${download.suggestedFilename()}`);
  check(lines.length === 13 && lines[0].startsWith('"Student","Admission No","Class","Quiz","Date","Q No","Subject"'), 'CSV has a header and 12 question rows');
  check(lines[10].includes('"10","Class 8 Biology"') && lines[10].includes('"Wrong","A, B","A, B, C"'), 'CSV Q10 row has status, answers and key');

  // Another teacher's result is refused
  await page.goto(`${base}/report.html?result=${OTHER_RESULT_ID}`);
  await page.waitForSelector('text=Not your quiz', { timeout: 15000 });
  check(true, 'Result of a quiz owned by someone else is refused');

  // ---------- Student mode: the signed-in student's own result through the SSO action (mocked) ----------
  const STUDENT = { name: 'Asha Verma', admission_number: 'MOCK-801', class: '8', section: 'A' };
  const reportData = {
    result: { ...result, quizzes: undefined },
    title: quiz.title,
    questions: bank.map(({ teacher_id, ...q }) => q),
    responses: [],
    layout: { points_correct: 3, points_wrong: -1, points_skipped: 0 },
    sections: [{ academic_year: '2026-27', class: '8', section: 'A' }],
  };
  const history = {
    choice: [],
    regular: [
      { title: quiz.title, score, total_questions: 12, submitted_at: '2026-12-19T10:00:00Z', result_id: RESULT_ID, access_code: 'MOCK8', source: 'omr', max_score: 36 },
      { title: 'Online practice (mock)', score: 4, total_questions: 5, submitted_at: '2026-12-18T10:00:00Z', result_id: OTHER_RESULT_ID, access_code: 'MOCK9', source: 'online', max_score: null },
    ],
  };

  async function studentContext({ signedIn = true, reportAction = 'ok', width = 1280 } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const seen = { supabase: [], actions: [] };
    // A shared computer may still have the teacher's project saved, but no teacher session.
    await ctx.addInitScript((url) => {
      localStorage.setItem('SUPABASE_URL', url);
      localStorage.setItem('SUPABASE_ANON_KEY', 'mock-anon-key');
    }, MOCK);
    await ctx.route(`${MOCK}/**`, (route) => { seen.supabase.push(route.request().url()); return route.abort(); });
    await ctx.route(/^https?:\/\/(?!localhost)/, (route) => (route.request().url().startsWith(MOCK) ? route.fallback() : route.abort()));
    await ctx.route('http://localhost:3001/**', async (route) => {
      const req = route.request();
      const cors = { 'access-control-allow-origin': base, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-csrf-token', 'access-control-allow-methods': 'GET,POST' };
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const url = new URL(req.url());
      if (!signedIn) return json(401, { error: { code: 'SIGN_IN_REQUIRED', message: 'Sign in again.' } });
      if (url.pathname === '/api/auth/session') return json(200, { student: { name: STUDENT.name }, csrfToken: 'mock-csrf', accountKey: 'mock' });
      if (url.pathname === '/api/apps/levelup/action') {
        const { action, payload } = JSON.parse(req.postData() || '{}');
        seen.actions.push({ action, payload, csrf: req.headers()['x-csrf-token'] });
        if (action === 'profile') return json(200, { data: STUDENT });
        if (action === 'history') return json(200, { data: history });
        if (action === 'result_report') {
          if (reportAction === 'old-server') return json(400, { error: { code: 'INVALID_ACTION', message: 'Choose profile, open, start with an object payload.' } });
          if (payload && payload.result_id === RESULT_ID) return json(200, { data: reportData });
          return json(400, { error: { code: 'QUIZ_RULE', message: 'Result not found.' } });
        }
        return json(400, { error: { code: 'INVALID_ACTION', message: 'Not mocked.' } });
      }
      return json(404, { error: { code: 'NOT_FOUND', message: 'Not mocked.' } });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('  pageerror (student):', e.message));
    return { ctx, page: p, seen };
  }

  {
    const { ctx, page: sp, seen } = await studentContext();
    await sp.goto(`${base}/report.html?result=${RESULT_ID}&view=student`);
    await sp.waitForSelector('#report-questions article', { timeout: 15000 });
    check(await sp.locator('#report-student').innerText() === 'Asha Verma', 'Student mode: own report opens');
    check(await sp.locator('#report-headline').innerText() === '7/12 correct, 58%', 'Student mode: same headline as teacher mode');
    check((await sp.locator('#report-marks').innerText()).includes('Marks: 18 / 36'), 'Student mode: same marks line');
    const stile = (name) => sp.locator(`[data-tile="${name}"] [data-tile-value]`).innerText();
    check(await stile('correct') === '7' && await stile('wrong') === '3' && await stile('skipped') === '2', 'Student mode: same tiles 7 / 3 / 2');
    const ssubjects = await sp.locator('#report-subjects tbody tr td:first-child').allInnerTexts();
    check(JSON.stringify(ssubjects) === JSON.stringify(['Class 8 Biology', 'Class 8 Maths', 'Class 8 Physics', 'Class 8 Chemistry']), 'Student mode: same subject order');
    check((await sp.locator('#report-details').innerText()).includes('Class 8 - A (2026-27)'), 'Student mode: own class section shown');
    check((await sp.locator('[data-question-no="10"] [data-correct-answer]').innerText()) === 'A. Bacteria; B. Fungi; C. Protozoa', 'Student mode: answer key shown (decision 1)');
    check(await sp.locator('#btnDownloadCsv').count() === 0, 'Student mode: CSV button hidden (decision 2)');
    check(await sp.locator('#btnPrintReport').isVisible(), 'Student mode: Print kept');
    const back = sp.locator('#report-back-link');
    check(await back.getAttribute('href') === 'student-history.html' && (await back.innerText()).trim() === 'Back to my submissions', 'Student mode: back link goes to My submissions');
    check(await sp.locator('#student-logout-btn').count() === 1 && await sp.locator('#db-config-header-btn').count() === 0 && await sp.locator('#logout-btn').count() === 0, 'Student mode: student header, no DB Config, no teacher logout');
    check(seen.supabase.filter((u) => u.includes('/rest/v1/')).length === 0, `Student mode: no Supabase REST request (${seen.supabase.length} Supabase requests in all)`);
    const call = seen.actions.find((a) => a.action === 'result_report');
    check(Boolean(call) && call.payload.result_id === RESULT_ID && call.csrf === 'mock-csrf', 'Student mode: loads through the SSO action result_report with CSRF');
    await sp.locator('label:has(#toggleOnlyRevise)').click();
    check(await sp.locator('#report-questions article').count() === 12, 'Student mode: toggle shows all 12');

    // No view=student and no teacher session: still the student's own report.
    await sp.goto(`${base}/report.html?result=${RESULT_ID}`);
    await sp.waitForSelector('#report-questions article', { timeout: 15000 });
    check(await sp.locator('#btnDownloadCsv').count() === 0 && await sp.locator('#report-student').innerText() === 'Asha Verma', 'No teacher session: opens in student mode');

    // Another student's result (or any id that is not theirs): the server refuses, the page shows nothing of it.
    await sp.goto(`${base}/report.html?result=${OTHER_RESULT_ID}&view=student`);
    await sp.waitForSelector('text=Report not found', { timeout: 15000 });
    const body = await sp.locator('#report-container').innerText();
    check(body.includes('not yours') && body.includes('My submissions') && await sp.locator('#report-questions').count() === 0, "Another student's result id: 'Report not found', no data");
    if (shots) await sp.screenshot({ path: path.join(shots, 'mock-student-report-not-found.png') });

    // Student history: a View report link on each saved result.
    await sp.goto(`${base}/student-history.html`);
    await sp.waitForSelector('[data-report-link]', { timeout: 15000 });
    const links = await sp.locator('[data-report-link]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    check(JSON.stringify(links) === JSON.stringify([`report.html?result=${RESULT_ID}&view=student`, `report.html?result=${OTHER_RESULT_ID}&view=student`]), 'Student history: View report link on each result');
    const gap = await sp.locator('[data-report-link]').first().evaluate((a) => { const prev = a.previousElementSibling; return prev && prev.tagName === 'A' ? a.getBoundingClientRect().left - prev.getBoundingClientRect().right : null; });
    check(gap !== null && gap >= 12, `Student history: "View result" and "View report" are spaced apart (${gap}px)`);
    if (shots) await sp.screenshot({ path: path.join(shots, 'mock-student-history.png') });
    await sp.locator('[data-report-link]').first().click();
    await sp.waitForSelector('#report-questions article', { timeout: 15000 });
    check(sp.url().endsWith(`report.html?result=${RESULT_ID}&view=student`), 'Student history: View report opens the report');
    await ctx.close();
  }

  {
    // Phone width: the student header and the report fit without sideways scrolling.
    const { ctx, page: sp } = await studentContext({ width: 390 });
    await sp.goto(`${base}/report.html?result=${RESULT_ID}&view=student`);
    await sp.waitForSelector('#report-questions article', { timeout: 15000 });
    const wide = await sp.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
    check(wide <= 390 && await sp.locator('#student-logout-btn').isVisible(), `Phone 390: page is ${wide}px wide, Logout visible`);
    await ctx.close();
  }

  {
    const { ctx, page: sp } = await studentContext({ signedIn: false });
    await sp.goto(`${base}/report.html?result=${RESULT_ID}&view=student`);
    await sp.waitForURL(/login\.html/, { timeout: 15000 });
    const u = new URL(sp.url());
    check(u.searchParams.get('role') === 'student' && u.searchParams.get('redirect') === `report.html?result=${RESULT_ID}&view=student`, `Signed out: redirected to student sign-in with a way back (${u.pathname}${u.search})`);
    await ctx.close();
  }

  {
    const { ctx, page: sp } = await studentContext({ reportAction: 'old-server' });
    await sp.goto(`${base}/report.html?result=${RESULT_ID}&view=student`);
    await sp.waitForSelector('text=Reports for students are not available yet', { timeout: 15000 });
    check(true, 'SSO without migration 010: clear "not available yet" message');
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
