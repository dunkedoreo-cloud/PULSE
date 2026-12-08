let gradeTerm = null, annFilter = 'all';
const daysFrom = d => Math.round((new Date(d) - new Date(localStamp().slice(0, 10))) / 864e5);
function infoRow(ic, label, value) {
  return `<div class="info-row"><span class="info-ic">${icon(ic)}</span><div><span>${esc(label)}</span><b>${value ? esc(value) : '<em class="muted">Not provided</em>'}</b></div></div>`;
}

const UNI_EMAIL = /^[a-z0-9._%+-]+@universityofbohol\.edu\.ph$/i;
console.assert(UNI_EMAIL.test('juan.delacruz@universityofbohol.edu.ph') && !UNI_EMAIL.test('juan@gmail.com') && !UNI_EMAIL.test('x@universityofbohol.edu.ph.evil.com'), 'email rule broken');

function pwModal() {
  Portal.modal('Change password', `
    <label class="field">Current password<input class="input" type="password" id="pw-cur" autocomplete="current-password"></label>
    <label class="field">New password<input class="input" type="password" id="pw-new" autocomplete="new-password"></label>
    <ul class="pw-rules">${PW_RULES.map(([, t]) => `<li>${icon('check')}${t}</li>`).join('')}</ul>
    <label class="field">Confirm new password<input class="input" type="password" id="pw-conf" autocomplete="new-password"></label>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="changePw()">Save password</button>`);
}
async function changePw() {
  const st = Portal.user, cur = document.getElementById('pw-cur').value, pw = document.getElementById('pw-new').value;
  const ok = st.passwordHash ? st.passwordHash === await hashPassword(cur) : st.password === cur;
  if (!ok) return Portal.toast('Your current password is not correct.');
  if (!PW_RULES.every(([t]) => t(pw))) return Portal.toast('The new password must have 8+ characters, letters and numbers, and no spaces.');
  if (pw !== document.getElementById('pw-conf').value) return Portal.toast('The new passwords do not match.');
  st.passwordHash = await hashPassword(pw); delete st.password;
  DB.save(); Portal.closeModal(); Portal.refresh(); Portal.toast('Password changed.');
}

const studentViews = {
  dashboard(st) {
    const pct = (st.attendance.present / st.attendance.days * 100).toFixed(1);
    const subs = DB.studentSubjects(st), avg = gwa(st);
    const ann = DB.data.announcements.filter(a => a.audience !== 'teachers').slice(0, 3);
    return `
      <div class="hero">
        <div>
          <h1>Good day, ${esc(firstName(st.name))}</h1>
          <p>Here is your summary for the ${esc(DB.school.term)}, ${esc(DB.school.year)}.</p>
          <div class="hero-meta"><span>${esc(st.year)} · ${esc(st.section)}</span><span>ID ${esc(st.id)}</span><span>${esc(st.program)}</span></div>
        </div>
        ${UI.btn('View my grades', 'chart', "Portal.go('grades')")}
      </div>
      <div class="grid grid-4">
        ${UI.stat('chart', 'GWA so far', avg === null ? '—' : avg.toFixed(2), `${esc(DB.school.period)} grades · lower is better`)}
        ${UI.stat('clock', 'Attendance', pct + '%', `${st.attendance.absent} absent · ${st.attendance.tardy} late`)}
        ${UI.stat('book', 'Enrolled units', subs.reduce((a, s) => a + s.units, 0), `${subs.length} subjects · ${mySchedule(st).filter(s => s.days.includes(today())).length} classes today`)}
        ${UI.stat('cap', 'Enrollment', esc(st.status), esc(DB.school.term))}
      </div>
      <div class="split mt">
        <div class="stack">
          ${UI.card(`Today · ${today()}`, scheduleList(st, today()), `<button class="link" onclick="Portal.go('schedule')">Full schedule</button>`)}
          ${UI.card(`${DB.school.period} grades`, `<div class="bars">${subs.map(s => {
            const g = DB.gradeOf(st.id, s.code), v = isNum(g.final) ? g.final : g.midterm;
            return `<div class="bars-row"><span>${esc(s.code)}</span><div class="bar"><i style="width:${isNum(v) ? (5 - v) / 4 * 100 : 0}%"></i></div><b>${isNum(v) ? fmtGrade(v) : '—'}</b></div>`;
          }).join('')}</div>`, `<button class="link" onclick="Portal.go('grades')">All grades</button>`)}
        </div>
        <div class="stack">
          ${UI.card('Announcements', UI.announcements(ann), `<button class="link" onclick="Portal.go('news')">See all</button>`)}
          ${UI.card('Quick actions', `<div class="grid" style="gap:8px">
            ${UI.btn('Scan a class schedule', 'scan', "Portal.go('schedule');setTimeout(scanModal)")}
            ${UI.btn('View my grades', 'chart', "Portal.go('grades')")}
            ${UI.btn('Update my profile', 'user', "Portal.go('profile')")}
          </div>`)}
        </div>
      </div>`;
  },

  grades(st) {
    const term = gradeTerm && DB.data.terms.some(t => t.id === gradeTerm) ? gradeTerm : DB.current;
    const rows = DB.studentSubjects(st, term).slice().sort((a, b) => a.code.localeCompare(b.code)).map(s => ({ s, g: DB.gradeOf(st.id, s.code) }));
    const units = rows.reduce((a, r) => a + r.s.units, 0);
    const avg = gwa(st, term), done = rows.every(r => finalGrade(r.g) !== null);
    const passed = rows.filter(r => remarks(r.g).tone === 'ok').length;
    const reexam = rows.filter(r => remarks(r.g).text === 'For re-exam').length;
    const graded = rows.filter(r => isNum(r.g.midterm)).length;
    const best = rows.map(r => ({ r, v: ratedGrade(r.g) ?? r.g.final ?? r.g.midterm })).filter(x => isNum(x.v)).sort((a, b) => a.v - b.v)[0];
    const cell = v => `<td class="c num">${isNum(v) ? fmtGrade(v) : ''}</td>`;
    const print = "self !== top ? Portal.toast('Printing works when the portal is opened on its own.') : window.print()";
    const filter = `<label class="term-filter">${icon('filter')}<select onchange="gradeTerm=this.value;Portal.refresh()" aria-label="Semester">${DB.data.terms.map(t => `<option value="${t.id}" ${t.id === term ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>`;

    return UI.pageHead('Grades', `${esc(st.program)} · ${esc(st.year)} · ${esc(st.section)}`, filter + UI.btn('Print', 'printer', print)) + `
      <section class="card grade-summary">
        <div class="ring" style="--p:${avg === null ? 0 : Math.max(0, Math.min(100, (5 - avg) / 4 * 100))}">
          <div><b>${avg === null ? '—' : avg.toFixed(2)}</b><span>${done ? 'GWA' : 'GWA so far'}</span></div>
        </div>
        <div class="gs-main">
          <div class="gs-title"><b class="gs-term">${esc(DB.termLabel(term))}</b>${done ? UI.pill('Completed', 'ok') : UI.pill(`${DB.school.period} grading in progress`, 'brand')}${reexam ? UI.pill(`${reexam} for re-exam`, 'warn') : ''}</div>
          <div class="gs-grid">
            <div><span>Credit units</span><b class="num">${units.toFixed(2)}</b><em>${rows.length} subjects</em></div>
            <div><span>${done ? 'Subjects passed' : 'Midterm grades posted'}</span><b class="num">${done ? passed : graded} of ${rows.length}</b><em>${done ? 'Final grades' : 'Final grades come after finals'}</em></div>
            <div><span>Best grade</span><b>${best ? esc(best.r.s.name) : '—'}</b><em class="num">${best ? fmtGrade(best.v) : ''}</em></div>
            <div><span>Grading scale</span><b>1.0 highest · 3.0 passing</b><em>5.0 failed</em></div>
          </div>
        </div>
      </section>

      <section class="card flush mt">
        <div class="card-head"><h2>List of grades</h2><span class="muted small">${esc(DB.termLabel(term))}</span></div>
        <div class="table-wrap"><table class="table grades-table">
          <thead><tr><th>Course code</th><th>Course title</th><th>Instructor</th><th class="c">Midterm</th><th class="c">Final</th><th class="c">Final grade</th><th class="c">Re-exam</th><th class="c">Credit units</th><th>Remarks</th></tr></thead>
          <tbody>${rows.map(({ s, g }) => {
            const f = finalGrade(g), rm = remarks(g);
            return `<tr>
              <td class="num"><b class="code">${esc(s.code)}</b></td>
              <td class="title-cell">${esc(s.name)}</td>
              <td class="muted">${esc(teacherName(s))}</td>
              ${cell(g.midterm)}${cell(g.final)}
              <td class="c num"><b>${isNum(f) ? fmtGrade(f) : ''}</b></td>
              ${cell(g.reexam)}
              <td class="c num">${s.units.toFixed(2)}</td>
              <td>${rm.text ? UI.pill(rm.text, rm.tone) : ''}</td></tr>`;
          }).join('')}</tbody>
          <tfoot><tr><td colspan="7" class="r"><b>Total credit units</b></td><td class="c num"><b>${units.toFixed(2)}</b></td><td><span class="muted small">GWA ${avg === null ? '—' : avg.toFixed(2)}</span></td></tr></tfoot>
        </table></div>
        <div class="scale">
          <span class="muted small">Grading system</span>
          <span class="scale-item"><b>1.0 – 3.0</b>Passed</span>
          <span class="scale-item"><b>3.1 – 4.9</b>For re-exam (conditional)</span>
          <span class="scale-item"><b>5.0</b>Failed</span>
          <span class="scale-item"><b>Final grade</b>Average of Midterm and Final</span>
        </div>
      </section>
      <p class="muted small mt">Blank cells have not been encoded yet. GWA is weighted by credit units. Grades are posted by your instructors.</p>`;
  },

  schedule(st) {
    return scheduleView(st, st.section);
  },

  news() {
    const all = DB.data.announcements.filter(a => a.audience !== 'teachers').sort((a, b) => b.date.localeCompare(a.date));
    const kind = a => a.author.includes('·') ? 'class' : 'school';
    const list = annFilter === 'all' ? all : all.filter(a => kind(a) === annFilter);
    const isNew = a => daysFrom(a.date) >= -7;
    const events = (DB.data.events || SEED.events).filter(e => daysFrom(e.end || e.date) >= 0);
    const chip = (k, label) => `<button class="${annFilter === k ? 'active' : ''}" onclick="annFilter='${k}';Portal.refresh()">${label} <span class="muted">${k === 'all' ? all.length : all.filter(a => kind(a) === k).length}</span></button>`;
    const item = (a, featured) => `
      <article class="card ann ${featured ? 'ann-featured' : ''}">
        <div class="feed-date"><b>${new Date(a.date).getDate()}</b><span>${new Date(a.date).toLocaleString('en', { month: 'short' })}</span></div>
        <div class="ann-body">
          <div class="ann-tags">${UI.pill(kind(a) === 'class' ? 'Class' : 'School-wide', kind(a) === 'class' ? 'neutral' : 'brand')}${isNew(a) ? UI.pill('New', 'warn') : ''}</div>
          <h3>${esc(a.title)}</h3>
          <p>${esc(a.body)}</p>
          <span class="ann-meta">${icon(kind(a) === 'class' ? 'book' : 'building')}${esc(a.author)} · ${fmtDate(a.date)}</span>
        </div>
      </article>`;
    return UI.pageHead('Announcements', 'Notices from your school and your teachers', `<div class="seg">${chip('all', 'All')}${chip('school', 'School-wide')}${chip('class', 'My classes')}</div>`) + `
      <div class="split">
        <div class="stack" style="gap:14px">${list.length ? list.map((a, i) => item(a, i === 0)).join('') : UI.card('Nothing here', UI.empty('No announcements in this category yet.'))}</div>
        <div class="stack">
          ${UI.card('Upcoming dates', events.length ? `<ul class="events">${events.map(e => `
            <li><div class="ev-date"><b>${new Date(e.date).getDate()}</b><span>${new Date(e.date).toLocaleString('en', { month: 'short' })}</span></div>
            <div class="grow"><b>${esc(e.title)}</b><span class="muted small">${e.end ? `${fmtDate(e.date)} – ${fmtDate(e.end)}` : fmtDate(e.date)}</span></div>
            <span class="muted small num">${daysFrom(e.date) <= 0 ? 'Now' : `${daysFrom(e.date)}d`}</span></li>`).join('')}</ul>` : UI.empty('No upcoming dates.'))}
          ${UI.card('Stay updated', `<p class="muted">New announcements appear here and on your dashboard. Check the portal at least once a day during exam weeks.</p>`)}
        </div>
      </div>`;
  },

  profile(st) {
    const adviser = DB.data.teachers.find(t => t.advisory === st.section)?.name;
    const a = st.attendance, pct = a.days ? a.present / a.days * 100 : 0;
    return UI.pageHead('My profile', 'Your official school record. Contact the registrar to correct any details.', UI.btn('Request a correction', 'edit', "Portal.toast('Visit or message the registrar to correct your record.')")) + `
      <section class="card profile-head">
        <div class="avatar lg">${esc(initials(st.name))}</div>
        <div class="ph-main">
          <h2>${esc(st.name)}</h2>
          <span class="muted num">Student ID ${esc(st.id)}</span>
          <div class="ph-tags">${UI.pill(`${st.year} · ${st.section}`, 'brand')}${UI.pill(st.program)}${UI.pill(st.status, UI.tone(st.status))}</div>
        </div>
        <div class="ph-stats">
          <div><span>GWA so far</span><b class="num">${gwa(st)?.toFixed(2) ?? '—'}</b></div>
          <div><span>Attendance</span><b class="num">${pct.toFixed(1)}%</b></div>
          <div><span>Enrolled units</span><b class="num">${DB.studentSubjects(st).reduce((a, s) => a + s.units, 0)}</b></div>
        </div>
      </section>
      <div class="split mt">
        <div class="stack">
          ${UI.card('Academic information', `<div class="info-grid">
            ${infoRow('cap', 'Program', st.program)}${infoRow('layers', 'Year level & section', `${st.year} · ${st.section}`)}
            ${infoRow('building', 'College', programCollege(st.program))}${infoRow('user', 'Section adviser', adviser)}
            ${infoRow('calendar', 'Academic year', `${DB.school.year} · ${DB.school.term}`)}${infoRow('file', 'Student ID', st.id)}
          </div>`)}
          ${UI.card('Contact & guardian', `<div class="info-grid">
            ${infoRow('mail', 'School email', st.email)}${infoRow('phone', 'Mobile number', st.contact)}
            ${infoRow('users', 'Parent / guardian', st.guardian)}${infoRow('home', 'Home address', st.address)}
          </div>`)}
        </div>
        <div class="stack">
          ${UI.card('Attendance', `<div class="att">
            <div class="bar"><i style="width:${pct}%"></i></div>
            <div class="att-grid"><div><b class="num">${a.present}</b><span>Present</span></div><div><b class="num">${a.absent}</b><span>Absent</span></div><div><b class="num">${a.tardy}</b><span>Late</span></div></div>
            <p class="muted small">${a.days} class days so far this semester.</p></div>`)}
          ${UI.card('Account security', `<div class="stack" style="gap:12px">
            ${infoRow('key', 'Password', st.passwordHash ? 'Set by you' : 'Demo password')}
            ${infoRow('shield', 'Signed in on', 'This browser')}
            <div class="sec-actions">${UI.btn('Change password', 'key', 'pwModal()')}${UI.btn('Sign out', 'logout', 'Portal.logout()', 'btn-ghost btn-danger')}</div>
          </div>`)}
        </div>
      </div>`;
  },
};

Portal.start({
  role: 'student',
  title: 'Student Portal',
  eyebrow: 'For enrolled students',
  tagline: 'Check your grades, class schedule and school announcements in one place.',
  features: [['chart', 'Quarterly grades and report card'], ['calendar', 'Weekly class schedule'], ['scan', 'Scan a printed schedule into a subject list'], ['megaphone', 'School and class announcements']],
  roleIcon: 'cap',
  audience: 'students',
  idLabel: 'University email',
  idType: 'email',
  idIcon: 'mail',
  idPlaceholder: 'juan.delacruz@universityofbohol.edu.ph',
  idPattern: UNI_EMAIL,
  idHint: 'Use your @universityofbohol.edu.ph address.',
  idError: 'Use your university email. It must end with @universityofbohol.edu.ph.',
  signinHint: 'Sign in with your university email and the password you set.',
  setup: {
    verifyLabel: 'Student ID number',
    verifyPlaceholder: 'e.g. 2024-10137',
    verifyHint: 'Only used once, to confirm the account is yours.',
    // shortcut: the student ID stands in for an emailed verification code until the database step adds real email sending.
    async create(email, lrn, pw) {
      const st = DB.studentByEmail(email);
      if (!st || st.id !== lrn) throw new Error('We could not find a student with that university email and student ID. Check both, or contact the registrar.');
      if (st.password || st.passwordHash) throw new Error('This account already has a password. Sign in instead, or ask the registrar to reset it.');
      if (st.status === 'Inactive') throw new Error('This account is inactive. Please contact the registrar.');
      st.passwordHash = await hashPassword(pw);
      DB.save();
      return st;
    },
  },
  searchHint: 'Search subjects, teachers…',
  demo: [{ id: 'juan.delacruz@universityofbohol.edu.ph', password: 'student123', label: 'BSCS 3rd Year · Juan' }, { id: 'maria.santos@universityofbohol.edu.ph', password: 'student123', label: 'BS Arch 5th Year · Maria' }],
  findUser: id => DB.student(id),
  async authenticate(email, pw) {
    const s = DB.studentByEmail(email);
    if (s && !s.password && !s.passwordHash) throw new Error('You have not set a password yet. Choose “Set up your password” below.');
    if (s?.status === 'Inactive') throw new Error('This account is inactive. Please contact the registrar.');
    return s && (s.passwordHash ? s.passwordHash === await hashPassword(pw) : s.password === pw) ? s : null;
  },
  subtitle: s => `${s.year} · ${s.section}`,
  nav: [
    { id: 'dashboard', label: 'Dashboard', icon: 'home', section: 'Overview' },
    { id: 'grades', label: 'Grades', icon: 'chart', section: 'Academics' },
    { id: 'schedule', label: 'Schedule', icon: 'calendar', section: 'Academics' },
    { id: 'news', label: 'Announcements', icon: 'megaphone', section: 'School' },
    { id: 'profile', label: 'Profile', icon: 'user', section: 'School' },
  ],
  views: studentViews,
});
