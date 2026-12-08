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
    const subs = DB.studentSubjects(st);
    return UI.pageHead('Grades', `${esc(DB.school.term)} · ${esc(DB.school.year)}`, UI.btn('Print report card', 'printer', "self !== top ? Portal.toast('Printing works when the portal is opened on its own.') : window.print()")) + `
      <div class="grid grid-3">
        ${UI.stat('chart', 'General average', generalAverage(st))}
        ${UI.stat('book', 'Subjects', subs.length)}
        ${UI.stat('check', 'Status', 'Passing', 'All subjects 75 and above')}
      </div>
      <section class="card flush mt">
        <div class="card-head"><h2>Report card</h2>${UI.pill(DB.school.period + ' in progress', 'brand')}</div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Subject</th><th>Teacher</th><th class="c">Q1</th><th class="c">Q2</th><th class="c">Q3</th><th class="c">Q4</th><th class="c">Final</th><th>Remarks</th></tr></thead>
          <tbody>${subs.map(s => {
            const g = DB.gradeOf(st.id, s.code), f = finalGrade(g);
            const q = k => `<td class="c num">${g[k] ?? '<span class="muted">—</span>'}</td>`;
            return `<tr><td><div class="cell-main"><div><b>${esc(s.name)}</b><span>${esc(s.code)}</span></div></div></td>
              <td class="muted">${esc(DB.teacher(s.teacher).name)}</td>${q('q1')}${q('q2')}${q('q3')}${q('q4')}
              <td class="c num"><b>${f ?? '—'}</b></td><td>${f === null ? '' : UI.pill(descriptor(f), f >= 75 ? 'ok' : 'bad')}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </section>
      <p class="muted small mt">Final grade is the average of the quarters encoded so far. Grades are posted by your subject teachers.</p>`;
  },

  schedule(st) {
    return UI.pageHead('Class schedule', `${esc(st.section)} · ${esc(DB.school.term)}`, UI.btn('Download', 'download', "Portal.toast('Schedule download comes with the database step.')")) +
      `<section class="card flush"><div class="table-wrap">${timetable(DB.studentSubjects(st), s => s.room)}</div></section>`;
  },

  account(st) {
    const paid = DB.paid(st), bal = st.assessment - paid;
    return UI.pageHead('Account & payments', 'Assessment and payment history', UI.btn('Pay online', 'wallet', 'payModal()', 'btn-primary')) + `
      <div class="grid grid-3">
        ${UI.stat('file', 'Total assessment', peso(st.assessment))}
        ${UI.stat('check', 'Amount paid', peso(paid))}
        ${UI.stat('wallet', 'Balance', peso(bal), `<div class="bar gold" style="margin-top:8px"><i style="width:${paid / st.assessment * 100}%"></i></div>`)}
      </div>
      <section class="card flush mt">
        <div class="card-head"><h2>Payment history</h2></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Date</th><th>Reference</th><th>Description</th><th class="r">Amount</th><th></th></tr></thead>
          <tbody>${st.payments.map(p => `<tr><td class="num">${fmtDate(p.date)}</td><td class="num">${esc(p.ref)}</td><td>${esc(p.desc)}</td><td class="r num"><b>${peso(p.amount)}</b></td><td class="r">${UI.btn('Receipt', 'download', `Portal.toast('Receipt ${esc(p.ref)} ready.')`, 'btn-ghost btn-sm')}</td></tr>`).join('')}</tbody>
        </table></div>
      </section>`;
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
    return UI.pageHead('Announcements', 'From your school') + UI.card('All announcements', UI.announcements(DB.data.announcements.filter(a => a.audience !== 'teachers')));
  },

  profile(st) {
    return UI.pageHead('My profile', 'Contact the registrar to correct official records') + `
      <div class="split">
        ${UI.card('Personal information', `<dl class="kv">
          <dt>Full name</dt><dd>${esc(st.name)}</dd><dt>LRN</dt><dd class="num">${esc(st.id)}</dd>
          <dt>Grade & section</dt><dd>${esc(st.grade)} · ${esc(st.section)}</dd><dt>Track / strand</dt><dd>${esc(st.strand)}</dd>
          <dt>Adviser</dt><dd>${esc(DB.data.teachers.find(t => t.advisory === st.section)?.name || '—')}</dd>
          <dt>School email</dt><dd>${esc(st.email)}</dd><dt>Guardian</dt><dd>${esc(st.guardian)}</dd></dl>`)}
        ${UI.card('Security', `<div class="stack" style="gap:10px">
          <p class="muted">Change your password regularly. Never share it with classmates.</p>
          ${UI.btn('Change password', 'key', "Portal.toast('Password change connects to the database step.')")}
          ${UI.btn('Sign out', 'logout', 'Portal.logout()', 'btn-ghost btn-danger')}</div>`)}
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
