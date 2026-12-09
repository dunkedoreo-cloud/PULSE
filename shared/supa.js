// Supabase connection: sign-in, loading what this user may see, saving changes, live updates.
// The database's Row Level Security decides what each account can read and write; this file only mirrors it into DB.data.
const SUPABASE_URL = 'https://gehefyxmvmldbbxxewxy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ojgM2Pm4nBYGy0gxJbA0_g_ukmjtLYy'; // publishable key: safe in the browser, RLS protects the data
const ROLE = location.pathname.match(/\/(student|teacher|admin)\//)?.[1] || 'student';
// Old builds kept accounts in this browser only; drop that copy so it can never be mistaken for the database.
try { localStorage.removeItem('pulse.db.v3'); } catch {}
const ROLE_TABLE = { student: 'students', teacher: 'teachers', admin: 'admins' }[ROLE];

// "Keep me signed in" keeps the session in localStorage; otherwise it ends when the browser closes.
const REMEMBER = `pulse-remember-${ROLE}`;
const authStore = {
  getItem: k => localStorage.getItem(k) ?? sessionStorage.getItem(k),
  setItem: (k, v) => (localStorage.getItem(REMEMBER) ? localStorage : sessionStorage).setItem(k, v),
  removeItem: k => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};
// Each portal keeps its own session, so signing in as a student does not sign the teacher portal in.
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: `pulse-auth-${ROLE}`, storage: authStore } });

// Database rows <-> the shapes the portal code already uses. pk: columns that identify a row.
const camel = { current_term: 'currentTerm', open_term: 'openTerm', start_time: 'start', end_time: 'end', added_by: 'addedBy', posted_by: 'by', end_date: 'end', schedule_saved: 'scheduleSaved' };
const fromRow = (r, drop = []) => Object.fromEntries(Object.entries(r).filter(([k, v]) => !drop.includes(k) && v !== null).map(([k, v]) => [camel[k] || k, v]));
const pick = (o, cols) => Object.fromEntries(cols.map(c => [c, o[camel[c] || c] ?? null]));
const STUDENT_COLS = ['id', 'name', 'email', 'age', 'year', 'program', 'college', 'section', 'status', 'guardian', 'contact', 'address', 'attendance', 'schedule', 'schedule_saved'];
const TABLES = [
  { name: 'school_settings', pk: ['id'], rows: d => [{ id: 1, ...pick(d.school, ['name', 'short', 'year', 'term', 'current_term', 'open_term', 'period', 'address', 'domain']) }],
    load: (d, rs) => { if (rs[0]) d.school = fromRow(rs[0], ['id']); } },
  { name: 'terms', pk: ['id'], rows: d => d.terms.map(t => pick(t, ['id', 'label'])), load: (d, rs) => { d.terms = rs; } },
  { name: 'teachers', pk: ['id'], rows: d => d.teachers.map(t => pick(t, ['id', 'name', 'email', 'dept', 'advisory', 'status', 'schedule', 'schedule_saved'])),
    load: (d, rs) => { d.teachers = rs.map(r => fromRow(r, ['auth_id', 'created_at'])); } },
  { name: 'admins', pk: ['id'], rows: d => d.admins.map(a => pick(a, ['id', 'name', 'email', 'title', 'status'])), load: (d, rs) => { d.admins = rs.map(r => fromRow(r, ['auth_id'])); } },
  { name: 'students', pk: ['id'], rows: d => d.students.map(s => pick(s, STUDENT_COLS)),
    load: (d, rs) => { d.students = rs.map(r => ({ section: '', ...fromRow(r, ['auth_id', 'created_at']) })); } },
  { name: 'subjects', pk: ['code', 'term'], rows: d => d.subjects.map(s => pick(s, ['code', 'term', 'name', 'units', 'teacher', 'section', 'days', 'start_time', 'end_time', 'room', 'added_by'])),
    load: (d, rs) => { d.subjects = rs.map(r => ({ start: '', end: '', ...fromRow(r) })); } },
  // Grades are kept per student as { "<code>|<term>": { midterm, final, reexam } } (see DB.gkey).
  { name: 'grades', pk: ['student_id', 'subject_code', 'term'],
    rows: d => Object.entries(d.grades).flatMap(([sid, g]) => Object.entries(g).map(([k, v]) => {
      const i = k.lastIndexOf('|');
      return { student_id: sid, subject_code: k.slice(0, i), term: k.slice(i + 1), midterm: v.midterm ?? null, final: v.final ?? null, reexam: v.reexam ?? null };
    })),
    load: (d, rs) => { d.grades = {}; for (const r of rs) (d.grades[r.student_id] ||= {})[`${r.subject_code}|${r.term}`] = fromRow(r, ['student_id', 'subject_code', 'term', 'updated_at']); } },
  { name: 'announcements', pk: ['id'], rows: d => d.announcements.map(a => pick(a, ['id', 'date', 'audience', 'section', 'posted_by', 'author', 'title', 'body'])),
    load: (d, rs) => { d.announcements = rs.map(r => fromRow(r)).sort((a, b) => b.id - a.id); } },
  { name: 'events', pk: ['id'], rows: d => d.events.map(e => pick(e, ['id', 'date', 'end_date', 'title'])), load: (d, rs) => { d.events = rs.map(r => fromRow(r)).sort((a, b) => a.date.localeCompare(b.date)); } },
  { name: 'applications', pk: ['id'], rows: d => d.applications.map(a => pick(a, ['id', 'name', 'grade', 'track', 'date', 'status'])), load: (d, rs) => { d.applications = rs.sort((a, b) => b.id.localeCompare(a.id)); } },
  // The activity log only grows: new entries (no id yet) are inserted, nothing is changed or removed.
  { name: 'activity', pk: ['id'], insertOnly: true, rows: d => d.activity.filter(a => !a.id).map(a => pick(a, ['date', 'who', 'what'])),
    load: (d, rs) => { d.activity = rs.sort((a, b) => b.id - a.id); } },
  // Registrar-issued passwords (registrar only; never written from here, only through admin_reset_password).
  { name: 'issued_passwords', pk: ['email'], insertOnly: true, rows: () => [],
    load: (d, rs) => { d.issued = Object.fromEntries(rs.map(r => [r.email, r])); } },
  { name: 'attendance_log', pk: ['key'], rows: d => Object.entries(d.attendanceLog).map(([key, log]) => ({ key, log })),
    load: (d, rs) => { d.attendanceLog = Object.fromEntries(rs.map(r => [r.key, r.log])); } },
];
const keyOf = (t, r) => t.pk.map(k => r[k]).join('\u0001');
const snapTable = (t, d) => new Map(t.rows(d).map(r => [keyOf(t, r), JSON.stringify(r)]));
const snapshot = d => new Map(TABLES.filter(t => !t.insertOnly).map(t => [t.name, snapTable(t, d)]));
// Only the columns that differ, so two people editing different fields of one record do not undo each other.
const changedCols = (a, b) => Object.fromEntries(Object.entries(b).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k])));

// Supabase returns at most 1,000 rows per request, so read in pages (ordered, so pages never overlap).
const PAGE = 1000;
async function fetchAll(t) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const q = t.pk.reduce((q, k) => q.order(k), sb.from(t.name).select('*'));
    const r = await q.range(from, from + PAGE - 1);
    if (r.error) throw new Error('Could not load data: ' + r.error.message);
    out.push(...r.data);
    if (r.data.length < PAGE) return out;
  }
}
// Offline (teacher portal): the last loaded copy and unsent attendance stay on this device.
const SNAP = `pulse-snap-${ROLE}`, QUEUE = 'pulse-att-queue';
const ATT = TABLES.find(t => t.name === 'attendance_log');
// No answer from the server at all (offline, wifi without internet). Refusals from the database carry a code.
const noNet = e => !!e && !e.code && /fetch|network|load failed|retryable/i.test(`${e.name} ${e.message}`);
console.assert(noNet({ message: 'TypeError: Failed to fetch', code: '' }) && !noNet({ message: 'new row violates row-level security', code: '42501' }), 'noNet');
const readJSON = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };

const emptyData = () => ({ school: structuredClone(SEED.school), terms: [], teachers: [], admins: [], students: [], subjects: [], grades: {}, announcements: [], events: [], applications: [], activity: [], attendanceLog: {}, issued: {} });

const Supa = {
  saved: null,

  // Before sign-in only the school name and terms are readable.
  async loadPublic() {
    const d = emptyData();
    const [s, t] = await Promise.all([sb.from('school_settings').select('*'), sb.from('terms').select('*')]);
    if (s.data?.[0]) TABLES[0].load(d, s.data);
    if (t.data) d.terms = t.data;
    DB.data = d;
  },

  // Everything this account's policies allow it to see.
  async load() {
    const d = emptyData();
    const res = await Promise.all(TABLES.map(fetchAll));
    res.forEach((rows, i) => TABLES[i].load(d, rows));
    DB.data = d;
    this.saved = snapshot(d);
    this.keepSnap();
    if (typeof Portal !== 'undefined' && Portal.user) Portal.rebind(); // keep Portal.user pointing into the new DB.data
    return d;
  },

  // Reloads just these tables (after a live update or an insert), instead of everything.
  async loadTables(names) {
    const ts = TABLES.filter(t => names.includes(t.name));
    const res = await Promise.all(ts.map(fetchAll));
    ts.forEach((t, i) => { t.load(DB.data, res[i]); if (!t.insertOnly) this.saved.set(t.name, snapTable(t, DB.data)); });
    if (typeof Portal !== 'undefined' && Portal.user) Portal.rebind();
  },

  // Signed-in Auth user -> their roster row in this portal's table, or an error if they do not belong here.
  async enter() {
    const { data: { user }, error } = await sb.auth.getUser();
    if (noNet(error)) return this.enterOffline();
    if (!user) return null;
    const { data: row, error: e2 } = await sb.from(ROLE_TABLE).select('id, status').eq('auth_id', user.id).maybeSingle();
    if (noNet(e2)) return this.enterOffline();
    if (!row) { await sb.auth.signOut(); throw new Error(`This account is not a ${ROLE === 'admin' ? 'administrator' : ROLE} account. Use your own portal.`); }
    if (row.status === 'Inactive') { await sb.auth.signOut(); throw new Error('This account is inactive. Please contact the registrar.'); }
    this.uid = user.id; this.me = row.id; this.offline = false;
    await this.load();
    if (ROLE === 'teacher') this.flushAttendance();
    return DB.data[ROLE_TABLE].find(x => x.id === row.id);
  },

  // No internet when the teacher portal opens: carry on with the copy saved on this device at the last visit.
  enterOffline() {
    const snap = readJSON(SNAP), uid = JSON.parse(authStore.getItem(`pulse-auth-${ROLE}`) || 'null')?.user?.id;
    if (ROLE !== 'teacher' || !uid || snap?.uid !== uid) throw new Error('You are offline. Connect to the internet to sign in.');
    Object.assign(this, { uid, me: snap.me, offline: true });
    DB.data = snap.data; this.saved = snapshot(DB.data);
    setTimeout(() => Portal.toast('You are offline. Attendance you save stays on this device and uploads when you reconnect.'), 300);
    return DB.data.teachers.find(x => x.id === snap.me);
  },
  keepSnap() {
    if (ROLE !== 'teacher' || !this.uid) return;
    try { localStorage.setItem(SNAP, JSON.stringify({ uid: this.uid, me: this.me, data: DB.data })); } catch {}
  },

  async signIn(email, password, remember) {
    remember ? localStorage.setItem(REMEMBER, '1') : localStorage.removeItem(REMEMBER);
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(/invalid/i.test(error.message) ? 'That sign-in and password do not match an account.' : error.message);
    return this.enter();
  },

  async signUp(email, password, meta) {
    localStorage.removeItem(REMEMBER);
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: meta } });
    if (error) throw new Error(/already registered/i.test(error.message) ? 'That email already has an account. Sign in instead.' : error.message);
    if (!data.session) throw new Error('Your account was created, but email confirmation is turned on. Ask the registrar to turn it off, then sign in.');
    return this.enter();
  },

  async loginEmail(id) {
    const { data } = await sb.rpc('login_email', { p_id: id });
    return data;
  },
  async accountCheck(email, sid) {
    const { data, error } = await sb.rpc('account_check', { p_email: email, p_student_id: sid });
    if (error) throw new Error(error.message);
    return data;
  },

  async signOut() { localStorage.removeItem(SNAP); await sb.auth.signOut(); },

  // Attendance saved here but not yet in the database (this teacher's only): { "<code>:<date>": { studentId: 'P' } }.
  pendingAttendance() { return readJSON(QUEUE)?.[this.uid] || {}; },
  // Keeps the day on this device first, then tries to upload. Returns how many days are still waiting.
  saveAttendance(key, log) {
    const q = readJSON(QUEUE) || {};
    (q[this.uid] ||= {})[key] = log;
    localStorage.setItem(QUEUE, JSON.stringify(q));
    return this.flushAttendance();
  },
  flushAttendance() { return (this._flush = (this._flush || Promise.resolve()).then(() => this._sendAttendance())); },
  async _sendAttendance() {
    const mine = this.pendingAttendance(), sent = [];
    if (!Object.keys(mine).length) return 0;
    await sb.auth.getSession().catch(() => {}); // renews the sign-in if it expired while offline
    for (const [key, log] of Object.entries(mine)) {
      const before = DB.data.attendanceLog[key];
      const { data, error } = await sb.from('attendance_log').upsert({ key, log }).select();
      if (noNet(error)) break;
      if (error || !data?.length) Portal.toast(`Attendance for ${key.replace(':', ' on ')} was not accepted: ${error?.message || 'you do not teach this class'}.`);
      else {
        DB.data.attendanceLog[key] = log;
        // A changed record leaves a trail, like grades do (who and when are stamped by the database).
        if (before && JSON.stringify(before) !== JSON.stringify(log)) sb.from('activity').insert({ date: '', who: '', what: `corrected attendance for ${key.replace(':', ' on ')}` }).then(() => {});
      }
      sent.push([key, JSON.stringify(log)]);
    }
    // Drop what was sent, unless that day was changed again while uploading.
    const q = readJSON(QUEUE) || {}, m = q[this.uid] || {};
    for (const [k, json] of sent) if (JSON.stringify(m[k]) === json) delete m[k];
    if (!Object.keys(m).length) delete q[this.uid];
    localStorage.setItem(QUEUE, JSON.stringify(q));
    if (this.saved) this.saved.set('attendance_log', snapTable(ATT, DB.data));
    this.keepSnap();
    return Object.keys(m).length;
  },
  // Back online: upload waiting attendance, and swap the device copy for fresh data if the portal opened offline.
  async reconnect() {
    const left = await this.flushAttendance();
    if (this.offline) { await this.load(); this.offline = false; }
    return left;
  },

  // Writes whatever changed in DB.data since the last load/save. Returns false (and puts the server's copy back) on failure.
  async save() {
    try {
      const now = snapshot(DB.data), inserts = [], updates = [], deletes = [];
      for (const t of TABLES) {
        if (t.insertOnly) { const rows = t.rows(DB.data); if (rows.length) inserts.push([t, rows]); continue; }
        const before = this.saved.get(t.name), added = [];
        for (const [k, json] of now.get(t.name)) {
          if (!before.has(k)) added.push(JSON.parse(json));
          else if (before.get(k) !== json) { const r = JSON.parse(json); updates.push([t, r, changedCols(JSON.parse(before.get(k)), r)]); }
        }
        if (added.length) inserts.push([t, added]);
      }
      // Removals run in reverse table order, so grades go before the class they belong to.
      for (const t of [...TABLES].reverse()) {
        if (t.insertOnly) continue;
        for (const [k, json] of this.saved.get(t.name)) if (!now.get(t.name).has(k)) deletes.push([t, JSON.parse(json)]);
      }
      const match = (q, t, r) => t.pk.reduce((q, k) => q.eq(k, r[k]), q);
      // RLS hides rows it refuses instead of failing an update or delete, so zero rows back means "not allowed".
      const check = res => { if (res.error) throw new Error(res.error.message); if (!res.data?.length) throw new Error('You do not have permission to make this change.'); };
      for (const [t, rows] of inserts) { const res = await sb.from(t.name).insert(rows); if (res.error) throw new Error(res.error.message); }
      for (let i = 0; i < updates.length; i += 10) // 10 at a time: a class of 40 saves in 4 rounds, not 40
        (await Promise.all(updates.slice(i, i + 10).map(([t, r, cols]) => match(sb.from(t.name).update(cols), t, r).select()))).forEach(check);
      for (const [t, r] of deletes) check(await match(sb.from(t.name).delete(), t, r).select());
      this.saved = now;
      this.keepSnap();
      if (inserts.length) await this.loadTables(inserts.map(([t]) => t.name)); // picks up ids and stamps the server gave new rows
      return true;
    } catch (err) {
      if (this.offline || !navigator.onLine || noNet(err)) { Portal.toast('You are offline, so this was not saved. Only attendance can be saved without internet.'); return false; }
      Portal.toast('Not saved: ' + err.message);
      await this.load().catch(() => {});
      if (Portal.user) Portal.render(true);
      return false;
    }
  },

  // Live updates: reload when announcements, grades or classes change. Only rows this account may read are sent.
  // Only the changed tables are reloaded, after a random 0.4-2 s wait so hundreds of open pages do not all ask at once.
  listen(onChange) {
    let timer, tables = new Set();
    const ch = sb.channel('pulse-live');
    for (const table of ['announcements', 'grades', 'subjects']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
      tables.add(table); clearTimeout(timer);
      timer = setTimeout(() => { const t = [...tables]; tables = new Set(); onChange(t); }, 400 + Math.random() * 1600);
    });
    ch.subscribe();
    return () => sb.removeChannel(ch);
  },

  // Creates a login for another person without signing the registrar out.
  async createLoginFor(email, password, meta) {
    const side = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'pulse-side' } });
    const { error } = await side.auth.signUp({ email, password, options: { data: meta } });
    if (error) throw new Error(error.message);
  },
};

// Self-check: rows round-trip through the mappers unchanged.
(() => {
  const d = emptyData();
  d.subjects = [{ code: 'X 1', term: 't', name: 'n', units: 3, teacher: 'T-1', section: 'S', days: ['Mon'], start: '08:00', end: '09:00', room: 'R' }];
  d.grades = { '2024-1': { 'X 1|t': { midterm: 1.5 } } };
  const back = emptyData();
  const ts = TABLES.filter(t => ['subjects', 'grades'].includes(t.name));
  ts.forEach(t => t.load(back, t.rows(d)));
  console.assert(ts.every(t => JSON.stringify(t.rows(back)) === JSON.stringify(t.rows(d))) && back.subjects[0].start === '08:00' && back.grades['2024-1']['X 1|t'].midterm === 1.5 && TABLES.find(t => t.name === 'grades').rows(d)[0].subject_code === 'X 1'
    && JSON.stringify(changedCols({ a: 1, b: [1] }, { a: 1, b: [2] })) === '{"b":[2]}', 'supa mapper round-trip broken');
})();
