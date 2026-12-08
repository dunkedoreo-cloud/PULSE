// Mock data shared by the three portals.
// shortcut: lives in localStorage with plain-text demo passwords; replace with the real database + server auth in the database step.
const DB_KEY = 'pulse.db.v2';

// firstname.lastname@domain, e.g. 'Juan Miguel A. Dela Cruz' -> juan.delacruz@...
function emailFor(name, domain) {
  const w = name.split(' '), mi = w.findIndex(x => /^[A-Z]\.$/.test(x));
  const last = (mi >= 0 ? w.slice(mi + 1) : w.slice(-1)).join('');
  return `${w[0]}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + '@' + domain;
}

const SEED = (() => {
  const school = {
    name: 'Northfield Integrated High School',
    short: 'NIHS',
    year: 'S.Y. 2026–2027',
    term: '1st Semester',
    period: '2nd Quarter',
    address: 'Placeholder Street, Sample City',
    domain: 'universityofbohol.edu.ph',
  };

  const teachers = [
    { id: 'T-1001', password: 'teacher123', name: 'Engr. Ramon S. Bautista', dept: 'Mathematics', advisory: '12-Archimedes', status: 'Active' },
    { id: 'T-1002', password: 'teacher123', name: 'Prof. Lourdes Alcala', dept: 'Science', advisory: '10-Rizal', status: 'Active' },
    { id: 'T-1003', password: 'teacher123', name: 'Mr. Jose Galang', dept: 'English', advisory: '', status: 'Active' },
  ];

  const admins = [
    { id: 'ADM-01', password: 'admin123', name: 'Elena M. Cortes', title: 'School Registrar', status: 'Active' },
  ];

  const subjects = [
    { code: 'PRECAL', name: 'Pre-Calculus', teacher: 'T-1001', section: '12-Archimedes', days: ['Mon', 'Wed'], start: '07:30', end: '09:30', room: 'Science Lab 3' },
    { code: 'PHYS1', name: 'General Physics 1', teacher: 'T-1002', section: '12-Archimedes', days: ['Mon', 'Wed'], start: '09:45', end: '11:45', room: 'Physics Lab A' },
    { code: 'ORALCOM', name: 'Oral Communication', teacher: 'T-1003', section: '12-Archimedes', days: ['Tue', 'Thu'], start: '07:30', end: '09:30', room: 'AVR 1' },
    { code: 'EMPOW', name: 'Empowerment Technologies', teacher: 'T-1002', section: '12-Archimedes', days: ['Tue', 'Thu'], start: '13:00', end: '15:00', room: 'Computer Lab 5' },
    { code: 'PEH1', name: 'PE and Health 1', teacher: 'T-1003', section: '12-Archimedes', days: ['Fri'], start: '08:00', end: '10:00', room: 'Gymnasium' },
    { code: 'MATH10', name: 'Mathematics 10', teacher: 'T-1001', section: '10-Rizal', days: ['Mon', 'Wed', 'Fri'], start: '13:00', end: '14:00', room: 'Room 204' },
    { code: 'SCI10', name: 'Science 10', teacher: 'T-1002', section: '10-Rizal', days: ['Tue', 'Thu'], start: '09:45', end: '11:15', room: 'Bio Lab 2' },
    { code: 'ENG10', name: 'English 10', teacher: 'T-1003', section: '10-Rizal', days: ['Mon', 'Wed'], start: '07:30', end: '09:00', room: 'Room 204' },
  ];

  const roster = {
    '12-Archimedes': ['Juan Miguel A. Dela Cruz', 'Andrea L. Villanueva', 'Carlo P. Mendoza', 'Bea Marie S. Ocampo', 'Daniel R. Tan', 'Francine G. Lim', 'Gabriel T. Ramos', 'Hannah C. Uy', 'Ivan J. Navarro', 'Kristine A. Flores'],
    '10-Rizal': ['Maria Clara S. Santos', 'Paolo M. Garcia', 'Patricia D. Reyes', 'Rafael B. Castillo', 'Sofia N. Aquino', 'Tristan E. Morales', 'Vanessa K. Domingo', 'Wesley F. Bautista'],
  };

  const students = [];
  const grades = {};
  let n = 0;
  for (const [section, names] of Object.entries(roster)) {
    for (const name of names) {
      n++;
      const id = String(109283746500 + n);
      const g12 = section.startsWith('12');
      const absent = n % 4;
      students.push({
        id, name,
        // Only the two demo accounts start with a password; everyone else sets one up on first sign-in.
        ...(n === 1 || n === 11 ? { password: 'student123' } : {}),
        grade: g12 ? 'Grade 12' : 'Grade 10',
        section,
        strand: g12 ? 'STEM' : 'Junior High',
        status: n % 7 === 0 ? 'Pending' : 'Enrolled',
        email: emailFor(name, school.domain),
        guardian: 'Parent / Guardian of ' + name.split(' ')[0],
        contact: '0917-' + String(200 + n * 37).padStart(3, '0') + '-' + String(1000 + n * 413).slice(-4),
        address: ['Poblacion I', 'San Isidro', 'Bagong Silang', 'Santa Cruz'][n % 4] + ', Sample City',
        attendance: { days: 68, present: 68 - absent, absent, tardy: n % 3 },
        assessment: g12 ? 12300 : 9800,
        payments: [
          { date: '2026-06-10', ref: 'OR-' + (40210 + n), desc: 'Enrollment down payment', amount: 5000 },
          { date: '2026-09-02', ref: 'OR-' + (41580 + n), desc: 'Prelim installment', amount: g12 ? 3000 : 2500 },
        ],
      });
      grades[id] = {};
      subjects.filter(s => s.section === section).forEach((s, i) => {
        const base = 84 + ((n * 7 + i * 5) % 13);
        // Grade 10 Q2 is left open so the teacher gradebook has work to show.
        grades[id][s.code] = g12 ? { q1: base, q2: Math.min(99, base + ((n + i) % 4)) } : { q1: base };
      });
    }
  }

  const announcements = [
    { id: 1, date: '2026-12-05', audience: 'all', author: 'Office of the Principal', title: 'Second quarter examinations', body: 'Examinations run from December 14 to 17. Review schedules are posted per section.' },
    { id: 2, date: '2026-12-02', audience: 'students', author: 'Registrar', title: 'Report card release', body: 'Second quarter report cards are available in the portal once all grades are encoded.' },
    { id: 3, date: '2026-11-28', audience: 'teachers', author: 'Academic Coordinator', title: 'Grade encoding deadline', body: 'All second quarter grades must be submitted by December 20, 5:00 PM.' },
    { id: 4, date: '2026-11-20', audience: 'all', author: 'Student Affairs', title: 'Christmas break', body: 'Classes resume on January 5, 2027.' },
  ];

  const events = [
    { date: '2026-12-14', end: '2026-12-17', title: 'Second quarter examinations' },
    { date: '2026-12-20', title: 'Christmas break begins' },
    { date: '2027-01-05', title: 'Classes resume' },
  ];

  const applications = [
    { id: 'APP-2027-014', name: 'Lea Marie T. Cabrera', grade: 'Grade 11', track: 'ABM', date: '2026-12-04', status: 'Pending' },
    { id: 'APP-2027-013', name: 'Noel J. Dizon', grade: 'Grade 7', track: 'Junior High', date: '2026-12-03', status: 'Pending' },
    { id: 'APP-2027-012', name: 'Joanna P. Velasco', grade: 'Grade 11', track: 'STEM', date: '2026-12-01', status: 'Approved' },
    { id: 'APP-2027-011', name: 'Marco A. Salazar', grade: 'Grade 9', track: 'Junior High', date: '2026-11-29', status: 'Pending' },
    { id: 'APP-2027-010', name: 'Rina C. Yap', grade: 'Grade 11', track: 'HUMSS', date: '2026-11-27', status: 'Declined' },
  ];

  const activity = [
    { date: '2026-12-08 09:12', who: 'Engr. Ramon S. Bautista', what: 'submitted Q2 grades for PRECAL · 12-Archimedes' },
    { date: '2026-12-07 16:40', who: 'Elena M. Cortes', what: 'approved application APP-2027-012' },
    { date: '2026-12-07 10:05', who: 'Prof. Lourdes Alcala', what: 'recorded attendance for SCI10 · 10-Rizal' },
    { date: '2026-12-06 14:22', who: 'Elena M. Cortes', what: 'posted announcement “Second quarter examinations”' },
  ];

  return { school, teachers, admins, students, subjects, grades, announcements, events, applications, activity, attendanceLog: {} };
})();

const DB = {
  data: (() => { try { return JSON.parse(localStorage.getItem(DB_KEY)) || structuredClone(SEED); } catch { return structuredClone(SEED); } })(),
  save() { try { localStorage.setItem(DB_KEY, JSON.stringify(this.data)); } catch { /* storage blocked: changes last for this visit only */ } },
  reset() { try { localStorage.removeItem(DB_KEY); } catch {} location.reload(); },
  get school() { return this.data.school; },
  student(id) { return this.data.students.find(s => s.id === id); },
  studentByEmail(email) { return this.data.students.find(s => s.email.toLowerCase() === email.toLowerCase()); },
  teacher(id) { return this.data.teachers.find(t => t.id === id); },
  subject(code) { return this.data.subjects.find(s => s.code === code); },
  sectionStudents(section) { return this.data.students.filter(s => s.section === section); },
  studentSubjects(st) { return this.data.subjects.filter(s => s.section === st.section); },
  teacherSubjects(t) { return this.data.subjects.filter(s => s.teacher === t.id); },
  gradeOf(studentId, code) { return (this.data.grades[studentId] || {})[code] || {}; },
  paid(st) { return st.payments.reduce((a, p) => a + p.amount, 0); },
};

// Average of the quarters that have a grade; blank until at least one exists.
function finalGrade(g) {
  const q = ['q1', 'q2', 'q3', 'q4'].map(k => g[k]).filter(v => typeof v === 'number');
  return q.length ? Math.round(q.reduce((a, b) => a + b, 0) / q.length) : null;
}

function generalAverage(st) {
  const f = DB.studentSubjects(st).map(s => finalGrade(DB.gradeOf(st.id, s.code))).filter(v => v !== null);
  return f.length ? (f.reduce((a, b) => a + b, 0) / f.length).toFixed(2) : '—';
}

function descriptor(g) {
  if (g === null) return '';
  if (g >= 90) return 'Outstanding';
  if (g >= 85) return 'Very Satisfactory';
  if (g >= 80) return 'Satisfactory';
  if (g >= 75) return 'Fairly Satisfactory';
  return 'Did Not Meet Expectations';
}

// Local wall-clock time as 'YYYY-MM-DDTHH:MM:SS' (toISOString alone is UTC, 8 hours off in PH).
const localStamp = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 19); };
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 });
const fmtDate = d => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const fmtTime = t => { const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const initials = name => name.replace(/^(Engr|Prof|Mr|Ms|Mrs|Dr)\.\s*/, '').split(' ').filter(w => /^[A-Z]/.test(w)).map(w => w[0]).slice(0, 2).join('');

// Self-check for the grade maths (runs once, logs only on failure).
console.assert(finalGrade({ q1: 90, q2: 93 }) === 92 && finalGrade({}) === null && descriptor(74) === 'Did Not Meet Expectations', 'grade helpers broken');
