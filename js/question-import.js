// js/question-import.js
// Optional finer question tags (Chapter / Topic / Subtopic) for the CSV importer and the question list.
// The subject stays in syllabus_tag. No DOM and no Supabase here, so Node tests can load it.
(function (root) {
  const QUESTION_TAGS = ['chapter', 'topic', 'subtopic'];

  // Trimmed; blank or missing becomes null.
  function tagValue(row, name) {
    const value = String(row?.[name] ?? '').replace(/\s+/g, ' ').trim();
    return value === '' ? null : value;
  }

  // One object per CSV row with chapter/topic/subtopic. When no row fills any of them (an old CSV, or a new CSV
  // left blank), every object is empty, so the insert does not name the columns and still works on a database
  // that does not have them yet.
  function tagFields(rows) {
    const any = (rows || []).some((row) => QUESTION_TAGS.some((name) => tagValue(row, name) !== null));
    return (rows || []).map((row) => (any ? Object.fromEntries(QUESTION_TAGS.map((name) => [name, tagValue(row, name)])) : {}));
  }

  // Chips for the question list: whichever of Chapter / Topic / Subtopic the question has, in that order.
  function tagChips(question) {
    return QUESTION_TAGS
      .map((name) => ({ label: name[0].toUpperCase() + name.slice(1), name, value: tagValue(question, name) }))
      .filter((chip) => chip.value !== null);
  }

  // PostgREST error when the database has no such column (supabase_question_tags.sql / migration 012 not run).
  function missingTagColumns(err) {
    const text = `${err?.code || ''} ${err?.message || ''}`;
    return /PGRST204|column/i.test(text) && QUESTION_TAGS.some((name) => new RegExp(`'${name}'|"${name}"|\\b${name}\\b`).test(err?.message || ''));
  }

  const api = { QUESTION_TAGS, tagValue, tagFields, tagChips, missingTagColumns };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuestionImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
