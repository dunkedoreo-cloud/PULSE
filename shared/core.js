// Shared shell for the three portals: login, role-scoped session, sidebar layout, routing, toast, modal.
// Each portal only reads its own session key and only checks its own user table, so a student
// account cannot sign in to the teacher or admin portal. shortcut: this is client-side only, real
// isolation comes from server auth + row-level security in the database step.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const Portal = {
  start(cfg) {
    this.cfg = cfg;
    this.key = 'empowered.session.' + cfg.role;
    let id = null;
    try { id = sessionStorage.getItem(this.key); } catch {}
    const user = id && cfg.findUser(id);
    document.title = `${cfg.title} · EmpowerED`;
    user ? this.mount(user) : this.renderLogin();
  },

  renderLogin(error = '') {
    const c = this.cfg;
    document.body.className = 'is-login role-' + c.role;
    document.body.innerHTML = `
      <div class="login">
        <section class="login-hero">
          <div class="brand brand-light">
            <div class="brand-mark">E</div>
            <div class="brand-text"><b>EmpowerED</b><span>${esc(DB.school.name)}</span></div>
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
          <form class="login-form" id="login-form" autocomplete="on">
            <div class="login-head">
              <span class="role-tag">${icon(c.roleIcon)} ${esc(c.title)}</span>
              <h2>Sign in</h2>
              <p class="muted">Use the account issued to you by the school.</p>
            </div>
            ${error ? `<div class="alert alert-danger">${icon('alert')}<span>${esc(error)}</span></div>` : ''}
            <label class="field">
              <span>${esc(c.idLabel)}</span>
              <div class="input-wrap">${icon('user')}<input name="userid" required placeholder="${esc(c.idPlaceholder)}" autocomplete="username"></div>
            </label>
            <label class="field">
              <span>Password</span>
              <div class="input-wrap">${icon('lock')}<input name="password" type="password" required placeholder="Enter your password" autocomplete="current-password">
                <button type="button" class="input-btn" id="pw-toggle" aria-label="Show password">${icon('eye')}</button></div>
            </label>
            <div class="login-row">
              <label class="check"><input type="checkbox" name="remember"> Keep me signed in on this device</label>
              <button type="button" class="link" onclick="Portal.toast('Ask the registrar to reset your password.')">Forgot password?</button>
            </div>
            <button class="btn btn-primary btn-block" type="submit">Sign in ${icon('chevron')}</button>
            <div class="demo">
              <span class="muted">Demo accounts</span>
              <div class="demo-list">${c.demo.map(d => `<button type="button" class="chip" data-id="${esc(d.id)}" data-pw="${esc(d.password)}">${esc(d.label)}</button>`).join('')}</div>
            </div>
            <p class="login-foot muted">${icon('shield')} This portal is for ${esc(c.audience)} only. Activity is logged.</p>
          </form>
        </section>
      </div>`;

    const form = document.getElementById('login-form');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const user = c.authenticate(form.userid.value.trim(), form.password.value);
      if (!user) return this.renderLogin(`That ${c.idLabel.toLowerCase()} and password do not match a ${c.audience.replace(/s$/, '')} account.`);
      try { sessionStorage.setItem(this.key, user.id); } catch {}
      this.mount(user);
    });
    document.getElementById('pw-toggle').onclick = e => {
      const pw = form.password, show = pw.type === 'password';
      pw.type = show ? 'text' : 'password';
      e.currentTarget.innerHTML = icon(show ? 'eyeOff' : 'eye');
    };
    form.querySelectorAll('.chip').forEach(b => b.onclick = () => { form.userid.value = b.dataset.id; form.password.value = b.dataset.pw; });
  },

  mount(user) {
    const c = this.cfg;
    this.user = user;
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
            <div class="brand-mark">E</div>
            <div class="brand-text"><b>EmpowerED</b><span>${esc(c.title)}</span></div>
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
            <label class="search">${icon('search')}<input placeholder="${esc(c.searchHint)}" onkeydown="if(event.key==='Enter')Portal.toast('Search connects to the database in the next step.')"></label>
            <div class="topbar-meta"><span class="term">${esc(DB.school.year)} · ${esc(DB.school.period)}</span></div>
            <button class="icon-btn has-dot" title="Notifications" onclick="Portal.go('${c.nav.find(n => n.icon === 'megaphone')?.id || c.nav[0].id}')">${icon('bell')}</button>
            <div class="user-chip"><div class="avatar sm">${esc(initials(user.name))}</div><span>${esc(user.name.split(' ').slice(0, 2).join(' '))}</span></div>
          </header>
          <main class="content" id="view"></main>
          <footer class="foot">${esc(DB.school.name)} · EmpowerED ${esc(c.title)}</footer>
        </div>
      </div>
      <div class="toast-wrap" id="toasts"></div>`;

    window.onhashchange = () => this.render();
    this.render();
  },

  render() {
    const c = this.cfg;
    const id = location.hash.slice(1);
    const view = c.nav.find(n => n.id === id) || c.nav[0];
    document.querySelectorAll('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.view === view.id));
    document.getElementById('crumb').textContent = view.label;
    c.nav.filter(n => n.badge).forEach(n => { const el = document.querySelector(`[data-badge="${n.id}"]`), v = n.badge(this.user); el.textContent = v; el.hidden = !v; });
    const el = document.getElementById('view');
    el.innerHTML = c.views[view.id](this.user);
    el.scrollTop = 0;
    window.scrollTo(0, 0);
    this.nav(false);
  },

  go(id) { location.hash = id; },
  refresh() { this.render(); },
  nav(open) { document.body.classList.toggle('nav-open', open); },

  logout() {
    try { sessionStorage.removeItem(this.key); } catch {}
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
    setTimeout(() => t.remove(), 3200);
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
  closeModal() { document.getElementById('modal')?.remove(); },

  // In-page confirm, because the browser's confirm() is blocked in sandboxed frames.
  confirm(title, text, label, onYes) {
    this._onYes = onYes;
    this.modal(title, `<p>${esc(text)}</p>`, `<button class="btn" onclick="Portal.closeModal()">Cancel</button><button class="btn btn-primary" onclick="Portal.closeModal();Portal._onYes()">${esc(label)}</button>`);
  },
};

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
