const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const today = () => DAYS[(new Date().getDay() + 6) % 7] || 'Mon';

function scheduleList(st, day) {
  const list = DB.studentSubjects(st).filter(s => s.days.includes(day)).sort((a, b) => a.start.localeCompare(b.start));
  return list.length ? `<ul class="list">${list.map(s => `
    <li><div class="time-box">${fmtTime(s.start).replace(' ', '<span>')}</span></div>
      <div class="grow"><b>${esc(s.name)}</b><div class="muted small">${esc(s.room)} · ${esc(DB.teacher(s.teacher).name)}</div></div>
      <span class="muted small num">${fmtTime(s.start)} – ${fmtTime(s.end)}</span></li>`).join('')}</ul>` : UI.empty('No classes scheduled.');
}

function timetable(subjects, labelFn) {
  const hours = [7, 8, 9, 10, 11, 12, 13, 14];
  const tone = ['', 'alt', 'gold'];
  let html = '<div class="timetable"><div class="tt-head"></div>' + DAYS.map(d => `<div class="tt-head">${d}</div>`).join('');
  for (const h of hours) {
    html += `<div class="tt-time">${fmtTime(h + ':00')}</div>`;
    for (const d of DAYS) {
      const blocks = subjects.filter(s => s.days.includes(d) && Number(s.start.split(':')[0]) === h).map(s => {
        const [sh, sm] = s.start.split(':').map(Number), [eh, em] = s.end.split(':').map(Number);
        const mins = (eh * 60 + em) - (sh * 60 + sm);
        const i = subjects.indexOf(s) % 3;
        return `<div class="tt-block ${tone[i]}" style="top:${4 + sm / 60 * 56}px;height:${mins / 60 * 56 - 8}px"><b>${esc(s.name)}</b><span>${esc(labelFn(s))}</span></div>`;
      }).join('');
      html += `<div class="tt-cell">${blocks}</div>`;
    }
  }
  return html + '</div>';
}

const SCALE = [[90, 'Outstanding'], [85, 'Very Satisfactory'], [80, 'Satisfactory'], [75, 'Fairly Satisfactory'], [0, 'Did Not Meet Expectations']];
const isNum = v => typeof v === 'number';
const avgOf = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
const daysFrom = d => Math.round((new Date(d) - new Date(localStamp().slice(0, 10))) / 864e5);
let annFilter = 'all';

function delta(d) {
  if (d === null) return '<span class="muted">—</span>';
  const tone = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
  return `<span class="delta delta-${tone}">${d > 0 ? icon('trendUp') : d < 0 ? icon('trendDown') : ''}${d > 0 ? '+' : ''}${d}</span>`;
}

function infoRow(ic, label, value) {
  return `<div class="info-row"><span class="info-ic">${icon(ic)}</span><div><span>${esc(label)}</span><b>${value ? esc(value) : '<em class="muted">Not provided</em>'}</b></div></div>`;
}
// ---------- Schedule scanning (photo of a printed schedule -> list of subjects) ----------
const OCR_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let scanResult = null;
const norm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const HEADER_WORDS = /^(subject|subjects|description|time|day|days|room|teacher|instructor|schedule|section|units?|code|class schedule|course|adviser|school year|semester|name|lrn|grade|strand)\b/i;

// Same word, or one OCR slip (a letter wrong, missing or extra) in words of 5+ letters.
function near(a, b) {
  if (a === b) return true;
  if (b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
// Pull subject names out of OCR text: known subjects are matched by name or code (loosely, to survive
// OCR mistakes); other lines that look like a subject title are kept so the student can review them.
function parseSchedule(text, catalog) {
  const found = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\b\d{1,2}[:.]\d{2}\s*(am|pm)?\b/gi, ' ')
      .replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\b(mwf|tth|th|mw)\b/gi, ' ')
      .replace(/\b(room|rm|lab|bldg|building|avr|gym)\b.*$/i, ' ')
      .replace(/[|_~=*#@\[\]{}<>]+/g, ' ').replace(/\s+/g, ' ').trim();
    const n = norm(line);
    if (n.length < 3) continue;
    const words = new Set(n.split(' '));
    const hit = catalog.find(s => {
      if (words.has(s.code.toLowerCase()) || n.includes(norm(s.name))) return true;
      const sw = norm(s.name).split(' ').filter(w => w.length > 2);
      return sw.length && sw.filter(w => [...words].some(x => near(x, w))).length / sw.length >= 0.6;
    });
    if (hit) { found.set(hit.code, { name: hit.name, code: hit.code, known: true }); continue; }
    const title = line.replace(/[^A-Za-z0-9&().,' -]/g, '').replace(/\s+/g, ' ').replace(/^[\s\-.,&]+|[\s\-.,&(]+$/g, '').trim();
    const letters = (title.match(/[A-Za-z]/g) || []).length;
    if (title.length >= 4 && title.length <= 60 && letters / title.length > 0.7 && /[A-Za-z]{3}/.test(title) && !HEADER_WORDS.test(title))
      found.set('x:' + norm(title), { name: title, code: '', known: false });
  }
  return [...found.values()];
}
console.assert((() => {
  const cat = [{ code: 'PRECAL', name: 'Pre-Calculus' }, { code: 'PHYS1', name: 'General Physics 1' }];
  const r = parseSchedule('SUBJECT TIME ROOM\nPre-Calculus 7:30 AM Mon/Wed Science Lab 3\nGeneral Physlcs 1 9:45\nMusic Appreciation 1:00 PM Room 204\n', cat);
  return r.length === 3 && r[0].code === 'PRECAL' && r[1].code === 'PHYS1' && r[2].name === 'Music Appreciation' && !r[2].known;
})(), 'parseSchedule broken');

function loadOcr() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = OCR_SRC; s.onload = ok; s.onerror = () => fail(new Error('Could not load the text reader. Check your connection.'));
    document.head.append(s);
  });
}

async function readSchedule(image, onProgress) {
  await loadOcr();
  const worker = await Tesseract.createWorker('eng', 1, { logger: m => m.status === 'recognizing text' && onProgress(m.progress) });
  try { return (await worker.recognize(image)).data.text; } finally { await worker.terminate(); }
}

function scanModal() {
  Portal.modal('Scan a class schedule', `
    <p class="muted">Take a clear photo of your printed class schedule, or upload a screenshot. The subjects are read on this device and are not uploaded.</p>
    <label class="drop" id="scan-drop">
      <input type="file" id="scan-file" accept="image/*" capture="environment" onchange="scanPreview(this.files[0])">
      <span id="scan-pick">${icon('scan')}<b>Choose a photo or take one</b><span class="muted small">JPG or PNG, schedule held flat and well lit</span></span>
      <img id="scan-img" alt="Selected schedule" hidden>
    </label>
    <div id="scan-progress" hidden><div class="bc-row small"><span id="scan-status">Reading…</span><b class="num" id="scan-pct">0%</b></div><div class="bar"><i id="scan-bar" style="width:0%"></i></div></div>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" id="scan-go" onclick="runScan()" disabled>${icon('scan')} Read subjects</button>`);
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
  const go = document.getElementById('scan-go'), prog = document.getElementById('scan-progress');
  if (go) go.disabled = true;
  if (prog) prog.hidden = false;
  const setP = p => { const b = document.getElementById('scan-bar'); if (b) { b.style.width = p * 100 + '%'; document.getElementById('scan-pct').textContent = Math.round(p * 100) + '%'; } };
  try {
    const text = await readSchedule(image, setP);
    const st = Portal.user, mine = DB.studentSubjects(st);
    const found = parseSchedule(text, DB.data.subjects).map(f => ({ ...f, registered: mine.some(m => m.code === f.code) }));
    scanResult = { found, missing: mine.filter(m => !found.some(f => f.code === m.code)), date: localStamp() };
    Portal.closeModal(); Portal.go('schedule'); Portal.refresh();
    Portal.toast(found.length ? `Found ${found.length} subject${found.length > 1 ? 's' : ''}.` : 'No subjects found. Try a clearer photo.');
  } catch (e) {
    Portal.toast(e.message || 'Could not read that photo.');
    if (go) go.disabled = false;
  }
}
function scanCard() {
  if (!scanResult) return '';
  const { found, missing } = scanResult;
  const list = found.map(f => f.name).join('\n');
  return `<section class="card scan-card">
    <div class="card-head"><h2>${icon('scan')} Scanned subjects</h2>
      <div class="page-actions">${UI.btn('Copy list', 'clipboard', `navigator.clipboard.writeText(${esc(JSON.stringify(list))}).then(() => Portal.toast('Subject list copied.'), () => Portal.toast('Copy is not allowed here.'))`, 'btn-sm')}${UI.btn('Scan again', 'scan', 'scanModal()', 'btn-sm')}<button class="icon-btn" title="Clear results" aria-label="Clear scan results" onclick="scanResult=null;Portal.refresh()">${icon('x')}</button></div></div>
    ${found.length ? `<ol class="scan-list">${found.map(f => `<li><span class="grow"><b>${esc(f.name)}</b>${f.code ? `<span class="muted small"> · ${esc(f.code)}</span>` : ''}</span>${f.registered ? UI.pill('Registered', 'ok') : f.known ? UI.pill('Other section', 'neutral') : UI.pill('Not in your record', 'warn')}</li>`).join('')}</ol>` : UI.empty('No subjects were recognised. Try a sharper, well-lit photo.')}
    ${missing.length ? `<div class="alert alert-info">${icon('alert')}<span>Registered but not found in the photo: ${missing.map(m => esc(m.name)).join(', ')}.</span></div>` : found.length ? `<div class="alert alert-ok">${icon('check')}<span>All your registered subjects appear on this schedule.</span></div>` : ''}
  </section>`;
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
    const subs = DB.studentSubjects(st);
    const ann = DB.data.announcements.filter(a => a.audience !== 'teachers').slice(0, 3);
    return `
      <div class="hero">
        <div>
          <h1>Good day, ${esc(st.name.split(' ')[0])}</h1>
          <p>Here is your summary for ${esc(DB.school.period)}, ${esc(DB.school.year)}.</p>
          <div class="hero-meta"><span>${esc(st.grade)} · ${esc(st.section)}</span><span>LRN ${esc(st.id)}</span><span>${esc(st.strand)}</span></div>
        </div>
        ${UI.btn('View report card', 'printer', "Portal.go('grades')")}
      </div>
      <div class="grid grid-4">
        ${UI.stat('chart', 'General average', generalAverage(st), descriptor(Math.round(generalAverage(st))))}
        ${UI.stat('clock', 'Attendance', pct + '%', `${st.attendance.absent} absent · ${st.attendance.tardy} late`)}
        ${UI.stat('book', 'Subjects', subs.length, `${subs.filter(s => s.days.includes(today())).length} today`)}
        ${UI.stat('cap', 'Enrollment', esc(st.status), esc(DB.school.term))}
      </div>
      <div class="split mt">
        <div class="stack">
          ${UI.card(`Today · ${today()}`, scheduleList(st, today()), `<button class="link" onclick="Portal.go('schedule')">Full schedule</button>`)}
          ${UI.card('Subject performance', `<div class="bars">${subs.map(s => {
            const f = finalGrade(DB.gradeOf(st.id, s.code));
            return `<div class="bars-row"><span>${esc(s.name)}</span><div class="bar"><i style="width:${f ? (f - 60) / 40 * 100 : 0}%"></i></div><b>${f ?? '—'}</b></div>`;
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
    const rows = DB.studentSubjects(st).map(s => {
      const g = DB.gradeOf(st.id, s.code), f = finalGrade(g);
      return { s, g, f, d: isNum(g.q1) && isNum(g.q2) ? g.q2 - g.q1 : null };
    });
    const graded = rows.filter(r => r.f !== null);
    const avg = Number(generalAverage(st)) || null;
    const qAvg = k => avgOf(rows.map(r => r.g[k]).filter(isNum));
    const q1 = qAvg('q1'), q2 = qAvg('q2');
    const best = graded.reduce((a, b) => (b.f > a.f ? b : a), graded[0]);
    const low = graded.reduce((a, b) => (b.f < a.f ? b : a), graded[0]);
    const failing = graded.filter(r => r.f < 75).length;
    const print = "self !== top ? Portal.toast('Printing works when the portal is opened on its own.') : window.print()";

    return UI.pageHead('Grades', `${esc(DB.school.term)} · ${esc(DB.school.year)} · ${esc(st.section)}`, UI.btn('Print report card', 'printer', print)) + `
      <section class="card grade-summary">
        <div class="ring" style="--p:${avg ? Math.max(0, (avg - 60) / 40 * 100) : 0}">
          <div><b>${avg ? avg.toFixed(2) : '—'}</b><span>General average</span></div>
        </div>
        <div class="gs-main">
          <div class="gs-title">${avg ? UI.pill(descriptor(Math.round(avg)), 'ok') : ''}${failing ? UI.pill(`${failing} subject${failing > 1 ? 's' : ''} below 75`, 'bad') : UI.pill('Passing all subjects', 'brand')}</div>
          <div class="gs-grid">
            <div><span>Quarter trend</span><b class="num">${q1 ? q1.toFixed(1) : '—'} ${icon('chevron')} ${q2 ? q2.toFixed(1) : '—'}</b>${q1 && q2 ? delta(Number((q2 - q1).toFixed(1))) : ''}</div>
            <div><span>Highest</span><b>${best ? esc(best.s.name) : '—'}</b><em class="num">${best?.f ?? ''}</em></div>
            <div><span>Needs focus</span><b>${low ? esc(low.s.name) : '—'}</b><em class="num">${low?.f ?? ''}</em></div>
            <div><span>Subjects graded</span><b class="num">${graded.length} of ${rows.length}</b><em>${esc(DB.school.period)} open</em></div>
          </div>
        </div>
      </section>

      <section class="card flush mt">
        <div class="card-head"><h2>Report card</h2>${UI.pill(DB.school.period + ' in progress', 'brand')}</div>
        <div class="table-wrap"><table class="table grades-table">
          <thead><tr><th>Subject</th><th class="c">Q1</th><th class="c">Q2</th><th class="c">Q3</th><th class="c">Q4</th><th>Final grade</th><th class="c">Change</th><th>Remarks</th></tr></thead>
          <tbody>${rows.map(({ s, g, f, d }) => {
            const q = k => `<td class="c num">${g[k] ?? '<span class="muted">—</span>'}</td>`;
            return `<tr>
              <td><div class="subj"><b>${esc(s.name)}</b><span>${esc(s.code)} · ${esc(DB.teacher(s.teacher).name)}</span></div></td>
              ${q('q1')}${q('q2')}${q('q3')}${q('q4')}
              <td><div class="final-cell"><b class="num">${f ?? '—'}</b><div class="bar ${f !== null && f < 75 ? 'bad' : ''}"><i style="width:${f ? Math.max(0, (f - 60) / 40 * 100) : 0}%"></i></div></div></td>
              <td class="c">${delta(d)}</td>
              <td>${f === null ? '<span class="muted">Pending</span>' : UI.pill(descriptor(f), f >= 75 ? 'ok' : 'bad')}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
        <div class="scale">
          <span class="muted small">Grading scale</span>
          ${SCALE.map(([min, label], i) => `<span class="scale-item"><b class="num">${i ? `${min}–${SCALE[i - 1][0] - 1}` : '90–100'}</b>${esc(label)}</span>`).join('').replace('0–74', 'Below 75')}
        </div>
      </section>
      <p class="muted small mt">Final grade is the average of the quarters encoded so far. Grades are posted by your subject teachers.</p>`;
  },
  schedule(st) {
    const subs = DB.studentSubjects(st);
    return UI.pageHead('Class schedule', `${esc(st.section)} · ${esc(DB.school.term)}`, UI.btn('Scan a schedule', 'scan', 'scanModal()', 'btn-primary')) +
      scanCard() +
      `<section class="card flush ${scanResult ? 'mt' : ''}"><div class="table-wrap">${timetable(subs, s => s.room)}</div></section>
      <section class="card flush mt"><div class="card-head"><h2>My subjects</h2><span class="muted small">${subs.length} subjects</span></div>
        <div class="table-wrap"><table class="table"><thead><tr><th>Subject</th><th>Teacher</th><th>Days</th><th>Time</th><th>Room</th></tr></thead>
        <tbody>${subs.map(s => `<tr><td><div class="subj"><b>${esc(s.name)}</b><span>${esc(s.code)}</span></div></td><td class="muted">${esc(DB.teacher(s.teacher).name)}</td><td>${s.days.join(', ')}</td><td class="num">${fmtTime(s.start)} – ${fmtTime(s.end)}</td><td>${esc(s.room)}</td></tr>`).join('')}</tbody></table></div>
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
          <span class="muted num">LRN ${esc(st.id)}</span>
          <div class="ph-tags">${UI.pill(`${st.grade} · ${st.section}`, 'brand')}${UI.pill(st.strand)}${UI.pill(st.status, UI.tone(st.status))}</div>
        </div>
        <div class="ph-stats">
          <div><span>General average</span><b class="num">${generalAverage(st)}</b></div>
          <div><span>Attendance</span><b class="num">${pct.toFixed(1)}%</b></div>
          <div><span>Subjects</span><b class="num">${DB.studentSubjects(st).length}</b></div>
        </div>
      </section>
      <div class="split mt">
        <div class="stack">
          ${UI.card('Academic information', `<div class="info-grid">
            ${infoRow('cap', 'Grade & section', `${st.grade} · ${st.section}`)}${infoRow('layers', 'Track / strand', st.strand)}
            ${infoRow('user', 'Class adviser', adviser)}${infoRow('calendar', 'School year', `${DB.school.year} · ${DB.school.term}`)}
          </div>`)}
          ${UI.card('Contact & guardian', `<div class="info-grid">
            ${infoRow('mail', 'School email', st.email)}${infoRow('phone', 'Mobile number', st.contact)}
            ${infoRow('users', 'Parent / guardian', st.guardian)}${infoRow('building', 'Home address', st.address)}
          </div>`)}
        </div>
        <div class="stack">
          ${UI.card('Attendance', `<div class="att">
            <div class="bar"><i style="width:${pct}%"></i></div>
            <div class="att-grid"><div><b class="num">${a.present}</b><span>Present</span></div><div><b class="num">${a.absent}</b><span>Absent</span></div><div><b class="num">${a.tardy}</b><span>Late</span></div></div>
            <p class="muted small">${a.days} school days so far this term.</p></div>`)}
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
    verifyLabel: 'LRN',
    verifyPlaceholder: '12-digit Learner Reference Number',
    verifyHint: 'Only used once, to confirm the account is yours.',
    // shortcut: LRN stands in for an emailed verification code until the database step adds real email sending.
    async create(email, lrn, pw) {
      const st = DB.studentByEmail(email);
      if (!st || st.id !== lrn) throw new Error('We could not find a student with that university email and LRN. Check both, or contact the registrar.');
      if (st.password || st.passwordHash) throw new Error('This account already has a password. Sign in instead, or ask the registrar to reset it.');
      if (st.status === 'Inactive') throw new Error('This account is inactive. Please contact the registrar.');
      st.passwordHash = await hashPassword(pw);
      DB.save();
      return st;
    },
  },
  searchHint: 'Search subjects, teachers…',
  demo: [{ id: 'juan.delacruz@universityofbohol.edu.ph', password: 'student123', label: 'Grade 12 · Juan' }, { id: 'maria.santos@universityofbohol.edu.ph', password: 'student123', label: 'Grade 10 · Maria' }],
  findUser: id => DB.student(id),
  async authenticate(email, pw) {
    const s = DB.studentByEmail(email);
    if (s && !s.password && !s.passwordHash) throw new Error('You have not set a password yet. Choose “Set up your password” below.');
    if (s?.status === 'Inactive') throw new Error('This account is inactive. Please contact the registrar.');
    return s && (s.passwordHash ? s.passwordHash === await hashPassword(pw) : s.password === pw) ? s : null;
  },
  subtitle: s => `${s.grade} · ${s.section}`,
  nav: [
    { id: 'dashboard', label: 'Dashboard', icon: 'home', section: 'Overview' },
    { id: 'grades', label: 'Grades', icon: 'chart', section: 'Academics' },
    { id: 'schedule', label: 'Schedule', icon: 'calendar', section: 'Academics' },
    { id: 'news', label: 'Announcements', icon: 'megaphone', section: 'School' },
    { id: 'profile', label: 'Profile', icon: 'user', section: 'School' },
  ],
  views: studentViews,
});
