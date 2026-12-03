'use strict';

const ADMIN_PAGE_SIZE = 15;
let adminUser = null;

function adminState(id, title, text) {
  const box = $(id);
  if (box) box.innerHTML = title ? '<div class="empty"><strong>' + escapeHtml(title) + '</strong>' + escapeHtml(text || '') + '</div>' : '';
}

/* ACCOUNTS */
let allUsers = [];
let userPage = 1;

async function loadUsers() {
  $('#users-state').innerHTML = '<div class="loading">Loading accounts…</div>';
  $('#users-table').hidden = true;
  try {
    allUsers = toList(await apiRequest('/users'));
    renderUsers();
  } catch (err) {
    adminState('#users-state');
    showMessage(err.message, 'error');
  }
}

function isSelf(u) { return String(u.user_id) === String(adminUser.user_id); }
function isInactive(u) { return /inactive/i.test(u.status || ''); }

function renderUsers() {
  const q = $('#user-search').value.trim().toLowerCase();
  const role = $('#role-filter').value;
  const rows = allUsers.filter((u) => {
    if (role && normalizeRole(u.role) !== role) return false;
    return !q || [u.fName, u.email].some((v) => String(v || '').toLowerCase().includes(q));
  });
  const maxPage = Math.max(1, Math.ceil(rows.length / ADMIN_PAGE_SIZE));
  if (userPage > maxPage) userPage = maxPage;
  $('#users-count').textContent = rows.length + (rows.length === 1 ? ' account' : ' accounts');

  if (!rows.length) {
    $('#users-table').hidden = true;
    $('#users-pager').innerHTML = '';
    adminState('#users-state', 'No accounts found', 'Try another name, email or role.');
    return;
  }
  adminState('#users-state');
  $('#users-table').hidden = false;
  $('#users-body').innerHTML = rows.slice((userPage - 1) * ADMIN_PAGE_SIZE, userPage * ADMIN_PAGE_SIZE).map((u) => {
    const id = escapeHtml(u.user_id);
    const self = isSelf(u);
    return '<tr>' +
      '<td data-label="Name" class="col-title">' + escapeHtml(u.fName) + (self ? '<span class="cell-sub">This is you</span>' : '') + '</td>' +
      '<td data-label="Email">' + escapeHtml(u.email) + '</td>' +
      '<td data-label="Role">' + escapeHtml(normalizeRole(u.role)) + '</td>' +
      '<td data-label="Status">' + statusBadge(u.status || 'Active') + '</td>' +
      '<td data-label="Registered">' + escapeHtml(formatDate(u.dateRegister)) + '</td>' +
      '<td data-label="Actions"><div class="actions">' +
        '<button type="button" class="btn btn-secondary btn-sm" data-act="role" data-id="' + id + '"' + (self ? ' disabled' : '') + '>Change role</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-act="reset" data-id="' + id + '">Reset password</button>' +
        (isInactive(u)
          ? '<button type="button" class="btn btn-primary btn-sm" data-act="activate" data-id="' + id + '">Activate</button>'
          : '<button type="button" class="btn btn-danger btn-sm" data-act="deactivate" data-id="' + id + '"' + (self ? ' disabled' : '') + '>Deactivate</button>') +
      '</div></td></tr>';
  }).join('');
  renderPager('#users-pager', rows.length, userPage, ADMIN_PAGE_SIZE, (p) => { userPage = p; renderUsers(); });
}

async function createUser(event) {
  event.preventDefault();
  const body = {
    fName: $('#u-fName').value.trim(),
    email: $('#u-email').value.trim(),
    password: $('#u-password').value,
    role: $('#u-role').value,
  };
  if (!body.fName || !body.email || !body.password) { showMessage('Fill in the name, email and temporary password.', 'error'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) { showMessage('Enter a valid email address.', 'error'); return; }
  if (body.password.length < 8) { showMessage('The password needs at least 8 characters.', 'error'); return; }
  const button = $('#create-user-btn');
  setBusy(button, true, 'Creating…');
  try {
    await apiRequest('/users', { method: 'POST', body });
    $('#user-form').reset();
    showMessage(body.role + ' account created for ' + body.fName + '.', 'success');
    await loadUsers();
  } catch (err) {
    showMessage(err.status === 409 ? 'That email is already registered.' : err.message, 'error');
  } finally {
    setBusy(button, false);
  }
}

async function patchUser(id, body, okText) {
  try {
    await apiRequest('/users/' + encodeURIComponent(id), { method: 'PATCH', body });
    showMessage(okText, 'success');
    await loadUsers();
  } catch (err) {
    showMessage(err.message, 'error');
  }
}

async function userAction(act, id) {
  const u = allUsers.find((x) => String(x.user_id) === String(id));
  if (!u) return;
  if (act === 'role') {
    const v = await showDialog({
      title: 'Change role', message: 'Choose the new role for ' + u.fName + '.', confirmText: 'Save role',
      fields: [{ name: 'role', label: 'Role', type: 'select', value: normalizeRole(u.role),
        options: ['Member', 'Librarian', 'Admin'].map((r) => ({ value: r, label: r })) }],
    });
    if (v && v.role !== normalizeRole(u.role)) patchUser(id, { action: 'change_role', role: v.role }, u.fName + ' is now a ' + v.role + '.');
  } else if (act === 'reset') {
    const v = await showDialog({
      title: 'Reset password', message: 'Set a new temporary password for ' + u.fName + '. Tell them to change it after logging in.', confirmText: 'Reset password',
      fields: [{ name: 'password', label: 'New password', type: 'password', required: true, minlength: 8, help: 'At least 8 characters.' }],
    });
    if (v) patchUser(id, { action: 'reset', password: v.password }, 'Password reset for ' + u.fName + '.');
  } else if (act === 'deactivate') {
    const ok = await confirmDialog(u.fName + ' will no longer be able to log in. You can activate the account again later.', { title: 'Deactivate account', confirmText: 'Deactivate', danger: true });
    if (ok) patchUser(id, { action: 'deactivate' }, u.fName + ' was deactivated.');
  } else if (act === 'activate') {
    patchUser(id, { action: 'activate' }, u.fName + ' can log in again.');
  }
}

function initAccountPage() {
  $('#user-form').addEventListener('submit', createUser);
  $('#user-search').addEventListener('input', debounce(() => { userPage = 1; renderUsers(); }, 250));
  $('#role-filter').addEventListener('change', () => { userPage = 1; renderUsers(); });
  $('#users-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b && !b.disabled) userAction(b.dataset.act, b.dataset.id);
  });
  loadUsers();
}

/* ACTIVITY LOG (activity.html) */
let allLogs = [];
let logPage = 1;

async function loadLogs() {
  $('#logs-state').innerHTML = '<div class="loading">Loading activity…</div>';
  $('#logs-table').hidden = true;
  try {
    const [logsRes, usersRes] = await Promise.all([apiRequest('/logs'), apiRequest('/users').catch(() => [])]);
    const names = {};
    toList(usersRes).forEach((u) => { names[String(u.user_id)] = u.fName; });
    allLogs = toList(logsRes).map((l) => Object.assign({}, l, { who: l.fName || l.user || names[String(l.user_id)] || (l.user_id !== undefined ? 'User #' + l.user_id : 'System') }))
      .sort((a, b) => (parseDate(b.timestamp) || 0) - (parseDate(a.timestamp) || 0));
    const types = Array.from(new Set(allLogs.map((l) => l.action_type).filter(Boolean))).sort();
    const keep = $('#log-type').value;
    $('#log-type').innerHTML = '<option value="">All actions</option>' + types.map((t) => '<option>' + escapeHtml(t) + '</option>').join('');
    $('#log-type').value = keep;
    renderLogs();
  } catch (err) {
    adminState('#logs-state');
    showMessage(err.message, 'error');
  }
}

function renderLogs() {
  const q = $('#log-search').value.trim().toLowerCase();
  const type = $('#log-type').value;
  const rows = allLogs.filter((l) => (!type || l.action_type === type) && (!q || (l.who + ' ' + l.action_type).toLowerCase().includes(q)));
  const maxPage = Math.max(1, Math.ceil(rows.length / ADMIN_PAGE_SIZE));
  if (logPage > maxPage) logPage = maxPage;
  $('#logs-count').textContent = rows.length + (rows.length === 1 ? ' entry' : ' entries');
  if (!rows.length) {
    $('#logs-table').hidden = true;
    $('#logs-pager').innerHTML = '';
    adminState('#logs-state', allLogs.length ? 'No entries match' : 'No activity yet', allLogs.length ? 'Try another search or action.' : 'Logins, borrowings and account changes are recorded here.');
    return;
  }
  adminState('#logs-state');
  $('#logs-table').hidden = false;
  $('#logs-body').innerHTML = rows.slice((logPage - 1) * ADMIN_PAGE_SIZE, logPage * ADMIN_PAGE_SIZE).map((l) =>
    '<tr><td data-label="When">' + escapeHtml(formatDateTime(l.timestamp)) + '</td>' +
    '<td data-label="User" class="col-title">' + escapeHtml(l.who) + '</td>' +
    '<td data-label="Action">' + escapeHtml(l.action_type || '—') + '</td></tr>').join('');
  renderPager('#logs-pager', rows.length, logPage, ADMIN_PAGE_SIZE, (p) => { logPage = p; renderLogs(); });
}

function initActivityPage() {
  $('#log-search').addEventListener('input', debounce(() => { logPage = 1; renderLogs(); }, 250));
  $('#log-type').addEventListener('change', () => { logPage = 1; renderLogs(); });
  $('#log-refresh').addEventListener('click', loadLogs);
  loadLogs();
}

/* SETTINGS */
function initSettingPage() {
  $('#s-name').textContent = fullName(adminUser);
  $('#s-email').textContent = adminUser.email || '—';
  $('#s-role').textContent = adminUser.role;
  $('#s-timeout').textContent = SESSION_MINUTES + ' minutes';
  $('#api-base').value = getApiBase();

  $('#api-base-save').addEventListener('click', () => {
    setApiBase($('#api-base').value.trim());
    $('#api-base').value = getApiBase();
    showMessage('Server address saved: ' + getApiBase(), 'success');
  });
  $('#api-base-reset').addEventListener('click', () => {
    setApiBase('');
    $('#api-base').value = getApiBase();
    showMessage('Server address reset to the default.', 'info');
  });
  $('#api-test').addEventListener('click', async () => {
    const button = $('#api-test');
    setBusy(button, true, 'Testing…');
    try {
      await apiRequest('/categories');
      showMessage('Connected. The server at ' + getApiBase() + ' answered.', 'success');
    } catch (err) {
      showMessage('Could not reach the server. ' + err.message, 'error');
    } finally {
      setBusy(button, false);
    }
  });
}

/* Start the right page */
document.addEventListener('DOMContentLoaded', () => {
  adminUser = initPage(['Admin']);
  if (!adminUser) return;
  const page = document.body.dataset.page;
  if (page === 'account') initAccountPage();
  else if (page === 'activity') initActivityPage();
  else if (page === 'setting') initSettingPage();
});
