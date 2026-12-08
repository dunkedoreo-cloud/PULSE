// Class schedule scanning and timetable, shared by the student and faculty portals.
// Needs core.js (Portal, UI, esc) and data.js (DB) loaded first.
const today = () => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(new Date().getDay() + 6) % 7];

function scheduleList(st, day) {
  const list = mySchedule(st).filter(s => s.days.includes(day)).sort((a, b) => a.start.localeCompare(b.start));
  return list.length ? `<ul class="list">${list.map(s => `
    <li><div class="time-box">${fmtTime(s.start).replace(' ', '<span>')}</span></div>
      <div class="grow"><b>${esc(s.name)}</b><div class="muted small">${[s.room, isTeacher(st) ? s.section : teacherName(s)].filter(Boolean).map(esc).join(' · ')}</div></div>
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
// The colon may be missing when OCR drops it ("930 AM", "1130AM"); minutes must then sit right after the hour.
const TIME_RANGE = /(\d{1,2})(?:\s*[:.;]\s*|)(\d{2})(?:\s*([ap])(?:\.?\s*m)?\.?(?![a-z]))?\s*(?:-|–|—|~|to)\s*(\d{1,2})(?:\s*[:.;]\s*|)(\d{2})(?:\s*([ap])(?:\.?\s*m)?\.?(?![a-z]))?/i;
const DAY_WORD = '(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\\.?';
const DAYS_AT_END = new RegExp(`(${DAY_WORD}(?:\\s*[/,&+-]\\s*${DAY_WORD}|\\s+${DAY_WORD})*|\\b(?:mwf|tth|mw|th|m|t|w|f|s)(?:\\s*[/,]\\s*(?:th|m|t|w|f|s))*)\\s*$`, 'i');
const CODE_RE = /^([A-Za-z]{2,5}\s?-?\d{2,4}[A-Za-z]?(?:\s+(?:lec|lab))?)\s+(.+)$/i;
// Fallback for misread codes (OCR turns 1 into I, l or M): letters then a token holding at least one digit.
const LOOSE_CODE_RE = /^([A-Z]{2,5}\s?[A-Za-z0-9]*\d[A-Za-z0-9]*(?:\s+(?:lec|lab))?)\s+(.+)$/i;
// Common OCR misreads of day names, only applied to text already known to be a days cell.
const DAY_FIX = { the: 'thu', thw: 'thu', tbu: 'thu', tne: 'tue', tus: 'tue', sut: 'sat', sal: 'sat', sar: 'sat', mor: 'mon', man: 'mon', wec: 'wed', wad: 'wed', fn: 'fri', fr: 'fri' };

const to24 = (h, m, ap) => `${String(ap === 'p' && h < 12 ? h + 12 : ap === 'a' && h === 12 ? 0 : h).padStart(2, '0')}:${m}`;

// "Mon / Wed", "Tue/Thu", "MWF", "TTh" -> ['Mon', 'Wed', ...]
function parseDays(t) {
  t = t.replace(/[a-z]+/gi, w => DAY_FIX[w.toLowerCase()] || w);
  const s = t.toLowerCase().replace(/\s+/g, '');
  const compact = { mwf: ['Mon', 'Wed', 'Fri'], tth: ['Tue', 'Thu'], mw: ['Mon', 'Wed'], th: ['Thu'], m: ['Mon'], t: ['Tue'], w: ['Wed'], f: ['Fri'], s: ['Sat'] };
  if (compact[s]) return compact[s];
  const out = [...t.toLowerCase().matchAll(/(mon|tue|wed|thu|fri|sat|sun)/g)].map(m => DAY_MAP[m[1]]);
  return [...new Set(out)];
}
// A cell that holds only day names (and separators), e.g. "Mon / Wed", "Tue / The", "Sut".
function isDaysCell(c) {
  const words = c.toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ');
  return words[0] !== '' && words.every(w => /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*$/.test(DAY_FIX[w] || w) || /^(mwf|tth|mw|th)$/.test(w)) && parseDays(c).length > 0;
}

// "8:00 AM - 9:30 AM" -> ['08:00', '09:30']; a missing AM/PM is taken from the other end.
function parseTimeRange(t) {
  const m = t.match(TIME_RANGE);
  if (!m) return null;
  let [, h1, m1, a1, h2, m2, a2] = m;
  h1 = +h1; h2 = +h2; a1 = a1?.toLowerCase(); a2 = a2?.toLowerCase();
  if (+m1 > 59 || +m2 > 59 || +m1 % 5 || +m2 % 5) return null; // class times sit on 5-minute marks; rules out IDs like 2026-10021
  if (h1 > 12 || h2 > 12 || h1 === 0 && !a1) return h1 <= 23 && h2 <= 23 ? [to24(h1, m1), to24(h2, m2)] : null;
  if (!a2) a2 = h2 >= 7 && h2 < 12 ? 'a' : 'p';
  if (!a1) a1 = a2 === 'p' && h1 !== 12 && (h1 > h2 || h2 === 12) ? 'a' : a2;
  const start = to24(h1, m1, a1), end = to24(h2, m2, a2);
  return start < end ? [start, end] : null;
}

// Instructor written as "Surname, Given M." at the end of a title; a "." may stand in for the comma when an initial follows.
const NAME_AT_END = /^(.*\S)\s((?:(?:De|Del|Dela|Delos|De la|San|Sta\.?)\s)?[A-Z][A-Za-z'-]+(?:\s(?:Jr|Sr|II|III|IV)\.?)?)([,.])\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)*(?:\s[A-Z]\.?)?)$/;
const fixName = n => n.replace(/^([A-Z][A-Za-z'-]+(?:\s(?:Jr|Sr)\.?)?)\.\s(?=[A-Z])/, '$1, ').replace(/\s+/g, ' ').trim();

// Table cells: OCR keeps column gaps as 3+ spaces. Single characters at the edges are table borders read as "i", "|", ":".
function cellsOf(raw) {
  const parts = [...raw.matchAll(/\S+(?:\s{1,2}\S+)*/g)].map(m => ({ text: m[0], at: m.index }));
  while (parts.length && parts[0].text.length <= 1) parts.shift();
  while (parts.length && parts.at(-1).text.length <= 1) parts.pop();
  return parts.map(p => ({ at: p.at, text: p.text.replace(/[|_[\]{}<>=*#@~]+/g, ' ').replace(/\s+/g, ' ').trim() })).filter(p => p.text);
}

// [code] title [instructor] from the cells before the days.
function splitLead(cells) {
  let code = '', title = cells[0] || '', instructor = cells.slice(1).join(' ');
  if (cells.length >= 2 && /^[A-Z]{2,5}\s?-?\d{1,4}[A-Z]?(?:\s(?:lec|lab))?$/i.test(cells[0])) { code = cells[0]; title = cells[1]; instructor = cells.slice(2).join(' '); }
  if (!instructor) {
    const nm = title.match(NAME_AT_END);
    if (nm && /[A-Za-z]{3}/.test(nm[1]) && (nm[3] === ',' || /\s[A-Z]\.?$/.test(nm[4]))) { title = nm[1]; instructor = `${nm[2]}, ${nm[4]}`; }
  }
  if (!code) {
    const cm = title.match(CODE_RE) || title.match(LOOSE_CODE_RE);
    if (cm) { code = cm[1]; title = cm[2]; }
  }
  code = code.replace(/\s+/g, ' ').toUpperCase().replace(/ (LEC|LAB)$/, (_, x) => ' ' + x[0] + x.slice(1).toLowerCase());
  const twice = title.match(/^(.+?)\s+\1$/i); // OCR often reads "Ethics | Ethics" as one line
  if (twice) { title = twice[1]; code = code || twice[1]; }
  return { code, title: title.replace(/[\s\-–,.:]+$/, '').trim(), instructor: instructor.trim() };
}

// Days, time and room from one line's cells; the lead cells hold [code] title [instructor].
function parseLine(cells) {
  const txt = cells.map(c => c.text), di = txt.findIndex(isDaysCell);
  let lead, tail, days = [];
  if (di >= 0) { lead = txt.slice(0, di); tail = txt.slice(di + 1).join(' '); days = parseDays(txt[di]); }
  else {
    const all = txt.join('   '), tm = all.match(TIME_RANGE);
    if (!tm) return { lead: txt, days, times: null, room: '', timeRaw: '', rowLike: false };
    let before = all.slice(0, tm.index).trim();
    tail = all.slice(tm.index);
    const dm = before.match(DAYS_AT_END);
    if (dm) { days = parseDays(dm[1]); before = before.slice(0, dm.index).trim(); }
    lead = before.split(/\s{3,}/).map(x => x.trim()).filter(Boolean);
  }
  const tm = tail.match(TIME_RANGE), times = tm ? parseTimeRange(tm[0]) : null;
  const junk = tail.match(/^(?:\S*[\d$]\S*\s*|[ap]\.?m\.?\s*)+/i)?.[0] || '';
  const room = (tm ? tail.slice(tm.index + tm[0].length) : tail.slice(junk.length)).replace(/^[\s\-–,.]+|[\s\-–,.]+$/g, '').trim();
  return { lead, days, times, room, timeRaw: (tm ? tm[0] : junk).trim(), rowLike: true };
}

// One row per table line. Rows are kept even when the time was misread, so it can be fixed in the confirmation pop-up.
// Wrapped cells are merged: a title + instructor line above its time line, or an instructor's second line below its row.
function parseScheduleRows(text) {
  const rows = [];
  let pending = null, last = null, titleAt = null;
  for (const raw of text.split(/\r?\n/)) {
    const cells = cellsOf(raw);
    if (!cells.length) { pending = last = null; continue; }
    const p = parseLine(cells);
    if (p.rowLike) {
      let { code, title, instructor } = splitLead(p.lead);
      if (pending) {
        title = `${pending.title} ${title}`.trim();
        const ini = title.match(/\s([A-Z])\.?$/); // "…or MCT O." — the initial belongs to the wrapped instructor
        if (ini && pending.instructor) { title = title.slice(0, ini.index); instructor = `${pending.instructor} ${ini[1]}. ${instructor}`; }
        else instructor = `${pending.instructor} ${instructor}`;
        code = code || pending.code; pending = null;
      }
      if (!/[A-Za-z]{3}/.test(title)) { last = null; continue; }
      if (titleAt === null && p.lead.length) titleAt = cells[0].at;
      last = { code, name: title, instructor: fixName(instructor), days: p.days, start: p.times?.[0] || '', end: p.times?.[1] || '', room: p.room, timeRaw: p.times ? '' : p.timeRaw };
      rows.push(last);
    } else if (cells.length >= 2 && (cells.map(c => c.text).join(' ').match(/\b(course|title|instructor|days?|time|room|code|units?)\b/gi) || []).length < 2) {
      pending = splitLead(cells.map(c => c.text)); last = null;
    } else if (last && titleAt !== null && cells.length === 1) {
      if (cells[0].at > titleAt + 12) last.instructor = fixName(`${last.instructor} ${cells[0].text}`);
      else if (Math.abs(cells[0].at - titleAt) <= 6) last.name += ' ' + cells[0].text;
    }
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
// Real OCR output of a title / instructor / days / time / room table (no code column), with its misreads and wrapped cells.
console.assert((() => {
  const r = parseScheduleRows([
    'saved.', '', '|',
    'i          Modern Tools                                              Apao, Norma J            Mon / Wed        8:00 AM - 930 AM        Lecture Room 201             i',
    ':          Discrete Structures 1                                     Pagay. Angelie B          Mon | Wed       10:00 AM - 11.30 AM      Lecture Room 302            i',
    '!          Fundamentals of Engineering Mathematcs 1            Cousin, Gasper            Tue / Thu        10:00 AM- 11:30AM Lecture Room 301            |',
    '\\                                                   Stephen C                                                                      !',
    '           Understanding the Self                                     Sabal, Jessica S.           Tue / The          130PM-300PM Lecture Room 108             :',
    'H           Fundamentals of Programming Lab                       Apao, Norma J                 Fri              1:00 PM - 400 PM         Computer Lab 1               i',
    'i           Physical Activities Towards Health and Fitness 1         Zacarias Jr, Dando                                                                                           H',
    '|           (PATHF 1): Movernent Competency Training or MCT O.                               Sut            $300 1130AM         University Gym               i',
    'i           National Service Training Program 1                       rn ce                Sat             1:00 PM - 4.00 PM         Campus Grounds              i',
  ].join('\n'));
  const at = n => r.find(x => x.name.startsWith(n)) || {};
  return r.length === 7
    && at('Modern Tools').name === 'Modern Tools' && at('Modern Tools').instructor === 'Apao, Norma J' && at('Modern Tools').start === '08:00' && at('Modern Tools').end === '09:30' && at('Modern Tools').room === 'Lecture Room 201'
    && at('Discrete').instructor === 'Pagay, Angelie B' && at('Discrete').days.join() === 'Mon,Wed' && at('Discrete').end === '11:30'
    && at('Fundamentals of Engineering').instructor === 'Cousin, Gasper Stephen C' && at('Fundamentals of Engineering').room === 'Lecture Room 301'
    && at('Understanding').days.join() === 'Tue,Thu' && at('Understanding').start === '13:30' && at('Understanding').end === '15:00'
    && at('Fundamentals of Programming Lab').end === '16:00'
    && at('Physical').name === 'Physical Activities Towards Health and Fitness 1 (PATHF 1): Movernent Competency Training or MCT' && at('Physical').instructor === 'Zacarias Jr, Dando O.' && at('Physical').days.join() === 'Sat' && at('Physical').start === '' && at('Physical').room === 'University Gym' && at('Physical').timeRaw === '$300 1130AM'
    && at('National').days.join() === 'Sat' && at('National').start === '13:00';
})(), 'parseScheduleRows: column table');

// A confirmed scanned schedule replaces the school record on the schedule views; grades and attendance stay on the school record.
const isTeacher = u => 'dept' in u;
const mySchedule = u => u.schedule?.length ? u.schedule : isTeacher(u) ? DB.teacherSubjects(u) : DB.studentSubjects(u);
const teacherName = s => (s.teacher && DB.teacher(s.teacher)?.name) || s.instructor || '';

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
  <td><input class="input" data-k="code" value="${esc(r.code || '')}" placeholder="Optional" aria-label="Course code"></td>
  <td><input class="input" data-k="name" value="${esc(r.name || '')}" placeholder="Course title" aria-label="Course title"></td>
  <td><input class="input" data-k="instructor" value="${esc(r.instructor || '')}" placeholder="Surname, Given M." aria-label="Instructor"></td>
  <td><input class="input" data-k="days" value="${esc((r.days || []).join(' / '))}" placeholder="Mon / Wed" aria-label="Days"></td>
  <td><input class="input${r.timeRaw && !r.start ? ' invalid' : ''}" data-k="time" value="${r.start ? `${fmtTime(r.start)} - ${fmtTime(r.end)}` : esc(r.timeRaw || '')}" placeholder="8:00 AM - 9:30 AM" aria-label="Time"></td>
  <td><input class="input" data-k="room" value="${esc(r.room || '')}" placeholder="Room" aria-label="Room"></td>
  <td><button class="icon-btn" title="Remove row" aria-label="Remove row" onclick="this.closest('tr').remove();countRows()">${icon('trash')}</button></td></tr>`;

function confirmModal(rows) {
  Portal.modal('Confirm your schedule', `
    ${rows.length
      ? `<div class="alert alert-info">${icon('alert')}<span>We found <b id="row-count">${rows.length}</b> subjects. Check each row against your schedule and fix anything that was misread before saving.</span></div>`
      : `<div class="alert alert-danger">${icon('alert')}<span>No subjects could be read from this photo. Try a sharper photo, or add your subjects by hand below.</span></div>`}
    <div class="table-wrap confirm-wrap"><table class="table confirm-table" id="confirm-table">
      <thead><tr><th>Code</th><th>Course title</th><th>Instructor</th><th>Days</th><th>Time</th><th>Room</th><th></th></tr></thead>
      <tbody>${(rows.length ? rows : [{}]).map(rowHtml).join('')}</tbody>
    </table></div>
    <button class="btn btn-ghost btn-sm add-row" onclick="document.querySelector('#confirm-table tbody').insertAdjacentHTML('beforeend', rowHtml());countRows()">${icon('plus')} Add a subject</button>
    ${Portal.user.schedule?.length ? '<p class="muted small">Saving replaces the schedule you scanned before.</p>' : ''}`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveScanned()">${icon('check')} Confirm and show on my schedule</button>`);
  document.querySelector('.modal').classList.add('modal-wide');
}
function countRows() { const el = document.getElementById('row-count'); if (el) el.textContent = document.querySelectorAll('#confirm-table tbody tr').length; }

// Pairs of classes that share a day and overlap in time, e.g. ["CS 311A and Ethics on Mon"].
function clashes(rows) {
  const out = [];
  rows.forEach((a, i) => rows.slice(i + 1).forEach(b => {
    const day = a.days.find(d => b.days.includes(d));
    if (day && a.start < b.end && b.start < a.end) out.push(`${a.code || a.name} and ${b.code || b.name} on ${day}`);
  }));
  return out;
}
console.assert(clashes([{ code: 'A', days: ['Mon'], start: '08:00', end: '09:30' }, { code: 'B', days: ['Mon', 'Wed'], start: '09:00', end: '10:00' }, { code: 'C', days: ['Mon'], start: '09:30', end: '11:00' }]).join() === 'A and B on Mon,B and C on Mon', 'clashes');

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
    rows.push({ code: v('code'), name, instructor: v('instructor'), days, start: times[0], end: times[1], room: v('room'), teacher: '' });
  });
  if (problems.length) return Portal.toast(`Fix the highlighted fields in row ${problems.join(', ')}. Days like “Mon / Wed”, time like “8:00 AM - 9:30 AM”.`);
  if (!rows.length) return Portal.toast('Add at least one subject.');
  const clash = clashes(rows);
  const note = clash.length ? ` Heads up: these classes overlap: ${clash.join('; ')}. Fix the times first if that is a misread.` : '';
  Portal.confirm(clash.length ? 'Save with overlapping classes?' : 'Save this schedule?', `${rows.length} subject${rows.length > 1 ? 's' : ''} will be shown on your timetable and subject list. You can scan again or switch back to the school record at any time.${note}`, 'Save schedule', async () => {
    const st = Portal.user;
    st.schedule = rows; st.scheduleSaved = localStamp();
    if (!await DB.save()) return; Portal.go('schedule'); Portal.refresh();
    Portal.toast('Schedule saved.');
  });
}
function resetSchedule() {
  Portal.confirm('Use the school record?', 'Your scanned schedule will be removed and the schedule from the school record shown instead.', 'Use school record', async () => {
    const st = Portal.user; delete st.schedule; delete st.scheduleSaved;
    if (!await DB.save()) return; Portal.refresh(); Portal.toast('Showing the school record.');
  });
}

// Schedule page shared by the student and faculty portals.
// Laptop/tablet: week grid + table. Phone (<768px, via CSS): a day picker with that day's classes, and subject cards.
let schedDay = null;
function scheduleView(u, subtitle) {
  const subs = mySchedule(u), scanned = !!u.schedule?.length, t = isTeacher(u);
  const who = s => (t ? s.section : teacherName(s)) || '';
  const days = WEEK.filter((d, i) => i < 5 || subs.some(s => s.days.includes(d)));
  const day = days.includes(schedDay) ? schedDay : days.includes(today()) ? today() : days[0];
  const ofDay = subs.filter(s => s.days.includes(day)).sort((a, b) => a.start.localeCompare(b.start));
  return UI.pageHead('Class schedule', `${esc(subtitle)} · ${esc(DB.school.term)}`, (scanned ? UI.btn('Use school record', '', 'resetSchedule()') : '') + UI.btn(scanned ? 'Scan again' : 'Scan a schedule', 'scan', 'scanModal()', 'btn-primary')) + `
    ${scanned ? `<div class="alert alert-info source-note">${icon('scan')}<span>Showing the schedule you scanned and confirmed on ${fmtDate(u.scheduleSaved)}.</span></div>` : ''}
    <section class="card flush only-wide"><div class="table-wrap">${timetable(subs, s => s.room)}</div></section>

    <section class="card only-phone day-view">
      <div class="day-tabs" role="tablist">${days.map(d => {
        const n = subs.filter(s => s.days.includes(d)).length;
        return `<button role="tab" aria-selected="${d === day}" class="${d === day ? 'active' : ''}" onclick="schedDay='${d}';Portal.refresh()"><b>${d}</b><span>${n || '–'}</span></button>`;
      }).join('')}</div>
      ${ofDay.length ? `<ol class="agenda">${ofDay.map((s, i) => `
        <li class="agenda-item tone-${i % 3}">
          <div class="agenda-time num"><b>${fmtTime(s.start)}</b><span>${fmtTime(s.end)}</span></div>
          <div class="agenda-body"><b>${esc(s.name)}</b>
            <span>${[s.code, s.room, who(s)].filter(Boolean).map(esc).join(' · ')}</span></div>
        </li>`).join('')}</ol>` : UI.empty(`No classes on ${day}.`)}
    </section>

    <section class="card flush mt"><div class="card-head"><h2>${t ? 'My teaching schedule' : 'My subjects'}</h2><span class="muted small">${subs.length} subjects</span></div>
      <div class="table-wrap only-wide"><table class="table"><thead><tr><th>Subject</th><th>${t ? 'Section' : 'Instructor'}</th><th>Days</th><th>Time</th><th>Room</th></tr></thead>
      <tbody>${subs.map(s => `<tr><td><div class="subj"><b>${esc(s.name)}</b><span>${esc(s.code)}</span></div></td><td class="muted">${esc(who(s) || '—')}</td><td>${s.days.join(', ')}</td><td class="num">${fmtTime(s.start)} – ${fmtTime(s.end)}</td><td>${esc(s.room || '—')}</td></tr>`).join('')}</tbody></table></div>
      <ul class="subj-cards only-phone">${subs.map(s => `<li>
        <div class="sc-top"><b>${esc(s.name)}</b><span class="sc-code">${esc(s.code)}</span></div>
        <div class="sc-meta">
          <span>${icon('calendar')}${s.days.join(', ')} · ${fmtTime(s.start)} – ${fmtTime(s.end)}</span>
          ${s.room ? `<span>${icon('building')}${esc(s.room)}</span>` : ''}
          ${who(s) ? `<span>${icon(t ? 'users' : 'user')}${esc(who(s))}</span>` : ''}
        </div></li>`).join('')}</ul>
    </section>`;
}
