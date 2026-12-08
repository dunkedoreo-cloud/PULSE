// Mock data shared by the three portals, modelled on a college: semesters, Midterm and Final grades
// on the 1.0–5.0 scale, credit units and a units-weighted GWA.
// shortcut: lives in localStorage with demo passwords; replace with the real database + server auth in the database step.

// Colleges and undergraduate programs, from universityofbohol.edu.ph/programs-offered (Dec 2026).
// years = length of the program; Architecture runs to 5th Year.
const PROGRAMS = [
  ['College of Arts, Sciences, and Education', [
    ['BS Psychology', 4], ['BA English Language Studies', 4], ['BA Political Science', 4], ['BA Philosophy', 4],
    ['Bachelor of Secondary Education major in English', 4], ['Bachelor of Secondary Education major in Filipino', 4],
    ['Bachelor of Secondary Education major in Mathematics', 4], ['Bachelor of Secondary Education major in Social Studies', 4],
    ['Bachelor of Secondary Education major in Science', 4], ['Bachelor of Elementary Education', 4], ['Bachelor of Early Childhood Education', 4],
    ['Bachelor of Special Needs Education (Generalist)', 4], ['Bachelor of Physical Education', 4], ['Bachelor of Culture and Arts Education', 4]]],
  ['College of Business and Accountancy', [
    ['BS Accountancy', 4], ['BSBA major in Marketing Management', 4], ['BSBA major in Financial Management', 4],
    ['BSBA major in Operations Management', 4], ['BSBA major in Human Resource Development Management', 4]]],
  ['College of Engineering, Technology, Architecture, and Fine Arts', [
    ['BS Civil Engineering – Structural', 4], ['BS Civil Engineering – Water Resources', 4], ['BS Geodetic Engineering', 4],
    ['BS Electronics Engineering', 4], ['BS Electrical Engineering', 4], ['BS Industrial Engineering', 4], ['BS Mechanical Engineering', 4],
    ['BS Computer Engineering', 4], ['BS Computer Science', 4], ['BS Aircraft Maintenance Technology', 4],
    ['Associate in Aircraft Maintenance Technology', 2], ['BS Architecture', 5], ['BFA major in Visual Communication/Advertising', 4]]],
  ['College of Hospitality Management, Tourism, and Nutrition', [['BS Hospitality Management', 4], ['BS Tourism Management', 4], ['BS Nutrition and Dietetics', 4]]],
  ['College of Allied Health Sciences', [['BS Nursing', 4], ['BS Midwifery', 4]]],
  ['College of Physical Therapy and Occupational Therapy', [['BS Physical Therapy', 4], ['BS Occupational Therapy', 4]]],
  ['College of Pharmacy', [['BS Pharmacy', 4]]],
  ['College of Criminal Justice', [['BS Criminology', 4]]],
];
// Undergraduate departments, in the order of universityofbohol.edu.ph/colleges-and-departments (Dec 2026).
// Law, Graduate School and basic education are left out: they do not use 1st–5th year levels.
const DEPARTMENTS = ['College of Business and Accountancy', 'College of Engineering, Technology, Architecture, and Fine Arts',
  'College of Arts, Sciences, and Education', 'College of Criminal Justice', 'College of Hospitality Management, Tourism, and Nutrition',
  'College of Allied Health Sciences', 'College of Physical Therapy and Occupational Therapy', 'College of Pharmacy'];
const deptPrograms = dept => PROGRAMS.find(([c]) => c === dept)?.[1] || [];
console.assert(DEPARTMENTS.every(d => deptPrograms(d).length) && deptPrograms('College of Pharmacy').length === 1, 'every department has programs');
// Student IDs: groups of digits joined by dashes. Covers the current 2026-10021 and older formats like 24-0419-773.
const STUDENT_ID = /^\d{2,4}(?:-\d{2,6}){1,3}$/;
const STUDENT_ID_MSG = 'Student ID must be numbers separated by dashes, like 2026-10021 or 24-0419-773.';
console.assert(['2026-10021', '24-0419-773', '2019-0042', '18-12-3456'].every(x => STUDENT_ID.test(x)) && !['202610021', '2026-', 'ab-1234', '2026--10021', '2026-10021 '].some(x => STUDENT_ID.test(x)), 'STUDENT_ID');
const YEAR_LEVELS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];
const programYears = name => PROGRAMS.flatMap(([, list]) => list).find(([p]) => p === name)?.[1] || 4;
const programCollege = name => PROGRAMS.find(([, list]) => list.some(([p]) => p === name))?.[0] || '';

// firstname.lastname@domain, e.g. 'Juan Miguel A. Dela Cruz' -> juan.delacruz@...
function emailFor(name, domain) {
  const w = name.split(' '), mi = w.findIndex(x => /^[A-Z]\.$/.test(x));
  const last = (mi >= 0 ? w.slice(mi + 1) : w.slice(-1)).join('');
  return `${w[0]}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + '@' + domain;
}

const SEED = (() => {
  const school = {
    name: 'University of Bohol',
    short: 'UB',
    year: 'A.Y. 2026–2027',
    term: '1st Semester',
    currentTerm: '2026-1',
    openTerm: 'midterm', // grading period instructors are encoding now: 'midterm' or 'final'
    period: 'Midterm',
    address: 'Tagbilaran City, Bohol',
    domain: 'universityofbohol.edu.ph',
  };

  const terms = [
    { id: '2026-1', label: '1st Semester, A.Y. 2026–2027' },
    { id: '2025-2', label: '2nd Semester, A.Y. 2025–2026' },
  ];

  // Demo instructors (fictional), shown as "Last, First M." like the registrar's grade sheet.
  const teachers = [
    { id: 'T-1001', email: 'ramon.bautista@universityofbohol.edu.ph', password: 'teacher123', name: 'Bautista, Ramon S.', dept: 'Computer Science', advisory: 'BSCS 3A', status: 'Active' },
    { id: 'T-1002', email: 'lourdes.alcala@universityofbohol.edu.ph', password: 'teacher123', name: 'Alcala, Lourdes P.', dept: 'Architecture', advisory: 'BSARCH 5A', status: 'Active' },
    { id: 'T-1003', email: 'jose.galang@universityofbohol.edu.ph', password: 'teacher123', name: 'Galang, Jose R.', dept: 'Mathematics', advisory: '', status: 'Active' },
    { id: 'T-1004', email: 'teresa.villareal@universityofbohol.edu.ph', password: 'teacher123', name: 'Villareal, Teresa M.', dept: 'General Education', advisory: '', status: 'Active' },
  ];

  const admins = [
    { id: 'ADM-01', email: 'angel.mae@universityofbohol.edu.ph', password: 'admin123', name: 'Elena M. Cortes', title: 'University Registrar', status: 'Active' },
  ];

  const sections = {
    'BSCS 3A': { year: '3rd Year', program: 'BS Computer Science' },
    'BSARCH 5A': { year: '5th Year', program: 'BS Architecture' },
  };

  const S = (code, name, units, teacher, section, term, days = [], start = '', end = '', room = '') => ({ code, name, units, teacher, section, term, days, start, end, room });
  const subjects = [
    // BSCS 3A · 1st Semester 2026–2027 (current)
    S('CS 311A', 'Automata Theory and Formal Languages', 3, 'T-1001', 'BSCS 3A', '2026-1', ['Mon', 'Wed'], '08:00', '09:30', 'Lecture Room 302'),
    S('CS 312A', 'Software Engineering 1', 3, 'T-1003', 'BSCS 3A', '2026-1', ['Mon', 'Wed'], '10:00', '11:30', 'Lecture Room 304'),
    S('CS 313A Lab', 'Programming Languages Lab', 1, 'T-1001', 'BSCS 3A', '2026-1', ['Fri'], '13:00', '16:00', 'Computer Lab 1'),
    S('CS 313A Lec', 'Programming Languages Lec', 2, 'T-1001', 'BSCS 3A', '2026-1', ['Tue', 'Thu'], '08:00', '09:30', 'Lecture Room 301'),
    S('CSE 314T Lab', 'CS Elective 1 Lab', 1, 'T-1003', 'BSCS 3A', '2026-1', ['Sat'], '08:30', '11:30', 'Computer Lab 2'),
    S('CSE 314T Lec', 'CS Elective 1 Lec', 2, 'T-1003', 'BSCS 3A', '2026-1', ['Tue', 'Thu'], '13:30', '15:00', 'Lecture Room 303'),
    S('CSR 315', 'Methods of Research', 2, 'T-1004', 'BSCS 3A', '2026-1', ['Mon', 'Wed'], '13:30', '15:00', 'Lecture Room 205'),
    S('EM 224N', 'Engineering Data Analysis', 3, 'T-1003', 'BSCS 3A', '2026-1', ['Fri'], '08:00', '11:00', 'Lecture Room 201'),
    S('Ethics', 'Ethics', 3, 'T-1004', 'BSCS 3A', '2026-1', ['Tue', 'Thu'], '10:00', '11:30', 'Lecture Room 108'),
    // BSARCH 5A · 1st Semester 2026–2027 (current)
    S('ARCH 511', 'Architectural Design 9', 5, 'T-1002', 'BSARCH 5A', '2026-1', ['Mon', 'Wed'], '13:00', '17:00', 'Design Studio 2'),
    S('ARCH 512', 'Professional Practice 2', 3, 'T-1002', 'BSARCH 5A', '2026-1', ['Tue', 'Thu'], '08:00', '09:30', 'Lecture Room 401'),
    S('ARCH 513', 'Planning 2: Urban Design', 3, 'T-1002', 'BSARCH 5A', '2026-1', ['Tue', 'Thu'], '10:00', '11:30', 'Lecture Room 402'),
    S('ARCH 514', 'Housing', 3, 'T-1003', 'BSARCH 5A', '2026-1', ['Fri'], '08:00', '11:00', 'Lecture Room 403'),
    S('ARCH 515', 'Architectural Research Methods', 2, 'T-1004', 'BSARCH 5A', '2026-1', ['Sat'], '08:00', '10:00', 'Lecture Room 404'),
    // Completed: 2nd Semester 2025–2026
    S('CS 221', 'Object-Oriented Programming', 3, 'T-1001', 'BSCS 3A', '2025-2'),
    S('CS 222', 'Discrete Structures 2', 3, 'T-1003', 'BSCS 3A', '2025-2'),
    S('CS 223', 'Information Management', 3, 'T-1001', 'BSCS 3A', '2025-2'),
    S('GE 106', 'Art Appreciation', 3, 'T-1004', 'BSCS 3A', '2025-2'),
    S('PE 4', 'Physical Activities Towards Health and Fitness 4', 2, 'T-1004', 'BSCS 3A', '2025-2'),
    S('ARCH 421', 'Architectural Design 8', 5, 'T-1002', 'BSARCH 5A', '2025-2'),
    S('ARCH 422', 'Building Utilities 3', 3, 'T-1003', 'BSARCH 5A', '2025-2'),
    S('ARCH 423', 'Professional Practice 1', 3, 'T-1002', 'BSARCH 5A', '2025-2'),
    S('ARCH 424', 'Specifications Writing', 2, 'T-1004', 'BSARCH 5A', '2025-2'),
  ];

  const roster = {
    'BSCS 3A': ['Juan Miguel A. Dela Cruz', 'Andrea L. Villanueva', 'Carlo P. Mendoza', 'Bea Marie S. Ocampo', 'Daniel R. Tan', 'Francine G. Lim', 'Gabriel T. Ramos', 'Hannah C. Uy', 'Ivan J. Navarro', 'Kristine A. Flores'],
    'BSARCH 5A': ['Maria Clara S. Santos', 'Paolo M. Garcia', 'Patricia D. Reyes', 'Rafael B. Castillo', 'Sofia N. Aquino', 'Tristan E. Morales', 'Vanessa K. Domingo', 'Wesley F. Bautista'],
  };

  const POINTS = [1.0, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.5, 2.7, 3.0];
  const students = [];
  const grades = {};
  let n = 0;
  for (const [section, names] of Object.entries(roster)) {
    for (const name of names) {
      n++;
      const absent = n % 4;
      const id = `${section === 'BSCS 3A' ? '2024' : '2022'}-${String(10000 + n * 137).slice(-5)}`;
      students.push({
        id, name,
        // Only the two demo accounts start with a password; everyone else sets one up on first sign-in.
        ...(n === 1 || n === 11 ? { password: 'student123' } : {}),
        ...sections[section],
        section,
        status: n % 7 === 0 ? 'Pending' : 'Enrolled',
        email: emailFor(name, school.domain),
        guardian: 'Parent / Guardian of ' + name.split(' ')[0],
        contact: '0917-' + String(200 + n * 37).padStart(3, '0') + '-' + String(1000 + n * 413).slice(-4),
        address: ['Poblacion I', 'Dao', 'Cogon', 'Mansasa'][n % 4] + ', Tagbilaran City',
        attendance: { days: 68, present: 68 - absent, absent, tardy: n % 3 },
      });
      grades[id] = {};
      subjects.filter(s => s.section === section).forEach((s, i) => {
        const p = k => POINTS[(n * 5 + i * 3 + k) % POINTS.length];
        if (s.term !== school.currentTerm) grades[id][s.code] = { midterm: p(0), final: p(1) };
        else if (section === 'BSCS 3A' && i % 4 !== 3) grades[id][s.code] = { midterm: p(0) }; // BSARCH 5A midterms still to be encoded
      });
    }
  }
  // One conditional grade cleared by re-examination, to show the Re-exam column.
  grades[students[0].id]['CS 222'] = { midterm: 3.2, final: 3.6, reexam: 3.0 };

  const announcements = [
    { id: 1, date: '2026-12-05', audience: 'all', author: 'Office of the University Registrar', title: 'Midterm examinations', body: 'Midterm examinations run from December 14 to 17. Check your class schedule for your exam rooms.' },
    { id: 2, date: '2026-12-02', audience: 'students', author: 'Office of the University Registrar', title: 'Midterm grades release', body: 'Midterm grades will be viewable in PULSE once your instructors have encoded them.' },
    { id: 3, date: '2026-11-28', audience: 'teachers', author: 'Office of Academic Affairs', title: 'Midterm grade encoding deadline', body: 'All midterm grades must be encoded by December 20, 5:00 PM.' },
    { id: 4, date: '2026-11-20', audience: 'all', author: 'Office of Student Affairs', title: 'Christmas break', body: 'Classes resume on January 5, 2027.' },
  ];

  const events = [
    { date: '2026-12-14', end: '2026-12-17', title: 'Midterm examinations' },
    { date: '2026-12-20', title: 'Midterm grade encoding deadline' },
    { date: '2026-12-21', title: 'Christmas break begins' },
    { date: '2027-01-05', title: 'Classes resume' },
  ];

  const applications = [
    { id: 'APP-2027-014', name: 'Lea Marie T. Cabrera', grade: '1st Year', track: 'BS Accountancy', date: '2026-12-04', status: 'Pending' },
    { id: 'APP-2027-013', name: 'Noel J. Dizon', grade: '1st Year', track: 'BS Computer Science', date: '2026-12-03', status: 'Pending' },
    { id: 'APP-2027-012', name: 'Joanna P. Velasco', grade: '1st Year', track: 'BS Nursing', date: '2026-12-01', status: 'Approved' },
    { id: 'APP-2027-011', name: 'Marco A. Salazar', grade: '2nd Year (transferee)', track: 'BS Architecture', date: '2026-11-29', status: 'Pending' },
    { id: 'APP-2027-010', name: 'Rina C. Yap', grade: '1st Year', track: 'BS Civil Engineering – Structural', date: '2026-11-27', status: 'Declined' },
  ];

  const activity = [
    { date: '2026-12-08 09:12', who: 'Bautista, Ramon S.', what: 'encoded midterm grades for CS 311A · BSCS 3A' },
    { date: '2026-12-07 16:40', who: 'Elena M. Cortes', what: 'approved application APP-2027-012' },
    { date: '2026-12-07 10:05', who: 'Alcala, Lourdes P.', what: 'recorded attendance for ARCH 512 · BSARCH 5A' },
    { date: '2026-12-06 14:22', who: 'Elena M. Cortes', what: 'posted announcement “Midterm examinations”' },
  ];

  return { school, terms, teachers, admins, students, subjects, grades, announcements, events, applications, activity, attendanceLog: {} };
})();

const DB = {
  data: structuredClone(SEED), // placeholder for the self-checks below; Supa.loadPublic()/load() replace it from the database
  // Class posts belong to one section (older posts keep it in the author: "Name · Section").
  annSection: a => a.section || (a.audience === 'students' && a.author.includes(' · ') ? a.author.split(' · ').pop() : ''),
  // Announcements a user may see, newest first: students get school posts + their own section's class posts,
  // teachers get staff/school posts + what they posted, admins see everything.
  feedFor(u) {
    const role = 'dept' in u ? 'teacher' : 'section' in u ? 'student' : 'admin';
    return this.data.announcements.filter(a => role === 'admin' ? true
      : role === 'teacher' ? a.audience !== 'students' || a.by === u.id || a.author.startsWith(u.name + ' · ')
      : a.audience !== 'teachers' && (!this.annSection(a) || this.annSection(a) === u.section))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id);
  },
  save() { return Supa.save(); }, // resolves false (and shows why) if the database refused the change
  get school() { return this.data.school; },
  get current() { return this.data.school.currentTerm; },
  termLabel(id) { return this.data.terms.find(t => t.id === id)?.label || id; },
  student(id) { return this.data.students.find(s => s.id === id); },
  studentByEmail(email) { return this.data.students.find(s => s.email.toLowerCase() === email.toLowerCase()); },
  teacher(id) { return this.data.teachers.find(t => t.id === id); },
  subject(code) { return this.data.subjects.find(s => s.code === code); },
  sectionStudents(section) { return this.data.students.filter(s => s.section === section); },
  studentSubjects(st, term = this.current) { return this.data.subjects.filter(s => s.section === st.section && s.term === term); },
  teacherSubjects(t) { return this.data.subjects.filter(s => s.teacher === t.id && s.term === this.current); },
  // Grades are stored per school term, so a subject code reused in a later term keeps its own grades.
  gkey: (code, term = DB.current) => `${code}|${term}`,
  gradeOf(studentId, code, term = this.current) { return (this.data.grades[studentId] || {})[this.gkey(code, term)] || {}; },
};

// ---------- Grades: 1.0 (highest) to 3.0 (passing); above 3.0 needs re-exam; 5.0 failed ----------
const isNum = v => typeof v === 'number' && !Number.isNaN(v);
const TERMS = [['midterm', 'Midterm'], ['final', 'Final']];
const fmtGrade = v => isNum(v) ? v.toFixed(1) : '';

// Final grade = average of Midterm and Final grades, rounded to one decimal.
// shortcut: equal weights; change here if the registrar uses a different formula.
function finalGrade(g) {
  return isNum(g.midterm) && isNum(g.final) ? Math.round((g.midterm + g.final) / 2 * 10) / 10 : null;
}
// Grade that counts: a conditional final grade is replaced by the re-exam result.
function ratedGrade(g) {
  const f = finalGrade(g);
  return f !== null && f > 3 && f < 5 && isNum(g.reexam) ? g.reexam : f;
}
function remarks(g) {
  const f = finalGrade(g);
  if (f === null) return { text: isNum(g.midterm) ? 'In progress' : '', tone: 'neutral' };
  if (f <= 3) return { text: 'Passed', tone: 'ok' };
  if (f < 5) return isNum(g.reexam) ? (g.reexam <= 3 ? { text: 'Passed (re-exam)', tone: 'ok' } : { text: 'Failed', tone: 'bad' }) : { text: 'For re-exam', tone: 'warn' };
  return { text: 'Failed', tone: 'bad' };
}
// Units-weighted average. For a finished semester it uses rated final grades; while the semester runs
// it uses the latest encoded grading period (Final, else Midterm).
function gwa(st, term = DB.current) {
  const pick = g => ratedGrade(g) ?? (isNum(g.final) ? g.final : g.midterm);
  const rows = DB.studentSubjects(st, term).map(s => [s.units, pick(DB.gradeOf(st.id, s.code, s.term))]).filter(([, v]) => isNum(v));
  const units = rows.reduce((a, [u]) => a + u, 0);
  return units ? Math.round(rows.reduce((a, [u, v]) => a + u * v, 0) / units * 100) / 100 : null;
}

// Local wall-clock time as 'YYYY-MM-DDTHH:MM:SS' (toISOString alone is UTC, 8 hours off in PH).
const localStamp = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 19); };
const fmtDate = d => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const fmtTime = t => { const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const initials = name => name.replace(/^(Engr|Prof|Mr|Ms|Mrs|Dr)\.\s*/, '').split(' ').filter(w => /^[A-Z]/.test(w)).map(w => w[0]).slice(0, 2).join('');
const firstName = name => name.includes(',') ? name.split(',')[1].trim().split(' ')[0] : name.split(' ')[0];

// Self-check for the grade maths (runs once, logs only on failure).
console.assert(
  finalGrade({ midterm: 1.3, final: 1.6 }) === 1.5 && finalGrade({ midterm: 1.3 }) === null
  && ratedGrade({ midterm: 3.2, final: 3.6, reexam: 3.0 }) === 3 && remarks({ midterm: 3.2, final: 3.6 }).text === 'For re-exam'
  && remarks({ midterm: 5, final: 5 }).text === 'Failed' && remarks({ midterm: 1.0, final: 1.2 }).text === 'Passed'
  && programYears('BS Architecture') === 5 && programYears('BS Computer Science') === 4,
  'grade helpers broken');

console.assert((() => {
  const keep = DB.data.announcements;
  DB.data.announcements = [
    { id: 1, date: '2026-12-01', audience: 'all', author: 'Registrar', title: 'a', body: '' },
    { id: 2, date: '2026-12-02', audience: 'students', author: 'Alcala, Lourdes P. · BSARCH 5A', title: 'b', body: '' },
    { id: 3, date: '2026-12-03', audience: 'students', section: 'BSCS 3A', by: 'T-1001', author: 'Bautista, Ramon S. · BSCS 3A', title: 'c', body: '' },
    { id: 4, date: '2026-12-04', audience: 'teachers', author: 'Academic Affairs', title: 'd', body: '' }];
  const ids = u => DB.feedFor(u).map(a => a.id).join();
  const ok = ids({ id: 's', section: 'BSCS 3A' }) === '3,1' && ids({ id: 's', section: 'BSARCH 5A' }) === '2,1'
    && ids({ id: 'T-1001', name: 'Bautista, Ramon S.', dept: 'CS' }) === '4,3,1' && ids({ id: 'ADM' }) === '4,3,2,1';
  DB.data.announcements = keep;
  return ok;
})(), 'feedFor');
