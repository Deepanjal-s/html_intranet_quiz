// js/report.js
// Single-student report: report.html?result=<student_results id>.
// Teacher mode: the teacher who owns the quiz (Supabase session), read from the tables as before.
// Student mode (?view=student, or no teacher session): the signed-in student's own result only, through the
// SSO action 'result_report'. The server checks school and student; this page never uses window.supabaseClient then.
// report.html?demo=1 shows a sample report from js/report-demo-data.js: nobody signed in, no network calls.
// Parent mode: report.html?pin=<school PIN>#share=<token> (js/report-share.js). Read-only, no sign-in, no Supabase:
// the SSO returns the one shared result. ?result= and ?view= are ignored then. A share link wins over ?demo=1.
document.addEventListener('DOMContentLoaded', async () => {
  const R = window.QuizReport;
  const container = document.getElementById('report-container');
  const params = new URLSearchParams(location.search);
  const shared = window.LevelUpShare ? window.LevelUpShare.fromLocation() : null;
  const isParent = Boolean(shared);
  const resultId = isParent ? null : params.get('result');
  const wantsStudent = !isParent && params.get('view') === 'student';
  const answerWord = isParent ? "Student's answer" : 'Your answer';
  // Opening another parent link in the same tab changes only the #fragment, which does not reload the page.
  // Reload so the new token is read (auth.js decides parent mode once, at load).
  window.addEventListener('hashchange', (e) => {
    if (/[#&]share=/.test(e.newURL) || /[#&]share=/.test(e.oldURL)) window.location.reload();
  });
  let report = null;
  let onlyToRevise = true;
  let mode = null;
  let user = null;
  const demo = !isParent && window.LEVELUP_REPORT_DEMO === true;

  function studentLoginUrl() {
    const back = `report.html?${new URLSearchParams({ ...(resultId ? { result: resultId } : {}), view: 'student' })}`;
    return `login.html?role=student&redirect=${encodeURIComponent(back)}`;
  }

  if (isParent) mode = 'parent';
  if (!demo && !mode && !wantsStudent) {
    user = await window.checkAuth();
    if (user) {
      try {
        await window.ensureTeacherProfile(user);
      } catch (err) {
        console.error('Failed to ensure teacher profile:', err);
        window.showToast('Could not prepare your teacher account. Please sign in again.', 'error');
        return;
      }
      mode = 'teacher';
    }
  }
  if (!demo && !mode) {
    const student = await window.whenStudentReady();
    if (student) {
      mode = 'student';
    } else {
      // Signed out. A student link goes to the student sign-in; an old teacher link to the teacher sign-in.
      window.location.replace(wantsStudent ? studentLoginUrl() : 'login.html');
      return;
    }
  }
  const isStudent = mode === 'student';
  const isTeacher = mode === 'teacher';
  if (isParent) renderParentHeader();
  else window.renderHeader(isStudent ? null : user);
  if (isStudent) {
    const back = document.getElementById('report-back-link');
    if (back) {
      back.href = 'student-history.html';
      back.lastElementChild.textContent = 'Back to my submissions';
    }
    window.addEventListener('levelup-student-change', () => {
      if (!window.getStudentSession()) window.location.replace(studentLoginUrl());
    });
  }

  // Parent mode: no back link, sign-in, navigation or DB Config; just the app name.
  function renderParentHeader() {
    const back = document.getElementById('report-back-link');
    if (back && back.parentElement) back.parentElement.remove();
    const header = document.getElementById('header-container');
    if (header) {
      header.innerHTML = `
        <header class="bg-white border-b border-slate-200">
          <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-2">
            <span class="p-1.5 bg-blue-50 rounded-xl text-blue-600"><i data-lucide="book-open" class="w-5 h-5"></i></span>
            <span class="text-lg font-bold text-blue-600 tracking-tight">Quiz Platform</span>
          </div>
        </header>`;
    }
  }

  function escapeHtml(str) {
    return window.escapeHtml(str == null ? '' : String(str));
  }

  function formatText(str) {
    return window.formatQuestionText(String(str ?? ''));
  }

  function formatDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatPercent(value) {
    return `${Math.round(value * 10) / 10}%`;
  }

  function signed(n) {
    return n > 0 ? `+${n}` : String(n).replace('-', '−');
  }

  function showMessage(title, text) {
    container.innerHTML = `
      <div class="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm max-w-lg mx-auto animate-slide-up">
        <i data-lucide="file-question" class="w-10 h-10 text-slate-300 mx-auto mb-3"></i>
        <h2 class="text-base font-bold text-slate-800">${escapeHtml(title)}</h2>
        <p class="text-slate-500 text-sm mt-2">${escapeHtml(text)}</p>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
  }

  // Same input for report-core.js in both modes, so the page looks the same.
  function buildReport({ result, quizTitle, questions, responses, layout, sections, expiresAt }) {
    const bankById = new Map();
    (questions || []).forEach((q) => { if (q && q.id != null) bankById.set(String(q.id), q); });
    const classSection = (sections || [])
      .map((s) => `Class ${s.class} - ${s.section} (${s.academic_year})`)
      .join(' / ');
    const points = R.pointsFor(result, layout);
    const items = R.buildItems(result, bankById, responses || []);
    const counts = R.countStatuses(items);
    const subjects = R.subjectRows(items, points);
    return {
      result,
      points,
      items,
      counts,
      subjects,
      chapters: R.chapterRows(items, points),
      reviseTopics: R.reviseFirstTopics(items, points),
      summary: R.overall(result, counts),
      meta: {
        studentName: result.student_name || 'Student',
        admissionNumber: result.admission_number || '',
        classSection,
        quizTitle: quizTitle || 'Quiz',
        date: formatDate(result.completed_at),
        expiresAt: expiresAt || null,
      },
    };
  }

  async function loadTeacherReport() {
    const db = window.supabaseClient;
    const { data: result, error } = await db
      .from('student_results')
      .select('*, quizzes(id, title, teacher_id)')
      .eq('id', resultId)
      .maybeSingle();
    if (error) throw error;
    if (!result || !result.quizzes) return null;
    if (result.quizzes.teacher_id !== user.id) return { forbidden: true };

    const quizId = result.quiz_id;
    const [linksRes, layoutRes, sectionsRes] = await Promise.all([
      db.from('quiz_questions').select('id, question_bank(*)').eq('quiz_id', quizId).order('id'),
      result.source === 'omr'
        ? db.from('quiz_omr_layouts').select('points_correct, points_wrong, points_skipped').eq('quiz_id', quizId).maybeSingle()
        : Promise.resolve({ data: null }),
      result.source === 'omr'
        ? db.from('quiz_section_assignments').select('academic_year, class, section').eq('quiz_id', quizId)
        : Promise.resolve({ data: [] }),
    ]);
    if (linksRes.error) throw linksRes.error;
    if (layoutRes.error) console.warn('[Report] Could not read the paper marking scheme:', layoutRes.error);
    if (sectionsRes.error) console.warn('[Report] Could not read the class section:', sectionsRes.error);

    let responses = [];
    if (!Array.isArray(result.response_snapshot) || result.response_snapshot.length === 0) {
      const { data, error: respError } = await db
        .from('student_responses')
        .select('*')
        .eq('student_result_id', result.id);
      if (respError) console.warn('[Report] Could not read saved answers:', respError);
      responses = data || [];
    }

    return buildReport({
      result,
      quizTitle: result.quizzes.title,
      questions: (linksRes.data || []).map((link) => link.question_bank).filter(Boolean),
      responses,
      layout: layoutRes.data,
      sections: sectionsRes.data || [],
    });
  }

  // The server returns only this student's own result; anything else is the error "Result not found.".
  async function loadStudentReport() {
    let data;
    try {
      data = await window.levelupAction('result_report', { result_id: resultId });
    } catch (err) {
      if (err.status === 401) {
        window.location.replace(studentLoginUrl());
        return { redirected: true };
      }
      // An SSO server without migration 010 does not know the action yet.
      if (err.code === 'INVALID_ACTION' || /Unknown quiz action/i.test(err.message || '')) return { unavailable: true };
      if (/Result not found/i.test(err.message || '')) return null;
      throw err;
    }
    if (!data || !data.result) return null;
    return buildReport({
      result: data.result,
      quizTitle: data.title,
      questions: data.questions,
      responses: data.responses,
      layout: data.layout,
      sections: data.sections,
    });
  }

  function loadDemoReport() {
    const sample = window.QuizReportDemo;
    const built = buildReport({
      result: sample.result,
      quizTitle: sample.result.quizzes && sample.result.quizzes.title,
      questions: sample.bank,
      responses: [],
      layout: sample.layout,
      sections: [],
    });
    built.meta.classSection = sample.classSection;
    return { ...built, demo: true };
  }

  // Parent mode: the SSO returns one shared result (no admission number) or "Link not valid".
  async function loadSharedReport() {
    const data = await window.LevelUpShare.readShared(shared);
    return buildReport({
      result: data.result || {},
      quizTitle: data.title,
      questions: data.questions,
      responses: data.responses,
      layout: data.layout,
      sections: data.sections,
      expiresAt: data.expires_at,
    });
  }

  function renderTile(label, value, colors, icon) {
    return `
      <div class="report-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-center gap-4" data-tile="${label.toLowerCase()}">
        <span class="p-3 ${colors} rounded-xl shrink-0">
          <i data-lucide="${icon}" class="w-5 h-5"></i>
        </span>
        <div>
          <p class="text-3xl font-black text-slate-900" data-tile-value>${value}</p>
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wide">${label}</p>
        </div>
      </div>
    `;
  }

  function markingRule() {
    const { points, result } = report;
    return result.source === 'omr'
      ? `${signed(points.correct)} correct, ${signed(points.wrong)} wrong, ${signed(points.skipped)} skipped`
      : '1 mark per correct answer';
  }

  function renderHeaderCard() {
    const { meta, summary } = report;
    const details = [meta.classSection, meta.quizTitle, meta.date].filter(Boolean);
    const rule = markingRule();
    return `
      <div class="report-card bg-white border border-slate-200 rounded-2xl p-6 shadow-sm mb-5">
        <div class="flex flex-wrap items-start justify-between gap-6">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <p class="text-xs font-bold text-blue-600 uppercase tracking-wider">Student Test Report</p>
              ${report.demo ? '<span id="report-demo-label" class="text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-200 rounded-lg px-2 py-0.5">Sample data: made-up student and answers</span>' : ''}
            </div>
            <h1 class="text-2xl font-extrabold text-slate-900 tracking-tight mt-1" id="report-student">${escapeHtml(meta.studentName)}</h1>
            ${meta.admissionNumber ? `<p class="text-xs font-mono text-slate-500 mt-0.5">Admission No: ${escapeHtml(meta.admissionNumber)}</p>` : ''}
            <p class="text-sm text-slate-600 mt-2" id="report-details">${details.map(escapeHtml).join(' · ')}</p>
            ${isParent ? `<p class="text-xs font-semibold text-emerald-700 mt-2" id="report-shared-note">Shared by the school, valid till ${escapeHtml(formatDate(meta.expiresAt))}</p>` : ''}
          </div>
          <div class="report-num">
            <p class="text-xs font-bold text-slate-500 uppercase tracking-wider">Correct answers</p>
            <p class="text-4xl font-black text-slate-900" id="report-headline"><span id="report-correct">${summary.correct}/${summary.total} correct</span>, <span id="report-percent">${summary.correctPercent}%</span></p>
            <div class="mt-2 pt-2 border-t border-slate-100" id="report-marks-box">
              <p class="text-xs text-slate-500" id="report-marks">Marks: <span class="font-bold text-slate-800">${summary.score} / ${summary.max}</span> · Marks %: <span class="font-bold text-slate-800" id="report-marks-percent">${summary.marksPercent}%</span></p>
              <p class="text-[11px] text-slate-400" id="report-rule">${escapeHtml(rule)}</p>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap gap-3 mt-4 no-print">
          <button type="button" id="btnPrintReport" class="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-xs shadow-sm transition cursor-pointer">
            <i data-lucide="printer" class="w-4 h-4"></i>
            Print
          </button>
          ${isTeacher || report.demo ? `<button type="button" id="btnDownloadCsv" class="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold text-xs shadow-sm transition cursor-pointer">
            <i data-lucide="download" class="w-4 h-4"></i>
            Download CSV
          </button>
          ${window.LevelUpShare && window.LevelUpShare.linksOff() ? '' : `<button type="button" class="btn-parent-share inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-xs shadow-sm transition cursor-pointer" data-result-id="${escapeHtml(report.result.id)}" data-student="${escapeHtml(meta.studentName)}" data-quiz="${escapeHtml(meta.quizTitle)}">
            <i data-lucide="share-2" class="w-4 h-4"></i>
            Share with parent
          </button>`}
          <button type="button" class="btn-parent-unshare inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl font-semibold text-xs shadow-sm transition cursor-pointer" data-result-id="${escapeHtml(report.result.id)}" data-student="${escapeHtml(meta.studentName)}">
            <i data-lucide="link-2-off" class="w-4 h-4"></i>
            Stop sharing
          </button>` : ''}
        </div>
      </div>
    `;
  }

  function renderMeaning() {
    const { summary, reviseTopics, counts } = report;
    const plain = R.meaning(summary.marksPercent);
    // Weakest topics first; a question without a topic counts under its subject.
    const first = reviseTopics;
    const toRevise = counts.wrong + counts.skipped;
    return `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-5 mb-5">
        <div class="report-card bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <h2 class="text-sm font-bold text-slate-900 mb-1">Simple Meaning</h2>
          <p class="text-base font-bold text-blue-700" id="report-meaning-title">${escapeHtml(plain.title)}</p>
          <p class="text-sm text-slate-600 mt-1">${escapeHtml(plain.text)}</p>
        </div>
        <div class="report-card bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <h2 class="text-sm font-bold text-slate-900 mb-2">Revise First</h2>
          ${first.length ? `
            <ul class="space-y-1.5" id="report-revise-first">
              ${first.map((s) => `
                <li class="flex items-center justify-between gap-3 text-sm" data-revise="${s.isTopic ? 'topic' : 'subject'}">
                  <span class="min-w-0">
                    <span class="text-slate-700 font-medium break-words">${escapeHtml(s.name)}</span>
                    ${s.isTopic ? `<span class="block text-xs text-slate-500 break-words">${[s.subject, s.chapter].filter(Boolean).map(escapeHtml).join(' · ')}</span>` : ''}
                  </span>
                  <span class="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5 shrink-0">${s.toRevise}</span>
                </li>`).join('')}
            </ul>
            <a href="#questions-to-revise" class="no-print inline-flex items-center gap-1.5 mt-3 text-xs font-semibold text-blue-600 hover:text-blue-800">
              <i data-lucide="arrow-down" class="w-3.5 h-3.5"></i>
              See ${toRevise} question${toRevise === 1 ? '' : 's'} to revise
            </a>
          ` : '<p class="text-sm text-slate-500" id="report-revise-first">Nothing to revise: every question was correct.</p>'}
        </div>
      </div>
    `;
  }

  function renderSubjects() {
    const { subjects, summary } = report;
    const rule = markingRule();
    return `
      <div class="report-card bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mb-5">
        <div class="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Subject Priority</h2>
            <p class="text-xs text-slate-500" id="report-subjects-note">Marks % uses the quiz's marking (${escapeHtml(rule)}). Lowest first.</p>
          </div>
          <span class="text-xs font-semibold text-slate-500">${summary.correct}/${summary.total} correct (${summary.correctPercent}%) · marks ${summary.score} / ${summary.max} (${summary.marksPercent}%)</span>
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full text-sm" id="report-subjects">
            <thead>
              <tr class="bg-slate-50 border-b border-slate-100">
                <th class="px-6 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">Subject</th>
                <th class="px-4 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider">Correct</th>
                <th class="px-4 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider">Wrong</th>
                <th class="px-4 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider">Skipped</th>
                <th class="px-6 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider" id="report-subjects-pct-head">Marks %</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${subjects.map((s) => `
                <tr>
                  <td class="px-6 py-3 font-semibold text-slate-800">${escapeHtml(s.subject)}</td>
                  <td class="px-4 py-3 report-num text-emerald-700 font-semibold">${s.correct}</td>
                  <td class="px-4 py-3 report-num text-rose-700 font-semibold">${s.wrong}</td>
                  <td class="px-4 py-3 report-num text-amber-700 font-semibold">${s.skipped}</td>
                  <td class="px-6 py-3 report-num font-bold text-slate-900">${formatPercent(s.percent)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // Shown only when questions have a chapter tag (questions saved before the four tags have only a subject).
  // One row per chapter; the chapter's topics are the small second line.
  function renderChapters() {
    const { chapters } = report;
    if (!chapters.length) return '';
    return `
      <div class="report-card bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mb-5">
        <div class="px-6 py-4 border-b border-slate-100">
          <h2 class="text-sm font-bold text-slate-900">Chapter Priority</h2>
          <p class="text-xs text-slate-500">Same marking as above. Lowest first. Topics in each chapter are listed under it.</p>
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full text-sm" id="report-chapters">
            <thead>
              <tr class="bg-slate-50 border-b border-slate-100">
                <th class="px-6 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">Chapter</th>
                <th class="px-4 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider">Correct</th>
                <th class="px-4 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider">Wrong</th>
                <th class="px-4 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider">Skipped</th>
                <th class="px-6 py-3 report-num text-xs font-bold text-slate-500 uppercase tracking-wider">Marks %</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${chapters.map((c) => `
                <tr>
                  <td class="px-6 py-3 report-chapter-cell">
                    <span class="font-semibold text-slate-800">${escapeHtml(c.name)}</span>
                    <span class="block text-xs text-slate-500" data-chapter-topics>${[c.subject, c.topics.join(', ')].filter(Boolean).map(escapeHtml).join(' · ')}</span>
                  </td>
                  <td class="px-4 py-3 report-num text-emerald-700 font-semibold">${c.correct}</td>
                  <td class="px-4 py-3 report-num text-rose-700 font-semibold">${c.wrong}</td>
                  <td class="px-4 py-3 report-num text-amber-700 font-semibold">${c.skipped}</td>
                  <td class="px-6 py-3 report-num font-bold text-slate-900">${formatPercent(c.percent)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  const STATUS_STYLE = {
    correct: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    wrong: 'text-rose-700 bg-rose-50 border-rose-200',
    skipped: 'text-amber-700 bg-amber-50 border-amber-200',
    not_counted: 'text-slate-600 bg-slate-50 border-slate-200',
  };

  const ANSWER_BOX = {
    correct: 'border-emerald-200 bg-emerald-50',
    wrong: 'border-rose-200 bg-rose-50',
    skipped: 'border-amber-200 bg-amber-50',
    not_counted: 'border-slate-200 bg-slate-50',
  };

  function renderOption(letter, text, item) {
    const isKey = item.correctAnswer.includes(letter);
    const isMine = item.yourAnswer.includes(letter);
    let rowClass = 'border-slate-100';
    let letterClass = 'bg-slate-100 text-slate-600';
    let note = '';
    if (isKey) {
      rowClass = 'border-emerald-200 bg-emerald-50';
      letterClass = 'bg-emerald-600 text-white';
      note = isMine ? `${answerWord}, correct` : 'Correct answer';
    } else if (isMine) {
      rowClass = 'border-rose-200 bg-rose-50';
      letterClass = 'bg-rose-600 text-white';
      note = answerWord;
    }
    return `
      <li class="flex items-start gap-2.5 border rounded-xl px-3 py-2 ${rowClass}">
        <span class="report-option-letter ${letterClass}">${letter}</span>
        <span class="text-sm text-slate-700 flex-1">${formatText(text)}</span>
        ${note ? `<span class="text-[11px] font-bold text-slate-500 shrink-0">${note}</span>` : ''}
      </li>
    `;
  }

  function renderQuestion(item) {
    const optionLetters = Object.keys(item.options);
    const mine = R.answerLabel(item.yourAnswer, item.options) || 'Not answered';
    const key = R.answerLabel(item.correctAnswer, item.options) || '—';
    const several = item.correctAnswer.length > 1;
    return `
      <article class="report-question border border-slate-200 rounded-2xl p-5" data-status="${item.status}" data-question-no="${item.no}">
        <div class="flex flex-wrap items-center gap-2 mb-2">
          <h3 class="text-sm font-bold text-slate-900">Question ${item.no}</h3>
          <span class="text-[11px] font-bold border rounded-lg px-2 py-0.5 ${STATUS_STYLE[item.status]}">${R.STATUS_LABEL[item.status]}</span>
        </div>
        <div class="flex flex-wrap gap-1.5 mb-2" data-tags>
          ${R.tagsOf(item).map((t) => `<span class="report-tag min-w-0 text-[11px] leading-snug font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5 break-words" data-tag="${t.label.toLowerCase()}" title="${t.label}">${escapeHtml(t.value)}</span>`).join('')}
        </div>
        <div class="text-sm text-slate-800 mb-3">${formatText(item.text)}</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div class="rounded-xl border px-3 py-2 ${ANSWER_BOX[item.status]}">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">${answerWord}</span>
            <span class="text-sm font-semibold text-slate-800" data-your-answer>${formatText(mine)}</span>
          </div>
          <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">Correct answer${several ? 's' : ''}</span>
            <span class="text-sm font-semibold text-slate-800" data-correct-answer>${formatText(key)}</span>
          </div>
        </div>
        ${optionLetters.length ? `<ul class="space-y-1.5">${optionLetters.map((l) => renderOption(l, item.options[l], item)).join('')}</ul>` : ''}
      </article>
    `;
  }

  function renderQuestionList() {
    const list = R.orderForRevision(report.items, onlyToRevise);
    const label = onlyToRevise
      ? `Showing ${list.length} question${list.length === 1 ? '' : 's'}: wrong and skipped only`
      : `Showing all ${list.length} questions, wrong and skipped first`;
    document.getElementById('report-question-count').textContent = label;
    document.getElementById('report-questions').innerHTML = list.length
      ? list.map(renderQuestion).join('')
      : '<p class="text-sm text-slate-500 text-center py-8">No wrong or skipped questions.</p>';
    if (window.lucide) window.lucide.createIcons();
  }

  function renderQuestionsSection() {
    const notCounted = report.counts.not_counted;
    return `
      <div class="report-card bg-white border border-slate-200 rounded-2xl p-6 shadow-sm" id="questions-to-revise">
        <h2 class="text-sm font-bold text-slate-900">Questions To Revise</h2>
        <p class="text-xs text-slate-500 mb-4">Wrong and skipped questions are shown first. Turn off the switch to see every question.</p>
        ${notCounted ? `<p class="text-xs text-slate-500 mb-3">${notCounted} question${notCounted === 1 ? ' was' : 's were'} not counted because of the paper's attempt limit.</p>` : ''}
        <label class="no-print flex items-center gap-3 mb-2 cursor-pointer select-none">
          <span class="report-switch">
            <input type="checkbox" id="toggleOnlyRevise" ${onlyToRevise ? 'checked' : ''}>
            <span></span>
          </span>
          <span class="text-sm font-semibold text-slate-700">Show only wrong and skipped</span>
        </label>
        <p class="text-xs font-semibold text-slate-500 mb-4" id="report-question-count"></p>
        <div class="space-y-3" id="report-questions"></div>
      </div>
    `;
  }

  function downloadCsv() {
    const csv = R.buildCsv(report.meta, report.items);
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const safe = (s) => String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `report-${safe(report.meta.studentName)}-${safe(report.meta.quizTitle)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  }

  function render() {
    const { counts } = report;
    document.title = `${report.meta.studentName} - ${report.meta.quizTitle} - Student Test Report`;
    container.innerHTML = `
      <div class="animate-slide-up">
        ${renderHeaderCard()}
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-5">
          ${renderTile('Correct', counts.correct, 'bg-emerald-50 text-emerald-600', 'check-circle-2')}
          ${renderTile('Wrong', counts.wrong, 'bg-rose-50 text-rose-600', 'x-circle')}
          ${renderTile('Skipped', counts.skipped, 'bg-amber-50 text-amber-600', 'minus-circle')}
        </div>
        ${renderMeaning()}
        ${renderSubjects()}
        ${renderChapters()}
        ${renderQuestionsSection()}
      </div>
    `;
    renderQuestionList();
    document.getElementById('btnPrintReport').addEventListener('click', () => window.print());
    const csvButton = document.getElementById('btnDownloadCsv');
    if (csvButton) csvButton.addEventListener('click', downloadCsv);
    document.getElementById('toggleOnlyRevise').addEventListener('change', (e) => {
      onlyToRevise = e.target.checked;
      renderQuestionList();
    });
  }

  if (isParent) {
    try {
      report = await loadSharedReport();
      if (report.items.length === 0) showMessage('No answers saved', 'This report has no saved answers.');
      else render();
    } catch (err) {
      report = null;
      const retry = err.code === 'TOO_MANY' || err.code === 'OFFLINE';
      showMessage(retry ? 'Please try again' : window.LevelUpShare.NOT_VALID, retry ? err.message : 'Ask the school for a new link.');
    }
    return;
  }

  if (demo) {
    // The Reports page needs a signed-in teacher, so the back link is hidden here.
    const back = document.querySelector('a[href="reports.html"]');
    if (back) back.hidden = true;
    report = loadDemoReport();
    render();
    return;
  }

  if (!resultId) {
    showMessage('No report selected', isStudent
      ? 'Open a report from My submissions.'
      : 'Open a report from the Report button on the Reports page.');
    return;
  }

  try {
    report = isStudent ? await loadStudentReport() : await loadTeacherReport();
    if (report && report.redirected) {
      report = null;
    } else if (report && report.unavailable) {
      report = null;
      showMessage('Reports for students are not available yet', 'Your teacher can still show you this report. Your marks are on My submissions.');
    } else if (!report) {
      showMessage('Report not found', isStudent
        ? 'This result does not exist or is not yours. Open a report from My submissions.'
        : 'This result does not exist or belongs to a quiz you do not own.');
    } else if (report.forbidden) {
      report = null;
      showMessage('Not your quiz', 'Only the teacher who owns this quiz can open this report.');
    } else if (report.items.length === 0) {
      showMessage('No answers saved', 'This submission has no saved answers to report on.');
    } else {
      render();
    }
  } catch (err) {
    console.error('[Report] Failed to load report:', err);
    showMessage('Failed to load report', err.message || 'Please try again.');
  }
});
