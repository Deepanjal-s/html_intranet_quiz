// js/report-demo-data.js
// Made-up sample for report.html?demo=1. Not a real student, school or test. No network: everything is here.
// The rows have the same shape as the Supabase rows report.js reads, so the demo goes through the same code.
(function (root) {
  // [subject, chapter, topic, subtopic, question, options A-D, correct letters, student's answer]
  const QUESTIONS = [
    ['Mathematics', 'Rational Numbers', 'Inequalities', 'Solving a simple inequality', 'Which values of x satisfy x + 3 < 7?', ['x < 4', 'x > 4', 'x < 10', 'x = 4'], 'A', 'A'],
    ['Mathematics', 'Rational Numbers', 'Properties of rational numbers', 'Additive inverse', 'What is the additive inverse of 3/5?', ['5/3', '−3/5', '3/5', '−5/3'], 'B', 'D'],
    ['Mathematics', 'Rational Numbers', 'Properties of rational numbers', 'Numbers between two rationals', 'Which number lies between 1/4 and 1/2?', ['1/5', '3/8', '3/4', '1/8'], 'B', 'B'],
    ['Mathematics', 'Linear Equations in One Variable', 'Solving equations', 'Variable on both sides', 'If 3x − 2 = x + 6, then x = ?', ['2', '3', '4', '8'], 'C', 'C'],
    ['Mathematics', 'Linear Equations in One Variable', 'Solving equations', 'Word problems', 'Two consecutive numbers add up to 31. The smaller number is', ['14', '15', '16', '17'], 'B', ''],
    ['Mathematics', 'Linear Equations in One Variable', 'Solving equations', 'Equations with fractions', 'If x/4 = 3, then x = ?', ['7', '12', '3/4', '1'], 'B', 'A'],
    ['Physics', 'Force and Pressure', 'Pressure', 'Pressure and area', 'A sharp knife cuts better because it has', ['More force', 'Less area, so more pressure', 'More area', 'Less mass'], 'B', 'B'],
    ['Physics', 'Force and Pressure', 'Pressure', 'Force per unit area', 'Pressure is force divided by', ['Area', 'Mass', 'Volume', 'Time'], 'A', 'A'],
    ['Physics', 'Friction', 'Reducing friction', 'Lubricants', 'Which of these reduces friction between moving parts?', ['Sand', 'Oil', 'Rubber pads', 'Rough paper'], 'B', 'B'],
    ['Physics', 'Friction', 'Reducing friction', 'Rolling instead of sliding', 'Which statement is true?', ['Rolling friction is less than sliding friction', 'Sliding friction is always zero', 'Rolling friction is more than sliding friction', 'Friction does not depend on surfaces'], 'A', 'C'],
    ['Physics', 'Sound', 'Propagation of sound', 'Sound needs a medium', 'Sound cannot travel through', ['Air', 'Water', 'Steel', 'Vacuum'], 'D', 'D'],
    ['Physics', 'Sound', 'Propagation of sound', 'Speed in different media', 'Sound travels fastest through', ['Air', 'Water', 'Steel', 'Vacuum'], 'C', ''],
    ['Chemistry', 'Materials: Metals and Non-Metals', 'Physical properties', 'Malleability', 'Which of these can be beaten into thin sheets?', ['Coal', 'Sulphur', 'Aluminium', 'Phosphorus'], 'C', 'C'],
    ['Chemistry', 'Materials: Metals and Non-Metals', 'Physical properties', 'State at room temperature', 'Which non-metal is a liquid at room temperature?', ['Bromine', 'Iodine', 'Chlorine', 'Carbon'], 'A', 'B'],
    ['Chemistry', 'Materials: Metals and Non-Metals', 'Physical properties', 'Conductivity', 'Electric wires are usually made of', ['Copper', 'Sulphur', 'Wood', 'Glass'], 'A', 'A'],
    ['Chemistry', 'Coal and Petroleum', 'Fossil fuels', 'Kinds of fossil fuels', 'Choose all the fossil fuels:', ['Coal', 'Petroleum', 'Natural gas', 'Wood'], 'ABC', 'ABC'],
    ['Chemistry', 'Coal and Petroleum', 'Fossil fuels', 'Coke and coal tar', 'Coke is used mainly in making', ['Steel', 'Plastic', 'Paper', 'Glass'], 'A', ''],
    ['Chemistry', 'Coal and Petroleum', 'Fossil fuels', 'Petroleum', 'Petroleum is often called', ['Black gold', 'White gold', 'Green fuel', 'Blue gas'], 'A', 'A'],
    ['Biology', 'Microorganisms: Friend and Foe', 'Friendly microorganisms', 'Making curd', 'Which microorganism helps turn milk into curd?', ['Virus', 'Bacteria', 'Protozoa', 'Algae'], 'B', 'B'],
    ['Biology', 'Microorganisms: Friend and Foe', 'Harmful microorganisms', 'Diseases in humans', 'Malaria is caused by a', ['Virus', 'Bacterium', 'Protozoan', 'Fungus'], 'C', 'A'],
    ['Biology', 'Microorganisms: Friend and Foe', 'Friendly microorganisms', 'Making bread', 'Which microorganism makes bread dough rise?', ['Yeast', 'Virus', 'Algae', 'Protozoa'], 'A', 'A'],
    ['Biology', 'Cell: Structure and Functions', 'Parts of a cell', 'Cell organelles', 'Which part is called the powerhouse of the cell?', ['Nucleus', 'Mitochondria', 'Vacuole', 'Cell wall'], 'B', 'B'],
    ['Biology', 'Cell: Structure and Functions', 'Parts of a cell', 'Cell wall', 'A cell wall is found in', ['Plant cells', 'Animal cells', 'Nerve cells', 'Blood cells'], 'A', ''],
    ['Biology', 'Cell: Structure and Functions', 'Parts of a cell', 'Nucleus', 'Which part controls the activities of the cell?', ['Nucleus', 'Cell membrane', 'Cytoplasm', 'Vacuole'], 'A', 'A'],
  ];
  const POINTS = { correct: 3, wrong: -1, skipped: 0 };
  const QUIZ_ID = 'demo-quiz';

  function outcome(key, answer) {
    if (!answer) return 'skipped';
    return [...answer].sort().join('') === [...key].sort().join('') ? 'correct' : 'wrong';
  }

  const bank = QUESTIONS.map(([subject, chapter, topic, subtopic, text, opts, key], i) => ({
    id: `demo-q${String(i + 1).padStart(2, '0')}`,
    type: 'MCQ',
    syllabus_tag: subject,
    chapter,
    topic,
    subtopic,
    question_text: text,
    option_a: opts[0],
    option_b: opts[1],
    option_c: opts[2],
    option_d: opts[3],
    correct_option: key[0],
  }));

  const snapshot = QUESTIONS.map(([, , , , text, , key, answer], i) => {
    const result = outcome(key, answer);
    return {
      quiz_id: QUIZ_ID,
      question_bank_id: bank[i].id,
      question_text: text,
      question_type: 'MCQ',
      question_order: i + 1,
      student_answer: answer,
      omr_outcome: result,
      omr_correct_options: key,
      marks_assigned: POINTS[result],
    };
  });

  const score = snapshot.reduce((sum, s) => sum + s.marks_assigned, 0);

  root.QuizReportDemo = {
    result: {
      id: 'demo-result',
      quiz_id: QUIZ_ID,
      student_name: 'Demo Student (sample)',
      admission_number: 'DEMO-0000',
      source: 'omr',
      score,
      max_score: QUESTIONS.length * POINTS.correct,
      total_questions: QUESTIONS.length,
      response_snapshot: snapshot,
      completed_at: '2026-12-15T09:30:00Z',
      quizzes: { id: QUIZ_ID, title: 'Sample Test: Maths and Science' },
    },
    bank,
    layout: { points_correct: POINTS.correct, points_wrong: POINTS.wrong, points_skipped: POINTS.skipped },
    classSection: 'Class 8 - A',
  };
})(typeof window !== 'undefined' ? window : globalThis);
