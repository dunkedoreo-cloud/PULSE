const today = () => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(new Date().getDay() + 6) % 7];

function scheduleList(st, day) {
  const list = mySchedule(st).filter(s => s.days.includes(day)).sort((a, b) => a.start.localeCompare(b.start));
  return list.length ? `<ul class="list">${list.map(s => `
    <li><div class="time-box">${fmtTime(s.start).replace(' ', '<span>')}</span></div>
      <div class="grow"><b>${esc(s.name)}</b><div class="muted small">${[s.room, teacherName(s)].filter(Boolean).map(esc).join(' · ')}</div></div>
      <span class="muted small num">${fmtTime(s.start)} – ${fmtTime(s.end)}</span></li>`).join('')}</ul>` : UI.empty('No classes scheduled.');
}

// Week grid sized to the classes: Mon–Fri plus any weekend day used, from the earliest to the latest hour.
function timetable(subjects, labelFn) {
  const days = WEEK.filter((d, i) => i < 5 || subjects.some(s => s.days.includes(d)));
  const startH = Math.min(7, ...subjects.map(s => +s.start.slice(0, 2)));
  const endH = Math.max(15, ...subjects.map(s => Math.ceil((+s.end.slice(0, 2) * 60 + +s.end.slice(3)) / 60)));
  const tone = ['', 'alt', 'gold'];
  let html = `<div class="timetable" style="grid-template-columns:64px repeat(${days.length}, minmax(100px, 1fr))"><div class="tt-head"></div>` + days.map(d => `<div class="tt-head">${d}</div>`).join('');
  for (let h = startH; h < endH; h++) {
    html += `<div class="tt-time">${fmtTime(h + ':00')}</div>`;
    for (const d of days) {
      const blocks = subjects.filter(s => s.days.includes(d) && +s.start.slice(0, 2) === h).map(s => {
        const [sh, sm] = s.start.split(':').map(Number), [eh, em] = s.end.split(':').map(Number);
        const mins = (eh * 60 + em) - (sh * 60 + sm);
        return `<div class="tt-block ${tone[subjects.indexOf(s) % 3]}" style="top:${4 + sm / 60 * 56}px;height:${mins / 60 * 56 - 8}px"><b>${esc(s.name)}</b><span>${esc(labelFn(s))}</span></div>`;
      }).join('');
      html += `<div class="tt-cell">${blocks}</div>`;
    }
  }
  return html + '</div>';
}

// ---------- Schedule scanning: photo of a printed schedule -> confirmed timetable ----------
const OCR_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const DAY_MAP = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// AM/PM is optional, and an "m" only counts after "a"/"p" (so "12:00 Music Hall" keeps its M).
const TIME_RANGE = /(\d{1,2})\s*[:.;]\s*(\d{2})(?:\s*([ap])(?:\.?\s*m)?\.?(?![a-z]))?\s*(?:-|–|—|~|to)\s*(\d{1,2})\s*[:.;]\s*(\d{2})(?:\s*([ap])(?:\.?\s*m)?\.?(?![a-z]))?/i;
const DAY_WORD = '(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\\.?';
const DAYS_AT_END = new RegExp(`(${DAY_WORD}(?:\\s*[/,&+-]\\s*${DAY_WORD}|\\s+${DAY_WORD})*|\\b(?:mwf|tth|mw|th|m|t|w|f|s)(?:\\s*[/,]\\s*(?:th|m|t|w|f|s))*)\\s*$`, 'i');
const CODE_RE = /^([A-Za-z]{2,5}\s?-?\d{2,4}[A-Za-z]?(?:\s+(?:lec|lab))?)\s+(.+)$/i;
// Fallback for misread codes (OCR turns 1 into I, l or M): letters then a token holding at least one digit.
const LOOSE_CODE_RE = /^([A-Z]{2,5}\s?[A-Za-z0-9]*\d[A-Za-z0-9]*(?:\s+(?:lec|lab))?)\s+(.+)$/i;

const to24 = (h, m, ap) => `${String(ap === 'p' && h < 12 ? h + 12 : ap === 'a' && h === 12 ? 0 : h).padStart(2, '0')}:${m}`;

// "Mon / Wed", "Tue/Thu", "MWF", "TTh" -> ['Mon', 'Wed', ...]
function parseDays(t) {
  const s = t.toLowerCase().replace(/\s+/g, '');
  const compact = { mwf: ['Mon', 'Wed', 'Fri'], tth: ['Tue', 'Thu'], mw: ['Mon', 'Wed'], th: ['Thu'], m: ['Mon'], t: ['Tue'], w: ['Wed'], f: ['Fri'], s: ['Sat'] };
  if (compact[s]) return compact[s];
  const out = [...t.toLowerCase().matchAll(/(mon|tue|wed|thu|fri|sat|sun)/g)].map(m => DAY_MAP[m[1]]);
  return [...new Set(out)];
}

// "8:00 AM - 9:30 AM" -> ['08:00', '09:30']; a missing AM/PM is taken from the other end.
function parseTimeRange(t) {
  const m = t.match(TIME_RANGE);
  if (!m) return null;
  let [, h1, m1, a1, h2, m2, a2] = m;
  h1 = +h1; h2 = +h2; a1 = a1?.toLowerCase(); a2 = a2?.toLowerCase();
  if (h1 > 12 || h2 > 12 || h1 === 0 && !a1) return h1 <= 23 && h2 <= 23 ? [to24(h1, m1), to24(h2, m2)] : null;
  if (!a2) a2 = h2 >= 7 && h2 < 12 ? 'a' : 'p';
  if (!a1) a1 = a2 === 'p' && h1 !== 12 && (h1 > h2 || h2 === 12) ? 'a' : a2;
  const start = to24(h1, m1, a1), end = to24(h2, m2, a2);
  return start < end ? [start, end] : null;
}

// One table row per OCR line: [code] title days time [room]. Lines without a time range are skipped (headers, titles).
function parseScheduleRows(text) {
  const rows = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/[|_[\]{}<>=*#@~]+/g, ' ').replace(/\s+/g, ' ').trim();
    const tm = line.match(TIME_RANGE);
    const times = tm && parseTimeRange(tm[0]);
    if (!times) continue;
    let before = line.slice(0, tm.index).trim();
    const room = line.slice(tm.index + tm[0].length).replace(/^[\s\-–,.]+|[\s\-–,.]+$/g, '').trim();
    const dm = before.match(DAYS_AT_END);
    const days = dm ? parseDays(dm[1]) : [];
    if (dm) before = before.slice(0, dm.index).trim();
    before = before.replace(/[\s\-–,.:]+$/, '');
    let code = '', title = before;
    const cm = before.match(CODE_RE) || before.match(LOOSE_CODE_RE);
    if (cm) { code = cm[1].replace(/\s+/g, ' ').toUpperCase().replace(/ (LEC|LAB)$/, (_, x) => ' ' + x[0] + x.slice(1).toLowerCase()); title = cm[2]; }
    const twice = title.match(/^(.+?)\s+\1$/i); // OCR often reads "Ethics | Ethics" as one line
    if (twice) { title = twice[1]; code = code || twice[1]; }
    if (!/[A-Za-z]{3}/.test(title)) continue;
    rows.push({ code, name: title.trim(), days, start: times[0], end: times[1], room });
  }
  return rows;
}
console.assert((() => {
  const r = parseScheduleRows([
    'SAMPLE WEEKLY CLASS SCHEDULE', 'COURSE CODE COURSE TITLE DAYS TIME ROOM / TYPE',
    'CS 311A | Automata Theory and Formal Languages | Mon / Wed | 8:00 AM - 9:30 AM | Lecture Room 302',
    'Ethics Ethics Tue / Thu 10:00 AM - 11:30 AM Lecture Room 108',
    'CS 313A Lab Programming Languages Lab Fri 1:00 PM - 4:00 PM Computer Lab 1',
    'CSE 314T Lab CS Elective 1 Lab Sat 8:30 AM - 11:30 AM Computer Lab 2',
    'Math 101 Algebra MWF 11:00 - 12:30 PM Rm 2',
    'MUSIC 5 Choir and Ensemble Sat 9:00 - 12:00 Music Hall',
    'BIO 1 Biology F 1:00 p.m. - 3:00 p.m. Auditorium',
  ].join('\n'));
  return r.length === 7
    && r[5].room === 'Music Hall' && r[5].start === '09:00' && r[5].end === '12:00'
    && r[6].room === 'Auditorium' && r[6].start === '13:00' && r[6].days.join() === 'Fri'
    && r[0].code === 'CS 311A' && r[0].name === 'Automata Theory and Formal Languages' && r[0].days.join() === 'Mon,Wed' && r[0].start === '08:00' && r[0].end === '09:30' && r[0].room === 'Lecture Room 302'
    && r[1].name === 'Ethics' && r[1].days.join() === 'Tue,Thu'
    && r[2].code === 'CS 313A Lab' && r[2].start === '13:00' && r[2].end === '16:00'
    && r[3].days.join() === 'Sat' && r[3].code === 'CSE 314T Lab'
    && r[4].days.join() === 'Mon,Wed,Fri' && r[4].start === '11:00' && r[4].end === '12:30';
})(), 'parseScheduleRows broken');

// The student's confirmed scanned schedule replaces the school record on the schedule views; grades stay on the school record.
const mySchedule = st => st.schedule?.length ? st.schedule : DB.studentSubjects(st);
const teacherName = s => (s.teacher && DB.teacher(s.teacher)?.name) || '';

function loadOcr() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = OCR_SRC; s.onload = ok; s.onerror = () => fail(new Error('Could not load the text reader. Check your connection.'));
    document.head.append(s);
  });
}

// Small screenshots read badly; draw them at least 2000px wide first.
async function upscale(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(3, Math.max(1, 2000 / img.width));
  if (k === 1) return file;
  const c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

async function readSchedule(image, onStatus) {
  onStatus('Loading the text reader…', 0);
  await loadOcr();
  const worker = await Tesseract.createWorker('eng', 1, { logger: m => m.status === 'recognizing text' ? onStatus('Reading your schedule…', m.progress) : onStatus('Preparing…', 0) });
  try {
    await worker.setParameters({ preserve_interword_spaces: '1' });
    return (await worker.recognize(await upscale(image))).data.text;
  } finally { await worker.terminate(); }
}

function scanModal() {
  Portal.modal('Scan a class schedule', `
    <p class="muted">Take a clear photo of your printed class schedule, or upload a screenshot. It is read on this device and not uploaded. You can check every row before it is saved.</p>
    <label class="drop" id="scan-drop">
      <input type="file" id="scan-file" accept="image/*" onchange="scanPreview(this.files[0])">
      <span id="scan-pick">${icon('scan')}<b>Choose a photo or take one</b><span class="muted small">JPG or PNG, schedule held flat and well lit</span></span>
      <img id="scan-img" alt="Selected schedule" hidden>
    </label>
    <div id="scan-progress" hidden><div class="bc-row small"><span id="scan-status">Reading…</span><b class="num" id="scan-pct"></b></div><div class="bar"><i id="scan-bar" style="width:0%"></i></div></div>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" id="scan-go" onclick="runScan()" disabled>${icon('scan')} Read schedule</button>`);
}
function scanPreview(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) return Portal.toast('Choose an image file (JPG or PNG).');
  const img = document.getElementById('scan-img');
  img.src = URL.createObjectURL(file); img.hidden = false;
  document.getElementById('scan-pick').hidden = true;
  document.getElementById('scan-go').disabled = false;
}
async function runScan(image = document.getElementById('scan-file')?.files[0]) {
  if (!image) return Portal.toast('Choose a photo first.');
  const go = document.getElementById('scan-go');
  if (go) go.disabled = true;
  document.getElementById('scan-progress')?.removeAttribute('hidden');
  const setStatus = (label, p) => {
    const el = document.getElementById('scan-status'); if (!el) return;
    el.textContent = label;
    document.getElementById('scan-pct').textContent = p ? Math.round(p * 100) + '%' : '';
    document.getElementById('scan-bar').style.width = p * 100 + '%';
  };
  try {
    const rows = parseScheduleRows(await readSchedule(image, setStatus));
    confirmModal(rows);
  } catch (e) {
    Portal.toast(e.message || 'Could not read that photo.');
    if (go) go.disabled = false;
  }
}

// ---------- Confirmation pop-up: every row can be fixed, removed or added before saving ----------
const rowHtml = (r = {}) => `<tr>
  <td><input class="input" data-k="code" value="${esc(r.code || '')}" placeholder="CS 311A" aria-label="Course code"></td>
  <td><input class="input" data-k="name" value="${esc(r.name || '')}" placeholder="Course title" aria-label="Course title"></td>
  <td><input class="input" data-k="days" value="${esc((r.days || []).join(' / '))}" placeholder="Mon / Wed" aria-label="Days"></td>
  <td><input class="input" data-k="time" value="${r.start ? `${fmtTime(r.start)} - ${fmtTime(r.end)}` : ''}" placeholder="8:00 AM - 9:30 AM" aria-label="Time"></td>
  <td><input class="input" data-k="room" value="${esc(r.room || '')}" placeholder="Room" aria-label="Room"></td>
  <td><button class="icon-btn" title="Remove row" aria-label="Remove row" onclick="this.closest('tr').remove();countRows()">${icon('trash')}</button></td></tr>`;

function confirmModal(rows) {
  Portal.modal('Confirm your schedule', `
    ${rows.length
      ? `<div class="alert alert-info">${icon('alert')}<span>We found <b id="row-count">${rows.length}</b> subjects. Check each row against your schedule and fix anything that was misread before saving.</span></div>`
      : `<div class="alert alert-danger">${icon('alert')}<span>No subjects could be read from this photo. Try a sharper photo, or add your subjects by hand below.</span></div>`}
    <div class="table-wrap confirm-wrap"><table class="table confirm-table" id="confirm-table">
      <thead><tr><th>Code</th><th>Course title</th><th>Days</th><th>Time</th><th>Room</th><th></th></tr></thead>
      <tbody>${(rows.length ? rows : [{}]).map(rowHtml).join('')}</tbody>
    </table></div>
    <button class="btn btn-ghost btn-sm add-row" onclick="document.querySelector('#confirm-table tbody').insertAdjacentHTML('beforeend', rowHtml());countRows()">${icon('plus')} Add a subject</button>
    ${Portal.user.schedule?.length ? '<p class="muted small">Saving replaces the schedule you scanned before.</p>' : ''}`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveScanned()">${icon('check')} Confirm and show on my schedule</button>`);
  document.querySelector('.modal').classList.add('modal-wide');
}
function countRows() { const el = document.getElementById('row-count'); if (el) el.textContent = document.querySelectorAll('#confirm-table tbody tr').length; }

function saveScanned() {
  const rows = [], problems = [];
  document.querySelectorAll('#confirm-table tbody tr').forEach((tr, i) => {
    const v = k => tr.querySelector(`[data-k="${k}"]`).value.trim();
    const bad = k => tr.querySelector(`[data-k="${k}"]`).classList.add('invalid');
    tr.querySelectorAll('.invalid').forEach(el => el.classList.remove('invalid'));
    if (!v('code') && !v('name') && !v('days') && !v('time')) return; // ignore blank rows
    const days = parseDays(v('days')), times = parseTimeRange(v('time')), name = v('name') || v('code');
    if (!name) bad('name');
    if (!days.length) bad('days');
    if (!times) bad('time');
    if (!name || !days.length || !times) return problems.push(i + 1);
    rows.push({ code: v('code'), name, days, start: times[0], end: times[1], room: v('room'), teacher: '' });
  });
  if (problems.length) return Portal.toast(`Fix the highlighted fields in row ${problems.join(', ')}. Days like “Mon / Wed”, time like “8:00 AM - 9:30 AM”.`);
  if (!rows.length) return Portal.toast('Add at least one subject.');
  Portal.confirm('Save this schedule?', `${rows.length} subject${rows.length > 1 ? 's' : ''} will be shown on your timetable and subject list. You can scan again or switch back to the school record at any time.`, 'Save schedule', () => {
    const st = Portal.user;
    st.schedule = rows; st.scheduleSaved = localStamp();
    DB.save(); Portal.go('schedule'); Portal.refresh();
    Portal.toast('Schedule saved.');
  });
}
function resetSchedule() {
  Portal.confirm('Use the school record?', 'Your scanned schedule will be removed and the schedule from the school record shown instead.', 'Use school record', () => {
    const st = Portal.user; delete st.schedule; delete st.scheduleSaved;
    DB.save(); Portal.refresh(); Portal.toast('Showing the school record.');
  });
}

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
    const subs = mySchedule(st), scanned = !!st.schedule?.length;
    return UI.pageHead('Class schedule', `${esc(st.section)} · ${esc(DB.school.term)}`, (scanned ? UI.btn('Use school record', '', 'resetSchedule()') : '') + UI.btn(scanned ? 'Scan again' : 'Scan a schedule', 'scan', 'scanModal()', 'btn-primary')) + `
      ${scanned ? `<div class="alert alert-info source-note">${icon('scan')}<span>Showing the schedule you scanned and confirmed on ${fmtDate(st.scheduleSaved)}.</span></div>` : ''}
      <section class="card flush"><div class="table-wrap">${timetable(subs, s => s.room)}</div></section>
      <section class="card flush mt"><div class="card-head"><h2>My subjects</h2><span class="muted small">${subs.length} subjects</span></div>
        <div class="table-wrap"><table class="table"><thead><tr><th>Subject</th><th>Instructor</th><th>Days</th><th>Time</th><th>Room</th></tr></thead>
        <tbody>${subs.map(s => `<tr><td><div class="subj"><b>${esc(s.name)}</b><span>${esc(s.code)}</span></div></td><td class="muted">${esc(teacherName(s) || '—')}</td><td>${s.days.join(', ')}</td><td class="num">${fmtTime(s.start)} – ${fmtTime(s.end)}</td><td>${esc(s.room || '—')}</td></tr>`).join('')}</tbody></table></div>
      </section>`;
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
