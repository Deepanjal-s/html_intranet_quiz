// test-results/test_sso_setting_page.js
// Browser check for the "sso" setting in a school's PIN record, on the real pages. The PIN service, the SSO and the
// school's Supabase are mocked (made-up people and PINs); no request leaves the browser.
// Needs Playwright: NODE_PATH=<folder with node_modules/playwright> node test-results/test_sso_setting_page.js
// Optional: CHROME=<path> picks the browser binary.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://levelup.dev.technikh.com';
const SCHOOL = 'https://mockschool.supabase.co';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const PROFILE = { name: 'Asha Example', admission_number: 'TEST-001', class: '8', section: 'A' };
const HOUR = 3600000;

let pass = 0;
let fail = 0;
function check(condition, message) {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${message}`);
  if (condition) pass++; else fail++;
}

// One school whose PIN record has this "sso" setting (undefined: the record has none).
// ssoHangs: the shared server accepts requests and never answers.
async function openSchool(browser, sso, { ssoHangs = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const calls = { pin: 0, sso: [], school: [] };
  let cookie = false;
  let live = null;
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-csrf-token,apikey', 'access-control-allow-methods': '*' };
    const reply = (status, json) => route.fulfill({ status, headers: cors, json });
    if (url.origin === SITE) {
      const file = path.join(ROOT, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const body = (() => { try { return req.postDataJSON() || {}; } catch (e) { return {}; } })();
    if (url.pathname === '/api/config/get') {
      calls.pin++;
      return reply(200, { success: true, name: 'Mock School', config: { url: SCHOOL, anonKey: 'sb_publishable_mock', ...(sso === undefined ? {} : { sso }) } });
    }
    if (url.hostname === 'sso.dev.technikh.com') {
      calls.sso.push({ path: url.pathname, body });
      if (ssoHangs) return undefined;
      const session = { student: { name: PROFILE.name }, accountKey: 'a', csrfToken: 'c', expiresAt: Date.now() + HOUR, passwords: true, mustSetPassword: false };
      if (url.pathname === '/api/auth/login') { cookie = true; return reply(200, session); }
      if (url.pathname === '/api/auth/logout') { cookie = false; return route.fulfill({ status: 204, headers: cors }); }
      if (!cookie) return reply(401, { error: { code: 'SIGN_IN_REQUIRED', message: 'Sign in.' } });
      return reply(200, url.pathname === '/api/auth/session' ? session : { data: body.action === 'profile' ? PROFILE : [] });
    }
    if (url.origin === SCHOOL && url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').pop();
      calls.school.push({ name, body });
      if (name === 'verify_student_class_pin') {
        if (body.class_pin !== '100001') return reply(200, { success: false });
        live = 'token-1';
        return reply(200, { success: true, token: live });
      }
      const ok = live && body.session_token === live;
      if (name === 'student_session') return reply(200, ok ? { name: PROFILE.name, student_id: 's', school_id: 'c', expires_at: new Date(Date.now() + HOUR).toISOString(), must_set_password: false } : null);
      if (name === 'student_sign_out') { live = null; return route.fulfill({ status: 204, headers: cors }); }
      if (name === 'student_app_action') return ok ? reply(200, body.action === 'profile' ? PROFILE : []) : reply(403, { code: '42501', message: 'x' });
      return reply(200, null);
    }
    return route.fulfill({ status: 200, body: '', contentType: 'text/javascript' });
  });
  return { context, calls, live: () => live };
}

async function signIn(page, classPin = '100001') {
  await page.goto(`${SITE}/login.html`);
  await page.evaluate(() => window.whenStudentReady());
  await page.locator('#school-pin').fill('111111');
  await page.locator('#student-login-form input[type="text"]').first().fill('TEST-001');
  await page.locator('#phone-number').fill('9000000001');
  await page.locator('#class-pin').fill(classPin);
  await page.locator('#student-submit-btn').click();
}
const student = (page) => page.evaluate(async () => (await window.whenStudentReady())?.name || null);

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
  for (const [label, sso, off] of [['true', true, false], ['{"levelup": true}', { levelup: true }, false], ['no setting', undefined, true], ['false', false, true], ['{"htmlstudio": true}', { htmlstudio: true }, true]]) {
    const { context, calls, live } = await openSchool(browser, sso);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await signIn(page);
    await page.waitForURL(`${SITE}/index.html`, { timeout: 15000 });
    check(await student(page) === PROFILE.name, `[${label}] Student signs in with the normal form and is still signed in on the lobby`);
    const logins = calls.sso.filter((c) => c.path === '/api/auth/login');
    if (off) {
      check(logins.length === 0 && calls.school.some((c) => c.name === 'verify_student_class_pin' && c.body.phone === '+919000000001'), `[${label}] Signed in directly to the school, not through the SSO`);
      const before = calls.sso.length;
      await page.evaluate(() => window.levelupAction('history'));
      check(calls.sso.length === before && calls.school.at(-1).body.action === 'history' && calls.school.at(-1).body.app === 'levelup', `[${label}] Student data comes from the school`);
      const tab = await context.newPage();
      await tab.goto(`${SITE}/index.html`);
      check(await student(tab) === null && calls.sso.length === before, `[${label}] Another tab needs its own sign-in and does not ask the SSO`);
      await tab.close();
    } else {
      check(logins.length === 1 && logins[0].body.school === SCHOOL && calls.school.length === 0, `[${label}] Signed in through the SSO, with the school address, and no direct call to the school`);
    }
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    check(!/9000000001|100001|TEST-001/.test(stored), `[${label}] No phone, class PIN or admission number in browser storage`);
    await page.evaluate(() => window.studentSignOut());
    await page.reload();
    check(await student(page) === null && live() === null, `[${label}] Sign out ends the session`);
    await signIn(page);
    await page.waitForURL(`${SITE}/index.html`, { timeout: 15000 });
    check(calls.pin === 1, `[${label}] The PIN service was asked once for two sign-ins (${calls.pin})`);

    // Teacher: the same PIN in DB Config decides whether parent links are offered.
    const shown = await page.evaluate(async () => {
      await window.fetchSupabaseConfig('111111');
      const script = document.createElement('script');
      script.src = 'js/report-share.js';
      await new Promise((resolve) => { script.onload = resolve; document.body.append(script); });
      const html = window.LevelUpShare.rowButtons({ id: 'r1', student_name: 'Asha' }, 'Test');
      window.supabaseClient = { rpc: async () => { throw new Error('a link was made'); } };
      const refused = await window.LevelUpShare.share({ resultId: 'r1' }).then(() => 'made', (e) => e.message);
      return { share: html.includes('btn-parent-share'), stop: html.includes('btn-parent-unshare'), refused, typed: await window.parentLinksOffForPin('111111') };
    });
    check(shown.share === !off && shown.stop, `[${label}] "Share with parent" is ${off ? 'hidden' : 'shown'}; "Stop sharing" stays`);
    check(shown.typed === off && /does not use/.test(shown.refused) === off, `[${label}] A parent link is ${off ? 'refused with a reason' : 'allowed'}`);
    await page.evaluate(() => window.resetSupabaseConfig());
    check(await page.evaluate(() => window.parentLinksOff()) === false, `[${label}] Resetting DB Config forgets the setting`);
    check(errors.length === 0, `[${label}] No page errors (${errors.join(' | ') || 'none'})`);
    await context.close();
  }

  // The shared server hangs on a new device: "Sign in" must work at once, not reload the page and empty the form.
  for (const [label, sso] of [['no setting', undefined], ['true', true]]) {
    const { context, calls } = await openSchool(browser, sso, { ssoHangs: true });
    const page = await context.newPage();
    let loads = 0;
    page.on('load', () => { loads++; });
    await page.goto(`${SITE}/login.html`);
    await page.locator('#school-pin').fill('111111');
    await page.locator('#admission-number').fill('TEST-001');
    await page.locator('#phone-number').fill('9000000001');
    await page.locator('#class-pin').fill('100001');
    await page.locator('#student-submit-btn').click();
    if (sso === undefined) {
      await page.waitForURL(`${SITE}/index.html`, { timeout: 15000 });
      check(await student(page) === PROFILE.name, `[${label}, SSO hangs] The student signs in directly`);
    } else {
      await page.waitForTimeout(1000);
      check(loads === 1 && await page.locator('#admission-number').inputValue() === 'TEST-001' && /Signing in/.test(await page.locator('#student-submit-btn').innerText()),
        `[${label}, SSO hangs] The form keeps its details and shows "Signing in..."`);
      check(calls.sso.some((c) => c.path === '/api/auth/login') && calls.school.length === 0, `[${label}, SSO hangs] No switch to direct sign-in`);
    }
    await context.close();
  }

  const { context, calls } = await openSchool(browser, undefined);
  const page = await context.newPage();
  await signIn(page, '000000');
  await page.waitForFunction(() => /didn't work/.test(document.body.innerText), null, { timeout: 15000 });
  check(calls.sso.every((c) => c.path !== '/api/auth/login') && await student(page) === null, 'A wrong class PIN shows the usual message and signs nobody in');
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
