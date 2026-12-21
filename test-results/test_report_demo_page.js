// test-results/test_report_demo_page.js
// Browser check for the sample report, report.html?demo=1: opens signed out, shows the sample, makes no request to any
// host but the local static server, and works from the site root and from a sub-path (like GitHub Pages).
// Needs Playwright: NODE_PATH=<folder with node_modules/playwright> node test-results/test_report_demo_page.js
// Optional: SHOTS=<folder> saves screenshots; CHROME=<path> picks the browser binary.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SUB = '/html_intranet_quiz';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

let passed = 0;
let failed = 0;
function check(ok, label) {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
}

// Static server. With a prefix, only paths under it are served (anything else is a 404), like a GitHub Pages project site.
function serve(prefix = '') {
  const server = http.createServer((req, res) => {
    let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (prefix) {
      if (!urlPath.startsWith(`${prefix}/`)) { res.writeHead(404); res.end('outside the sub-path'); return; }
      urlPath = urlPath.slice(prefix.length);
    }
    const file = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// A stored (expired) teacher session: if the page made a Supabase client it would try to refresh it over the network.
const STORED_SESSION = {
  key: 'sb-kvwjpzowmqhwlehrbxwx-auth-token',
  value: JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: 1, expires_in: 0, token_type: 'bearer', user: { id: 'u' } }),
};

async function openDemo(browser, url, { viewport, origin, storedSession = false }) {
  const context = await browser.newContext({ viewport });
  const requests = [];
  const failures = [];
  context.on('request', (req) => requests.push(req.url()));
  context.on('response', (res) => { if (res.status() >= 400) failures.push(`${res.status()} ${res.url()}`); });
  // Anything not on the local server is recorded above and then stopped, so a slip cannot reach a real service.
  await context.route((u) => u.origin !== origin, (route) => route.abort());
  if (storedSession) {
    await context.addInitScript(({ key, value }) => { try { localStorage.setItem(key, value); } catch (e) {} }, STORED_SESSION);
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(url);
  await page.waitForSelector('#report-demo-label', { timeout: 15000 });
  await page.waitForTimeout(800); // let any late request (focus, timers) show up
  return { context, page, requests, failures, errors };
}

function offHost(requests, origin) {
  return requests.filter((u) => !u.startsWith(`${origin}/`) && !u.startsWith('data:') && !u.startsWith('blob:'));
}

(async () => {
  const rootServer = await serve();
  const subServer = await serve(SUB);
  const rootOrigin = `http://localhost:${rootServer.address().port}`;
  const subOrigin = `http://localhost:${subServer.address().port}`;
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
  const shots = process.env.SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });

  // 1. Desktop, from the site root, with a stored teacher session in the browser.
  {
    const { context, page, requests, failures, errors } = await openDemo(browser, `${rootOrigin}/report.html?demo=1`, { viewport: { width: 1280, height: 900 }, origin: rootOrigin, storedSession: true });
    check(new URL(page.url()).pathname === '/report.html', `No sign-in redirect (${page.url()})`);
    check(await page.locator('#report-demo-label').isVisible(), 'Sample data label is shown');
    check((await page.locator('#report-demo-label').innerText()).includes('Sample data'), 'Label says "Sample data"');
    check(await page.locator('#report-student').innerText() === 'Demo Student (sample)', 'Clearly made-up student name');
    check((await page.locator('#report-details').innerText()).startsWith('Class 8 - A'), 'Class 8 - A in the header');
    const tile = async (name) => page.locator(`[data-tile="${name}"] [data-tile-value]`).innerText();
    check(await tile('correct') === '15' && await tile('wrong') === '5' && await tile('skipped') === '4', 'Tiles: 15 correct, 5 wrong, 4 skipped');
    check(await page.locator('#report-headline').innerText() === '15/24 correct, 63%', 'Headline 15/24 correct, 63%');
    check((await page.locator('#report-marks').innerText()).includes('40 / 72'), 'Marks 40 / 72 (+3/−1/0)');
    check((await page.locator('#report-rule').innerText()) === '+3 correct, −1 wrong, 0 skipped', 'Marking rule +3/−1/0');
    const subjects = await page.locator('#report-subjects tbody tr td:first-child').allInnerTexts();
    check(subjects.length === 4 && subjects[0] === 'Mathematics', `Subject table: 4 subjects, Mathematics lowest (${subjects.join(', ')})`);
    // Chapter Priority: one row per chapter (lowest first); the second line names the subject and the chapter's topics.
    check(await page.locator('#report-topics').count() === 0, 'No per-topic table any more');
    const chapterNames = await page.locator('#report-chapters tbody tr td:first-child span:first-child').allInnerTexts();
    check(chapterNames.length === 9 && chapterNames[0] === 'Linear Equations in One Variable', `Chapter table: 9 chapters, Linear Equations lowest (${chapterNames.length}: ${chapterNames[0]})`);
    const chapterLines = await page.locator('#report-chapters [data-chapter-topics]').allInnerTexts();
    check(chapterLines.every((t) => /^(Mathematics|Physics|Chemistry|Biology) · ./.test(t)), 'Each chapter row names its subject and topics');
    check(chapterLines.includes('Biology · Friendly microorganisms, Harmful microorganisms'), 'A chapter with two topics lists both');
    // Revise First: the weakest topics, each with its subject and chapter.
    const revise = page.locator('#report-revise-first li');
    check(await revise.count() === 3, 'Revise First lists 3 entries');
    check(JSON.stringify(await revise.evaluateAll((els) => els.map((e) => e.dataset.revise))) === '["topic","topic","topic"]', 'Revise First entries are topics');
    const firstRevise = await revise.first().innerText();
    check(firstRevise.includes('Harmful microorganisms') && firstRevise.includes('Biology · Microorganisms: Friend and Foe'), `Revise First starts with the weakest topic (${firstRevise.replace(/\s+/g, ' ')})`);
    check(await page.locator('#db-config-header-btn').count() === 0, 'No DB Config button');
    check(await page.locator('#supabase-config-modal:visible').count() === 0, 'No DB Config dialog');
    check(await page.locator('a[href="reports.html"]').first().isHidden(), 'Back to Reports link hidden');

    // Every question, with its chips.
    await page.locator('label:has(#toggleOnlyRevise)').click();
    const cards = page.locator('#report-questions article');
    check(await cards.count() === 24, 'Toggle off shows all 24 questions');
    const tagCounts = await cards.evaluateAll((els) => els.map((el) => el.querySelectorAll('[data-tags] [data-tag]').length));
    check(tagCounts.every((n) => n === 4), 'Every question has 4 tag chips');
    const q1 = page.locator('#report-questions article[data-question-no="1"]');
    const q1Tags = await q1.locator('[data-tag]').allInnerTexts();
    check(JSON.stringify(q1Tags) === JSON.stringify(['Mathematics', 'Rational Numbers', 'Inequalities', 'Solving a simple inequality']), `Q1 chips: ${q1Tags.join(' / ')}`);
    check(JSON.stringify(await q1.locator('[data-tag]').evaluateAll((els) => els.map((e) => e.dataset.tag))) === '["subject","chapter","topic","subtopic"]', 'Chips in order Subject / Chapter / Topic / Subtopic');
    const chipsAbove = await q1.evaluate((el) => {
      const tags = el.querySelector('[data-tags]').getBoundingClientRect();
      const text = el.querySelector('[data-tags]').nextElementSibling.getBoundingClientRect();
      return tags.bottom <= text.top;
    });
    check(chipsAbove, 'Chips sit above the question text');
    const multi = page.locator('#report-questions article[data-question-no="16"]');
    check((await multi.innerText()).includes('CORRECT ANSWERS') || (await multi.innerText()).includes('Correct answers'), 'Multi-answer question says "Correct answers"');
    check((await multi.locator('[data-correct-answer]').innerText()).startsWith('A. Coal; B. Petroleum; C. Natural gas'), 'Multi-answer key lists A, B and C');
    const statuses = await cards.evaluateAll((els) => [...new Set(els.map((e) => e.dataset.status))].sort());
    check(JSON.stringify(statuses) === '["correct","skipped","wrong"]', 'Mix of correct, wrong and skipped');

    // CSV acts on the sample data only (made in the browser).
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btnDownloadCsv')]);
    const csv = fs.readFileSync(await download.path(), 'utf8');
    check(csv.includes('Demo Student (sample)') && csv.split('\r\n').length === 25, 'CSV download has the 24 sample rows');
    check(csv.includes('"Subject","Chapter","Topic","Subtopic"') && csv.includes('"Mathematics","Rational Numbers","Inequalities","Solving a simple inequality"'), 'CSV has Chapter, Topic and Subtopic columns');

    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(300);
    check(errors.length === 0, `No page errors ${errors.join(' | ')}`);
    check(failures.length === 0, `No failed local requests ${failures.join(' | ')}`);
    const outside = offHost(requests, rootOrigin);
    check(outside.length === 0, `Zero requests to other hosts (${requests.length} local) ${outside.join(' | ')}`);

    if (shots) {
      await page.locator('label:has(#toggleOnlyRevise)').click(); // back to the default view
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(shots, 'report-demo-desktop-top.png') });
      await page.screenshot({ path: path.join(shots, 'report-demo-desktop-full.png'), fullPage: true });
    }
    await context.close();
  }

  // 2. Mobile, served from a sub-path like GitHub Pages: relative paths only.
  {
    const url = `${subOrigin}${SUB}/report.html?demo=1`;
    const { context, page, requests, failures, errors } = await openDemo(browser, url, { viewport: { width: 390, height: 844 }, origin: subOrigin });
    check(page.url() === url, 'Sub-path: no redirect');
    check(failures.length === 0, `Sub-path: every file found under ${SUB}/ ${failures.join(' | ')}`);
    check(requests.filter((u) => u.startsWith(subOrigin)).every((u) => new URL(u).pathname.startsWith(`${SUB}/`)), 'Sub-path: every request stays under the sub-path');
    check(offHost(requests, subOrigin).length === 0, 'Sub-path: zero requests to other hosts');
    check(await page.locator('#report-chapters').count() === 1 && await page.locator('[data-tags]').count() > 0, 'Sub-path: tables and chips render');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 0, `Mobile: no sideways scrolling (overflow ${overflow}px)`);
    const chipOverflow = await page.locator('[data-tag]').evaluateAll((els) => els.filter((el) => {
      const box = el.getBoundingClientRect();
      const card = el.closest('article').getBoundingClientRect();
      return box.right > card.right || box.left < card.left;
    }).length);
    check(chipOverflow === 0, 'Mobile: chips wrap inside the question card');
    check(errors.length === 0, `Sub-path: no page errors ${errors.join(' | ')}`);
    if (shots) {
      await page.screenshot({ path: path.join(shots, 'report-demo-mobile-top.png') });
      await page.screenshot({ path: path.join(shots, 'report-demo-mobile-full.png'), fullPage: true });
    }
    await context.close();
  }

  // 3. Normal behaviour is unchanged: without demo=1 (or on another page) a signed-out visitor goes to sign-in.
  for (const target of ['report.html?result=abc', 'report.html?demo=0', 'report.html', 'reports.html?demo=1']) {
    const context = await browser.newContext();
    await context.route((u) => u.origin !== rootOrigin, (route) => route.abort());
    const page = await context.newPage();
    await page.goto(`${rootOrigin}/${target}`);
    let redirected = false;
    try { await page.waitForURL(/login\.html/, { timeout: 15000 }); redirected = true; } catch (e) {}
    check(redirected, `Signed out ${target} still goes to sign-in`);
    check(await page.locator('#report-demo-label').count() === 0, `${target} shows no sample`);
    await context.close();
  }

  await browser.close();
  rootServer.close();
  subServer.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
