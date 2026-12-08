// Creates the demo logins and links them to their roster rows. Run once, right after seed.sql: node scripts/seed-auth.mjs
// Needs "Confirm email" turned off in Supabase (Authentication -> Sign In / Providers -> Email).
// Run it straight after seeding: until a teacher row is claimed, anyone who knows its email and ID could claim it.
// The registrar login is not made here; it is linked by hand in the SQL Editor (see the end of the schema file).
const URL = 'https://gehefyxmvmldbbxxewxy.supabase.co', KEY = 'sb_publishable_ojgM2Pm4nBYGy0gxJbA0_g_ukmjtLYy';
const D = 'universityofbohol.edu.ph';
const accounts = [
  ['juan.delacruz', 'student123', { student_id: '2024-10137', mode: 'setup' }],
  ['maria.santos', 'student123', { student_id: '2022-11507', mode: 'setup' }],
  ['ramon.bautista', 'teacher123', { employee_id: 'T-1001' }],
  ['lourdes.alcala', 'teacher123', { employee_id: 'T-1002' }],
  ['jose.galang', 'teacher123', { employee_id: 'T-1003' }],
  ['teresa.villareal', 'teacher123', { employee_id: 'T-1004' }],
];
const settings = await (await fetch(`${URL}/auth/v1/settings`, { headers: { apikey: KEY } })).json();
if (settings.mailer_autoconfirm !== true) {
  console.error('Stopped: "Confirm email" is still on in Supabase. Turn it off first, or confirmation emails go to real university addresses.');
  process.exit(1);
}
for (const [user, password, data] of accounts) {
  const r = await fetch(`${URL}/auth/v1/signup`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${user}@${D}`, password, data }) });
  const j = await r.json();
  console.log(r.ok && j.access_token ? 'ok     ' : r.ok ? 'CHECK  ' : 'failed ', user, r.ok ? (j.access_token ? '' : '(no session: is Confirm email still on?)') : j.msg || j.message || JSON.stringify(j));
}
