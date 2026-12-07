'use strict';

const SITE_ROOT = (function () {
  const src = document.currentScript ? document.currentScript.src : window.location.href;
  return src.replace(/Assets\/Javascript\/common\.js.*$/, '');
})();


const DEMO_MODE = false;
const SESSION_MINUTES = 30;
const KEYS = {
  token: 'bookle_token',
  user: 'bookle_user',
  active: 'bookle_last_active',
  apiBase: 'bookle_api_base',
};

const ROLE_HOME = {
  Member: 'Pages/Member/search.html',
  Librarian: 'Pages/Librarian/dashboard.html',
  Admin: 'Pages/Admin/account.html',
};

const ENDPOINTS = { isbnLookup: '/books/lookup' };

const NAV = {
  Member: [
    { key: 'search', label: 'Search books', href: 'Pages/Member/search.html' },
    { key: 'bookBorrow', label: 'My borrowed books', href: 'Pages/Member/bookBorrow.html' },
    { key: 'profile', label: 'Profile', href: 'Pages/Member/profile.html' },
  ],
  Librarian: [
    { key: 'dashboard', label: 'Dashboard', href: 'Pages/Librarian/dashboard.html' },
    { key: 'books', label: 'Books', href: 'Pages/Librarian/books.html' },
    { key: 'members', label: 'Members', href: 'Pages/Librarian/members.html' },
    { key: 'loans', label: 'Transactions', href: 'Pages/Librarian/loans.html' },
    { key: 'overdue', label: 'Overdue', href: 'Pages/Librarian/overdue.html' },
    { key: 'analytics', label: 'Analytics', href: 'Pages/Librarian/analytics.html' },
  ],
  Admin: [
    { key: 'account', label: 'Accounts', href: 'Pages/Admin/account.html' },
    { key: 'members', label: 'Members', href: 'Pages/Librarian/members.html' },
    { key: 'loans', label: 'Transactions', href: 'Pages/Librarian/loans.html' },
    { key: 'activity', label: 'Activity log', href: 'Pages/Admin/activity.html' },
    { key: 'setting', label: 'Settings', href: 'Pages/Admin/setting.html' },
  ],
};
// const LOGO_IMG = '<img class="logo" src="' + SITE_ROOT + 'Assets/BOOKLE.png" alt="">';


const LOGO_SVG =
  '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true">' +
  '<rect x="3" y="7" width="9" height="19" rx="1.5" fill="#f3e4c6"/>' +
  '<rect x="13.5" y="4" width="9" height="22" rx="1.5" fill="#d3d4c3"/>' +
  '<path d="M24 4h5v17l-2.5-2.2L24 21z" fill="#8b5e3c"/></svg>';

const $ = (selector, root) => (root || document).querySelector(selector);
const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function debounce(fn, wait) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait || 300);
  };
}

const store = {
  _mirror() { try { return JSON.parse(window.name.indexOf('BOOKLE:') === 0 ? window.name.slice(7) : '{}'); } catch (e) { return {}; } },
  _save(map) { try { window.name = 'BOOKLE:' + JSON.stringify(map); } catch (e) { /* ignore */ } },
  get(key) {
    let v = null;
    try { v = window.localStorage.getItem(key); } catch (e) { v = null; }
    if (v === null) { const m = this._mirror(); v = m[key] !== undefined ? m[key] : null; }
    return v;
  },
  set(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    const m = this._mirror(); m[key] = value; this._save(m);
  },
  remove(key) {
    try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ }
    const m = this._mirror(); delete m[key]; this._save(m);
  },
};

/* Session */
function decodeJwt(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(atob(part).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

function normalizeRole(role) {
  const r = String(role || '').toLowerCase();
  if (r === 'admin' || r === 'administrator') return 'Admin';
  if (r === 'librarian') return 'Librarian';
  return 'Member';
}

function normalizeUser(raw, token) {
  const p = decodeJwt(token) || {};
  raw = raw || {};
  return {
    user_id: raw.user_id !== undefined ? raw.user_id : (p.user_id !== undefined ? p.user_id : (p.sub !== undefined ? p.sub : null)),
    fName: raw.fName || raw.name || p.fName || p.name || '',
    email: raw.email || p.email || '',
    role: normalizeRole(raw.role || p.role),
    status: raw.status || p.status || 'Active',
    dateRegister: raw.dateRegister || p.dateRegister || null,
  };
}

function saveSession(token, user) {
  store.set(KEYS.token, token);
  store.set(KEYS.user, JSON.stringify(user));
  touchSession();
}
function getToken() { return store.get(KEYS.token); }
function getUser() {
  try { return JSON.parse(store.get(KEYS.user) || 'null'); } catch (e) { return null; }
}
function clearSession() {
  store.remove(KEYS.token);
  store.remove(KEYS.user);
  store.remove(KEYS.active);
}
function touchSession() { store.set(KEYS.active, String(Date.now())); }

function sessionExpired() {
  const token = getToken();
  if (!token) return true;
  const last = Number(store.get(KEYS.active)) || 0;
  if (last && Date.now() - last > SESSION_MINUTES * 60 * 1000) return true;
  const payload = decodeJwt(token);
  if (payload && payload.exp && payload.exp * 1000 < Date.now()) return true;
  return false;
}

function goTo(path) { window.location.href = SITE_ROOT + path; }


function requireRole(roles) {
  const allowed = [].concat(roles || []);
  if (DEMO_MODE) {
    let who = getUser();
    if (!getToken() || !who || (allowed.length && allowed.indexOf(who.role) === -1)) who = demoSignIn(allowed[0] || 'Member');
    touchSession();
    return who;
  }
  const user = getUser();
  if (!getToken() || !user) {
    clearSession();
    goTo('Pages/Auth/login.html');
    return null;
  }
  if (sessionExpired()) {
    clearSession();
    goTo('Pages/Auth/login.html?expired=1');
    return null;
  }
  if (allowed.length && allowed.indexOf(user.role) === -1) {
    goTo(ROLE_HOME[user.role] || 'Pages/Auth/login.html');
    return null;
  }
  touchSession();
  return user;
}

// Logs the user out of every tab after 30 idle minutes
function watchInactivity() {
  let lastTouch = 0;
  ['click', 'keydown', 'touchstart', 'scroll'].forEach((name) => {
    window.addEventListener(name, () => {
      const now = Date.now();
      if (now - lastTouch > 15000) { lastTouch = now; touchSession(); }
    }, { passive: true });
  });
  setInterval(() => {
    if (sessionExpired()) { clearSession(); goTo('Pages/Auth/login.html?expired=1'); }
  }, 30000);
}

async function logout() {
  try { await apiRequest('/auth/logout', { method: 'POST' }); } catch (e) { /* log out locally anyway */ }
  clearSession();
  goTo('Pages/Auth/login.html?loggedout=1');
}

/* Talking to the REST API  */
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function getApiBase() {
  const saved = store.get(KEYS.apiBase);
  if (saved) return saved.replace(/\/+$/, '');
  // Default: an "api" folder next to the Website folder, e.g.
  // http://localhost/Bookle/Website/  ->  http://localhost/Bookle/api/v1
  return new URL('../Api/v1', SITE_ROOT).href.replace(/\/+$/, '');
}
function setApiBase(url) {
  if (url) store.set(KEYS.apiBase, url.trim()); else store.remove(KEYS.apiBase);
}

async function apiRequest(path, options) {
  const opts = options || {};
  const method = opts.method || 'GET';
  const useAuth = opts.auth !== false;
  if (DEMO_MODE) return demoRequest(method, path, opts);
  let url = getApiBase() + (path.charAt(0) === '/' ? path : '/' + path);

  if (opts.query) {
    const qs = new URLSearchParams();
    Object.keys(opts.query).forEach((key) => {
      const v = opts.query[key];
      if (v !== undefined && v !== null && v !== '') qs.append(key, v);
    });
    const text = qs.toString();
    if (text) url += (url.indexOf('?') === -1 ? '?' : '&') + text;
  }

  const headers = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (useAuth && getToken()) headers.Authorization = 'Bearer ' + getToken();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    throw new ApiError(0, 'NETWORK', err.name === 'AbortError'
      ? 'The server took too long to answer. Please try again.'
      : 'Cannot reach the server. Check that XAMPP (Apache and MySQL) is running.');
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  const text = await response.text();
  if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }

  // returns 401: send the user back to log in again
  if (response.status === 401 && useAuth) {
    clearSession();
    goTo('Pages/Auth/login.html?expired=1');
    throw new ApiError(401, 'UNAUTHORIZED', 'Your session has expired. Please log in again.');
  }
  if (!response.ok) {
    const err = (data && data.error) || {};
    throw new ApiError(
      response.status,
      err.code || 'ERROR',
      err.message || (data && data.message) || 'Something went wrong (error ' + response.status + ').'
    );
  }
  return data;
}


/* DEMO MODE */
const DEMO_KEY = 'bookle_demo_db';

function demoIso(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function demoSeed() {
  const db = { nextId: { user: 6, book: 10, loan: 7, log: 1 }, users: [], books: [], borrowings: [], logs: [] };
  db.categories = ['Fiction', 'Science', 'History', 'Technology', 'Filipiniana'].map((g, i) => ({ category_id: i + 1, bookGenre: g }));
  [[1, 'Ana Admin', 'admin@bookle.test', 'Admin', 'Active', -200], [2, 'Luis Librarian', 'librarian@bookle.test', 'Librarian', 'Active', -180],
   [3, 'Maria Santos', 'member@bookle.test', 'Member', 'Active', -90], [4, 'Jose Reyes', 'jose@bookle.test', 'Member', 'Active', -60],
   [5, 'Lia Cruz', 'lia@bookle.test', 'Member', 'Inactive', -30]].forEach((u) => {
    db.users.push({ user_id: u[0], fName: u[1], email: u[2], password: 'demo1234', role: u[3], status: u[4], dateRegister: demoIso(u[5]) });
  });
  [['Noli Me Tangere', 'Jose Rizal', 'Penguin Classics', '2006-01-01', 5, 'F-01'], ['El Filibusterismo', 'Jose Rizal', 'Penguin Classics', '2011-03-01', 5, 'F-02'],
   ['A Brief History of Time', 'Stephen Hawking', 'Bantam', '1998-09-01', 2, 'S-10'], ['Clean Code', 'Robert C. Martin', 'Prentice Hall', '2008-08-01', 4, 'T-04'],
   ['The Pragmatic Programmer', 'Andrew Hunt', 'Addison-Wesley', '2019-09-13', 4, 'T-05'], ['Sapiens', 'Yuval Noah Harari', 'Harper', '2015-02-10', 3, 'H-07'],
   ['The Hobbit', 'J. R. R. Tolkien', 'Houghton Mifflin', '1997-09-01', 1, 'F-11'], ['Cosmos', 'Carl Sagan', 'Ballantine', '2013-10-01', 2, 'S-03'],
   ['Guns, Germs, and Steel', 'Jared Diamond', 'W. W. Norton', '2017-03-07', 3, 'H-02']].forEach((t, i) => {
    db.books.push({ book_id: i + 1, title: t[0], author: t[1], publisher: t[2], datePublication: t[3], category_id: t[4], shelfLoc: t[5], status: 'Available' });
  });
  [[3, 4, 20, -6, null], [3, 7, 5, 9, null], [3, 1, 40, -26, -30], [4, 3, 18, -4, null], [4, 8, 50, -36, -40], [4, 4, 90, -76, -80]].forEach((l, i) => {
    db.borrowings.push({ borrowing_id: i + 1, user_id: l[0], book_id: l[1], dateBorrowed: demoIso(-l[2]), dueDate: demoIso(l[3]),
      dateReturned: l[4] === null ? null : demoIso(l[4]), status: l[4] === null ? 'Borrowed' : 'Returned', issued_by: 2 });
    if (l[4] === null) db.books.find((b) => b.book_id === l[1]).status = 'Borrowed';
  });
  [[2, 'LOGIN'], [2, 'BOOK_ISSUED'], [1, 'USER_CREATED']].forEach((l) => { db.logs.push({ log_id: db.nextId.log++, user_id: l[0], action_type: l[1], timestamp: new Date().toISOString() }); });
  return db;
}

function demoDb() {
  try { const raw = store.get(DEMO_KEY); if (raw) return JSON.parse(raw); } catch (e) { /* fall through */ }
  const fresh = demoSeed();
  store.set(DEMO_KEY, JSON.stringify(fresh));
  return fresh;
}
function demoSave(db) { store.set(DEMO_KEY, JSON.stringify(db)); }
function demoPublic(u) { return { user_id: u.user_id, fName: u.fName, email: u.email, role: u.role, status: u.status, dateRegister: u.dateRegister }; }

function demoSignIn(role) {
  const db = demoDb();
  const u = db.users.find((x) => x.role === role && x.status === 'Active') || db.users[0];
  const user = demoPublic(u);
  saveSession('demo-token', user);
  return user;
}

function demoRequest(method, path, opts) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try { resolve(JSON.parse(JSON.stringify(demoRoute(method, path, opts.query || {}, opts.body || {}, opts.auth !== false)))); } catch (e) { reject(e); }
    }, 120);
  });
}

function demoRoute(method, path, q, body, needAuth) {
  const db = demoDb();
  const seg = path.split('?')[0].split('/').filter(Boolean);
  const route = '/' + seg.join('/');
  const fail = (status, code, msg) => { throw new ApiError(status, code, msg); };
  const log = (uid, action) => db.logs.push({ log_id: db.nextId.log++, user_id: uid, action_type: action, timestamp: new Date().toISOString() });
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

  if (route === '/auth/login' && method === 'POST') {
    const u = db.users.find((x) => same(x.email, body.email) && (x.password === body.password || body.password === 'demo1234'));
    if (!u) fail(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    if (u.status === 'Inactive') fail(403, 'INACTIVE', 'This account is inactive.');
    log(u.user_id, 'LOGIN'); demoSave(db);
    return { token: 'demo-token', user: demoPublic(u) };
  }
  if (route === '/auth/register' && method === 'POST') {
    if (db.users.some((x) => same(x.email, body.email))) fail(409, 'EMAIL_TAKEN', 'That email is already registered.');
    const u = { user_id: db.nextId.user++, fName: body.fName, email: body.email, password: body.password, role: 'Member', status: 'Active', dateRegister: demoIso(0) };
    db.users.push(u); demoSave(db);
    return demoPublic(u);
  }
  if (route === '/auth/logout') return { ok: true };

  const me = db.users.find((u) => String(u.user_id) === String((getUser() || {}).user_id)) || db.users[0];
  const save = (result) => { demoSave(db); return result; };
  if (route === '/categories') return db.categories;

  if (route === '/books/search') {
    const t = String(q.q || '').toLowerCase();
    return db.books.filter((b) => (!t || [b.title, b.author, b.publisher].some((v) => String(v).toLowerCase().includes(t))) &&
      (!q.category || String(b.category_id) === String(q.category)) && (!q.year || String(b.datePublication).startsWith(q.year)) &&
      (q.available !== 'true' || b.status === 'Available'));
  }
  if (route === '/books/lookup') {
    if (q.isbn === '9780132350884') return { title: 'Clean Code', authors: ['Robert C. Martin'], publishers: ['Prentice Hall'], publish_date: 'August 1, 2008' };
    fail(404, 'NOT_FOUND', 'No book found for that ISBN.');
  }
  if (seg[0] === 'books') {
    if (seg.length === 1 && method === 'GET') return db.books;
    if (seg.length === 1 && method === 'POST') {
      const b = Object.assign({}, body, { book_id: db.nextId.book++, status: 'Available' });
      db.books.push(b); log(me.user_id, 'BOOK_ADDED'); return save(b);
    }
    const b = db.books.find((x) => String(x.book_id) === seg[1]);
    if (!b) fail(404, 'NOT_FOUND', 'Book not found.');
    if (method === 'GET') return b;
    if (method === 'PUT') { Object.assign(b, body, { book_id: b.book_id }); log(me.user_id, 'BOOK_UPDATED'); return save(b); }
    if (method === 'DELETE') {
      if (db.borrowings.some((x) => x.book_id === b.book_id)) fail(409, 'IN_USE', 'This book has borrowing records.');
      db.books.splice(db.books.indexOf(b), 1); log(me.user_id, 'BOOK_DELETED'); return save({ ok: true });
    }
  }
  if (seg[0] === 'members') {
    if (seg.length === 1 && method === 'GET') return db.users.filter((u) => u.role === 'Member').map(demoPublic);
    const u = db.users.find((x) => String(x.user_id) === seg[1] && x.role === 'Member');
    if (!u) fail(404, 'NOT_FOUND', 'Member not found.');
    if (method === 'PUT') {
      if (db.users.some((x) => x !== u && same(x.email, body.email))) fail(409, 'EMAIL_TAKEN', 'Email already used.');
      u.fName = body.fName; u.email = body.email; log(me.user_id, 'MEMBER_UPDATED'); return save(demoPublic(u));
    }
    if (method === 'DELETE') {
      if (db.borrowings.some((x) => x.user_id === u.user_id && !x.dateReturned)) fail(409, 'IN_USE', 'Member still has borrowed books.');
      db.users.splice(db.users.indexOf(u), 1); log(me.user_id, 'MEMBER_DELETED'); return save({ ok: true });
    }
  }
  if (seg[0] === 'users') {
    if (seg.length === 1 && method === 'GET') return db.users.map(demoPublic);
    if (seg.length === 1 && method === 'POST') {
      if (db.users.some((x) => same(x.email, body.email))) fail(409, 'EMAIL_TAKEN', 'That email is already registered.');
      const u = { user_id: db.nextId.user++, fName: body.fName, email: body.email, password: body.password, role: body.role, status: 'Active', dateRegister: demoIso(0) };
      db.users.push(u); log(me.user_id, 'USER_CREATED'); return save(demoPublic(u));
    }
    const u = db.users.find((x) => String(x.user_id) === seg[1]);
    if (!u) fail(404, 'NOT_FOUND', 'User not found.');
    if (method === 'PATCH') {
      if (body.action === 'change_role') u.role = body.role;
      else if (body.action === 'reset') u.password = body.password;
      else if (body.action === 'deactivate') u.status = 'Inactive';
      else if (body.action === 'activate') u.status = 'Active';
      else fail(400, 'VALIDATION', 'Unknown action.');
      log(me.user_id, 'USER_' + String(body.action).toUpperCase()); return save(demoPublic(u));
    }
  }
  if (seg[0] === 'borrowings') {
    if (route === '/borrowings/me') {
      return db.borrowings.filter((x) => x.user_id === me.user_id).map((x) => Object.assign({}, x, { title: db.books.find((b) => b.book_id === x.book_id).title }));
    }
    if (seg.length === 1 && method === 'GET') return db.borrowings;
    if (seg.length === 1 && method === 'POST') {
      const book = db.books.find((b) => b.book_id === Number(body.book_id));
      const member = db.users.find((u) => u.user_id === Number(body.user_id));
      if (!book || !member) fail(404, 'NOT_FOUND', 'Book or member not found.');
      if (book.status !== 'Available') fail(409, 'UNAVAILABLE', 'That book is already borrowed.');
      const row = { borrowing_id: db.nextId.loan++, user_id: member.user_id, book_id: book.book_id, dateBorrowed: demoIso(0), dueDate: body.dueDate || demoIso(14), dateReturned: null, status: 'Borrowed', issued_by: me.user_id };
      db.borrowings.push(row); book.status = 'Borrowed'; log(me.user_id, 'BOOK_ISSUED'); return save(row);
    }
    if (seg[2] === 'return' && method === 'PATCH') {
      const row = db.borrowings.find((x) => String(x.borrowing_id) === seg[1]);
      if (!row) fail(404, 'NOT_FOUND', 'Record not found.');
      if (row.dateReturned) fail(409, 'ALREADY_RETURNED', 'Already returned.');
      row.dateReturned = demoIso(0); row.status = 'Returned';
      db.books.find((b) => b.book_id === row.book_id).status = 'Available';
      log(me.user_id, 'BOOK_RETURNED'); return save(row);
    }
  }
  if (seg[0] === 'analytics') {
    const count = (key) => { const c = {}; db.borrowings.forEach((x) => { c[x[key]] = (c[x[key]] || 0) + 1; }); return c; };
    if (seg[1] === 'most-borrowed') {
      return Object.keys(count('book_id')).map((id) => { const b = db.books.find((x) => x.book_id === Number(id)); return b ? { book_id: b.book_id, title: b.title, author: b.author, count: count('book_id')[id] } : null; })
        .filter(Boolean).sort((a, b) => b.count - a.count);
    }
    if (seg[1] === 'active-members') {
      return Object.keys(count('user_id')).map((id) => { const u = db.users.find((x) => x.user_id === Number(id)); return u ? { user_id: u.user_id, fName: u.fName, email: u.email, count: count('user_id')[id] } : null; })
        .filter(Boolean).sort((a, b) => b.count - a.count);
    }
    if (seg[1] === 'stats') {
      const bucket = {};
      db.borrowings.forEach((x) => { const k = q.period === 'yearly' ? x.dateBorrowed.slice(0, 4) : q.period === 'monthly' ? x.dateBorrowed.slice(0, 7) : x.dateBorrowed; bucket[k] = (bucket[k] || 0) + 1; });
      return Object.keys(bucket).sort().slice(-10).map((k) => ({ label: k, count: bucket[k] }));
    }
  }
  if (route === '/logs') return db.logs;
  fail(404, 'NOT_FOUND', 'No such endpoint: ' + method + ' ' + route);
}

function toList(res) {
  if (Array.isArray(res)) return res;
  if (res && typeof res === 'object') {
    const keys = ['data', 'items', 'results', 'books', 'members', 'users', 'borrowings', 'logs', 'categories', 'records'];
    for (let i = 0; i < keys.length; i += 1) {
      if (Array.isArray(res[keys[i]])) return res[keys[i]];
    }
  }
  return [];
}
function pick(obj, keys, fallback) {
  for (let i = 0; i < keys.length; i += 1) {
    if (obj && obj[keys[i]] !== undefined && obj[keys[i]] !== null) return obj[keys[i]];
  }
  return fallback;
}
function fullName(u) {
  if (!u) return '';
  return u.fName || u.name || u.fullName || u.email || (u.user_id !== undefined ? 'User #' + u.user_id : '');
}

/* Dates */
function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}
function formatDate(value) {
  const d = parseDate(value);
  return d ? d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
}
function formatDateTime(value) {
  const d = parseDate(value);
  return d ? d.toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
}
function startOfToday() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function daysBetween(from, to) {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86400000);
}

/* Borrowing status */
function isReturned(b) { return !!b.dateReturned || /returned/i.test(b.status || ''); }
function daysOverdue(b) {
  if (isReturned(b)) return 0;
  const due = parseDate(b.dueDate);
  if (!due) return 0;
  const diff = daysBetween(due, startOfToday());
  return diff > 0 ? diff : 0;
}
function isOverdue(b) { return !isReturned(b) && (/overdue/i.test(b.status || '') || daysOverdue(b) > 0); }
// The status to show: Returned, Overdue or Borrowed.
function borrowingStatus(b) { return isReturned(b) ? 'Returned' : (isOverdue(b) ? 'Overdue' : 'Borrowed'); }
function bookTitleOf(b) { return b.title || b.bookTitle || (b.book_id !== undefined ? 'Book #' + b.book_id : 'Book'); }
function memberNameOf(b) { return b.fName || b.memberName || b.member || (b.user_id !== undefined ? 'Member #' + b.user_id : 'Member'); }

/*Status badge */
function statusBadge(status) {
  const raw = String(status || '').trim();
  const map = {
    available: 'available', active: 'available', sent: 'available',
    borrowed: 'borrowed', pending: 'borrowed',
    overdue: 'overdue', failed: 'overdue',
    returned: 'returned',
    inactive: 'inactive', deactivated: 'inactive', removed: 'inactive',
  };
  const cls = map[raw.toLowerCase()] || 'neutral';
  return '<span class="badge badge-' + cls + '">' + escapeHtml(raw || 'Unknown') + '</span>';
}

function statusClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'available') return 'is-available';
  if (s === 'borrowed') return 'is-borrowed';
  if (s === 'overdue') return 'is-overdue';
  return '';
}

/*  Messages, buttons, dialogs  */
function showMessage(message, type, target) {
  let box = typeof target === 'string' ? $(target) : target;
  if (!box) box = $('#alerts');
  if (!box) {
    const main = $('main') || document.body;
    box = document.createElement('div');
    box.id = 'alerts';
    main.insertBefore(box, main.firstChild);
  }
  const kind = type || 'info';
  box.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'alert alert-' + kind;
  div.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  div.innerHTML = '<span>' + escapeHtml(message) + '</span><button type="button" class="alert-close" aria-label="Dismiss message">&times;</button>';
  div.querySelector('button').addEventListener('click', () => div.remove());
  box.appendChild(div);
  if (kind === 'success') setTimeout(() => div.remove(), 7000);
  if (box.scrollIntoView && !box.closest('dialog')) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return div;
}
function clearMessages(target) {
  const box = typeof target === 'string' ? $(target) : (target || $('#alerts'));
  if (box) box.innerHTML = '';
}


function setBusy(button, busy, busyText) {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.textContent;
    button.disabled = true;
    if (busyText) button.textContent = busyText;
  } else {
    button.disabled = false;
    if (button.dataset.label) button.textContent = button.dataset.label;
  }
}

function showDialog(config) {
  const fields = config.fields || [];
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal';
    const fieldHtml = fields.map((f) => {
      const id = 'dlg-' + f.name;
      let control;
      if (f.type === 'select') {
        control = '<select id="' + id + '" name="' + f.name + '">' + f.options.map((o) =>
          '<option value="' + escapeHtml(o.value) + '"' + (String(o.value) === String(f.value) ? ' selected' : '') + '>' + escapeHtml(o.label) + '</option>').join('') + '</select>';
      } else {
        control = '<input id="' + id + '" name="' + f.name + '" type="' + (f.type || 'text') + '" value="' + escapeHtml(f.value || '') + '"' +
          (f.required ? ' required' : '') + (f.minlength ? ' minlength="' + f.minlength + '"' : '') + ' autocomplete="off">';
      }
      return '<div class="field"><label for="' + id + '">' + escapeHtml(f.label) + '</label>' + control +
        (f.help ? '<p class="help">' + escapeHtml(f.help) + '</p>' : '') + '</div>';
    }).join('');
    dlg.innerHTML =
      '<form method="dialog" class="modal-body"><h2>' + escapeHtml(config.title || 'Please confirm') + '</h2>' +
      (config.message ? '<p>' + escapeHtml(config.message) + '</p>' : '') + fieldHtml +
      '<div class="modal-actions"><button type="button" class="btn btn-ghost" data-cancel>' + escapeHtml(config.cancelText || 'Cancel') + '</button>' +
      '<button type="submit" class="btn ' + (config.danger ? 'btn-danger' : 'btn-primary') + '">' + escapeHtml(config.confirmText || 'OK') + '</button></div></form>';
    document.body.appendChild(dlg);

    const form = dlg.querySelector('form');
    let result = null;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      if (fields.length) {
        result = {};
        fields.forEach((f) => { result[f.name] = form.elements[f.name].value; });
      } else {
        result = true;
      }
      dlg.close();
    });
    dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal();
    const first = dlg.querySelector('input, select');
    if (first) first.focus();
  });
}
function confirmDialog(message, options) {
  const o = options || {};
  return showDialog({
    title: o.title || 'Please confirm',
    message,
    confirmText: o.confirmText || 'Yes, continue',
    danger: !!o.danger,
  }).then((r) => !!r);
}

// Previous 
function renderPager(container, total, page, size, onChange) {
  const el = typeof container === 'string' ? $(container) : container;
  if (!el) return;
  const pages = Math.max(1, Math.ceil(total / size));
  if (total <= size) { el.innerHTML = ''; return; }
  el.innerHTML =
    '<button type="button" class="btn btn-ghost btn-sm" data-go="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>Previous</button>' +
    '<span class="pager-info">Page ' + page + ' of ' + pages + ' (' + total + ' records)</span>' +
    '<button type="button" class="btn btn-ghost btn-sm" data-go="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>Next</button>';
  $$('button', el).forEach((b) => b.addEventListener('click', () => onChange(Number(b.dataset.go))));
}

/* Categories (the genre list)  */
let categoriesCache = null;
async function loadCategories(force) {
  if (categoriesCache && !force) return categoriesCache;
  const res = await apiRequest('/categories');
  categoriesCache = toList(res).map((c) => ({
    category_id: pick(c, ['category_id', 'id'], ''),
    bookGenre: pick(c, ['bookGenre', 'name', 'genre'], ''),
  }));
  return categoriesCache;
}
function fillCategorySelect(select, categories, firstLabel) {
  if (!select) return;
  const keep = select.value;
  select.innerHTML = '<option value="">' + escapeHtml(firstLabel) + '</option>' +
    categories.map((c) => '<option value="' + escapeHtml(c.category_id) + '">' + escapeHtml(c.bookGenre) + '</option>').join('');
  select.value = keep;
}
function categoryName(book, categories) {
  if (book.bookGenre || book.category || book.genre) return book.bookGenre || book.category || book.genre;
  const found = (categories || []).find((c) => String(c.category_id) === String(book.category_id));
  return found ? found.bookGenre : '—';
}

/* Header, footer and page start */
function renderHeader(user) {
  const host = $('#app-header');
  if (!host) return;
  const page = document.body.dataset.page;
  const items = NAV[user.role] || [];
  host.innerHTML =
    '<div class="header-inner">' +
      '<a class="brand" href="' + SITE_ROOT + (ROLE_HOME[user.role] || 'index.html') + '">' + LOGO_SVG + '<span>Bookle</span></a>' +
      '<button type="button" class="nav-toggle" aria-expanded="false" aria-controls="main-nav" aria-label="Open menu"><span></span><span></span><span></span></button>' +
      '<nav id="main-nav" class="nav" aria-label="Main menu">' +
        items.map((i) => '<a class="nav-link' + (i.key === page ? ' active' : '') + '" href="' + SITE_ROOT + i.href + '"' + (i.key === page ? ' aria-current="page"' : '') + '>' + escapeHtml(i.label) + '</a>').join('') +
        '<div class="nav-user">' + (DEMO_MODE ? '<label class="demo-switch">View as <select id="demo-role" aria-label="View as">' +
          ['Member', 'Librarian', 'Admin'].map((r) => '<option' + (r === user.role ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></label>' : '') + '<span class="nav-name">' + escapeHtml(fullName(user)) + '</span><span class="role-chip">' + escapeHtml(user.role) + '</span>' +
        '<button type="button" class="btn btn-sm btn-on-dark" id="logout-btn">Log out</button></div>' +
      '</nav>' +
    '</div>';
  const toggle = $('.nav-toggle', host);
  toggle.addEventListener('click', () => {
    const open = host.classList.toggle('nav-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  $('#logout-btn', host).addEventListener('click', logout);
  const sw = $('#demo-role', host);
  if (sw) sw.addEventListener('change', () => { demoSignIn(sw.value); goTo(ROLE_HOME[sw.value]); });
}
function renderFooter() {
  if ($('.app-footer')) return;
  const footer = document.createElement('footer');
  footer.className = 'app-footer';
  if (DEMO_MODE) {
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'btn btn-ghost btn-sm';
    reset.textContent = 'Reset sample data';
    reset.addEventListener('click', () => { store.remove(DEMO_KEY); window.location.reload(); });
    footer.appendChild(document.createElement('br'));
    footer.appendChild(reset);
  }
  document.body.appendChild(footer);
}

// Every protected page starts 
function initPage(roles) {
  const user = requireRole(roles);
  if (!user) return null;
  renderHeader(user);
  renderFooter();
  watchInactivity();
  return user;
}
