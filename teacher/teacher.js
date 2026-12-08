const TERM = DB.school.openTerm; // grading period open for encoding ('midterm' | 'final')
const TERM_LABEL = TERM === 'final' ? 'Final' : 'Midterm';
const OTHER = TERM === 'final' ? 'midterm' : 'final';
let gbSubject = null, atSubject = null;

const missing = t => DB.teacherSubjects(t).reduce((n, s) => n + DB.sectionStudents(s.section).filter(st => typeof DB.gradeOf(st.id, s.code)[TERM] !== 'number').length, 0);

function subjectPicker(t, current, fn) {
  return `<div class="seg">${DB.teacherSubjects(t).map(s => `<button class="${s.code === current ? 'active' : ''}" onclick="${fn}('${s.code}')">${esc(s.code)} · ${esc(s.section)}</button>`).join('')}</div>`;
}

const teacherViews = {
  dashboard(t) {
    const subs = DB.teacherSubjects(t);
    const learners = new Set(subs.flatMap(s => DB.sectionStudents(s.section).map(x => x.id))).size;
    const todays = subs.filter(s => s.days.includes(today())).sort((a, b) => a.start.localeCompare(b.start));
    const miss = missing(t);
    return `
      <div class="hero">
        <div>
          <h1>Welcome back, ${esc(firstName(t.name))}</h1>
          <p>${miss ? `${miss} grade entries are still open for ${DB.school.period}.` : `All ${DB.school.period.toLowerCase()} grades are encoded.`} Deadline: December 20.</p>
          <div class="hero-meta"><span>${esc(t.dept)} Department</span>${t.advisory ? `<span>Adviser · ${esc(t.advisory)}</span>` : ''}<span>${esc(t.id)}</span></div>
        </div>
        ${UI.btn('Open gradebook', 'clipboard', "Portal.go('gradebook')")}
      </div>
      <div class="grid grid-4">
        ${UI.stat('layers', 'Classes handled', subs.length, `${new Set(subs.map(s => s.section)).size} section(s)`)}
        ${UI.stat('users', 'Students', learners)}
        ${UI.stat('clipboard', 'Grades to encode', miss, DB.school.period)}
        ${UI.stat('calendar', 'Classes today', todays.length, today())}
      </div>
      <div class="split mt">
        ${UI.card(`Today's classes · ${today()}`, todays.length ? `<ul class="list">${todays.map(s => `
          <li><div class="time-box">${fmtTime(s.start).replace(' ', '<span>')}</span></div>
          <div class="grow"><b>${esc(s.name)}</b><div class="muted small">${esc(s.section)} · ${esc(s.room)}</div></div>
          ${UI.btn('Attendance', 'check', `atSubject='${s.code}';Portal.go('attendance')`, 'btn-sm')}</li>`).join('')}</ul>` : UI.empty('No classes today.'))}
        ${UI.card('Announcements', UI.announcements(DB.data.announcements.filter(a => a.audience !== 'students').slice(0, 3)), `<button class="link" onclick="Portal.go('news')">See all</button>`)}
      </div>`;
  },

  classes(t) {
    return UI.pageHead('My classes', `${esc(DB.school.term)} · ${esc(DB.school.year)}`) + `<div class="grid grid-3">${DB.teacherSubjects(t).map(s => {
      const n = DB.sectionStudents(s.section).length;
      const done = DB.sectionStudents(s.section).filter(st => typeof DB.gradeOf(st.id, s.code)[TERM] === 'number').length;
      return `<div class="card class-card">
        <div class="top"><div><h3>${esc(s.name)}</h3><span class="muted small">${esc(s.code)}</span></div>${UI.pill(s.section, 'brand')}</div>
        <div class="meta"><span>${icon('clock')}${s.days.join(', ')} · ${fmtTime(s.start)}–${fmtTime(s.end)}</span><span>${icon('building')}${esc(s.room)}</span><span>${icon('users')}${n} students</span></div>
        <div><div class="muted small" style="display:flex;justify-content:space-between;margin-bottom:6px"><span>${DB.school.period} grades</span><span class="num">${done}/${n}</span></div><div class="bar"><i style="width:${done / n * 100}%"></i></div></div>
        <div class="actions">${UI.btn('Gradebook', 'clipboard', `gbSubject='${s.code}';Portal.go('gradebook')`, 'btn-sm')}${UI.btn('Attendance', 'check', `atSubject='${s.code}';Portal.go('attendance')`, 'btn-sm btn-ghost')}</div>
      </div>`;
    }).join('')}</div>`;
  },

  gradebook(t) {
    const subs = DB.teacherSubjects(t);
    const s = DB.subject(gbSubject) && subs.includes(DB.subject(gbSubject)) ? DB.subject(gbSubject) : subs[0];
    gbSubject = s.code;
    const rows = DB.sectionStudents(s.section);
    return UI.pageHead('Gradebook', `${esc(s.name)} · ${esc(s.section)} · encoding ${DB.school.period}`,
      UI.btn('Export', 'download', "Portal.toast('Export comes with the database step.')") + UI.btn('Save grades', 'check', 'saveGrades()', 'btn-primary')) + `
      <section class="card flush">
        <div class="toolbar">${subjectPicker(t, s.code, 'pickGb')}<span class="spacer"></span><span class="muted small">Enter 1.0–5.0 (one decimal). ${OTHER === 'final' ? 'Final opens after midterm.' : 'Midterm is locked.'}</span></div>
        <div class="table-wrap"><table class="table" id="gb">
          <thead><tr><th>#</th><th>Student</th><th class="c">Midterm</th><th class="c">Final</th><th class="c">Final grade</th><th>Remarks</th></tr></thead>
          <tbody>${rows.map((st, i) => {
            const g = DB.gradeOf(st.id, s.code), f = finalGrade(g);
            return `<tr data-id="${st.id}"><td class="muted num">${i + 1}</td>
              <td><div class="cell-main"><div class="avatar sm">${esc(initials(st.name))}</div><div><b>${esc(st.name)}</b><span class="num">${esc(st.id)}</span></div></div></td>
              ${['midterm', 'final'].map(k => k === TERM
                ? `<td class="c"><input class="grade-input" inputmode="decimal" maxlength="3" value="${fmtGrade(g[k])}" aria-label="${TERM_LABEL} grade for ${esc(st.name)}" oninput="previewRow(this)"></td>`
                : `<td class="c num">${isNum(g[k]) ? fmtGrade(g[k]) : '—'}</td>`).join('')}
              <td class="c num"><b class="final">${f === null ? '—' : fmtGrade(f)}</b></td><td class="rem">${remPill(g)}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </section>`;
  },

  attendance(t) {
    const subs = DB.teacherSubjects(t);
    const s = subs.find(x => x.code === atSubject) || subs[0];
    atSubject = s.code;
    const key = s.code + ':' + localStamp().slice(0, 10);
    const log = DB.data.attendanceLog[key] || {};
    return UI.pageHead('Attendance', `${esc(s.name)} · ${esc(s.section)} · ${fmtDate(new Date())}`, UI.btn('Mark all present', 'check', 'markAll()') + UI.btn('Save attendance', 'check', 'saveAttendance()', 'btn-primary')) + `
      <section class="card flush">
        <div class="toolbar">${subjectPicker(t, s.code, 'pickAt')}<span class="spacer"></span><span class="muted small">P present · L late · A absent</span></div>
        <div class="table-wrap"><table class="table" id="at"><thead><tr><th>#</th><th>Student</th><th class="c">Status</th></tr></thead><tbody>
        ${DB.sectionStudents(s.section).map((st, i) => `<tr data-id="${st.id}"><td class="muted num">${i + 1}</td>
          <td><div class="cell-main"><div class="avatar sm">${esc(initials(st.name))}</div><b>${esc(st.name)}</b></div></td>
          <td class="c"><div class="attend-btns">${['P', 'L', 'A'].map(k => `<button class="${log[st.id] === k ? 'on-' + k : ''}" data-k="${k}" onclick="setMark(this)" aria-label="${k}">${k}</button>`).join('')}</div></td></tr>`).join('')}
        </tbody></table></div>
      </section>`;
  },

  schedule(t) {
    return scheduleView(t, `${t.dept} Department`);
  },

  advisory(t) {
    if (!t.advisory) return UI.pageHead('Advisory class') + UI.card('No advisory class', UI.empty('You are not assigned as a class adviser this term.'));
    const list = DB.sectionStudents(t.advisory);
    return UI.pageHead('Advisory class', `${esc(t.advisory)} · ${list.length} students`) + `
      <section class="card flush"><div class="table-wrap"><table class="table">
        <thead><tr><th>Student</th><th>Student ID</th><th class="c">GWA so far</th><th class="c">Attendance</th><th>Enrollment</th></tr></thead>
        <tbody>${list.map(st => `<tr><td><div class="cell-main"><div class="avatar sm">${esc(initials(st.name))}</div><b>${esc(st.name)}</b></div></td>
          <td class="num muted">${esc(st.id)}</td><td class="c num"><b>${gwa(st)?.toFixed(2) ?? '—'}</b></td>
          <td class="c num">${(st.attendance.present / st.attendance.days * 100).toFixed(0)}%</td><td>${UI.pill(st.status, UI.tone(st.status))}</td></tr>`).join('')}</tbody>
      </table></div></section>`;
  },

  news(t) {
    return UI.pageHead('Announcements', 'School notices and posts to your classes', UI.btn('Post to class', 'plus', 'postModal()', 'btn-primary')) +
      UI.card('All announcements', UI.announcements(DB.data.announcements.filter(a => a.audience !== 'students')));
  },

  profile(t) {
    return UI.pageHead('My profile') + `<div class="split">
      ${UI.card('Faculty information', `<dl class="kv"><dt>Name</dt><dd>${esc(t.name)}</dd><dt>Employee ID</dt><dd class="num">${esc(t.id)}</dd>
        <dt>Department</dt><dd>${esc(t.dept)}</dd><dt>Advisory</dt><dd>${esc(t.advisory || '—')}</dd><dt>Load</dt><dd>${DB.teacherSubjects(t).length} classes</dd></dl>`)}
      ${UI.card('Security', `<div class="stack" style="gap:10px">${UI.btn('Change password', 'key', "Portal.toast('Password change connects to the database step.')")}${UI.btn('Sign out', 'logout', 'Portal.logout()', 'btn-ghost btn-danger')}</div>`)}
    </div>`;
  },
};

function pickGb(code) { gbSubject = code; Portal.refresh(); }
function pickAt(code) { atSubject = code; Portal.refresh(); }

// College scale: 1.0 (highest) to 5.0, one decimal. Blank = not encoded.
function parseGrade(v) { v = v.trim(); return v === '' ? null : /^[1-5](\.\d)?$/.test(v) && Number(v) <= 5 ? Number(v) : NaN; }
console.assert(parseGrade('1.3') === 1.3 && parseGrade('3') === 3 && parseGrade('') === null && Number.isNaN(parseGrade('5.5')) && Number.isNaN(parseGrade('85')) && Number.isNaN(parseGrade('1.25')), 'parseGrade');
const remPill = g => { const r = remarks(g); return r.text ? UI.pill(r.text, r.tone) : ''; };

function previewRow(input) {
  const tr = input.closest('tr'), g = parseGrade(input.value);
  input.classList.toggle('invalid', Number.isNaN(g));
  const base = { ...DB.gradeOf(tr.dataset.id, gbSubject), [TERM]: Number.isNaN(g) || g === null ? undefined : g };
  const f = finalGrade(base);
  tr.querySelector('.final').textContent = f === null ? '—' : fmtGrade(f);
  tr.querySelector('.rem').innerHTML = remPill(base);
}

function saveGrades() {
  const rows = [...document.querySelectorAll('#gb tbody tr')];
  const parsed = rows.map(tr => [tr.dataset.id, parseGrade(tr.querySelector('input').value)]);
  if (parsed.some(([, g]) => Number.isNaN(g))) return Portal.toast('Fix the highlighted grades first (1.0 to 5.0, one decimal).');
  for (const [id, g] of parsed) {
    const rec = ((DB.data.grades[id] ||= {})[gbSubject] ||= {});
    g === null ? delete rec[TERM] : rec[TERM] = g;
  }
  DB.data.activity.unshift({ date: localStamp().slice(0, 16).replace('T', ' '), who: Portal.user.name, what: `saved ${TERM_LABEL.toLowerCase()} grades for ${gbSubject}` });
  DB.save(); Portal.refresh(); Portal.toast('Grades saved. Students can now see them.');
}

function setMark(btn) {
  btn.parentElement.querySelectorAll('button').forEach(b => b.className = '');
  btn.className = 'on-' + btn.dataset.k;
}
function markAll() { document.querySelectorAll('#at .attend-btns').forEach(g => setMark(g.querySelector('[data-k=P]'))); }
function saveAttendance() {
  const key = atSubject + ':' + localStamp().slice(0, 10), log = {};
  document.querySelectorAll('#at tbody tr').forEach(tr => { const on = tr.querySelector('[class^=on-]'); if (on) log[tr.dataset.id] = on.dataset.k; });
  DB.data.attendanceLog[key] = log;
  DB.save(); Portal.toast(`Attendance saved for ${Object.keys(log).length} students.`);
}

function postModal() {
  const t = Portal.user;
  Portal.modal('Post an announcement', `
    <label class="field">Send to<select class="input" id="ann-to">${[...new Set(DB.teacherSubjects(t).map(s => s.section))].map(s => `<option>${esc(s)}</option>`).join('')}</select></label>
    <label class="field">Title<input class="input" id="ann-title" maxlength="80"></label>
    <label class="field">Message<textarea id="ann-body" maxlength="600"></textarea></label>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="postAnn()">Post</button>`);
}
function postAnn() {
  const title = document.getElementById('ann-title').value.trim(), body = document.getElementById('ann-body').value.trim();
  if (!title || !body) return Portal.toast('Add a title and a message.');
  DB.data.announcements.unshift({ id: Date.now(), date: localStamp(), audience: 'students', author: `${Portal.user.name} · ${document.getElementById('ann-to').value}`, title, body });
  DB.save(); Portal.closeModal(); Portal.refresh(); Portal.toast('Announcement posted.');
}

Portal.start({
  role: 'teacher',
  title: 'Faculty Portal',
  eyebrow: 'For teaching staff',
  tagline: 'Encode grades, take attendance and keep your advisory class on track.',
  features: [['clipboard', 'Gradebook with automatic final grades'], ['check', 'Daily attendance per class'], ['users', 'Advisory class overview'], ['megaphone', 'Post announcements to your sections']],
  roleIcon: 'book',
  audience: 'teachers',
  idLabel: 'Employee ID',
  idPlaceholder: 'e.g. T-1001',
  searchHint: 'Search students, classes…',
  demo: [{ id: 'T-1001', password: 'teacher123', label: 'Computer Science · Bautista' }, { id: 'T-1002', password: 'teacher123', label: 'Architecture · Alcala' }],
  findUser: id => DB.teacher(id),
  authenticate: (id, pw) => { const t = DB.teacher(id.toUpperCase()); return t && t.password === pw && t.status === 'Active' ? t : null; },
  subtitle: t => `${t.dept} · ${t.id}`,
  nav: [
    { id: 'dashboard', label: 'Dashboard', icon: 'home', section: 'Overview' },
    { id: 'classes', label: 'My classes', icon: 'layers', section: 'Teaching' },
    { id: 'gradebook', label: 'Gradebook', icon: 'clipboard', section: 'Teaching', badge: t => missing(t) || '' },
    { id: 'attendance', label: 'Attendance', icon: 'check', section: 'Teaching' },
    { id: 'schedule', label: 'Schedule', icon: 'calendar', section: 'Teaching' },
    { id: 'advisory', label: 'Advisory class', icon: 'users', section: 'Teaching' },
    { id: 'news', label: 'Announcements', icon: 'megaphone', section: 'School' },
    { id: 'profile', label: 'Profile', icon: 'user', section: 'School' },
  ],
  views: teacherViews,
});
