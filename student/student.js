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

// Fee breakdown and installment plan are derived from the total assessment.
// shortcut: fixed demo ratios and dates, replace with real fee tables in the database step.
function feeItems(total) {
  const parts = [['Tuition fee', .68], ['Laboratory fee', .14], ['Miscellaneous fee', .12]];
  const items = parts.map(([n, r]) => [n, Math.round(total * r)]);
  return [...items, ['Activities & publications', total - items.reduce((a, [, v]) => a + v, 0)]];
}
function installments(st) {
  const down = Math.min(5000, st.assessment), rest = st.assessment - down, each = Math.floor(rest / 3);
  const plan = [['Upon enrollment', '2026-06-10', down], ['Prelim', '2026-09-02', each], ['Midterm', '2026-12-15', each], ['Finals', '2027-03-10', rest - each * 2]];
  let left = DB.paid(st), nextFound = false;
  return plan.map(([name, date, amount]) => {
    const covered = Math.min(amount, Math.max(0, left));
    left -= amount;
    let status = covered >= amount ? 'Paid' : daysFrom(date) < 0 ? 'Overdue' : nextFound ? 'Upcoming' : 'Due';
    if (status === 'Due' || status === 'Overdue') nextFound = true;
    return { name, date, amount, due: amount - covered, status };
  });
}
console.assert(feeItems(12300).reduce((a, [, v]) => a + v, 0) === 12300, 'fee split must add up');
console.assert(installments({ assessment: 12300, payments: [{ amount: 8000 }] }).map(i => i.status).join() === 'Paid,Paid,Due,Upcoming', 'installment allocation broken');

function infoRow(ic, label, value) {
  return `<div class="info-row"><span class="info-ic">${icon(ic)}</span><div><span>${esc(label)}</span><b>${value ? esc(value) : '<em class="muted">Not provided</em>'}</b></div></div>`;
}
const studentViews = {
  dashboard(st) {
    const pct = (st.attendance.present / st.attendance.days * 100).toFixed(1);
    const bal = st.assessment - DB.paid(st);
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
        ${UI.stat('wallet', 'Balance due', peso(bal), bal > 0 ? 'Next due Dec 15' : 'Fully paid')}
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
            ${UI.btn('Request a document', 'file', "Portal.go('documents')")}
            ${UI.btn('Pay balance', 'wallet', "Portal.go('account')")}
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
    return UI.pageHead('Class schedule', `${esc(st.section)} · ${esc(DB.school.term)}`, UI.btn('Download', 'download', "Portal.toast('Schedule download comes with the database step.')")) +
      `<section class="card flush"><div class="table-wrap">${timetable(DB.studentSubjects(st), s => s.room)}</div></section>`;
  },

  account(st) {
    const paid = DB.paid(st), bal = st.assessment - paid, pct = Math.min(100, paid / st.assessment * 100);
    const plan = installments(st), next = plan.find(p => p.status === 'Due' || p.status === 'Overdue');
    const fees = feeItems(st.assessment);
    const tone = { Paid: 'ok', Due: 'warn', Overdue: 'bad', Upcoming: 'neutral' };
    return UI.pageHead('Account & payments', `${esc(DB.school.term)} · ${esc(DB.school.year)}`, UI.btn('Statement of account', 'download', "Portal.toast('Statement download comes with the database step.')")) + `
      <section class="card balance-card">
        <div class="bc-main">
          <span class="bc-label">Outstanding balance</span>
          <b class="bc-amount num">${peso(bal)}</b>
          <p>${bal <= 0 ? 'Your account is fully paid for this term.' : next ? `Next payment: <b>${peso(next.due)}</b> for ${esc(next.name)}, due <b>${fmtDate(next.date)}</b>${daysFrom(next.date) >= 0 ? ` (in ${daysFrom(next.date)} days)` : ' (overdue)'}` : ''}</p>
        </div>
        <div class="bc-progress">
          <div class="bc-row"><span>Paid</span><b class="num">${peso(paid)}</b></div>
          <div class="bar gold"><i style="width:${pct}%"></i></div>
          <div class="bc-row muted small"><span>${pct.toFixed(0)}% of ${peso(st.assessment)}</span><span>${plan.filter(p => p.status === 'Paid').length} of ${plan.length} installments</span></div>
        </div>
        <div class="bc-actions">${bal > 0 ? UI.btn('Pay online', 'wallet', 'payModal()', 'btn-primary') : UI.pill('Fully paid', 'ok')}</div>
      </section>

      <div class="split mt">
        <div class="stack">
          ${UI.card('Payment schedule', `<ol class="steps">${plan.map(p => `
            <li class="step step-${p.status.toLowerCase()}">
              <span class="step-dot">${p.status === 'Paid' ? icon('check') : ''}</span>
              <div class="grow"><b>${esc(p.name)}</b><span class="muted small">Due ${fmtDate(p.date)}</span></div>
              <div class="r"><b class="num">${peso(p.amount)}</b>${p.status !== 'Paid' && p.due < p.amount ? `<span class="muted small num">${peso(p.due)} left</span>` : ''}</div>
              ${UI.pill(p.status, tone[p.status])}
            </li>`).join('')}</ol>`)}
          <section class="card flush">
            <div class="card-head"><h2>Payment history</h2><span class="muted small">${st.payments.length} payments</span></div>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>Date</th><th>Official receipt</th><th>Description</th><th class="r">Amount</th><th></th></tr></thead>
              <tbody>${st.payments.length ? st.payments.slice().reverse().map(p => `<tr><td class="num">${fmtDate(p.date)}</td><td class="num muted">${esc(p.ref)}</td><td>${esc(p.desc)}</td><td class="r num"><b>${peso(p.amount)}</b></td><td class="r"><button class="icon-btn" title="Download receipt" aria-label="Download receipt ${esc(p.ref)}" onclick="Portal.toast('Receipt ${esc(p.ref)} ready.')">${icon('download')}</button></td></tr>`).join('') : `<tr><td colspan="5">${UI.empty('No payments yet.')}</td></tr>`}</tbody>
            </table></div>
          </section>
        </div>
        <div class="stack">
          ${UI.card('Assessment breakdown', `<ul class="fee-list">${fees.map(([n, v]) => `<li><span>${esc(n)}</span><b class="num">${peso(v)}</b></li>`).join('')}
            <li class="fee-total"><span>Total assessment</span><b class="num">${peso(st.assessment)}</b></li></ul>`)}
          ${UI.card('Ways to pay', `<div class="stack" style="gap:12px">
            ${infoRow('wallet', 'Online', 'Pay online button, using your LRN as reference')}
            ${infoRow('building', 'Cashier', 'Finance office, Mon–Fri, 8:00 AM – 5:00 PM')}
            ${infoRow('file', 'Bank deposit', 'Upload the deposit slip under Documents')}
          </div>`)}
        </div>
      </div>`;
  },
  documents(st) {
    const reqs = st.requests || [];
    return UI.pageHead('Document requests', 'Request official school documents') + `
      <div class="split">
        ${UI.card('My requests', reqs.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Document</th><th>Purpose</th><th>Filed</th><th>Status</th></tr></thead><tbody>
          ${reqs.map(r => `<tr><td><b>${esc(r.doc)}</b></td><td class="muted">${esc(r.purpose)}</td><td class="num">${fmtDate(r.date)}</td><td>${UI.pill(r.status, 'warn')}</td></tr>`).join('')}</tbody></table></div>` : UI.empty('You have no document requests yet.'), '', 'flush-ish')}
        ${UI.card('New request', `<form class="stack" style="gap:14px" onsubmit="event.preventDefault();requestDoc(this)">
          <label class="field">Document<select name="doc" class="input"><option>Report card (Form 138)</option><option>Certificate of enrollment</option><option>Good moral certificate</option><option>Transcript of records</option></select></label>
          <label class="field">Purpose<textarea name="purpose" required placeholder="e.g. Scholarship application"></textarea></label>
          <button class="btn btn-primary" type="submit">${icon('upload')} Submit request</button>
        </form>`)}
      </div>`;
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
    return UI.pageHead('My profile', 'Your official school record. Contact the registrar to correct any details.', UI.btn('Request a correction', 'edit', "Portal.go('documents')")) + `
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
          <div><span>Balance</span><b class="num">${peso(st.assessment - DB.paid(st))}</b></div>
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
            ${infoRow('key', 'Password', 'Set by the school')}
            ${infoRow('shield', 'Signed in on', 'This browser')}
            <div class="sec-actions">${UI.btn('Change password', 'key', "Portal.toast('Password change connects to the database step.')")}${UI.btn('Sign out', 'logout', 'Portal.logout()', 'btn-ghost btn-danger')}</div>
          </div>`)}
        </div>
      </div>`;
  },
};

function payModal() {
  const st = Portal.user, bal = st.assessment - DB.paid(st);
  Portal.modal('Pay balance', `
    <div class="alert alert-info">${icon('shield')}<span>Demo only. No real payment is processed.</span></div>
    <label class="field">Amount<input class="input" id="pay-amt" type="number" min="1" max="${bal}" value="${bal}"></label>
    <label class="field">Method<select class="input"><option>Online banking</option><option>E-wallet</option><option>Over the counter</option></select></label>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="pay()">Confirm payment</button>`);
}
function pay() {
  const st = Portal.user, bal = st.assessment - DB.paid(st);
  const amt = Number(document.getElementById('pay-amt').value);
  if (!(amt > 0 && amt <= bal)) return Portal.toast(`Enter an amount between 1 and ${bal}.`);
  st.payments.push({ date: localStamp().slice(0, 10), ref: 'OR-' + Date.now().toString().slice(-6), desc: 'Online payment', amount: amt });
  DB.save(); Portal.closeModal(); Portal.refresh(); Portal.toast('Payment recorded.');
}
function requestDoc(form) {
  const st = Portal.user;
  (st.requests ||= []).unshift({ doc: form.doc.value, purpose: form.purpose.value, date: localStamp(), status: 'Processing' });
  DB.save(); Portal.refresh(); Portal.toast('Request submitted to the registrar.');
}

Portal.start({
  role: 'student',
  title: 'Student Portal',
  eyebrow: 'For enrolled students',
  tagline: 'Check your grades, class schedule, balance and school announcements in one place.',
  features: [['chart', 'Quarterly grades and report card'], ['calendar', 'Weekly class schedule'], ['wallet', 'Assessment and payment history'], ['file', 'Online document requests']],
  roleIcon: 'cap',
  audience: 'students',
  idLabel: 'LRN',
  idPlaceholder: '12-digit Learner Reference Number',
  searchHint: 'Search subjects, documents…',
  demo: [{ id: '109283746501', password: 'student123', label: 'Grade 12 · Juan' }, { id: '109283746511', password: 'student123', label: 'Grade 10 · Maria' }],
  findUser: id => DB.student(id),
  authenticate: (id, pw) => { const s = DB.student(id); return s && s.password === pw && s.status !== 'Inactive' ? s : null; },
  subtitle: s => `${s.grade} · ${s.section}`,
  nav: [
    { id: 'dashboard', label: 'Dashboard', icon: 'home', section: 'Overview' },
    { id: 'grades', label: 'Grades', icon: 'chart', section: 'Academics' },
    { id: 'schedule', label: 'Schedule', icon: 'calendar', section: 'Academics' },
    { id: 'account', label: 'Account', icon: 'wallet', section: 'Records' },
    { id: 'documents', label: 'Documents', icon: 'file', section: 'Records' },
    { id: 'news', label: 'Announcements', icon: 'megaphone', section: 'School' },
    { id: 'profile', label: 'Profile', icon: 'user', section: 'School' },
  ],
  views: studentViews,
});
