(() => {
  const dateText = value => new Date(value).toLocaleString();
  const markText = value => value == null ? 'Pending' : `${value}/1`;
  const bonusText = value => value > 0 ? `+${value}` : String(value);

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  // window.choiceStudentAction comes from js/auth.js: the LevelUp action on the school SSO
  // (student_sso_private.levelup_student_action). The student is the signed-in SSO session.

  function gradeLine(grade) {
    return `Offline ${markText(grade.offline_grade)} · Peer-reviewed ${markText(grade.peer_grade)} · Teacher-reviewed ${markText(grade.teacher_grade)} · Grade ${markText(grade.grade)} · ${reactionSummary(grade)}`;
  }

  function reactionSummary(result) {
    return `👍 ${result.likes ?? 0} · 👎 ${result.dislikes ?? 0} · Bonus ${bonusText(result.bonus)}`;
  }

  function button(label, onClick, style = 'bg-blue-50 text-blue-800') {
    const node = element('button', label, `rounded-lg px-3 py-2 text-sm font-semibold ${style}`);
    node.type = 'button';
    if (onClick) node.addEventListener('click', onClick);
    return node;
  }

  function answerPanel(title, value) {
    const panel = element('div', null, 'min-w-0');
    panel.append(element('h4', title, 'text-sm font-semibold'),
      element('pre', value, 'mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm'));
    return panel;
  }

  function answerLabel(value, options) {
    const index = ['A', 'B', 'C', 'D'].indexOf(value?.trim().toUpperCase());
    return options?.[index] ? `${value.toUpperCase()}. ${options[index]}` : value;
  }

  function reviewCard(response, includeSolution = false, anonymous = false) {
    const card = element('article', null, 'space-y-3 rounded-xl border border-slate-200 bg-white p-4');
    card.append(element('p', response.question, 'whitespace-pre-wrap break-words text-sm font-semibold'));
    const answers = element('div', null, includeSolution ? 'grid gap-3 sm:grid-cols-2' : '');
    answers.append(answerPanel(anonymous ? 'Anonymous answer' : 'Submitted answer',
      answerLabel(response.answer, response.options) ?? 'Skipped'));
    if (includeSolution) answers.append(answerPanel('Teacher solution',
      answerLabel(response.solution, response.options) ?? 'Available after review opens'));
    card.append(answers);
    return card;
  }

  function toggleVoteButtons(up, down, vote) {
    up.setAttribute('aria-pressed', String(vote === 1));
    down.setAttribute('aria-pressed', String(vote === -1));
    up.classList.toggle('ring-2', vote === 1);
    down.classList.toggle('ring-2', vote === -1);
  }

  function renderReview(container, quizId, data) {
    const peerReviewAvailable = Array.isArray(data.peers);
    if (peerReviewAvailable) {
      const link = element('a', 'View and vote on other students’ answers', 'inline-block font-semibold text-blue-700 underline');
      link.href = '#peer-review';
      container.append(link);
    }
    if (data.grade) {
      container.append(element('p', gradeLine(data.grade), 'text-sm font-semibold'),
        element('h2', 'Your paper', 'text-lg font-bold'));
      data.own.forEach(response => {
        const card = reviewCard(response, true);
        if (response.answer != null) card.append(element('p',
          `Teacher mark ${markText(response.teacher_mark)}`, 'text-sm font-semibold'));
        container.append(card);
      });
    }
    if (!peerReviewAvailable) {
      container.append(element('p', 'Peer review is available after you submit or the teacher closes the quiz.', 'text-sm text-slate-600'));
      return;
    }
    const peerHeading = element('h2', 'Other students’ answers', 'text-lg font-bold');
    peerHeading.id = 'peer-review';
    container.append(peerHeading);
    if (!data.peers.length) container.append(element('p', 'There are no peer answers yet. Refresh after another student submits.'));
    for (const response of data.peers) {
      const card = reviewCard(response, true, true);
      const controls = element('div', null, 'flex flex-wrap items-center gap-3');
      const feedback = element('span', '', 'text-sm');
      feedback.setAttribute('role', 'status');
      async function vote(value) {
        up.disabled = down.disabled = true;
        try {
          const counts = await window.choiceStudentAction('vote', { quiz_id: quizId, answer_id: response.id, vote: value });
          toggleVoteButtons(up, down, value);
          showCounts(counts);
          feedback.textContent = 'Vote saved.';
        } catch (error) { feedback.textContent = error.message; }
        finally { up.disabled = down.disabled = false; }
      }
      const up = button('', () => vote(1), 'bg-emerald-50 text-emerald-800 ring-emerald-500');
      const down = button('', () => vote(-1), 'bg-rose-50 text-rose-800 ring-blue-600');
      function showCounts(counts) {
        up.textContent = `👍 Like (${counts.ups})`;
        down.textContent = `👎 Dislike (${counts.downs})`;
      }
      showCounts(response);
      toggleVoteButtons(up, down, response.vote);
      controls.append(up, down, feedback);
      card.append(controls);
      container.append(card);
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const container = document.getElementById('student-submission-history');
    if (!container) return;
    if (!(await window.whenStudentReady())) {
      window.location.replace('login.html?role=student&redirect=' + encodeURIComponent(location.pathname.split('/').pop() + location.search));
      return;
    }
    window.renderHeader(null);
    window.addEventListener('levelup-student-change', () => {
      if (!window.getStudentSession()) window.location.replace('login.html?role=student');
    });
    const params = new URLSearchParams(location.search);
    const selectedQuiz = params.get('quiz');
    const accessCode = params.get('review')?.trim();
    try {
      if (selectedQuiz || accessCode) {
        const data = await window.choiceStudentAction('review', accessCode ? { access_code: accessCode } : { quiz_id: selectedQuiz });
        document.getElementById('student-history-title').textContent = data.title;
        container.replaceChildren();
        if (data.source === 'omr') {
          container.append(element('p', `Paper quiz · Recorded grade ${data.score}/${data.max_score ?? data.total_questions}`));
          return;
        }
        if (data.grade) container.append(element('p', `Paper ${data.grade.paper} · ${data.grade.attempted} attempted · ${dateText(data.grade.submitted_at)}`, 'text-sm text-slate-600'));
        renderReview(container, data.quiz_id, data);
        return;
      }

      const history = await window.choiceStudentAction('history');
      const attempts = [...history.choice, ...history.regular]
        .sort((left, right) => new Date(right.submitted_at) - new Date(left.submitted_at));
      container.replaceChildren();
      if (!attempts.length) container.append(element('p', 'You have no past submissions.'));
      for (const entry of attempts) {
        const card = element('article', null, 'space-y-2 rounded-xl border border-slate-200 bg-white p-4');
        card.append(element('h2', entry.title, 'text-lg font-bold'),
          element('p', dateText(entry.submitted_at), 'text-sm text-slate-600'),
          element('p', entry.quiz_id ? gradeLine(entry) : `${entry.source === 'omr' ? 'Paper quiz · ' : ''}Recorded grade ${entry.score}/${entry.max_score ?? entry.total_questions}`, 'text-sm font-semibold'));
        if (entry.quiz_id || (entry.source === 'omr' && entry.access_code)) {
          const link = element('a', entry.source === 'omr' ? 'View result' : 'Open review', 'inline-block text-sm font-semibold text-blue-700 underline');
          const query = entry.quiz_id ? { quiz: entry.quiz_id } : { review: entry.access_code };
          link.href = 'student-history.html?' + new URLSearchParams(query);
          card.append(link);
        }
        // Online and paper results saved with this student's id open as a full report (only their own; checked by the server).
        if (!entry.quiz_id && entry.result_id) {
          const report = element('a', 'View report', 'inline-block text-sm font-semibold text-blue-700 underline');
          if (card.querySelector('a')) report.style.marginLeft = '1rem'; // ml-4 is not in the built css/tailwind.css
          report.href = 'report.html?' + new URLSearchParams({ result: entry.result_id, view: 'student' });
          report.dataset.reportLink = '';
          card.append(report);
        }
        container.append(card);
      }
    } catch (error) {
      container.replaceChildren(element('p', error.message, 'text-sm text-rose-700'));
    }
  });

  window.loadLobbyBonuses = async () => {
    const container = document.getElementById('lobby-bonuses');
    if (!container || !window.getStudentSession()) return;
    container.hidden = false;
    const list = document.getElementById('lobby-bonus-list');
    list.replaceChildren(element('p', 'Loading bonus points…'));
    try {
      const { choice } = await window.choiceStudentAction('history');
      const answeredQuizzes = choice.filter(entry => entry.attempted > 0);
      if (!answeredQuizzes.length) {
        container.hidden = true;
        list.replaceChildren();
        return;
      }
      const totalBonus = answeredQuizzes.reduce((total, entry) => total + (entry.bonus ?? 0), 0);
      list.replaceChildren(element('p', `Total bonus points ${bonusText(totalBonus)}`,
        'border-b border-slate-200 pb-2 font-bold text-slate-900'));
      for (const entry of answeredQuizzes) {
        const row = element('p', null, 'flex flex-wrap items-center justify-between gap-2 py-2');
        const link = element('a', entry.title, 'font-semibold text-blue-700 underline');
        link.href = `student-history.html?quiz=${encodeURIComponent(entry.quiz_id)}`;
        row.append(link, element('span', reactionSummary(entry)));
        list.append(row);
      }
    } catch (error) { list.replaceChildren(element('p', error.message, 'text-rose-700')); }
  };

  window.openChoiceAnalytics = async (container, quizId, title) => {
    async function load(action, payload) {
      const client = await window.ensureSupabaseClient();
      if (!client) throw new Error('The quiz database is unavailable.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError || !sessionData?.session) {
        throw new Error('Your teacher session has ended. Sign in as a teacher and reopen Review & Bonus.');
      }
      const { data, error } = await client.rpc('choice_teacher_action', {
        p_quiz: quizId, p_action: action, p_payload: payload
      });
      if (error?.code === 'PGRST202' || (error?.code === '42501' && error.message.includes('choice_teacher_action'))) {
        throw new Error('Supabase has not enabled teacher review for this project. Run supabase_choice_quizzes.sql in this project’s SQL Editor, then reopen Review & Bonus.');
      }
      if (error) throw new Error(error.message);
      return data;
    }

    function render(data, savedAnswerId, savedAction) {
      const controls = element('div', null, 'space-y-3 rounded-xl border border-slate-200 p-4');
      const isClosed = Boolean(data.released_at);
      const status = element('p', isClosed ? 'Quiz closed' : 'Quiz open', 'font-bold');
      const feedback = element('p', '', 'text-sm text-rose-700');
      feedback.setAttribute('role', 'status');
      const changeState = button(isClosed ? 'Reopen quiz' : 'Close quiz', async () => {
        const message = isClosed
          ? 'Reopen for students who have not submitted? Previously released answers may already have been seen.'
          : 'Close this quiz now? Students with unfinished papers will be unable to submit until it reopens.';
        if (!confirm(message)) return;
        changeState.disabled = true;
        try {
          render(await load(isClosed ? 'open' : 'close', {}));
        } catch (error) {
          feedback.textContent = error.message;
          changeState.disabled = false;
        }
      });
      controls.append(status, changeState, feedback);

      controls.append(element('p', data.released_at
        ? `Review opened ${dateText(data.released_at)}`
        : 'Students can start at any time while the quiz is open. Each student gets the full quiz duration.', 'text-sm font-semibold'));
      if (data.start_otp) controls.append(element('p', `Start OTP ${data.start_otp} · Submit OTP ${data.submit_otp}`, 'text-sm font-mono'));
      controls.append(element('p', 'Each like adds 1 bonus point. Each dislike subtracts 1 point.', 'text-sm text-slate-600'));

      const responses = data.attempts.flatMap(attempt => attempt.answers);
      const ups = responses.reduce((sum, answer) => sum + answer.ups, 0);
      const downs = responses.reduce((sum, answer) => sum + answer.downs, 0);
      container.replaceChildren(element('h3', title, 'text-lg font-bold'), controls,
        element('p', `${data.attempts.length} submissions · 👍 ${ups} · 👎 ${downs}`, 'my-3 text-sm font-semibold'));
      for (const attempt of data.attempts) {
        const section = element('details', null, 'my-2 rounded-xl border border-slate-200 p-3');
        section.append(element('summary', `${attempt.student_name} · Paper ${attempt.paper + 1} · ${attempt.attempted} attempted`, 'cursor-pointer font-semibold'),
          element('p', gradeLine(attempt), 'my-3 text-sm'));
        if (!attempt.answers.length) section.append(element('p', 'All questions skipped.', 'text-sm text-slate-600'));
        for (const response of attempt.answers) {
          const card = reviewCard(response, true);
          const mark = element('select', null, 'ml-2 rounded-lg border border-slate-300 p-2');
          mark.append(new Option('Pending', ''), new Option('Correct (1)', '1'), new Option('Wrong (0)', '0'));
          mark.value = response.teacher_mark ?? '';
          const label = element('label', 'Teacher mark', 'text-sm font-semibold');
          label.append(mark);
          const feedback = element('span', savedAnswerId === response.id
            ? (savedAction === 'vote' ? 'Vote saved.' : 'Mark saved.') : '', 'text-sm');
          feedback.setAttribute('role', 'status');
          async function saveResponse(action, payload) {
            up.disabled = down.disabled = mark.disabled = true;
            feedback.textContent = 'Saving…';
            try {
              render(await load(action, { answer_id: response.id, ...payload }), response.id, action);
            } catch (error) {
              mark.value = response.teacher_mark ?? '';
              feedback.textContent = error.message;
            } finally {
              up.disabled = down.disabled = mark.disabled = false;
            }
          }
          mark.addEventListener('change', () => saveResponse('mark', { mark: mark.value === '' ? null : Number(mark.value) }));
          const up = button(`👍 Like (${response.ups})`, () => saveResponse('vote', { vote: 1 }), 'bg-emerald-50 text-emerald-800 ring-emerald-500');
          const down = button(`👎 Dislike (${response.downs})`, () => saveResponse('vote', { vote: -1 }), 'bg-rose-50 text-rose-800 ring-blue-600');
          toggleVoteButtons(up, down, response.teacher_vote);
          const actions = element('div', null, 'flex flex-wrap items-center gap-3');
          actions.append(up, down, label, feedback);
          if (savedAnswerId === response.id) section.open = true;
          card.append(actions);
          section.append(card);
        }
        container.append(section);
        if (section.open) {
          const savedIndex = attempt.answers.findIndex(answer => answer.id === savedAnswerId);
          const savedCard = section.querySelectorAll('article')[savedIndex];
          savedCard?.querySelector(savedAction === 'vote' ? 'button[aria-pressed="true"]' : 'select')?.focus();
        }
      }
    }

    try { render(await load('load', {})); }
    catch (error) { container.replaceChildren(element('p', error.message, 'text-sm text-rose-700')); }
  };
})();
