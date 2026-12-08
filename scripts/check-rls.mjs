// Checks that the database refuses what each account must not do. Run after seed-auth: node scripts/check-rls.mjs
// Uses only the publishable key and the demo logins; every write it makes on purpose is put back.
const URL = 'https://gehefyxmvmldbbxxewxy.supabase.co', KEY = 'sb_publishable_ojgM2Pm4nBYGy0gxJbA0_g_ukmjtLYy';
const D = 'universityofbohol.edu.ph', JUAN = '2024-10137', MARIA = '2022-11507';
let fails = 0;
const check = (ok, what) => { console.log(ok ? 'pass' : 'FAIL', what); if (!ok) fails++; };

async function login(user, pw) {
  const r = await fetch(`${URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${user}@${D}`, password: pw }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`login ${user}: ${j.msg || j.error_description || JSON.stringify(j)}`);
  return j.access_token;
}
// Returns { ok, rows } for a REST call as the given token (null = not signed in).
async function rest(token, method, path, body) {
  const r = await fetch(`${URL}/rest/v1/${path}`, { method, headers: { apikey: KEY, Authorization: `Bearer ${token || KEY}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  return { ok: r.ok, rows: Array.isArray(j) ? j : [] };
}

// Not signed in
let r = await rest(null, 'GET', 'students?select=id');
check(r.rows.length === 0, 'anonymous: sees no students');
check((await rest(null, 'GET', 'grades?select=student_id')).rows.length === 0, 'anonymous: sees no grades');
check((await rest(null, 'GET', 'school_settings?select=name')).rows.length === 1, 'anonymous: can read the school name');

// Student
const juan = await login('juan.delacruz', 'student123');
r = await rest(juan, 'GET', 'students?select=id');
check(r.rows.length === 1 && r.rows[0].id === JUAN, 'student: sees only their own record');
r = await rest(juan, 'GET', 'grades?select=student_id');
check(r.rows.length > 0 && r.rows.every(g => g.student_id === JUAN), 'student: sees only their own grades');
check((await rest(juan, 'GET', `grades?student_id=eq.${MARIA}&select=student_id`)).rows.length === 0, 'student: cannot read another student\'s grades');
check((await rest(juan, 'GET', 'admins?select=id')).rows.length === 0, 'student: cannot see administrators');
r = await rest(juan, 'PATCH', `students?id=eq.${JUAN}`, { section: 'BSARCH 5A' });
check(!r.ok || !r.rows.length, 'student: cannot change their own section');
r = await rest(juan, 'PATCH', `grades?student_id=eq.${JUAN}&subject_code=eq.CS 311A`, { midterm: 1.0 });
check(!r.rows.length, 'student: cannot change their own grade');
r = await rest(juan, 'POST', 'announcements', { id: 999001, date: '2026-12-08', audience: 'all', author: 'x', title: 'x', body: 'x' });
check(!r.ok, 'student: cannot post announcements');
const before = (await rest(juan, 'GET', `students?id=eq.${JUAN}&select=contact`)).rows[0].contact;
r = await rest(juan, 'PATCH', `students?id=eq.${JUAN}`, { contact: '0917-000-0000' });
check(r.ok && r.rows.length === 1, 'student: can update their own contact number');
await rest(juan, 'PATCH', `students?id=eq.${JUAN}`, { contact: before });

// Teacher who does not teach BSCS 3A
const alcala = await login('lourdes.alcala', 'teacher123');
r = await rest(alcala, 'GET', 'students?select=section');
check(r.rows.length > 0 && r.rows.every(s => s.section === 'BSARCH 5A'), 'teacher: sees only students in their sections');
r = await rest(alcala, 'PATCH', `grades?student_id=eq.${JUAN}&subject_code=eq.CS 311A`, { midterm: 1.0 });
check(!r.rows.length, 'teacher: cannot grade another teacher\'s class');
r = await rest(alcala, 'PATCH', 'teachers?id=eq.T-1002', { advisory: 'BSCS 3A' });
check(!r.ok || !r.rows.length, 'teacher: cannot change their own advisory class');
r = await rest(alcala, 'POST', 'announcements', { id: 999002, date: '2026-12-08', audience: 'students', section: 'BSCS 3A', posted_by: 'T-1002', author: 'x', title: 'x', body: 'x' });
check(!r.ok, 'teacher: cannot post to a section they do not teach');

// Teacher who does teach CS 311A can grade it (value put back)
const bautista = await login('ramon.bautista', 'teacher123');
const g = (await rest(bautista, 'GET', `grades?student_id=eq.${JUAN}&subject_code=eq.CS 311A&select=midterm`)).rows[0];
r = await rest(bautista, 'PATCH', `grades?student_id=eq.${JUAN}&subject_code=eq.CS 311A`, { midterm: g?.midterm ?? null });
check(r.ok && r.rows.length === 1, 'teacher: can grade their own class');
r = await rest(bautista, 'PATCH', `grades?student_id=eq.${JUAN}&subject_code=eq.CS 311A&term=eq.2026-1`, { final: 1.5 });
check(!r.ok, 'teacher: cannot enter final grades while midterm is open');
r = await rest(bautista, 'PATCH', `grades?student_id=eq.${JUAN}&subject_code=eq.CS 311A&term=eq.2026-1`, { reexam: 3.0 });
check(!r.ok, 'teacher: cannot record re-exam grades');
r = await rest(bautista, 'PATCH', `grades?student_id=eq.${JUAN}&subject_code=eq.CS 221&term=eq.2025-2`, { midterm: 1.0 });
check(!r.ok || !r.rows.length, 'teacher: cannot change grades from a past term');
check((await rest(bautista, 'GET', 'grade_history?select=id')).rows.length === 0, 'teacher: cannot read the grade history');

r = await rest(juan, 'POST', 'rpc/admin_reset_password', { p_email: 'ramon.bautista@universityofbohol.edu.ph', p_password: 'hacked1234' });
check(!r.ok, 'student: cannot reset another account password');
r = await rest(bautista, 'POST', 'rpc/admin_reset_password', { p_email: 'juan.delacruz@universityofbohol.edu.ph', p_password: 'hacked1234' });
check(!r.ok, 'teacher: cannot reset a student password');
r = await rest(null, 'POST', 'rpc/admin_reset_password', { p_email: 'juan.delacruz@universityofbohol.edu.ph', p_password: 'hacked1234' });
check(!r.ok, 'anonymous: cannot reset passwords');

check((await rest(juan, 'GET', 'issued_passwords?select=email')).rows.length === 0, 'student: cannot read issued passwords');
check((await rest(bautista, 'GET', 'issued_passwords?select=email')).rows.length === 0, 'teacher: cannot read issued passwords');
check((await rest(null, 'GET', 'issued_passwords?select=email')).rows.length === 0, 'anonymous: cannot read issued passwords');

console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
