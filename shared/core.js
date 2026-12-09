// Shared shell for the three portals: login, role-scoped session, sidebar layout, routing, toast, modal.
// Each portal keeps its own Supabase session and only accepts accounts linked to its own table
// (see shared/supa.js); the database's Row Level Security is what actually protects the data.
const PULSE_MEANING = 'Portal for University Learners, Staff & Educators';

// Password rules for accounts people set up themselves.
const PW_RULES = [[p => p.length >= 8, 'At least 8 characters'], [p => /[A-Za-z]/.test(p) && /\d/.test(p), 'Letters and numbers'], [p => !/\s/.test(p) && p.length > 0, 'No spaces']];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const Portal = {
  async start(cfg) {
    this.cfg = cfg;
    if (ROLE === 'teacher' && 'serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => {}); // opens offline after one online visit
    document.title = `${cfg.title} · PULSE`;
    window.addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 4), { passive: true });
    document.body.innerHTML = '<div class="empty" style="margin-top:30vh">Loading PULSE…</div>';
    let user = null, error = '';
    try { await Supa.loadPublic(); user = await Supa.enter(); } catch (err) { error = err.message; }
    user ? this.mount(user) : this.renderLogin(error);
  },

  // Points Portal.user at the freshly loaded copy of the signed-in user's row.
  rebind() { this.user = DB.data[ROLE_TABLE].find(x => x.id === this.user.id) || this.user; },

  // Live update from the database (e.g. a teacher posted): reload, redraw, pop up what is new.
  async sync(tables) {
    if (!this.user) return;
    const before = new Set(DB.feedFor(this.user).map(a => a.id));
    try { await Supa.loadTables(tables); } catch { return; }
    this.rebind();
    const fresh = DB.feedFor(this.user).filter(a => !before.has(a.id));
    // Keep what the user is typing: only redraw when no field in the page has focus.
    const typing = document.activeElement?.closest?.('#view') && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (!typing) this.render(true); else this.updateBell();
    fresh.slice(0, 3).forEach(a => this.notify(a));
  },

  seenKey() { return `pulse.seen.${this.cfg.role}.${this.user.id}`; },
  unread() {
    let seen = 0; try { seen = +localStorage.getItem(this.seenKey()) || 0; } catch {}
    return DB.feedFor(this.user).filter(a => a.id > seen);
  },
  markSeen() {
    const max = Math.max(0, ...DB.feedFor(this.user).map(a => a.id));
    try { localStorage.setItem(this.seenKey(), max); } catch {}
  },
  updateBell() {
    const n = this.unread().length, el = document.getElementById('bell-count');
    if (!el) return;
    el.textContent = n > 9 ? '9+' : n; el.hidden = !n;
    document.getElementById('bell').setAttribute('aria-label', n ? `${n} new announcements` : 'Notifications');
    document.title = `${n ? `(${n}) ` : ''}${this.cfg.title} · PULSE`;
  },

  // Pop-up card for a new announcement; stays while hovered, otherwise leaves after 9 seconds.
  notify(a) {
    let wrap = document.getElementById('notices');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'notices'; wrap.className = 'notice-wrap'; wrap.setAttribute('aria-live', 'polite'); document.body.append(wrap); }
    const n = document.createElement('div');
    n.className = 'notice';
    n.innerHTML = `<div class="notice-ic">${icon('megaphone')}</div>
      <div class="notice-body"><span class="notice-from">New announcement · ${esc(a.author)}</span><b>${esc(a.title)}</b><p>${esc(a.body.length > 120 ? a.body.slice(0, 120) + '…' : a.body)}</p>
        <div class="notice-actions"><button class="btn btn-primary btn-sm" data-act="view">View</button><button class="btn btn-ghost btn-sm" data-act="close">Dismiss</button></div></div>
      <button class="icon-btn notice-x" data-act="close" aria-label="Dismiss">${icon('x')}</button>`;
    const close = () => { n.classList.add('out'); setTimeout(() => n.remove(), 250); };
    let timer = setTimeout(close, 9000);
    n.addEventListener('mouseenter', () => clearTimeout(timer));
    n.addEventListener('mouseleave', () => { timer = setTimeout(close, 4000); });
    n.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'view') { close(); this.go('news'); }
      if (act === 'close') close();
    });
    wrap.prepend(n);
  },

  renderLogin(error = '', mode = 'signin') {
    const c = this.cfg, setup = mode === 'setup', signup = mode === 'signup' && !!c.signup;
    document.body.className = 'is-login role-' + c.role;
    const idField = (value = '') => `
      <label class="field">
        <span>${esc(c.idLabel)}</span>
        <div class="input-wrap">${icon(c.idIcon || 'user')}<input name="userid" required value="${esc(value)}" placeholder="${esc(c.idPlaceholder)}" autocomplete="username" ${c.idType === 'email' ? 'type="email" inputmode="email" autocapitalize="off" spellcheck="false"' : ''}></div>
        <em class="field-hint" id="id-hint">${esc(c.idHint || '')}</em>
      </label>`;
    const pwField = (name, label, ac, ph) => `
      <label class="field">
        <span>${label}</span>
        <div class="input-wrap">${icon('lock')}<input name="${name}" type="password" required placeholder="${ph}" autocomplete="${ac}">
          <button type="button" class="input-btn pw-toggle" aria-label="Show password">${icon('eye')}</button></div>
      </label>`;

    document.body.innerHTML = `
      <div class="login">
        <section class="login-hero">
          <div class="brand brand-light">
            <div class="brand-mark">P</div>
            <div class="brand-text"><b>PULSE</b><span>${esc(PULSE_MEANING)}</span></div>
          </div>
          <div class="login-hero-body">
            <span class="eyebrow">${esc(c.eyebrow)}</span>
            <h1>${esc(c.title)}</h1>
            <p>${esc(c.tagline)}</p>
            <ul class="hero-list">${c.features.map(([i, t]) => `<li>${icon(i)}<span>${esc(t)}</span></li>`).join('')}</ul>
          </div>
          <div class="login-hero-foot">${esc(DB.school.year)} · ${esc(DB.school.term)}</div>
        </section>
        <section class="login-panel">
          <form class="login-form" id="login-form" autocomplete="on" novalidate>
            <div class="login-head">
              <h2>${signup ? 'Create your account' : setup ? 'Set up your account' : 'Sign in'}</h2>
              <p class="muted">${signup ? esc(c.signup.hint) : setup ? 'First time here? Confirm who you are, then choose your own password.' : esc(c.signinHint || 'Use the account issued to you by the school.')}</p>
            </div>
            <div id="login-error">${error ? `<div class="alert alert-danger">${icon('alert')}<span>${esc(error)}</span></div>` : ''}</div>
            ${signup ? c.signup.fields() : ''}
            ${idField(this._lastId)}
            ${signup ? `
              ${pwField('password', 'Password', 'new-password', 'At least 8 characters')}
              <ul class="pw-rules" id="pw-rules">${PW_RULES.map(([, t], i) => `<li data-i="${i}">${icon('check')}${t}</li>`).join('')}</ul>
              ${pwField('confirm', 'Confirm password', 'new-password', 'Type it again')}
              <button class="btn btn-primary btn-block" type="submit">Create account ${icon('chevron')}</button>
              <p class="login-switch">Already have an account? <button type="button" class="link" id="to-signin">Sign in</button></p>`
            : setup ? `
              <label class="field"><span>${esc(c.setup.verifyLabel)}</span>
                <div class="input-wrap">${icon('cap')}<input name="verify" required maxlength="20" autocapitalize="off" placeholder="${esc(c.setup.verifyPlaceholder)}" autocomplete="off"></div>
                <em class="field-hint">${esc(c.setup.verifyHint)}</em></label>
              ${pwField('password', 'New password', 'new-password', 'At least 8 characters')}
              <ul class="pw-rules" id="pw-rules">${PW_RULES.map(([, t], i) => `<li data-i="${i}">${icon('check')}${t}</li>`).join('')}</ul>
              ${pwField('confirm', 'Confirm password', 'new-password', 'Type it again')}
              <button class="btn btn-primary btn-block" type="submit">Create password and sign in ${icon('chevron')}</button>
              <p class="login-switch">Already set up? <button type="button" class="link" id="to-signin">Sign in</button></p>`
            : `
              ${pwField('password', 'Password', 'current-password', 'Enter your password')}
              <div class="login-row">
                <label class="check"><input type="checkbox" name="remember"> Keep me signed in</label>
                <button type="button" class="link" onclick="Portal.toast('Ask the registrar to reset your password.')">Forgot password?</button>
              </div>
              <button class="btn btn-primary btn-block" type="submit">Sign in ${icon('chevron')}</button>
              ${c.setup ? `<p class="login-switch">First time signing in? <button type="button" class="link" id="to-setup">Set up your password</button></p>` : ''}
              ${c.signup ? `<p class="login-switch">New to the university? <button type="button" class="link" id="to-signup">Create an account</button></p>` : ''}
              ${c.demo.length ? `<div class="demo">
                <span class="muted">Demo accounts</span>
                <div class="demo-list">${c.demo.map(d => `<button type="button" class="chip" data-id="${esc(d.id)}" data-pw="${esc(d.password)}">${esc(d.label)}</button>`).join('')}</div>
              </div>` : ''}`}
            <p class="login-foot muted">${icon('shield')} For ${esc(c.audience)} only. Activity is logged.</p>
          </form>
        </section>
      </div>`;

    const form = document.getElementById('login-form');
    const idOk = v => !c.idPattern || c.idPattern.test(v);
    form.userid.addEventListener('input', () => {
      const v = form.userid.value.trim(), bad = v.includes('@') && !idOk(v);
      const hint = document.getElementById('id-hint');
      hint.textContent = bad ? c.idError : (c.idHint || '');
      hint.classList.toggle('bad', bad);
    });
    form.querySelectorAll('.pw-toggle').forEach(btn => btn.onclick = () => {
      const pw = btn.previousElementSibling, show = pw.type === 'password';
      pw.type = show ? 'text' : 'password';
      btn.innerHTML = icon(show ? 'eyeOff' : 'eye');
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
    document.getElementById('to-setup')?.addEventListener('click', () => { this._lastId = form.userid.value.trim(); this.renderLogin('', 'setup'); });
    document.getElementById('to-signin')?.addEventListener('click', () => { this._lastId = form.userid.value.trim(); this.renderLogin(); });
    document.getElementById('to-signup')?.addEventListener('click', () => { this._lastId = ''; this.renderLogin('', 'signup'); });
    if (signup) c.signup.bind(form);
    form.querySelectorAll('.chip').forEach(b => b.onclick = () => { form.userid.value = b.dataset.id; form.password.value = b.dataset.pw; });
    if (setup || signup) form.password.addEventListener('input', () => PW_RULES.forEach(([test], i) => form.querySelector(`[data-i="${i}"]`).classList.toggle('ok', test(form.password.value))));

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const raw = form.userid.value.trim(), id = c.idType === 'email' ? raw.toLowerCase() : raw;
      this._lastId = form.userid.value.trim();

      // Sign-up keeps everything typed: errors show above the form instead of redrawing it.
      const fail = msg => {
        if (!signup) return this.renderLogin(msg, mode);
        document.getElementById('login-error').innerHTML = `<div class="alert alert-danger">${icon('alert')}<span>${esc(msg)}</span></div>`;
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      try {
        let user;
        if (!id) return fail(`Enter your ${c.idLabel.toLowerCase()}.`);
        if (!idOk(id)) return fail(c.idError);
        if (signup) {
          const pw = form.password.value;
          if (!PW_RULES.every(([test]) => test(pw))) return fail('Your password does not meet all the rules yet.');
          if (pw !== form.confirm.value) return fail('The two passwords do not match.');
          user = await c.signup.create(form, id, pw);
        } else if (setup) {
          const pw = form.password.value;
          if (!PW_RULES.every(([test]) => test(pw))) return this.renderLogin('Your password does not meet all the rules yet.', mode);
          if (pw !== form.confirm.value) return this.renderLogin('The two passwords do not match.', mode);
          user = await c.setup.create(id, form.verify.value.trim(), pw);
        } else {
          const email = c.idType === 'email' ? id : await Supa.loginEmail(id);
          if (!email) throw new Error(`That ${c.idLabel.toLowerCase()} and password do not match a ${c.audience.replace(/s$/, '')} account.`);
          user = await Supa.signIn(email, form.password.value, form.remember.checked);
        }
        if (!user) throw new Error('Could not sign you in. Please try again.');
        this._lastId = '';
        this.mount(user);
        if (setup) this.toast('Password created. Welcome to PULSE.');
        if (signup) this.toast('Account created. The registrar will assign your section.');
      } catch (err) {
        fail(err.message);
      }
    });
  },

  mount(user) {
    const c = this.cfg;
    this.user = user;
    this._unlisten?.();
    this._unlisten = Supa.listen(tables => this.sync(tables));
    document.body.className = 'role-' + c.role;
    let section = '';
    const nav = c.nav.map(n => {
      const head = n.section !== section ? `<div class="nav-label">${esc(n.section)}</div>` : '';
      section = n.section;
      return `${head}<a class="nav-item" href="#${n.id}" data-view="${n.id}" title="${esc(n.label)}">${icon(n.icon)}<span>${esc(n.label)}</span>${n.badge ? `<em class="nav-badge" data-badge="${n.id}" hidden></em>` : ''}</a>`;
    }).join('');

    document.body.innerHTML = `
      <div class="app">
        <aside class="sidebar" id="sidebar">
          <div class="brand">
            <div class="brand-mark">P</div>
            <div class="brand-text"><b>PULSE</b><span>${esc(c.title)}</span></div>
          </div>
          <nav class="nav">${nav}</nav>
          <div class="sidebar-foot">
            <div class="avatar">${esc(initials(user.name))}</div>
            <div class="who"><b>${esc(user.name)}</b><span>${esc(c.subtitle(user))}</span></div>
            <button class="icon-btn" title="Sign out" onclick="Portal.logout()">${icon('logout')}</button>
          </div>
        </aside>
        <div class="scrim" onclick="Portal.nav(false)"></div>
        <div class="main">
          <header class="topbar">
            <button class="icon-btn menu-btn" onclick="Portal.nav(true)" aria-label="Open menu">${icon('menu')}</button>
            <div class="crumbs"><span>${esc(c.title)}</span>${icon('chevron')}<b id="crumb"></b></div>
            <label class="search">${icon('search')}<input placeholder="${esc(c.searchHint)}" onkeydown="if(event.key==='Enter')Portal.toast('Search is coming soon.')"></label>
            <div class="topbar-meta"><span class="term">${esc(DB.school.year)} · ${esc(DB.school.period)}</span></div>
            <button class="icon-btn bell" id="bell" title="Notifications" aria-label="Notifications" onclick="Portal.go('${c.nav.find(n => n.icon === 'megaphone')?.id || c.nav[0].id}')">${icon('bell')}<em class="bell-count" id="bell-count" hidden></em></button>
            <div class="user-chip"><div class="avatar sm">${esc(initials(user.name))}</div><span>${esc(user.name.split(' ').slice(0, 2).join(' '))}</span></div>
          </header>
          <main class="content" id="view"></main>
          <footer class="foot">PULSE · ${esc(PULSE_MEANING)} · ${esc(DB.school.name)}</footer>
        </div>
      </div>
      ${this.tabbar()}
      <div class="toast-wrap" id="toasts"></div>`;

    window.onhashchange = () => this.render();
    this.render();
  },

  // keep = live refresh: stay at the same scroll position and skip the entrance animation.
  render(keep = false) {
    const c = this.cfg;
    const id = location.hash.slice(1);
    const view = c.nav.find(n => n.id === id) || c.nav[0];
    if (view.id !== this.cur) { this.prev = this.cur; this.cur = view.id; } // remembered for the back link
    document.querySelectorAll('.nav-item, .tab-item[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === view.id));
    document.querySelector('.tab-more')?.classList.toggle('active', !document.querySelector(`.tab-item[data-view="${view.id}"]`));
    document.getElementById('crumb').textContent = view.label;
    c.nav.filter(n => n.badge).forEach(n => { const v = n.badge(this.user); document.querySelectorAll(`[data-badge="${n.id}"]`).forEach(el => { el.textContent = v; el.hidden = !v; }); });
    const el = document.getElementById('view');
    const y = scrollY;
    if (view.id === 'news') this.markSeen();
    el.innerHTML = c.views[view.id](this.user);
    this.updateBell();
    if (keep) { window.scrollTo({ top: y, behavior: 'instant' }); return; }
    window.scrollTo({ top: 0, behavior: 'instant' });
    el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    this.reveal(el);
    this.nav(false);
  },

  // Cards below the fold fade up as they scroll into view.
  reveal(root) {
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this._io ||= new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); this._io.unobserve(e.target); } }), { rootMargin: '0px 0px -30px 0px' });
    root.querySelectorAll('.card, .agenda-item, .subj-cards li').forEach(n => {
      if (n.getBoundingClientRect().top > innerHeight) { n.classList.add('reveal'); this._io.observe(n); }
    });
  },

  // Phone tab bar at the bottom of the screen: every page if 5 or fewer, otherwise the first 4 plus "More" (opens the menu).
  tabbar() {
    const nav = this.cfg.nav, more = nav.length > 5, short = l => l.replace(/^My (.)/, (_, c) => c.toUpperCase()).replace('Announcements', 'News').replace('Advisory class', 'Advisory');
    return `<nav class="tabbar" aria-label="Main">${(more ? nav.slice(0, 4) : nav).map(n => `<a class="tab-item" href="#${n.id}" data-view="${n.id}">${icon(n.icon)}<span>${esc(short(n.label))}</span>${n.badge ? `<em class="tab-badge" data-badge="${n.id}" hidden></em>` : ''}</a>`).join('')}${more ? `<button class="tab-item tab-more" onclick="Portal.nav(true)">${icon('menu')}<span>More</span></button>` : ''}</nav>`;
  },

  go(id) { location.hash = id; },
  refresh() { this.render(); },
  nav(open) { document.body.classList.toggle('nav-open', open); },

  async logout(sure) {
    const waiting = Object.keys(Supa.pendingAttendance()).length;
    if (waiting && !sure) return this.confirm('Sign out with attendance not uploaded?', `${waiting} day(s) of attendance are saved on this device only. They upload the next time you sign in here with internet.`, 'Sign out', () => this.logout(true));
    this._unlisten?.(); this._unlisten = null; this.user = null;
    await Supa.signOut();
    history.replaceState(null, '', location.pathname);
    this.renderLogin();
  },

  toast(msg) {
    let wrap = document.getElementById('toasts');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'toasts'; wrap.className = 'toast-wrap'; document.body.append(wrap); }
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `${icon('check')}<span>${esc(msg)}</span>`;
    wrap.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, 3200);
  },

  modal(title, body, actions = '') {
    this.closeModal();
    const m = document.createElement('div');
    m.className = 'modal-back';
    m.id = 'modal';
    m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" onclick="Portal.closeModal()" aria-label="Close">${icon('x')}</button></div>
        <div class="modal-body">${body}</div>
        ${actions ? `<div class="modal-foot">${actions}</div>` : ''}
      </div>`;
    m.addEventListener('click', e => { if (e.target === m) this.closeModal(); });
    document.body.append(m);
  },
  // The closing modal and its fields lose their ids at once, so a modal opened right after never reads the old one.
  closeModal() {
    const m = document.getElementById('modal');
    if (!m) return;
    m.removeAttribute('id'); m.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
    m.classList.add('out'); m.style.pointerEvents = 'none';
    setTimeout(() => m.remove(), 180);
  },

  // In-page confirm, because the browser's confirm() is blocked in sandboxed frames.
  confirm(title, text, label, onYes) {
    this._onYes = onYes;
    this.modal(title, `<p>${esc(text)}</p>`, `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="Portal.closeModal();Portal._onYes()">${esc(label)}</button>`);
  },
};

// "Back to <page>" link for pages opened from another page (e.g. a class card); uses browser history so scroll and hash stay right.
function backLink() {
  const p = Portal.cfg.nav.find(n => n.id === Portal.prev);
  return p ? `<button class="back-link" onclick="history.back()">${icon('chevron')}<span>Back to ${esc(p.label)}</span></button>` : '';
}

// Small HTML helpers used by all portals.
const UI = {
  pageHead: (title, sub = '', actions = '') => `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="page-actions">${actions}</div></div>`,
  stat: (ic, label, value, note = '') => `<div class="card stat"><div class="stat-ic">${icon(ic)}</div><div><span class="stat-label">${esc(label)}</span><b class="stat-value">${value}</b>${note ? `<span class="stat-note">${note}</span>` : ''}</div></div>`,
  card: (title, body, action = '', cls = '') => `<section class="card ${cls}"><div class="card-head"><h2>${esc(title)}</h2>${action}</div>${body}</section>`,
  pill: (text, tone = 'neutral') => `<span class="pill pill-${tone}">${esc(text)}</span>`,
  btn: (label, ic, onclick, cls = 'btn-ghost') => `<button class="btn ${cls}" onclick="${onclick}">${ic ? icon(ic) : ''}<span>${esc(label)}</span></button>`,
  empty: msg => `<div class="empty">${icon('file')}<p>${esc(msg)}</p></div>`,
  tone: status => ({ Enrolled: 'ok', Active: 'ok', Approved: 'ok', Paid: 'ok', Pending: 'warn', Declined: 'bad', Inactive: 'bad' }[status] || 'neutral'),
  announcements: list => list.length ? `<ul class="feed">${list.map(a => `<li><div class="feed-date"><b>${new Date(a.date).getDate()}</b><span>${new Date(a.date).toLocaleString('en', { month: 'short' })}</span></div><div><b>${esc(a.title)}</b><p>${esc(a.body)}</p><span class="muted small">${esc(a.author)}</span></div></li>`).join('')}</ul>` : UI.empty('No announcements yet.'),
};

// Profile helpers and password change, shared by the student and faculty portals.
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
  const cur = document.getElementById('pw-cur').value, pw = document.getElementById('pw-new').value;
  if (!PW_RULES.every(([t]) => t(pw))) return Portal.toast('The new password must have 8+ characters, letters and numbers, and no spaces.');
  if (pw !== document.getElementById('pw-conf').value) return Portal.toast('The new passwords do not match.');
  // Re-checking the current password stops someone at an unlocked screen from changing it.
  const { error: wrong } = await sb.auth.signInWithPassword({ email: Portal.user.email, password: cur });
  if (wrong) return Portal.toast('Your current password is not correct.');
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) return Portal.toast('Not saved: ' + error.message);
  Portal.closeModal(); Portal.toast('Password changed.');
}
