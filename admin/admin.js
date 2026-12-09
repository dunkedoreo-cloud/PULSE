let userTab = 'students', userQuery = '';

const pendingApps = () => DB.data.applications.filter(a => a.status === 'Pending').length;

function allUsers() {
  const d = DB.data;
  return {
    students: d.students.map(s => ({ id: s.id, name: s.name, role: 'Student', email: s.email, detail: `${s.program} · ${s.year} · ${s.section} · ${s.email}`, status: s.status })),
    teachers: d.teachers.map(t => ({ id: t.id, name: t.name, role: 'Teacher', email: t.email, detail: `${t.dept}${t.advisory ? ' · Adviser ' + t.advisory : ''}`, status: t.status })),
    admins: d.admins.map(a => ({ id: a.id, name: a.name, role: 'Administrator', detail: a.title, status: a.status })),
  };
}

const adminViews = {
  overview() {
    const d = DB.data, total = d.students.length || 1;
    // Real head-counts from the database, split into enrolled and not yet enrolled.
    const levels = YEAR_LEVELS.map(y => { const list = d.students.filter(s => s.year === y); return [y, list.length, list.filter(s => s.status === 'Enrolled').length]; })
      .filter(([y, n], i) => n || i < 4);
    const max = Math.max(1, ...levels.map(l => l[1]));
    const pendingSt = d.students.filter(s => s.status === 'Pending').length, noSection = d.students.filter(s => s.section === 'To be assigned').length;
    const todo = [
      ['users', 'Students waiting for approval', pendingSt, "userTab='students';userQuery='Pending';Portal.go('users')"],
      ['layers', 'Students without a section', noSection, "userTab='students';userQuery='To be assigned';Portal.go('users')"],
      ['file', 'Enrollment applications to review', pendingApps(), "Portal.go('enrollment')"],
    ];
    return UI.pageHead('Overview', `${esc(DB.school.name)} · ${esc(DB.school.year)} · ${esc(DB.school.term)}`, UI.btn('Add user', 'plus', 'userModal()', 'btn-primary')) + `
      <div class="grid grid-4">
        ${UI.stat('users', 'Students', d.students.length, `${d.students.filter(s => s.status === 'Enrolled').length} enrolled`)}
        ${UI.stat('book', 'Teachers', d.teachers.length, `${d.subjects.filter(s => s.term === DB.current).length} classes this semester`)}
        ${UI.stat('file', 'Pending applications', pendingApps(), 'For next semester')}
        ${UI.stat('layers', 'Programs offered', PROGRAMS.reduce((n, [, l]) => n + l.length, 0), `${PROGRAMS.length} colleges`)}
      </div>
      <div class="split mt">
        <div class="stack">
          ${UI.card('Enrollment by year level', `<div class="ylevels">${levels.map(([y, n, e]) => `
            <div class="yl-row${n ? '' : ' empty'}" title="${n} students · ${e} enrolled">
              <span class="yl-name">${y}</span>
              <div class="yl-track">${n ? `<i class="yl-on" style="width:${e / max * 100}%"></i><i class="yl-off" style="width:${(n - e) / max * 100}%"></i>` : ''}</div>
              <span class="yl-num">${n ? `<b>${n}</b> <em>${Math.round(e / n * 100)}% enrolled</em>` : '<em>No students</em>'}</span>
            </div>`).join('')}</div>
            <div class="chart-foot"><span class="key"><i class="k-enrolled"></i>Enrolled</span><span class="key"><i class="k-other"></i>Pending or inactive</span><span class="muted small">${d.students.length} students in total${levels.some(([y]) => y === '5th Year') ? ' · 5th Year is BS Architecture only' : ''}</span></div>`, UI.pill(DB.school.year, 'brand'))}
          ${UI.card('Needs your attention', `<ul class="list todo">${todo.map(([ic, label, n, go]) => `<li><div class="stat-ic">${icon(ic)}</div><div class="grow"><b>${label}</b><div class="muted small">${n ? `${n} waiting` : 'All clear'}</div></div>${n ? `<button class="btn btn-sm" onclick="${go}">Review</button>` : UI.pill('Done', 'ok')}</li>`).join('')}</ul>`)}
        </div>
        ${UI.card('Recent activity', d.activity.length ? `<ul class="list activity">${d.activity.slice(0, 7).map(a => `<li><div class="avatar sm">${esc(initials(a.who))}</div><div class="grow"><b>${esc(a.who)}</b> <span>${esc(a.what)}</span><div class="muted small">${esc(fmtActivity(a.date))}</div></div></li>`).join('')}</ul>` : UI.empty('No activity yet.'))}
      </div>
      <div class="split mt">
        ${UI.card('Applications awaiting review', appTable(d.applications.filter(a => a.status === 'Pending').slice(0, 4)), `<button class="link" onclick="Portal.go('enrollment')">Open enrollment</button>`, 'flush')}
        ${UI.card(`${DB.school.period} grade encoding`, `<div class="bars">${d.teachers.map(t => {
          const subs = DB.teacherSubjects(t);
          const total = subs.reduce((n, s) => n + DB.sectionStudents(s.section).length, 0);
          const done = subs.reduce((n, s) => n + DB.sectionStudents(s.section).filter(st => typeof DB.gradeOf(st.id, s.code, s.term)[DB.school.openTerm] === 'number').length, 0);
          return `<div class="bars-row"><span>${esc(t.name.replace(/^(Engr|Prof|Mr|Ms)\.\s*/, ''))}</span><div class="bar gold"><i style="width:${total ? done / total * 100 : 0}%"></i></div><b>${total ? Math.round(done / total * 100) : 0}%</b></div>`;
        }).join('')}</div>`)}
      </div>`;
  },

  users() {
    const groups = allUsers();
    const q = userQuery.toLowerCase();
    const rows = groups[userTab].filter(u => !q || (u.name + u.id + u.detail + u.status).toLowerCase().includes(q));
    const tab = (k, label) => `<button class="${userTab === k ? 'active' : ''}" onclick="userTab='${k}';Portal.refresh()">${label} <span class="muted">${groups[k].length}</span></button>`;
    return UI.pageHead('Users & access', 'Each role signs in through its own portal and cannot open the others', UI.btn('Add user', 'plus', 'userModal()', 'btn-primary')) + `
      <section class="card flush">
        <div class="toolbar">
          <div class="seg">${tab('students', 'Students')}${tab('teachers', 'Teachers')}${tab('admins', 'Administrators')}</div>
          <span class="spacer"></span>
          <label class="search">${icon('search')}<input id="user-q" value="${esc(userQuery)}" placeholder="Search name or ID" oninput="userQuery=this.value;Portal.refresh();const i=document.getElementById('user-q');i.focus();i.setSelectionRange(i.value.length,i.value.length)"></label>
        </div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Name</th><th>ID</th><th>Details</th><th>Status</th>${userTab !== 'admins' ? '<th>Password</th>' : ''}<th class="r">Actions</th></tr></thead>
          <tbody>${rows.length ? rows.map(u => `<tr>
            <td><div class="cell-main"><div class="avatar sm">${esc(initials(u.name))}</div><b>${esc(u.name)}</b></div></td>
            <td class="num muted">${esc(u.id)}</td><td>${esc(u.detail)}</td>
            <td>${UI.pill(u.status, UI.tone(u.status))}</td>${u.role !== 'Administrator' ? `<td>${pwCell(u)}</td>` : ''}
            <td class="r">${u.role !== 'Administrator' ? `<button class="icon-btn" title="Set password" aria-label="Set password for ${esc(u.name)}" onclick="resetPw('${u.role}','${esc(u.id)}')">${icon('key')}</button>` : ''}${u.role !== 'Administrator' ? UI.btn(u.status === 'Inactive' ? 'Activate' : 'Deactivate', '', `toggleUser('${u.role}','${u.id}')`, 'btn-ghost btn-sm' + (u.status === 'Inactive' ? '' : ' btn-danger')) : ''}</td>
          </tr>`).join('') : `<tr><td colspan="5">${UI.empty('No users match your search.')}</td></tr>`}</tbody>
        </table></div>
      </section>`;
  },

  enrollment() {
    const apps = DB.data.applications;
    return UI.pageHead('Enrollment', 'Applications for S.Y. 2027–2028') + `
      <div class="grid grid-3">
        ${UI.stat('clock', 'Pending', apps.filter(a => a.status === 'Pending').length)}
        ${UI.stat('check', 'Approved', apps.filter(a => a.status === 'Approved').length)}
        ${UI.stat('x', 'Declined', apps.filter(a => a.status === 'Declined').length)}
      </div>
      <section class="card flush mt"><div class="card-head"><h2>All applications</h2></div>${appTable(apps)}</section>`;
  },

  sections() {
    const secs = [...new Set(DB.data.subjects.filter(s => s.term === DB.current).map(s => s.section))];
    return UI.pageHead('Sections & classes', `Class assignments for the ${esc(DB.school.term)}`) + `<div class="grid grid-2">${secs.map(sec => {
      const adviser = DB.data.teachers.find(t => t.advisory === sec);
      return UI.card(sec, `<p class="muted small" style="margin:-8px 0 14px">${DB.sectionStudents(sec).length} students · Adviser: ${esc(adviser?.name || 'Unassigned')}</p>
        <div class="table-wrap"><table class="table"><thead><tr><th>Course</th><th>Instructor</th><th>Schedule</th></tr></thead><tbody>
        ${DB.studentSubjects({ section: sec }).map(s => `<tr><td><b>${esc(s.code)}</b><div class="muted small">${esc(s.name)}</div></td><td class="muted">${esc(DB.teacher(s.teacher).name)}</td><td class="small num">${s.days.length ? `${s.days.join('/')} ${fmtTime(s.start)}` : 'TBA'}</td></tr>`).join('')}
        </tbody></table></div>`, UI.pill(DB.sectionStudents(sec)[0]?.year || '', 'brand'));
    }).join('')}</div>`;
  },

  news() {
    return UI.pageHead('Announcements', 'Publish to students, teachers or everyone', UI.btn('New announcement', 'plus', 'annModal()', 'btn-primary')) + `
      <section class="card flush"><div class="table-wrap"><table class="table">
        <thead><tr><th>Title</th><th>Audience</th><th>Author</th><th>Date</th><th class="r"></th></tr></thead>
        <tbody>${DB.data.announcements.map(a => `<tr><td><b>${esc(a.title)}</b><div class="muted small">${esc(a.body.slice(0, 80))}${a.body.length > 80 ? '…' : ''}</div></td>
          <td>${UI.pill({ all: 'Everyone', students: 'Students', teachers: 'Teachers' }[a.audience], 'brand')}</td><td class="muted">${esc(a.author)}</td>
          <td class="num">${fmtDate(a.date)}</td><td class="r">${UI.btn('Remove', 'trash', `removeAnn(${a.id})`, 'btn-ghost btn-sm btn-danger')}</td></tr>`).join('')}</tbody>
      </table></div></section>`;
  },

  'school-settings'() {
    const s = DB.school;
    return UI.pageHead('Settings', 'School information and portal access') + `
      <div class="split">
        ${UI.card('School information', `<form class="form-grid" onsubmit="event.preventDefault();saveSchool(this)">
          <label class="field span-2">School name<input class="input" name="name" value="${esc(s.name)}" required></label>
          <label class="field">Academic year<input class="input" name="year" value="${esc(s.year)}" required></label>
          <label class="field">Term<select class="input" name="term">${['1st Semester', '2nd Semester'].map(o => `<option ${o === s.term ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          <label class="field">Grading period<select class="input" name="period">${['Midterm', 'Final'].map(o => `<option ${o === s.period ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          <label class="field">Address<input class="input" name="address" value="${esc(s.address)}"></label>
          <div class="span-2"><button class="btn btn-primary" type="submit">${icon('check')} Save changes</button></div>
        </form>`)}
        <div class="stack">
          ${UI.card('Your account', `<p class="muted" style="margin-bottom:12px">Signed in as ${esc(Portal.user.id)} · ${esc(Portal.user.email)}</p>${UI.btn('Change my password', 'key', 'pwModal()')}`)}
          ${UI.card('Portal links', `<ul class="list">
            ${[['Students', 'student', 'cap'], ['Teachers', 'teacher', 'book'], ['Administrators', 'admin', 'shield']].map(([l, p, i]) => `<li><div class="stat-ic">${icon(i)}</div><div class="grow"><b>${l}</b><div class="muted small num">/${p}/</div></div></li>`).join('')}
          </ul><p class="muted small">Share only the matching link with each group. Accounts work only in their own portal.</p>`)}
        </div>
      </div>`;
  },
};

function appTable(list) {
  if (!list.length) return UI.empty('No applications to review.');
  return `<div class="table-wrap"><table class="table"><thead><tr><th>Applicant</th><th>Applying for</th><th>Filed</th><th>Status</th><th class="r"></th></tr></thead><tbody>
    ${list.map(a => `<tr><td><b>${esc(a.name)}</b><div class="muted small num">${esc(a.id)}</div></td><td>${esc(a.grade)} · ${esc(a.track)}</td><td class="num">${fmtDate(a.date)}</td>
      <td>${UI.pill(a.status, UI.tone(a.status))}</td>
      <td class="r">${a.status === 'Pending' ? UI.btn('Approve', 'check', `decide('${a.id}','Approved')`, 'btn-sm') + UI.btn('Decline', '', `decide('${a.id}','Declined')`, 'btn-ghost btn-sm btn-danger') : ''}</td></tr>`).join('')}
  </tbody></table></div>`;
}

// "2026-12-08 23:27" -> "Today, 11:27 PM" / "Yesterday, ..." / "Dec 6, 2:22 PM".
function fmtActivity(stamp) {
  const [day, time = '00:00'] = String(stamp).split(' '), diff = daysFrom(day);
  const when = diff === 0 ? 'Today' : diff === -1 ? 'Yesterday' : new Date(day).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  return `${when}, ${fmtTime(time.slice(0, 5))}`;
}
function log(what) { DB.data.activity.unshift({ date: localStamp().slice(0, 16).replace('T', ' '), who: Portal.user.name, what }); }

async function decide(id, status) {
  DB.data.applications.find(a => a.id === id).status = status;
  log(`${status.toLowerCase()} application ${id}`);
  if (!await DB.save()) return; Portal.refresh(); Portal.toast(`Application ${id} ${status.toLowerCase()}.`);
}

// Temporary password: 8 random letters plus 2 digits, from the browser's secure random source.
function tempPassword() {
  const rnd = crypto.getRandomValues(new Uint32Array(10));
  return [...rnd].map((n, i) => i < 8 ? 'abcdefghjkmnpqrstuvwxyz'[n % 23] : n % 10).join('');
}
// Password column: the password the registrar issued, hidden until clicked. A password the person chose is never shown.
function pwCell(u) {
  const p = DB.data.issued[u.email];
  if (!p) return `<span class="muted small" title="Set by the person; only they know it">Set by user</span>`;
  return `<button class="pw-reveal" title="Show password" onclick="this.classList.toggle('shown')"><span class="pw-dots">••••••••</span><span class="pw-text num">${esc(p.password)}</span>${icon('eye')}</button>`;
}

// The registrar sets a new password for a student or teacher: type one, or keep the generated one.
// Existing passwords cannot be shown: the sign-in service stores only a one-way scramble of them.
function resetPw(role, id) {
  const rec = role === 'Student' ? DB.student(id) : DB.teacher(id);
  Portal.modal(`Set password · ${rec.name}`, `
    <p class="muted" style="margin-bottom:12px">Their old password stops working as soon as you save. Current passwords cannot be viewed, only replaced.</p>
    <label class="field">New password
      <div class="input-wrap">${icon('lock')}<input class="input" id="rp-pw" value="${esc(tempPassword())}" autocomplete="new-password" spellcheck="false">
        <button type="button" class="input-btn" title="Generate another" aria-label="Generate another password" onclick="const i=document.getElementById('rp-pw');i.value=tempPassword();i.dispatchEvent(new Event('input'))">${icon('activity')}</button></div></label>
    <ul class="pw-rules" id="rp-rules">${PW_RULES.map(([, t], i) => `<li data-i="${i}">${icon('check')}${t}</li>`).join('')}</ul>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" id="rp-save">Save password</button>`);
  const input = document.getElementById('rp-pw'), rules = () => PW_RULES.forEach(([t], i) => document.querySelector(`#rp-rules [data-i="${i}"]`).classList.toggle('ok', t(input.value)));
  input.addEventListener('input', rules); rules();
  document.getElementById('rp-save').onclick = async () => {
    const pw = input.value;
    if (!PW_RULES.every(([t]) => t(pw))) return Portal.toast('The password must have 8+ characters, letters and numbers, and no spaces.');
    const { error } = await sb.rpc('admin_reset_password', { p_email: rec.email, p_password: pw });
    if (error) return Portal.toast('Not saved: ' + error.message);
    log(`set a new password for ${rec.name}`); await DB.save(); await Supa.loadTables(['issued_passwords']);
    Portal.modal('Password saved', `<p>Give this password to <b>${esc(rec.name)}</b>. They can change it under Profile.</p>
      <dl class="kv"><dt>Sign-in</dt><dd>${esc(role === 'Student' ? rec.email : rec.id)}</dd><dt>Password</dt><dd class="num">${esc(pw)}</dd></dl>`,
      `<button class="btn btn-primary" onclick="Portal.closeModal()">Done</button>`);
  };
}

async function toggleUser(role, id) {
  const rec = role === 'Student' ? DB.student(id) : DB.teacher(id);
  rec.status = rec.status === 'Inactive' ? (role === 'Student' ? 'Enrolled' : 'Active') : 'Inactive';
  log(`set ${rec.name} to ${rec.status}`);
  if (!await DB.save()) return; Portal.refresh(); Portal.toast(`${rec.name} is now ${rec.status.toLowerCase()}.`);
}

function userModal() {
  Portal.modal('Add user', `
    <label class="field">Role<select class="input" id="nu-role" onchange="document.getElementById('nu-extra').innerHTML=nuExtra(this.value);nuYears()"><option>Student</option><option>Teacher</option></select></label>
    <label class="field">Full name<input class="input" id="nu-name" required></label>
    <div id="nu-extra">${nuExtra('Student')}</div>
    <div class="alert alert-info">${icon('key')}<span>Each new account gets a temporary password, shown once. Give it to the person so they can sign in and change it.</span></div>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="addUser()">Create account</button>`);
  nuYears();
}
function nuExtra(role) {
  return role === 'Student'
    ? `<div class="form-grid"><label class="field">Student ID<input class="input" id="nu-id" maxlength="16" placeholder="e.g. 2026-10021 or 24-0419-773" spellcheck="false"></label>
        <label class="field">Program<select class="input" id="nu-prog" onchange="nuYears()">${PROGRAMS.map(([c, l]) => `<optgroup label="${esc(c)}">${l.map(([p]) => `<option>${esc(p)}</option>`).join('')}</optgroup>`).join('')}</select></label></div>
       <div class="form-grid"><label class="field">Year level<select class="input" id="nu-year" onchange="nuSections()"></select></label><label class="field">Section<select class="input" id="nu-sec"></select></label></div>`
    : `<div class="form-grid"><label class="field">Employee ID<input class="input" id="nu-id" placeholder="T-1004"></label><label class="field">Department<input class="input" id="nu-dept" placeholder="e.g. Filipino"></label></div>
       <label class="field">University email<input class="input" id="nu-email" type="email" placeholder="first.last@universityofbohol.edu.ph" spellcheck="false"></label>`;
}
// Year choices follow the program length (5 for BS Architecture); sections follow program + year.
function nuYears() {
  const y = document.getElementById('nu-year');
  if (!y) return;
  y.innerHTML = YEAR_LEVELS.slice(0, programYears(document.getElementById('nu-prog').value)).map(l => `<option>${l}</option>`).join('');
  nuSections();
}
function nuSections() {
  const prog = document.getElementById('nu-prog').value, year = document.getElementById('nu-year').value;
  const secs = [...new Set(DB.data.students.filter(s => s.program === prog && s.year === year).map(s => s.section))];
  document.getElementById('nu-sec').innerHTML = [...secs, 'To be assigned'].map(s => `<option>${esc(s)}</option>`).join('');
}
async function addUser() {
  const role = document.getElementById('nu-role').value, name = document.getElementById('nu-name').value.trim(), id = document.getElementById('nu-id').value.trim().toUpperCase();
  if (!name) return Portal.toast('Enter the full name.');
  if (role === 'Student' && !STUDENT_ID.test(id)) return Portal.toast(STUDENT_ID_MSG);
  if (role === 'Teacher' && !/^T-\d{3,5}$/.test(id)) return Portal.toast('Employee ID must look like T-1004.');
  if (DB.student(id) || DB.teacher(id)) return Portal.toast('That ID is already in use.');
  const temail = role === 'Teacher' && document.getElementById('nu-email').value.trim().toLowerCase();
  if (role === 'Teacher' && !UNI_EMAIL.test(temail)) return Portal.toast('Enter the teacher\'s @universityofbohol.edu.ph email.');
  if (role === 'Teacher' && DB.data.teachers.some(t => t.email === temail)) return Portal.toast('A teacher with that email already exists.');
  const pw = tempPassword();
  if (role === 'Student') {
    const v = k => document.getElementById(k).value;
    if (DB.studentByEmail(emailFor(name, DB.school.domain))) return Portal.toast('A student with that university email already exists.');
    DB.data.students.push({ id, name, year: v('nu-year'), program: v('nu-prog'), section: v('nu-sec'), status: 'Pending', email: emailFor(name, DB.school.domain), guardian: '', contact: '', address: '', attendance: { days: 0, present: 0, absent: 0, tardy: 0 } });
  } else {
    DB.data.teachers.push({ id, name, email: temail, dept: document.getElementById('nu-dept').value.trim() || '—', advisory: '', status: 'Active' });
  }
  log(`created ${role.toLowerCase()} account ${id}`);
  if (!await DB.save()) return;
  const st = role === 'Student' && DB.student(id);
  try {
    await Supa.createLoginFor(st ? st.email : temail, pw, st ? { student_id: id, mode: 'setup' } : { employee_id: id });
    await sb.rpc('admin_reset_password', { p_email: st ? st.email : temail, p_password: pw }); // records it for the Password column
    await Supa.loadTables(['issued_passwords']);
  }
  catch (err) { return Portal.toast(`The ${st ? 'student' : 'faculty'} record was saved, but the login was not created: ${err.message}`); }
  Portal.modal('Account created', st
    ? `<p><b>${esc(name)}</b> can now sign in at the <b>/student/</b> portal.</p>
       <dl class="kv"><dt>University email</dt><dd>${esc(st.email)}</dd><dt>Student ID</dt><dd class="num">${esc(id)}</dd><dt>Program</dt><dd>${esc(st.program)} · ${esc(st.year)}</dd><dt>Temporary password</dt><dd class="num">${esc(pw)}</dd></dl>`
    : `<p><b>${esc(name)}</b> can now sign in at the <b>/teacher/</b> portal.</p>
       <dl class="kv"><dt>Employee ID</dt><dd class="num">${esc(id)}</dd><dt>Email</dt><dd>${esc(temail)}</dd><dt>Temporary password</dt><dd class="num">${esc(pw)}</dd></dl>`, `<button class="btn btn-primary" onclick="Portal.closeModal();Portal.refresh()">Done</button>`);
}

function annModal() {
  Portal.modal('New announcement', `
    <label class="field">Audience<select class="input" id="an-aud"><option value="all">Everyone</option><option value="students">Students only</option><option value="teachers">Teachers only</option></select></label>
    <label class="field">Title<input class="input" id="an-title" maxlength="80"></label>
    <label class="field">Message<textarea id="an-body" maxlength="800"></textarea></label>`,
    `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="publishAnn()">Publish</button>`);
}
async function publishAnn() {
  const title = document.getElementById('an-title').value.trim(), body = document.getElementById('an-body').value.trim();
  if (!title || !body) return Portal.toast('Add a title and a message.');
  DB.data.announcements.unshift({ id: Date.now(), date: localStamp(), audience: document.getElementById('an-aud').value, author: Portal.user.title, title, body });
  log(`posted announcement “${title}”`);
  if (!await DB.save()) return; Portal.closeModal(); Portal.refresh(); Portal.toast('Announcement published.');
}
function removeAnn(id) {
  Portal.confirm('Remove announcement?', 'Students and teachers will no longer see it.', 'Remove', () => dropAnn(id));
}
async function dropAnn(id) {
  DB.data.announcements = DB.data.announcements.filter(a => a.id !== id);
  if (!await DB.save()) return; Portal.refresh(); Portal.toast('Announcement removed.');
}
async function saveSchool(f) {
  Object.assign(DB.data.school, { name: f.name.value.trim(), year: f.year.value.trim(), term: f.term.value, period: f.period.value, openTerm: f.period.value.toLowerCase(), address: f.address.value.trim() });
  log('updated school information');
  if (!await DB.save()) return; Portal.toast('School information saved.');
}

Portal.start({
  role: 'admin',
  title: 'Administration',
  eyebrow: 'Restricted access',
  tagline: 'Manage accounts, enrollment, class assignments and school-wide announcements.',
  features: [['users', 'Student, teacher and admin accounts'], ['file', 'Enrollment applications'], ['layers', 'Sections and class assignments'], ['activity', 'Activity log']],
  roleIcon: 'shield',
  audience: 'authorized administrators',
  idLabel: 'Admin ID',
  idPlaceholder: 'e.g. ADM-01',
  searchHint: 'Search users, applications…',
  demo: [], // no demo login: the registrar account has full access to real student records
  subtitle: a => a.title,
  nav: [
    { id: 'overview', label: 'Overview', icon: 'home', section: 'Overview' },
    { id: 'users', label: 'Users & access', icon: 'users', section: 'Manage' },
    { id: 'enrollment', label: 'Enrollment', icon: 'file', section: 'Manage', badge: pendingApps },
    { id: 'sections', label: 'Sections & classes', icon: 'layers', section: 'Manage' },
    { id: 'news', label: 'Announcements', icon: 'megaphone', section: 'Communicate' },
    { id: 'school-settings', label: 'Settings', icon: 'sliders', section: 'System' },
  ],
  views: adminViews,
});
