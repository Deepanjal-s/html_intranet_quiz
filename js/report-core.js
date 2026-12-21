// js/report-core.js
// Pure helpers for the single-student report (report.html). No DOM and no Supabase here, so Node tests can load it.
(function (root) {
  const LETTERS = ['A', 'B', 'C', 'D'];
  const COUNTED = ['correct', 'wrong', 'skipped'];

  function toLetters(value) {
    if (Array.isArray(value)) {
      return [...new Set(value.map((v) => String(v || '').trim().toUpperCase()).filter((v) => LETTERS.includes(v)))].sort();
    }
    const text = String(value ?? '').trim().toUpperCase();
    if (!/^[A-D](\s*,?\s*[A-D])*$/.test(text)) return [];
    return [...new Set(text.replace(/[^A-D]/g, '').split(''))].sort();
  }

  // Map an online MCQ answer (letter or option text) to its letter.
  function letterForAnswer(answer, question) {
    const text = String(answer ?? '').trim();
    if (!text) return '';
    const upper = text.toUpperCase();
    if (LETTERS.includes(upper)) return upper;
    const match = LETTERS.find((l) => String(question?.[`option_${l.toLowerCase()}`] ?? '').trim().toLowerCase() === text.toLowerCase());
    return match || '';
  }

  function optionsOf(question) {
    const out = {};
    LETTERS.forEach((l) => {
      const text = question?.[`option_${l.toLowerCase()}`];
      if (text != null && String(text).trim() !== '') out[l] = String(text);
    });
    return out;
  }

  function subjectOf(question) {
    return String(question?.syllabus_tag || '').trim() || 'Untagged';
  }

  // Optional finer tags. Questions saved today have only a subject; these stay '' then.
  function tagOf(question, entry, name) {
    return String(question?.[name] ?? entry?.[name] ?? '').trim();
  }

  // Chips shown above a question: whichever of Subject / Chapter / Topic / Subtopic the question has.
  function tagsOf(item) {
    return [
      ['Subject', item.subject],
      ['Chapter', item.chapter],
      ['Topic', item.topic],
      ['Subtopic', item.subtopic],
    ].filter(([, value]) => value).map(([label, value]) => ({ label, value }));
  }

  // Points per outcome. Paper (OMR) quizzes use the saved layout; online quizzes give 1 per correct answer.
  function pointsFor(result, layout) {
    if (result?.source === 'omr') {
      return {
        correct: Number(layout?.points_correct ?? 3),
        wrong: Number(layout?.points_wrong ?? -1),
        skipped: Number(layout?.points_skipped ?? 0),
        known: Boolean(layout),
      };
    }
    return { correct: 1, wrong: 0, skipped: 0, known: true };
  }

  // One entry per question the student was marked on.
  // result: student_results row. bankById: Map of question_bank id -> row. responses: student_responses rows (online fallback).
  function buildItems(result, bankById, responses = []) {
    const snapshot = Array.isArray(result?.response_snapshot) ? result.response_snapshot : [];
    const source = snapshot.length ? snapshot : responses;
    const items = source.map((entry, index) => {
      const id = entry.question_bank_id ?? entry.question_id ?? null;
      const question = (id != null && bankById.get(String(id))) || {};
      const type = String(entry.question_type || entry.type || question.type || 'MCQ').trim().toUpperCase();
      const raw = entry.student_answer ?? entry.answer ?? '';
      let status;
      let yourAnswer;
      let correctAnswer;

      if (entry.omr_outcome) {
        yourAnswer = toLetters(raw);
        correctAnswer = toLetters(entry.omr_correct_options);
        status = COUNTED.includes(entry.omr_outcome) ? entry.omr_outcome : 'not_counted';
      } else if (type === 'MCQ') {
        const mine = letterForAnswer(raw, question);
        const key = letterForAnswer(question.correct_option, question) || String(question.correct_option || '').trim().toUpperCase();
        yourAnswer = mine ? [mine] : (String(raw).trim() ? [String(raw).trim()] : []);
        correctAnswer = key ? [key] : [];
        if (!String(raw).trim()) status = 'skipped';
        else status = mine && key && mine === key ? 'correct' : 'wrong';
      } else {
        const text = String(raw).trim();
        yourAnswer = text ? [text] : [];
        correctAnswer = question.correct_option ? [String(question.correct_option)] : [];
        if (!text) status = 'skipped';
        else if (entry.marks_assigned != null) status = Number(entry.marks_assigned) > 0 ? 'correct' : 'wrong';
        else status = text.toLowerCase() === String(question.correct_option || '').trim().toLowerCase() ? 'correct' : 'wrong';
      }

      return {
        no: Number(entry.question_order) || index + 1,
        questionId: id,
        type,
        subject: subjectOf(question),
        chapter: tagOf(question, entry, 'chapter'),
        topic: tagOf(question, entry, 'topic'),
        subtopic: tagOf(question, entry, 'subtopic'),
        text: String(question.question_text || entry.question_text || ''),
        options: optionsOf(question),
        yourAnswer,
        correctAnswer,
        status,
        marks: entry.marks_assigned != null ? Number(entry.marks_assigned) : null,
      };
    });
    return items.sort((a, b) => a.no - b.no);
  }

  function countStatuses(items) {
    const counts = { correct: 0, wrong: 0, skipped: 0, not_counted: 0 };
    items.forEach((item) => { counts[item.status] = (counts[item.status] || 0) + 1; });
    counts.total = counts.correct + counts.wrong + counts.skipped;
    return counts;
  }

  function marksPercent(counts, points) {
    const max = counts.total * points.correct;
    if (max <= 0) return 0;
    const got = counts.correct * points.correct + counts.wrong * points.wrong + counts.skipped * points.skipped;
    return (got / max) * 100;
  }

  // Groups counted items by key(item) (items with an empty key are left out), lowest marks percentage first
  // (ties: more questions to revise first, then name).
  function groupRows(items, points, key, describe) {
    const groups = new Map();
    items.filter((i) => COUNTED.includes(i.status)).forEach((item) => {
      const k = key(item);
      if (!k) return;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(item);
    });
    return [...groups.values()]
      .map((list) => {
        const counts = countStatuses(list);
        return { ...describe(list[0], list), ...counts, toRevise: counts.wrong + counts.skipped, percent: marksPercent(counts, points) };
      })
      .sort((a, b) => a.percent - b.percent || b.toRevise - a.toRevise || a.name.localeCompare(b.name));
  }

  function subjectRows(items, points) {
    return groupRows(items, points, (i) => i.subject, (i) => ({ name: i.subject, subject: i.subject }));
  }

  // Topics in a group, most questions first (ties: name), without blanks.
  function topicsIn(list) {
    const counts = new Map();
    list.forEach((i) => { if (i.topic) counts.set(i.topic, (counts.get(i.topic) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
  }

  // One row per chapter, within its subject. A single topic has only 1-3 questions, too few to rank, so the table
  // groups by chapter and lists the chapter's topics as a second line. Empty when no question has a chapter.
  function chapterRows(items, points) {
    return groupRows(
      items,
      points,
      (i) => (i.chapter ? [i.subject, i.chapter].join('\u0000') : ''),
      (i, list) => ({ name: i.chapter, subject: i.subject, chapter: i.chapter, topics: topicsIn(list) }),
    );
  }

  // "Revise First": the weakest topics (lowest marks % first). A question without a topic counts under its subject.
  function reviseFirstTopics(items, points, limit = 3) {
    const rows = groupRows(
      items,
      points,
      (i) => (i.topic ? ['t', i.subject, i.chapter, i.topic] : ['s', i.subject]).join('\u0000'),
      (i) => (i.topic
        ? { name: i.topic, subject: i.subject, chapter: i.chapter, topic: i.topic, isTopic: true }
        : { name: i.subject, subject: i.subject, chapter: '', topic: '', isTopic: false }),
    );
    return rows.filter((r) => r.toRevise > 0).slice(0, limit);
  }

  // Headline: correct answers out of the questions marked (like "46/60 correct, 77%").
  // Marks (with the quiz's points) are kept as a second, smaller number.
  function overall(result, counts) {
    const score = Number(result?.score) || 0;
    const max = Number(result?.max_score ?? result?.total_questions) || 0;
    const correctPercent = counts.total > 0 ? Math.round((counts.correct / counts.total) * 100) : 0;
    // Same rounding as the Reports row.
    const marksPercent = max > 0 ? Math.round((score / max) * 100) : 0;
    return { score, max, correct: counts.correct, total: counts.total, correctPercent, marksPercent };
  }

  function meaning(percent) {
    if (percent >= 80) return { title: 'Doing well', text: 'The student answers most questions correctly. Keep practising and redo the few wrong questions.' };
    if (percent >= 60) return { title: 'Needs steady practice', text: 'The student understands many questions, but should revise the weak subjects and redo wrong questions.' };
    if (percent >= 40) return { title: 'Needs regular revision', text: 'Many questions were wrong or skipped. Revise the weakest subject first, then redo the questions below.' };
    return { title: 'Needs help with the basics', text: 'Most questions were wrong or skipped. Go through each subject again with the teacher before the next test.' };
  }

  function reviseFirst(subjects, limit = 3) {
    return subjects.filter((s) => s.toRevise > 0).slice(0, limit);
  }

  // Wrong and skipped first (in question order), then the rest.
  function orderForRevision(items, onlyToRevise) {
    const rank = { wrong: 0, skipped: 0, correct: 1, not_counted: 2 };
    const list = onlyToRevise ? items.filter((i) => i.status === 'wrong' || i.status === 'skipped') : items;
    return [...list].sort((a, b) => rank[a.status] - rank[b.status] || a.no - b.no);
  }

  function answerLabel(letters, options) {
    if (!letters.length) return '';
    return letters.map((l) => (options[l] ? `${l}. ${options[l]}` : l)).join('; ');
  }

  const STATUS_LABEL = { correct: 'Correct', wrong: 'Wrong', skipped: 'Skipped', not_counted: 'Not counted' };

  function csvCell(value) {
    let text = value == null ? '' : String(value);
    // Stop spreadsheets from running a cell as a formula; plain numbers such as -1 stay as they are.
    if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function buildCsv(meta, items) {
    const header = ['Student', 'Admission No', 'Class', 'Quiz', 'Date', 'Q No', 'Subject', 'Chapter', 'Topic', 'Subtopic',
      'Question', 'Status', 'Your Answer', 'Correct Answer', 'Option A', 'Option B', 'Option C', 'Option D', 'Marks'];
    const rows = items.map((item) => [
      meta.studentName, meta.admissionNumber, meta.classSection, meta.quizTitle, meta.date,
      item.no, item.subject, item.chapter || '', item.topic || '', item.subtopic || '', item.text, STATUS_LABEL[item.status] || item.status,
      item.yourAnswer.join(', '), item.correctAnswer.join(', '),
      item.options.A ?? '', item.options.B ?? '', item.options.C ?? '', item.options.D ?? '',
      item.marks ?? '',
    ]);
    return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  }

  const api = {
    toLetters, letterForAnswer, pointsFor, buildItems, countStatuses, marksPercent, subjectRows, chapterRows, reviseFirstTopics, tagsOf, overall,
    meaning, reviseFirst, orderForRevision, answerLabel, buildCsv, STATUS_LABEL,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuizReport = api;
})(typeof window !== 'undefined' ? window : globalThis);
