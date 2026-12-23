// js/report-share.js
// Parent share links for one quiz report: report.html?pin=<school PIN>#share=<token>.
// Teacher side (Reports rows and the report page): "Share with parent" makes a link through the teacher's own
// Supabase sign-in (public.create_report_share, owner of the quiz only), copies it and offers WhatsApp.
// "Stop sharing" ends every link for that result (public.revoke_report_shares).
// Parent side (report.js): the token stays in the #fragment, so it is never sent in a request line or Referer;
// the page posts it to the SSO, which answers with that one report or "Link not valid".
(function () {
  const TOKEN = /^[A-Za-z0-9_-]{43}$/;
  const NOT_VALID = 'Link not valid';

  function escapeHtml(str) {
    return window.escapeHtml ? window.escapeHtml(str == null ? '' : String(str)) : String(str ?? '');
  }

  function formatDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // {pin, token} when this page was opened from a parent link, else null. A broken link still counts as a
  // parent link (token ''), so the page shows "Link not valid" instead of a sign-in screen.
  function fromLocation(loc = window.location) {
    const hash = new URLSearchParams(String(loc.hash || '').replace(/^#/, ''));
    if (!hash.has('share')) return null;
    return { pin: new URLSearchParams(loc.search).get('pin') || '', token: hash.get('share') || '' };
  }

  // Relative to this page, so the link works on any host the app is served from.
  function buildLink(pin, token, base = window.location.href) {
    const url = new URL('report.html', base);
    url.search = new URLSearchParams({ pin }).toString();
    url.hash = new URLSearchParams({ share: token }).toString();
    return url.href;
  }

  function message({ studentName, quizTitle, link, expiresAt }) {
    const first = String(studentName || 'Your child').trim().split(/\s+/)[0] || 'Your child';
    return `Namaste. ${first}'s report for ${quizTitle || 'the test'}: ${link} (valid till ${formatDate(expiresAt)}).`;
  }

  // Parent read. Every failure is the same "Link not valid", except "too many tries".
  async function readShared({ pin, token }) {
    // Like Slide Studio links, the PIN is sent only when the link has one (single-school servers ignore it).
    if (!TOKEN.test(token || '')) throw Object.assign(new Error(NOT_VALID), { code: 'LINK_NOT_VALID' });
    const base = window.LEVELUP_SSO_URL || 'https://sso.technikh.com';
    let response;
    try {
      response = await fetch(new URL('/api/shared/levelup/report', base), {
        method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pin ? { pin, token } : { token }),
      });
    } catch (e) {
      throw Object.assign(new Error('The report could not be loaded. Check the internet connection and try again.'), { code: 'OFFLINE' });
    }
    if (response.status === 429) throw Object.assign(new Error('Too many tries. Please wait 10 minutes and open the link again.'), { code: 'TOO_MANY' });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || !body.data || typeof body.data !== 'object') throw Object.assign(new Error(NOT_VALID), { code: 'LINK_NOT_VALID' });
    return body.data;
  }

  // ----- Teacher side -----

  function schoolPin() {
    // 'default' is saved when DB Config is skipped; it is not a school PIN.
    try {
      const pin = (localStorage.getItem('SUPABASE_CONFIG_PIN') || '').trim();
      return pin.toLowerCase() === 'default' ? '' : pin;
    } catch (e) { return ''; }
  }

  function closeDialog() {
    const old = document.getElementById('parent-share-dialog');
    if (old) old.remove();
  }

  function dialog(inner) {
    closeDialog();
    const wrap = document.createElement('div');
    wrap.id = 'parent-share-dialog';
    wrap.className = 'fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `<div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">${inner}</div>`;
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-share-close]')) closeDialog(); });
    document.body.appendChild(wrap);
    if (window.lucide) window.lucide.createIcons();
    return wrap;
  }

  // The link needs the school PIN (it chooses the school). Teachers who picked their school with DB Config have it;
  // others are asked once. The field is masked, like the DB Config PIN.
  function askPin() {
    return new Promise((resolve) => {
      const box = dialog(`
        <h2 class="text-base font-bold text-slate-900">School PIN for the link</h2>
        <p class="text-sm text-slate-600 mt-1">Parents' links include your school PIN so the report opens from your school.</p>
        <form id="parent-share-pin-form" class="mt-4 space-y-3">
          <input id="parent-share-pin" type="password" autocomplete="off" required aria-label="School PIN"
            class="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm" placeholder="School PIN">
          <div class="flex justify-end gap-2">
            <button type="button" data-share-close class="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" class="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white cursor-pointer">Continue</button>
          </div>
        </form>`);
      const observer = new MutationObserver(() => { if (!document.body.contains(box)) { observer.disconnect(); resolve(''); } });
      observer.observe(document.body, { childList: true });
      box.querySelector('#parent-share-pin').focus();
      box.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const pin = box.querySelector('#parent-share-pin').value.trim();
        observer.disconnect();
        closeDialog();
        resolve(pin);
      });
    });
  }

  // A school with SSO off for LevelUp has no parent links: the shared sign-in server is what opens them.
  const linksOff = () => Boolean(window.parentLinksOff && window.parentLinksOff());
  const LINKS_OFF = 'Parent links are not available: your school has turned off the shared sign-in for LevelUp.';

  async function share({ resultId, studentName, quizTitle }) {
    const db = window.supabaseClient;
    if (!db) throw new Error('Sign in as a teacher first.');
    if (linksOff()) throw new Error(LINKS_OFF);
    const saved = schoolPin();
    const pin = saved || await askPin();
    if (!pin) return null;
    if (!saved && window.parentLinksOffForPin && await window.parentLinksOffForPin(pin)) throw new Error(LINKS_OFF);
    const { data, error } = await db.rpc('create_report_share', { p_result_id: resultId });
    if (error) throw new Error(error.message || 'Could not make a parent link.');
    const link = buildLink(pin, data.token);
    const text = message({ studentName, quizTitle, link, expiresAt: data.expires_at });
    let copied = false;
    try {
      if (navigator.clipboard) { await navigator.clipboard.writeText(link); copied = true; }
    } catch (e) { copied = false; }
    // Browsers block pop-ups opened after a network wait, so WhatsApp opens from this button (teacher picks the contact).
    const box = dialog(`
      <h2 class="text-base font-bold text-slate-900">Parent link ready</h2>
      <p class="text-sm text-slate-600 mt-1">${copied ? 'Copied. ' : ''}Anyone with this link can see ${escapeHtml(String(studentName || 'the student'))}'s report until ${escapeHtml(formatDate(data.expires_at))}. Use "Stop sharing" to end it sooner.</p>
      <input id="parent-share-link" readonly aria-label="Parent link" class="mt-3 w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono text-slate-700 bg-slate-50">
      <div class="flex flex-wrap justify-end gap-2 mt-4">
        <button type="button" data-share-close class="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer">Close</button>
        <button type="button" id="parent-share-copy" class="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer">Copy link</button>
        <a id="parent-share-whatsapp" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white">
          <i data-lucide="message-circle" class="w-4 h-4"></i> Send on WhatsApp
        </a>
      </div>`);
    box.querySelector('#parent-share-link').value = link;
    box.querySelector('#parent-share-whatsapp').href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    box.querySelector('#parent-share-copy').addEventListener('click', async () => {
      const ok = window.copyToClipboard ? await window.copyToClipboard(link) : false;
      if (ok) window.showToast('Link copied.', 'success');
      else box.querySelector('#parent-share-link').select();
    });
    return { link, text, expiresAt: data.expires_at };
  }

  async function stop({ resultId, studentName }) {
    if (!window.confirm(`Stop sharing ${studentName ? `${studentName}'s` : 'this'} report? Every parent link for it stops working now.`)) return null;
    const { data, error } = await window.supabaseClient.rpc('revoke_report_shares', { p_result_id: resultId });
    if (error) throw new Error(error.message || 'Could not stop sharing.');
    const n = Number(data && data.revoked) || 0;
    window.showToast(n ? `Sharing stopped. ${n} link${n === 1 ? '' : 's'} no longer work${n === 1 ? 's' : ''}.` : 'No parent link was active for this report.', 'success');
    return n;
  }

  // Buttons anywhere on a teacher page: <button class="btn-parent-share|btn-parent-unshare" data-result-id data-student data-quiz>
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-parent-share, .btn-parent-unshare');
    if (!btn || btn.disabled) return;
    e.preventDefault();
    const args = { resultId: btn.dataset.resultId, studentName: btn.dataset.student || '', quizTitle: btn.dataset.quiz || '' };
    btn.disabled = true;
    try {
      if (btn.classList.contains('btn-parent-share')) await share(args);
      else await stop(args);
    } catch (err) {
      window.showToast(err.message || 'Something went wrong.', 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // The two small buttons on a Reports row, next to "Report".
  function rowButtons(result, quizTitle) {
    const data = `data-result-id="${escapeHtml(result.id)}" data-student="${escapeHtml(result.student_name || '')}"`;
    // "Stop sharing" stays, for links made before the school turned the shared sign-in off.
    return `${linksOff() ? '' : `
            <button type="button" class="btn-parent-share inline-flex items-center justify-center px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold rounded transition cursor-pointer" ${data} data-quiz="${escapeHtml(quizTitle || '')}" title="Make a read-only link for this student's parent">
              Share with parent
            </button>`}
            <button type="button" class="btn-parent-unshare inline-flex items-center justify-center px-2 py-1 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold rounded transition cursor-pointer" ${data} title="Stop every parent link for this report">
              Stop sharing
            </button>`;
  }

  window.LevelUpShare = { fromLocation, buildLink, message, readShared, share, stop, linksOff, rowButtons, formatDate, NOT_VALID };
})();
