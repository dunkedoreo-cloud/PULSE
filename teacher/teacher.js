// Grading period open for encoding ('midterm' | 'final'). Getters, because the school settings arrive from the database after this file runs.
Object.defineProperties(globalThis, {
  TERM: { get: () => DB.school.openTerm },
  TERM_LABEL: { get: () => TERM === 'final' ? 'Final' : 'Midterm' },
  OTHER: { get: () => TERM === 'final' ? 'midterm' : 'final' },
});
let gbSubject = null, atSubject = null, atDate = null, tAnnFilter = 'all';
const todayISO = () => localStamp().slice(0, 10);
const dayLabel = d => new Date(d + 'T00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

const missing = t => DB.teacherSubjects(t).reduce((n, s) => n + DB.sectionStudents(s.section).filter(st => typeof DB.gradeOf(st.id, s.code, s.term)[TERM] !== 'number').length, 0);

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
          ${UI.btn('Attendance', 'check', `atSubject='${s.code}';atDate=null;Portal.go('attendance')`, 'btn-sm')}</li>`).join('')}</ul>` : UI.empty('No classes today.'))}
        ${UI.card('Announcements', UI.announcements(DB.feedFor(t).slice(0, 3)), `<button class="link" onclick="Portal.go('news')">See all</button>`)}
      </div>`;
  },

  classes(t) {
    const subs = DB.teacherSubjects(t);
    return UI.pageHead('My classes', `${esc(DB.school.term)} · ${esc(DB.school.year)} · ${subs.reduce((a, s) => a + s.units, 0)} units`, UI.btn('Add class', 'plus', 'classModal()', 'btn-primary'))
      + (subs.length ? '' : UI.card('No classes yet', UI.empty('Add the classes you handle this semester.')))
      + `<div class="grid grid-3">${subs.map(s => {
      const n = DB.sectionStudents(s.section).length;
      const done = DB.sectionStudents(s.section).filter(st => typeof DB.gradeOf(st.id, s.code, s.term)[TERM] === 'number').length;
      return `<div class="card class-card">
        <div class="top"><div><h3>${esc(s.name)}</h3><span class="muted small">${esc(s.code)}</span></div>${UI.pill(s.section, 'brand')}</div>
        <div class="meta"><span>${icon('clock')}${s.days.join(', ')} · ${fmtTime(s.start)}–${fmtTime(s.end)}</span><span>${icon('building')}${esc(s.room)}</span><span>${icon('users')}${n} students</span></div>
        <div><div class="muted small" style="display:flex;justify-content:space-between;margin-bottom:6px"><span>${DB.school.period} grades</span><span class="num">${done}/${n}</span></div><div class="bar"><i style="width:${n ? done / n * 100 : 0}%"></i></div></div>
        <div class="actions">${UI.btn('Gradebook', 'clipboard', `gbSubject='${s.code}';Portal.go('gradebook')`, 'btn-sm')}${UI.btn('Attendance', 'check', `atSubject='${s.code}';atDate=null;Portal.go('attendance')`, 'btn-sm btn-ghost')}${s.addedBy === t.id ? `<button class="icon-btn" title="Remove class" aria-label="Remove ${esc(s.code)}" onclick="removeClass('${esc(s.code)}')">${icon('trash')}</button>` : ''}</div>
      </div>`;
    }).join('')}</div>`;
  },

  gradebook(t) {
    const subs = DB.teacherSubjects(t);
    if (!subs.length) return backLink() + UI.pageHead('Gradebook') + UI.card('No classes yet', UI.empty('Add a class first under My classes.'));
    const s = DB.subject(gbSubject) && subs.includes(DB.subject(gbSubject)) ? DB.subject(gbSubject) : subs[0];
    gbSubject = s.code;
    const rows = DB.sectionStudents(s.section);
    return backLink() + UI.pageHead('Gradebook', `${esc(s.name)} · ${esc(s.section)} · encoding ${DB.school.period}`,
      UI.btn('Export', 'download', "Portal.toast('Export comes with the database step.')") + UI.btn('Save grades', 'check', 'saveGrades()', 'btn-primary')) + `
      <section class="card flush">
        <div class="toolbar">${subjectPicker(t, s.code, 'pickGb')}<span class="spacer"></span><span class="muted small">Enter 1.0–5.0 (one decimal). ${OTHER === 'final' ? 'Final opens after midterm.' : 'Midterm is locked.'}</span></div>
        <div class="table-wrap"><table class="table" id="gb">
          <thead><tr><th>#</th><th>Student</th><th class="c">Midterm</th><th class="c">Final</th><th class="c">Final grade</th><th>Remarks</th></tr></thead>
          <tbody>${rows.map((st, i) => {
            const g = DB.gradeOf(st.id, s.code, s.term), f = finalGrade(g);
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
    if (!subs.length) return backLink() + UI.pageHead('Attendance') + UI.card('No classes yet', UI.empty('Add a class first under My classes.'));
    const s = subs.find(x => x.code === atSubject) || subs[0];
    atSubject = s.code; atDate ||= todayISO();
    const pending = Supa.pendingAttendance(), key = s.code + ':' + atDate;
    const log = pending[key] || DB.data.attendanceLog[key] || {};
    const saved = key in pending ? UI.pill('Saved on this device · uploads when online', 'warn') : key in DB.data.attendanceLog ? UI.pill('Recorded', 'ok') : UI.pill('Not taken yet');
    // Every day already taken for this class, newest first; days not uploaded yet included.
    const days = [...new Set([...Object.keys(DB.data.attendanceLog), ...Object.keys(pending)].filter(k => k.startsWith(s.code + ':')))].sort().reverse();
    const count = (l, k) => Object.values(l).filter(v => v === k).length;
    return backLink() + UI.pageHead('Attendance', `${esc(s.name)} · ${esc(s.section)}`, UI.btn('Mark all present', 'check', 'markAll()') + UI.btn(key in pending || key in DB.data.attendanceLog ? 'Save changes' : 'Save attendance', 'check', 'saveAttendance()', 'btn-primary')) + `
      <section class="card flush">
        <div class="toolbar">${subjectPicker(t, s.code, 'pickAt')}
          <label class="at-date">${icon('calendar')}<input type="date" class="input" value="${atDate}" max="${todayISO()}" onchange="atDate=this.value||todayISO();Portal.refresh()" aria-label="Attendance date"></label>
          <span class="spacer"></span>${saved}</div>
        ${atDate !== todayISO() ? `<div class="alert alert-info at-note">${icon('alert')}<span>You are viewing ${dayLabel(atDate)}. Change any mark and save to correct it.</span></div>` : ''}
        <div class="table-wrap"><table class="table" id="at"><thead><tr><th>#</th><th>Student</th><th class="c">Status <span class="muted small">P present · L late · A absent</span></th></tr></thead><tbody>
        ${DB.sectionStudents(s.section).map((st, i) => `<tr data-id="${st.id}"><td class="muted num">${i + 1}</td>
          <td><div class="cell-main"><div class="avatar sm">${esc(initials(st.name))}</div><b>${esc(st.name)}</b></div></td>
          <td class="c"><div class="attend-btns">${['P', 'L', 'A'].map(k => `<button class="${log[st.id] === k ? 'on-' + k : ''}" data-k="${k}" onclick="setMark(this)" aria-label="${k}">${k}</button>`).join('')}</div></td></tr>`).join('') || `<tr><td colspan="3">${UI.empty(`No students are in ${esc(s.section)} yet.`)}</td></tr>`}
        </tbody></table></div>
      </section>
      ${UI.card('Attendance history', days.length ? `<ul class="list at-history">${days.map(k => {
        const d = k.slice(s.code.length + 1), l = pending[k] || DB.data.attendanceLog[k];
        return `<li class="${d === atDate ? 'current' : ''}"><div class="avatar sm">${icon('calendar')}</div>
          <div class="grow"><b>${dayLabel(d)}</b><div class="muted small">${count(l, 'P')} present · ${count(l, 'L')} late · ${count(l, 'A')} absent${k in pending ? ' · not uploaded yet' : ''}</div></div>
          ${d === atDate ? UI.pill('Open', 'brand') : UI.btn('View or edit', 'clipboard', `atDate='${d}';Portal.refresh();scrollTo(0,0)`, 'btn-sm')}</li>`;
      }).join('')}</ul>` : UI.empty('No attendance taken for this class yet.'), UI.pill(`${days.length} day${days.length === 1 ? '' : 's'}`))}`;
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
          <td class="c num">${st.attendance.days ? (st.attendance.present / st.attendance.days * 100).toFixed(0) + '%' : '—'}</td><td>${UI.pill(st.status, UI.tone(st.status))}</td></tr>`).join('')}</tbody>
      </table></div></section>`;
  },

  news(t) {
    const all = DB.feedFor(t), mine = a => a.by === t.id || a.author.startsWith(t.name + ' · ');
    const kind = a => mine(a) ? 'mine' : a.audience === 'teachers' ? 'staff' : 'school';
    const list = tAnnFilter === 'all' ? all : all.filter(a => kind(a) === tAnnFilter);
    const isNew = a => daysFrom(a.date) >= -7;
    const label = { mine: 'My post', staff: 'Faculty only', school: 'School-wide' };
    const chip = (k, text) => `<button class="${tAnnFilter === k ? 'active' : ''}" onclick="tAnnFilter='${k}';Portal.refresh()">${text} <span class="muted">${k === 'all' ? all.length : all.filter(a => kind(a) === k).length}</span></button>`;
    const sections = [...new Set(DB.teacherSubjects(t).map(s => s.section))];
    const events = (DB.data.events || SEED.events).filter(e => daysFrom(e.end || e.date) >= 0);
    const item = (a, featured) => `
      <article class="card ann ${featured ? 'ann-featured' : ''}">
        <div class="feed-date"><b>${new Date(a.date).getDate()}</b><span>${new Date(a.date).toLocaleString('en', { month: 'short' })}</span></div>
        <div class="ann-body">
          <div class="ann-tags">${UI.pill(label[kind(a)], kind(a) === 'school' ? 'brand' : 'neutral')}${DB.annSection(a) ? UI.pill(DB.annSection(a)) : ''}${isNew(a) ? UI.pill('New', 'warn') : ''}</div>
          <h3>${esc(a.title)}</h3>
          <p>${esc(a.body)}</p>
          <span class="ann-meta">${icon(mine(a) ? 'book' : 'building')}${esc(a.author)} · ${fmtDate(a.date)}</span>
        </div>
        ${mine(a) ? `<button class="icon-btn ann-del" title="Delete post" aria-label="Delete ${esc(a.title)}" onclick="deleteAnn(${a.id})">${icon('trash')}</button>` : ''}
      </article>`;
    return UI.pageHead('Announcements', 'School notices and posts to your classes', `<div class="seg">${chip('all', 'All')}${chip('mine', 'My posts')}${chip('school', 'School')}${chip('staff', 'Faculty')}</div>` + UI.btn('Post to class', 'plus', 'postModal()', 'btn-primary')) + `
      <div class="split">
        <div class="stack" style="gap:14px">${list.length ? list.map((a, i) => item(a, i === 0)).join('') : UI.card('Nothing here', UI.empty('No announcements in this category yet.'))}</div>
        <div class="stack">
          ${UI.card('Post to a section', sections.length ? `<ul class="list">${sections.map(sec => `
            <li><div class="avatar sm">${icon('users')}</div><div class="grow"><b>${esc(sec)}</b><div class="muted small">${DB.sectionStudents(sec).length} students · ${all.filter(a => mine(a) && DB.annSection(a) === sec).length} posts</div></div>
              ${UI.btn('Post', 'plus', `postModal('${esc(sec)}')`, 'btn-sm')}</li>`).join('')}</ul>` : UI.empty('Add a class to post to its section.'))}
          ${UI.card('Upcoming dates', events.length ? `<ul class="events">${events.map(e => `
            <li><div class="ev-date"><b>${new Date(e.date).getDate()}</b><span>${new Date(e.date).toLocaleString('en', { month: 'short' })}</span></div>
            <div class="grow"><b>${esc(e.title)}</b><span class="muted small">${e.end ? `${fmtDate(e.date)} – ${fmtDate(e.end)}` : fmtDate(e.date)}</span></div>
            <span class="muted small num">${daysFrom(e.date) <= 0 ? 'Now' : `${daysFrom(e.date)}d`}</span></li>`).join('')}</ul>` : UI.empty('No upcoming dates.'))}
        </div>
      </div>`;
  },

  profile(t) {
    const subs = DB.teacherSubjects(t), students = new Set(subs.flatMap(s => DB.sectionStudents(s.section).map(x => x.id))).size;
    const units = subs.reduce((a, s) => a + s.units, 0);
    return UI.pageHead('My profile', 'Your faculty record. Contact the registrar or HR to correct any details.') + `
      <section class="card profile-head">
        <div class="avatar lg">${esc(initials(t.name))}</div>
        <div class="ph-main">
          <h2>${esc(t.name)}</h2>
          <span class="muted num">Employee ID ${esc(t.id)}</span>
          <div class="ph-tags">${UI.pill(`${t.dept} Department`, 'brand')}${t.advisory ? UI.pill(`Adviser · ${t.advisory}`) : ''}${UI.pill(t.status, UI.tone(t.status))}</div>
        </div>
        <div class="ph-stats">
          <div><span>Classes</span><b class="num">${subs.length}</b></div>
          <div><span>Students</span><b class="num">${students}</b></div>
          <div><span>Teaching units</span><b class="num">${units}</b></div>
        </div>
      </section>
      <div class="split mt">
        <div class="stack">
          ${UI.card('Faculty information', `<div class="info-grid">
            ${infoRow('user', 'Full name', t.name)}${infoRow('file', 'Employee ID', t.id)}
            ${infoRow('building', 'Department', t.dept)}${infoRow('users', 'Advisory class', t.advisory)}
            ${infoRow('calendar', 'Academic year', `${DB.school.year} · ${DB.school.term}`)}${infoRow('shield', 'Status', t.status)}
          </div>`)}
          ${UI.card('Teaching load', subs.length ? `<ul class="list">${subs.map(s => `
            <li><div class="time-box">${esc(s.units)}<span>units</span></div>
              <div class="grow"><b>${esc(s.name)}</b><div class="muted small">${esc(s.code)} · ${esc(s.section)} · ${s.days.join(', ')} ${fmtTime(s.start)}–${fmtTime(s.end)}</div></div></li>`).join('')}</ul>` : UI.empty('No classes yet.'), `<button class="link" onclick="Portal.go('classes')">Manage classes</button>`)}
        </div>
        <div class="stack">
          ${UI.card('Account security', `<div class="stack" style="gap:12px">
            ${infoRow('key', 'Password', 'Kept securely by the sign-in service')}
            ${infoRow('shield', 'Signed in on', 'This browser')}
            <div class="sec-actions">${UI.btn('Change password', 'key', 'pwModal()')}${UI.btn('Sign out', 'logout', 'Portal.logout()', 'btn-ghost btn-danger')}</div>
          </div>`)}
        </div>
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

async function saveGrades() {
  const rows = [...document.querySelectorAll('#gb tbody tr')];
  const parsed = rows.map(tr => [tr.dataset.id, parseGrade(tr.querySelector('input').value)]);
  if (parsed.some(([, g]) => Number.isNaN(g))) return Portal.toast('Fix the highlighted grades first (1.0 to 5.0, one decimal).');
  for (const [id, g] of parsed) {
    const rec = ((DB.data.grades[id] ||= {})[DB.gkey(gbSubject)] ||= {});
    g === null ? delete rec[TERM] : rec[TERM] = g;
  }
  DB.data.activity.unshift({ date: localStamp().slice(0, 16).replace('T', ' '), who: Portal.user.name, what: `saved ${TERM_LABEL.toLowerCase()} grades for ${gbSubject}` });
  if (!await DB.save()) return; Portal.refresh(); Portal.toast('Grades saved. Students can now see them.');
}

function setMark(btn) {
  btn.parentElement.querySelectorAll('button').forEach(b => b.className = '');
  btn.className = 'on-' + btn.dataset.k;
}
function markAll() { document.querySelectorAll('#at .attend-btns').forEach(g => setMark(g.querySelector('[data-k=P]'))); }
async function saveAttendance() {
  const key = atSubject + ':' + atDate, log = {};
  document.querySelectorAll('#at tbody tr[data-id]').forEach(tr => { const on = tr.querySelector('[class^=on-]'); if (on) log[tr.dataset.id] = on.dataset.k; });
  const left = await Supa.saveAttendance(key, log);
  Portal.refresh();
  Portal.toast(Supa.pendingAttendance()[key] ? `No internet. Attendance for ${Object.keys(log).length} students is saved on this device and will upload when you are back online.` : `Attendance saved for ${Object.keys(log).length} students.${left ? ` ${left} other day(s) still waiting to upload.` : ''}`);
}
// Back online: upload what was taken offline (and refresh the page if it opened without internet).
addEventListener('online', async () => {
  if (!Portal.user || ROLE !== 'teacher') return;
  const had = Object.keys(Supa.pendingAttendance()).length;
  try { const left = await Supa.reconnect(); Portal.render(true); if (had) Portal.toast(left ? `${left} day(s) of attendance still waiting to upload.` : 'Back online. Attendance taken offline is now uploaded.'); } catch {}
});
addEventListener('offline', () => Portal.user && Portal.toast('You are offline. Attendance you save stays on this device and uploads when you reconnect.'));

function postModal(pre = '') {
  const t = Portal.user;
  Portal.modal('Post an announcement', `
    <label class="field">Send to<select class="input" id="ann-to">${[...new Set(DB.teacherSubjects(t).map(s => s.section))].map(s => `<option ${s === pre ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
    <label class="field">Title<input class="input" id="ann-title" maxlength="80"></label>
    <label class="field">Message<textarea id="ann-body" maxlength="600"></textarea></label>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="postAnn()">Post</button>`);
}
async function postAnn() {
  const title = document.getElementById('ann-title').value.trim(), body = document.getElementById('ann-body').value.trim();
  if (!title || !body) return Portal.toast('Add a title and a message.');
  const section = document.getElementById('ann-to').value;
  DB.data.announcements.unshift({ id: Date.now(), date: localStamp(), audience: 'students', section, by: Portal.user.id, author: `${Portal.user.name} · ${section}`, title, body });
  if (!await DB.save()) return; Portal.closeModal(); Portal.refresh(); Portal.toast('Announcement posted.');
}

function deleteAnn(id) {
  Portal.confirm('Delete this post?', 'Students in the section will no longer see it. This cannot be undone.', 'Delete post', async () => {
    DB.data.announcements = DB.data.announcements.filter(a => a.id !== id);
    if (!await DB.save()) return; Portal.refresh(); Portal.toast('Post deleted.');
  });
}

// ---------- Add a class ----------
const CODE_OK = /^[A-Z]{2,6}\s?-?\d{1,4}[A-Z]?(?: (?:Lec|Lab))?$/i;
console.assert(CODE_OK.test('ARCH 516') && CODE_OK.test('CS 313A Lab') && CODE_OK.test('GE106') && !CODE_OK.test('hello') && !CODE_OK.test('1234'), 'CODE_OK');
// Classes in `list` that share a day with `row` and overlap its time.
const overlaps = (list, row) => list.filter(s => s.days.some(d => row.days.includes(d)) && s.start < row.end && row.start < s.end);
console.assert(overlaps([{ days: ['Mon'], start: '08:00', end: '09:30' }, { days: ['Tue'], start: '08:00', end: '09:30' }], { days: ['Mon', 'Wed'], start: '09:00', end: '10:00' }).length === 1, 'overlaps');

// A typed section matches an existing one whatever the case ("bscs 3a" -> "BSCS 3A"); a new one is stored in capitals.
const sectionName = typed => { const t = typed.replace(/\s+/g, ' ').trim(); return [...new Set(DB.data.students.map(s => s.section))].find(x => x?.toUpperCase() === t.toUpperCase()) || t.toUpperCase(); };

function classModal() {
  const t = Portal.user;
  const secs = [...new Set(DB.data.students.map(s => s.section).filter(s => s && s !== 'To be assigned'))].sort();
  Portal.modal('Add a class', `
    <div class="form-grid">
      <label class="field">Course code<input class="input" id="cl-code" maxlength="16" placeholder="e.g. ARCH 516" autocapitalize="characters"></label>
      <label class="field">Credit units<input class="input" id="cl-units" type="number" inputmode="numeric" min="1" max="6" step="1" value="3"></label>
    </div>
    <label class="field">Course title<input class="input" id="cl-name" maxlength="80" placeholder="e.g. Building Technology 5"></label>
    <label class="field">Section<input class="input" id="cl-sec" list="cl-secs" maxlength="20" placeholder="Pick or type, e.g. BSCS 3B" value="${esc(secs.includes(t.advisory) ? t.advisory : '')}" autocapitalize="characters" autocomplete="off">
      <datalist id="cl-secs">${secs.map(s => `<option value="${esc(s)}">${DB.sectionStudents(s).length} students</option>`).join('')}</datalist>
      <em class="field-hint">Pick a section from the list or type a new one. Students in it see the class on their schedule and grades.</em></label>
    <div class="field"><span>Days</span><div class="day-pick" id="cl-days">${WEEK.slice(0, 6).map(d => `<label><input type="checkbox" value="${d}"><span>${d}</span></label>`).join('')}</div></div>
    <div class="form-grid">
      <label class="field">Starts<input class="input" id="cl-start" type="time" value="08:00" step="900"></label>
      <label class="field">Ends<input class="input" id="cl-end" type="time" value="09:30" step="900"></label>
    </div>
    <label class="field">Room<input class="input" id="cl-room" maxlength="40" placeholder="e.g. Design Studio 3"></label>
    <div id="cl-error"></div>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveClass()">${icon('plus')} Add class</button>`);
}

async function saveClass() {
  const t = Portal.user, v = id => document.getElementById(id).value.trim();
  const fail = msg => { document.getElementById('cl-error').innerHTML = `<div class="alert alert-danger">${icon('alert')}<span>${esc(msg)}</span></div>`; };
  const code = v('cl-code').replace(/\s+/g, ' ').toUpperCase().replace(/ (LEC|LAB)$/, (_, x) => ' ' + x[0] + x.slice(1).toLowerCase());
  const units = Number(v('cl-units')), days = [...document.querySelectorAll('#cl-days input:checked')].map(i => i.value);
  const row = { code, name: v('cl-name'), units, teacher: t.id, section: sectionName(v('cl-sec')), term: DB.current, days, start: v('cl-start'), end: v('cl-end'), room: v('cl-room'), addedBy: t.id };
  if (!CODE_OK.test(code)) return fail('Enter a course code like ARCH 516 or CS 313A Lab.');
  if (row.name.length < 3) return fail('Enter the course title.');
  if (!Number.isInteger(units) || units < 1 || units > 6) return fail('Credit units must be a whole number from 1 to 6.');
  if (!row.section) return fail('Pick or type a section.');
  if (/^to be assigned$/i.test(row.section) || !/^[A-Z0-9][A-Z0-9 -]{1,19}$/.test(row.section.toUpperCase())) return fail('Enter a section like BSCS 3A (letters, numbers, spaces and dashes).');
  if (!days.length) return fail('Pick at least one day.');
  if (!row.start || !row.end || row.start >= row.end) return fail('The class must end after it starts.');
  if (row.start < '06:00' || row.end > '22:00') return fail('Classes run between 6:00 AM and 10:00 PM.');
  // shortcut: course codes are unique per semester because pages look classes up by code; allow the same code in several sections once the database keys classes by id.
  if (DB.data.subjects.some(s => s.term === DB.current && s.code.toUpperCase() === code.toUpperCase())) return fail(`${code} is already a class this semester.`);
  const mineClash = overlaps(DB.teacherSubjects(t), row)[0];
  if (mineClash) return fail(`This overlaps your ${mineClash.code} class (${mineClash.days.join(', ')} ${fmtTime(mineClash.start)}–${fmtTime(mineClash.end)}).`);
  const secClash = overlaps(DB.studentSubjects({ section: row.section }), row)[0];
  if (secClash) return fail(`${row.section} already has ${secClash.code} at that time (${secClash.days.join(', ')} ${fmtTime(secClash.start)}–${fmtTime(secClash.end)}).`);
  DB.data.subjects.push(row);
  DB.data.activity.unshift({ date: localStamp().slice(0, 16).replace('T', ' '), who: t.name, what: `added ${code} for ${row.section}` });
  if (!await DB.save()) return; Portal.closeModal(); Portal.refresh(); Portal.toast(DB.sectionStudents(row.section).length ? `${code} added. ${row.section} students can now see it.` : `${code} added. No students are in ${row.section} yet; they will see it once the registrar assigns them.`);
}

function removeClass(code) {
  const t = Portal.user, s = DB.teacherSubjects(t).find(x => x.code === code && x.addedBy === t.id);
  if (!s) return;
  Portal.confirm(`Remove ${code}?`, `It disappears from ${s.section} schedules, and any grades encoded for it are deleted. This cannot be undone.`, 'Remove class', async () => {
    DB.data.subjects = DB.data.subjects.filter(x => x !== s);
    for (const g of Object.values(DB.data.grades)) delete g[DB.gkey(code, s.term)];
    DB.data.activity.unshift({ date: localStamp().slice(0, 16).replace('T', ' '), who: t.name, what: `removed ${code} from ${s.section}` });
    if (!await DB.save()) return; Portal.refresh(); Portal.toast(`${code} removed.`);
  });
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
  demo: [],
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
