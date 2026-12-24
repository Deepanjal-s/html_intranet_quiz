// test-results/test_parent_share_page.js
// Browser check for parent share links with mocked Supabase and a mocked SSO (made-up people; no network).
// Teacher: "Share with parent" / "Stop sharing" on Reports rows and the report page.
// Parent: report.html?pin=..#share=.. shows one report read-only, with no Supabase call and no sign-in.
// Needs Playwright: NODE_PATH=<folder with node_modules/playwright> node test-results/test_parent_share_page.js
// Optional: SHOTS=<folder> saves screenshots; CHROME=<path> picks the browser binary.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MOCK = 'https://mockschool.supabase.co';
const SSO = 'http://localhost:3001';
const PIN = '4242'; // made-up PIN for the mock only
const TEACHER = { id: '11111111-1111-4111-8111-111111111111', email: 'teacher@example.test' };
const QUIZ_ID = '22222222-2222-4222-8222-222222222222';
const RESULT_A = '33333333-3333-4333-8333-333333333333';
const RESULT_B = '55555555-5555-4555-8555-555555555555';
const TOKEN_A = 'A'.repeat(20) + '_aaaaaaaaaaaaaaaaaaaaa-'; // 43 characters
const TOKEN_B = 'B'.repeat(20) + '_bbbbbbbbbbbbbbbbbbbbb-';
const NEW_TOKEN = 'N'.repeat(21) + '-nnnnnnnnnnnnnnnnnnnnn';
const EXPIRES = '2027-03-21T10:00:00Z';

const plan = [
  ['Class 8 Maths', 'What is 7 x 8?', ['54', '56', '58', '64'], ['B'], 'B', 'correct'],
  ['Class 8 Maths', 'Solve x + 5 = 12', ['5', '6', '7', '8'], ['C'], 'A', 'wrong'],
  ['Class 8 Physics', 'SI unit of force?', ['Newton', 'Joule', 'Watt', 'Pascal'], ['A'], 'A', 'correct'],
  ['Class 8 Physics', 'Friction always acts', ['Along motion', 'Against motion', 'Upwards', 'Sideways'], ['B'], '', 'skipped'],
  ['Class 8 Biology', 'Choose the correct options: microorganisms', ['Bacteria', 'Fungi', 'Protozoa', 'Earthworm'], ['A', 'B', 'C'], 'AB', 'wrong'],
  ['Class 8 Biology', 'Powerhouse of the cell', ['Nucleus', 'Ribosome', 'Mitochondria', 'Vacuole'], ['C'], 'C', 'correct'],
];
const MARK = { correct: 3, wrong: -1, skipped: 0 };
const bank = plan.map(([tag, text, opts], i) => ({
  id: `q${i + 1}`, type: 'MCQ', syllabus_tag: tag, question_text: text,
  option_a: opts[0], option_b: opts[1], option_c: opts[2], option_d: opts[3], correct_option: plan[i][3][0],
}));
const snapshotFor = (answers) => plan.map(([, text, , key], i) => {
  const [answer, outcome] = answers[i];
  return { question_bank_id: bank[i].id, question_text: text, student_answer: answer, question_type: 'MCQ',
    question_order: i + 1, marks_assigned: MARK[outcome], omr_outcome: outcome, omr_correct_options: key };
});
const snapA = snapshotFor(plan.map((p) => [p[4], p[5]]));
const snapB = snapshotFor(plan.map((p) => [p[3].join(''), 'correct']));
const sum = (s) => s.reduce((n, x) => n + x.marks_assigned, 0);
const quiz = { id: QUIZ_ID, title: 'Class 8 Practice Test (mock)', teacher_id: TEACHER.id, access_code: 'MOCK8', randomize_questions: false, is_random: false, question_count: 6 };
const rowA = { id: RESULT_A, quiz_id: QUIZ_ID, student_name: 'Asha Verma', admission_number: 'MOCK-801', score: sum(snapA), total_questions: 6, max_score: 18, source: 'omr', response_snapshot: snapA, completed_at: '2026-12-19T10:00:00Z', quizzes: quiz };
const rowB = { ...rowA, id: RESULT_B, student_name: 'Bilal Khan', admission_number: 'MOCK-802', score: sum(snapB), response_snapshot: snapB };
const shared = (row) => ({
  result: { source: 'omr', score: row.score, total_questions: 6, max_score: 18, completed_at: row.completed_at, student_name: row.student_name, response_snapshot: row.response_snapshot },
  title: quiz.title, responses: [], questions: bank, layout: { points_correct: 3, points_wrong: -1, points_skipped: 0 },
  sections: [{ academic_year: '2026-27', class: '8', section: 'A' }], expires_at: EXPIRES,
});

function respond(route, body, status = 200, headers = {}) {
  return route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(body) });
}

const rpcCalls = [];
async function mockSupabase(route) {
  const req = route.request();
  const url = new URL(req.url());
  if (req.method() === 'OPTIONS') {
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  }
  if (url.pathname.startsWith('/auth/v1/user')) return respond(route, TEACHER);
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const name = url.pathname.replace('/rest/v1/rpc/', '');
    const body = JSON.parse(req.postData() || '{}');
    rpcCalls.push({ name, body });
    if (name === 'create_report_share') return respond(route, { token: NEW_TOKEN, expires_at: EXPIRES });
    if (name === 'revoke_report_shares') return respond(route, { revoked: 2 });
    return respond(route, null);
  }
  const table = url.pathname.replace('/rest/v1/', '');
  const single = (req.headers().accept || '').includes('vnd.pgrst.object');
  const idFilter = url.searchParams.get('id');
  let rows = [];
  if (table === 'quizzes') rows = [quiz];
  else if (table === 'quiz_questions') rows = bank.map((b, i) => ({ id: i + 1, quiz_id: QUIZ_ID, question_bank: b }));
  else if (table === 'student_results') rows = [rowA, rowB].filter((r) => !idFilter || idFilter === `eq.${r.id}`);
  else if (table === 'quiz_omr_layouts') rows = [{ points_correct: 3, points_wrong: -1, points_skipped: 0 }];
  else if (table === 'quiz_section_assignments') rows = [{ academic_year: '2026-27', class: '8', section: 'A' }];
  return respond(route, single ? (rows[0] ?? null) : rows);
}

// The SSO: same answers as POST /api/shared/levelup/report.
const ssoCalls = [];
let ssoMode = 'normal';
async function mockSso(route) {
  const req = route.request();
  const url = new URL(req.url());
  const cors = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (url.pathname !== '/api/shared/levelup/report') return route.abort();
  const body = JSON.parse(req.postData() || '{}');
  ssoCalls.push({ url: req.url(), body, credentials: req.headers().cookie || '', referer: req.headers().referer || '' });
  if (ssoMode === 'limited') return respond(route, { error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts.' } }, 429, cors);
  const data = body.pin === PIN && body.token === TOKEN_A ? shared(rowA) : body.pin === PIN && body.token === TOKEN_B ? shared(rowB) : null;
  if (!data) return respond(route, { error: { code: 'LINK_NOT_VALID', message: 'Link not valid' } }, 404, cors);
  return respond(route, { data }, 200, cors);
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
  const shots = process.env.SHOTS;
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });

  // Every request that leaves localhost is recorded; only the mocks answer.
  const outside = [];
  // The PIN service: this school's record turns the shared sign-in on, unless a check below changes it.
  const pinCalls = [];
  let pinAnswer = { success: true, name: 'Mock School', config: { url: MOCK, anonKey: 'mock-anon-key', sso: true } };
  async function newContext(viewport, { teacher = false, savedPin = true } = {}) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 500 ? 2 : 1 });
    await context.route(`${MOCK}/**`, mockSupabase);
    await context.route(`${SSO}/**`, mockSso);
    await context.route(/^https?:\/\/(?!localhost)/, (route) => {
      if (route.request().url().endsWith('/api/config/get')) {
        if (route.request().method() !== 'OPTIONS') pinCalls.push(JSON.parse(route.request().postData()).pin);
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        return route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: cors }) : respond(route, pinAnswer, 200, cors);
      }
      outside.push(route.request().url());
      return route.request().url().startsWith(MOCK) ? route.fallback() : route.abort();
    });
    if (teacher) {
      const now = Math.floor(Date.now() / 1000);
      const session = {
        access_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJtb2NrIn0.mock', token_type: 'bearer', expires_in: 3600,
        expires_at: now + 3600, refresh_token: 'mock-refresh', user: { ...TEACHER, aud: 'authenticated', role: 'authenticated' },
      };
      await context.addInitScript(([url, s, pin]) => {
        localStorage.setItem('SUPABASE_URL', url);
        localStorage.setItem('SUPABASE_ANON_KEY', 'mock-anon-key');
        localStorage.setItem('sb-mockschool-auth-token', JSON.stringify(s));
        if (pin) localStorage.setItem('SUPABASE_CONFIG_PIN', pin); else localStorage.removeItem('SUPABASE_CONFIG_PIN');
      }, [MOCK, session, savedPin === true ? PIN : (savedPin || '')]);
    }
    return context;
  }
  const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  // ---------- Teacher: Reports rows ----------
  let context = await newContext({ width: 1280, height: 900 }, { teacher: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  let page = await context.newPage();
  page.on('pageerror', (e) => console.log('  pageerror:', e.message));
  await page.goto(`${base}/reports.html`);
  await page.waitForSelector('.btn-parent-share', { timeout: 15000 });
  const rowA$ = page.locator('tbody tr', { hasText: 'Asha Verma' }).first();
  check(await rowA$.locator('.btn-parent-share').count() === 1 && await rowA$.locator('.btn-parent-unshare').count() === 1, 'Reports row has "Share with parent" and "Stop sharing"');
  check(await rowA$.locator('.btn-parent-share').getAttribute('data-result-id') === RESULT_A, 'Share button carries the row\'s result id');
  if (shots) await page.screenshot({ path: path.join(shots, 'teacher-reports-share-buttons-1280.png'), fullPage: false });

  await rowA$.locator('.btn-parent-share').click();
  await page.waitForSelector('#parent-share-dialog #parent-share-link', { timeout: 10000 });
  const link = await page.locator('#parent-share-link').inputValue();
  const expected = `${base}/report.html?pin=${PIN}#share=${NEW_TOKEN}`;
  check(link === expected, `Link is report.html?pin=..#share=<token> on this host (${link.replace(PIN, '<pin>')})`);
  check(!new URL(link).search.includes(NEW_TOKEN) && !link.includes(RESULT_A), 'Token only after #, and the link has no result id');
  const call = rpcCalls.find((c) => c.name === 'create_report_share');
  check(call && call.body.p_result_id === RESULT_A, 'create_report_share was called for this row\'s result');
  const wa = await page.locator('#parent-share-whatsapp').getAttribute('href');
  const waText = decodeURIComponent(wa.replace('https://wa.me/?text=', ''));
  check(wa.startsWith('https://wa.me/?text='), 'WhatsApp button opens wa.me (teacher picks the contact)');
  check(waText === `Namaste. Asha's report for Class 8 Practice Test (mock): ${expected} (valid till 21 Mar 2027).`, `WhatsApp message (${waText.replace(PIN, '<pin>')})`);
  check(await page.evaluate(() => navigator.clipboard.readText()) === expected, 'Link copied to the clipboard');
  if (shots) await page.screenshot({ path: path.join(shots, 'teacher-share-dialog-1280.png'), fullPage: false });
  await page.locator('#parent-share-dialog [data-share-close]').first().click();

  // Stop sharing asks first, then revokes
  page.once('dialog', (d) => d.dismiss());
  await rowA$.locator('.btn-parent-unshare').click();
  await page.waitForTimeout(300);
  check(!rpcCalls.some((c) => c.name === 'revoke_report_shares'), 'Stop sharing does nothing when the teacher cancels');
  page.once('dialog', (d) => d.accept());
  await rowA$.locator('.btn-parent-unshare').click();
  await page.waitForSelector('text=Sharing stopped. 2 links no longer work.', { timeout: 10000 });
  const revoke = rpcCalls.find((c) => c.name === 'revoke_report_shares');
  check(revoke && revoke.body.p_result_id === RESULT_A, 'Stop sharing calls revoke_report_shares for this result and says how many stopped');

  // ---------- Teacher: report page ----------
  await page.goto(`${base}/report.html?result=${RESULT_A}`);
  await page.waitForSelector('#report-questions article', { timeout: 15000 });
  check(await page.locator('#report-container .btn-parent-share').count() === 1 && await page.locator('#report-container .btn-parent-unshare').count() === 1, 'Report page has "Share with parent" and "Stop sharing"');
  check(await page.locator('#btnDownloadCsv').count() === 1 && await page.locator('#report-back-link').count() === 1, 'Teacher still has CSV and the back link');
  if (shots) await page.screenshot({ path: path.join(shots, 'teacher-report-share-button-1280.png'), fullPage: false });
  const before = rpcCalls.length;
  await page.locator('#report-container .btn-parent-share').click();
  await page.waitForSelector('#parent-share-link', { timeout: 10000 });
  check(rpcCalls.length === before + 1 && rpcCalls[before].body.p_result_id === RESULT_A, 'Report page shares its own result');
  await context.close();

  // SSO off for LevelUp in the school's PIN record: no new parent links, but older ones can still be stopped
  context = await newContext({ width: 1280, height: 900 }, { teacher: true });
  await context.addInitScript(() => localStorage.setItem('SUPABASE_CONFIG_SSO', 'off'));
  page = await context.newPage();
  for (const [address, area] of [[`report.html?result=${RESULT_A}`, '#report-container'], ['reports.html', 'tbody']]) {
    await page.goto(`${base}/${address}`);
    await page.waitForSelector(`${area} .btn-parent-unshare`, { timeout: 15000 });
    check(await page.locator('.btn-parent-share').count() === 0, `SSO off: no "Share with parent" on ${address.split('?')[0]}, "Stop sharing" stays`);
  }
  await context.close();

  // A connection saved by an older version has no recorded setting: it is looked up once, before a link is made
  context = await newContext({ width: 1280, height: 900 }, { teacher: true });
  page = await context.newPage();
  await page.goto(`${base}/reports.html`);
  await page.waitForSelector('tbody .btn-parent-share', { timeout: 15000 });
  const tryShare = () => page.evaluate((id) => window.LevelUpShare.share({ resultId: id }).then((r) => (r ? 'made' : 'none'), (e) => e.message), RESULT_A);
  const links = () => rpcCalls.filter((c) => c.name === 'create_report_share').length;
  const answerOn = pinAnswer;
  const madeBefore = links();
  pinAnswer = { success: true, config: { url: MOCK, anonKey: 'mock-anon-key' } };
  check(/does not use the shared sign-in/.test(await tryShare()) && links() === madeBefore, 'Old saved connection, no setting in the record: no link is made, with a reason');
  await page.reload();
  await page.waitForSelector('tbody .btn-parent-unshare', { timeout: 15000 });
  check(await page.locator('.btn-parent-share').count() === 0, 'After that the button is hidden');
  await page.evaluate(() => localStorage.removeItem('SUPABASE_CONFIG_SSO'));
  pinAnswer = null;
  check(/not answering/.test(await tryShare()) && links() === madeBefore, 'PIN service gives no answer: no link is made, try again later');
  pinAnswer = { success: false };
  check(/did not work/.test(await tryShare()) && links() === madeBefore, 'Rejected PIN: no link is made');
  pinAnswer = answerOn;
  const lookups = pinCalls.length;
  check(await tryShare() === 'made' && await tryShare() === 'made' && pinCalls.length === lookups + 1, 'Record with the shared sign-in on: links are made, after one lookup');
  await context.close();

  // No saved PIN: the teacher is asked once, in a masked field
  context = await newContext({ width: 1280, height: 900 }, { teacher: true, savedPin: false });
  page = await context.newPage();
  await page.goto(`${base}/report.html?result=${RESULT_A}`);
  await page.waitForSelector('#report-container .btn-parent-share', { timeout: 15000 });
  await page.locator('#report-container .btn-parent-share').click();
  await page.waitForSelector('#parent-share-pin', { timeout: 10000 });
  check(await page.locator('#parent-share-pin').getAttribute('type') === 'password', 'Missing school PIN is asked for in a masked field');
  await page.locator('#parent-share-pin').fill('7777');
  await page.locator('#parent-share-pin-form button[type="submit"]').click();
  await page.waitForSelector('#parent-share-link', { timeout: 10000 });
  check((await page.locator('#parent-share-link').inputValue()).includes('report.html?pin=7777#share='), 'Link uses the PIN the teacher typed');
  await context.close();

  // DB Config skipped: 'default' is saved, which is not a school PIN, so the teacher is asked too.
  context = await newContext({ width: 1280, height: 900 }, { teacher: true, savedPin: 'default' });
  page = await context.newPage();
  await page.goto(`${base}/report.html?result=${RESULT_A}`);
  await page.waitForSelector('#report-container .btn-parent-share', { timeout: 15000 });
  await page.locator('#report-container .btn-parent-share').click();
  await page.waitForSelector('#parent-share-pin', { timeout: 10000 });
  check(await page.locator('#parent-share-link').count() === 0, 'Saved "default" (DB Config skipped) is not used as a PIN: the teacher is asked');
  await page.locator('[data-share-close]').first().click();
  check(await page.locator('#parent-share-dialog').count() === 0, 'Cancel closes the PIN box without making a link');
  await context.close();

  // ---------- Parent ----------
  const parentUrl = (token, extra = '') => `${base}/report.html?pin=${PIN}${extra}#share=${token}`;
  for (const [width, height, label] of [[1280, 900, '1280'], [390, 844, '390']]) {
    outside.length = 0;
    ssoCalls.length = 0;
    context = await newContext({ width, height });
    page = await context.newPage();
    page.on('pageerror', (e) => console.log('  pageerror:', e.message));
    // ?result= of another student is ignored: the token decides.
    await page.goto(parentUrl(TOKEN_A, `&result=${RESULT_B}`));
    await page.waitForSelector('#report-questions article', { timeout: 15000 });
    check(await page.locator('#report-student').innerText() === 'Asha Verma', `[${label}] Parent sees the shared student (A), not ?result= (B)`);
    check(!(await page.locator('#report-container').innerText()).includes('Bilal'), `[${label}] Nothing of student B on A's link`);
    const details = await page.locator('#report-details').innerText();
    check(details.includes('Class 8 - A (2026-27)') && details.includes('Class 8 Practice Test (mock)'), `[${label}] Header shows class and test (${details})`);
    check((await page.locator('#report-shared-note').innerText()) === 'Shared by the school, valid till 21 Mar 2027', `[${label}] "Shared by the school, valid till 21 Mar 2027"`);
    check((await page.locator('#report-headline').innerText()) === '3/6 correct, 50%', `[${label}] Headline 3/6 correct, 50%`);
    check(await page.locator('#btnDownloadCsv').count() === 0, `[${label}] No CSV button`);
    check(await page.locator('#report-back-link').count() === 0, `[${label}] No back link`);
    check(await page.locator('.btn-parent-share, .btn-parent-unshare').count() === 0, `[${label}] No share buttons`);
    const header = await page.locator('#header-container').innerText();
    check(!/Login|Logout|DB Config|Lobby|Submissions|Dashboard/i.test(header) && await page.locator('#db-config-header-btn').count() === 0, `[${label}] Header has no sign-in, navigation or DB Config (${header.trim()})`);
    check((await page.locator('#report-container').innerText()).includes("Student's answer") && !(await page.locator('#report-container').innerText()).includes('Your answer'), `[${label}] Answers are labelled "Student's answer"`);
    check(await page.locator('#btnPrintReport').count() === 1, `[${label}] Print is still there`);
    check(outside.length === 0, `[${label}] No request to Supabase or any other outside host (${outside.join(', ') || 'none'})`);
    check(ssoCalls.length === 1 && ssoCalls[0].body.pin === PIN && ssoCalls[0].body.token === TOKEN_A && Object.keys(ssoCalls[0].body).length === 2, `[${label}] One SSO call with only {pin, token}`);
    check(!ssoCalls[0].url.includes(TOKEN_A) && !ssoCalls[0].referer.includes(TOKEN_A) && !ssoCalls[0].referer.includes(PIN) && !ssoCalls[0].credentials, `[${label}] Token not in the request URL or Referer, no cookies sent`);
    check(await noSideScroll(page), `[${label}] No sideways scrolling`);
    if (shots) await page.screenshot({ path: path.join(shots, `parent-view-${label}.png`), fullPage: true });

    // Token for B shows B
    await page.goto(parentUrl(TOKEN_B));
    // B got all six right, so "only to revise" shows no question cards: wait for the headline instead.
    await page.waitForSelector('#report-headline', { timeout: 15000 });
    check(await page.locator('#report-student').innerText() === 'Bilal Khan' && (await page.locator('#report-headline').innerText()) === '6/6 correct, 100%', `[${label}] B's link shows B`);

    // A share link wins over the sample report (?demo=1): the shared result, not made-up data.
    await page.goto(parentUrl(TOKEN_B, '&demo=1'));
    await page.waitForSelector('#report-headline', { timeout: 15000 });
    check(await page.locator('#report-student').innerText() === 'Bilal Khan' && await page.locator('#report-demo-label').count() === 0
      && await page.locator('#btnDownloadCsv').count() === 0, `[${label}] ?demo=1 on a share link still shows the shared report, read-only`);

    // Wrong, malformed, empty or truncated tokens and a wrong PIN: one message
    const bad = [['wrong', parentUrl('Z'.repeat(43))], ['truncated', parentUrl(TOKEN_A.slice(0, 42))], ['malformed', parentUrl('not a token!')],
      ['empty', parentUrl('')], ['wrong PIN', `${base}/report.html?pin=0000#share=${TOKEN_A}`], ['no PIN', `${base}/report.html#share=${TOKEN_A}`]];
    for (const [name, url] of bad) {
      await page.goto(url);
      await page.waitForSelector('#report-container h2', { timeout: 15000 });
      const title = await page.locator('#report-container h2').innerText();
      check(title === 'Link not valid' && await page.locator('#report-student').count() === 0, `[${label}] ${name} token → "Link not valid"`);
      if (name === 'wrong' && shots) {
        check(await noSideScroll(page), `[${label}] "Link not valid" fits the screen`);
        await page.screenshot({ path: path.join(shots, `parent-link-not-valid-${label}.png`), fullPage: false });
      }
    }
    check(!ssoCalls.some((c) => c.body.token === 'not a token!' || c.body.token === ''), `[${label}] Malformed and empty tokens are not even sent`);
    ssoMode = 'limited';
    await page.goto(parentUrl(TOKEN_A));
    await page.waitForSelector('#report-container h2', { timeout: 15000 });
    check((await page.locator('#report-container h2').innerText()) === 'Please try again', `[${label}] 429 says "Please try again", not "Link not valid"`);
    ssoMode = 'normal';
    check(outside.length === 0, `[${label}] Still no outside request after all parent pages`);
    await context.close();
  }

  // A teacher's browser opening a parent link: still parent mode, still no Supabase call.
  outside.length = 0;
  context = await newContext({ width: 1280, height: 900 }, { teacher: true });
  page = await context.newPage();
  await page.goto(parentUrl(TOKEN_A));
  await page.waitForSelector('#report-questions article', { timeout: 15000 });
  check(await page.locator('#btnDownloadCsv').count() === 0 && outside.length === 0, 'Teacher\'s own browser: parent link stays read-only with no Supabase call');
  // And without #share the page is the teacher report again (parent mode does not leak into it).
  await page.goto(`${base}/report.html?pin=${PIN}&result=${RESULT_A}`);
  await page.waitForSelector('#btnDownloadCsv', { timeout: 15000 });
  check(await page.locator('#report-back-link').count() === 1, 'Same page without #share is the normal teacher report');
  await context.close();

  // Signed out, no #share: still sent to the teacher sign-in (parent mode does not open the page).
  context = await newContext({ width: 1280, height: 900 });
  page = await context.newPage();
  await page.goto(`${base}/report.html?pin=${PIN}&result=${RESULT_A}`);
  await page.waitForURL(/login\.html/, { timeout: 15000 });
  check(page.url().includes('login.html'), 'Signed out without #share: redirected to sign-in as before');
  await context.close();

  await browser.close();
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
