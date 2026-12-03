'use strict';

function redirectIfLoggedIn() {
  if (getToken() && !sessionExpired()) {
    const user = getUser();
    if (user && ROLE_HOME[user.role]) {
      goTo(ROLE_HOME[user.role]);
      return true;
    }
  }
  return false;
}

/* shared login n register */
function initPasswordToggles() {
  $$('[data-toggle-password]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(button.dataset.togglePassword);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? 'Hide' : 'Show';
      button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });
}

function initServerBox() {
  const input = $('#api-base');
  if (!input) return;
  input.value = getApiBase();
  $('#api-base-save').addEventListener('click', () => {
    const value = input.value.trim();
    setApiBase(value);
    input.value = getApiBase();
    showMessage('Server address saved: ' + getApiBase(), 'success');
  });
  $('#api-base-reset').addEventListener('click', () => {
    setApiBase('');
    input.value = getApiBase();
    showMessage('Server address reset to the default.', 'info');
  });
}

/* Landing page */
function demoButtons(cls) {
  const wrap = document.createElement('div');
  wrap.className = 'actions';
  ['Member', 'Librarian', 'Admin'].forEach((role) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm ' + cls;
    b.textContent = 'Open as ' + role;
    b.addEventListener('click', () => { demoSignIn(role); goTo(ROLE_HOME[role]); });
    wrap.appendChild(b);
  });
  return wrap;
}

function initIndexPage() {
  if (DEMO_MODE) {
    const host = $('.hero-copy');
    const label = document.createElement('p');
    label.textContent = 'Demo mode: skip the login and look around.';
    host.appendChild(label);
    host.appendChild(demoButtons('btn-on-dark'));
    return;
  }
  redirectIfLoggedIn();
}

/* Login */
function initLoginPage() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('expired')) showMessage('Your session ended. Please log in again.', 'warning');
  else if (params.get('loggedout')) showMessage('You have been logged out.', 'info');
  else if (params.get('registered')) showMessage('Account created. You can log in now.', 'success');

  if (DEMO_MODE) {
    const form = $('#login-form');
    const box = document.createElement('div');
    box.className = 'note-box';
    box.innerHTML = '<p><strong>Demo mode.</strong> No server is needed. Skip the login:</p>';
    box.appendChild(demoButtons('btn-secondary'));
    form.parentNode.insertBefore(box, form);
    const server = $('.server-box');
    if (server) server.hidden = true;
    initPasswordToggles();
    form.addEventListener('submit', handleLogin);
    return;
  }
  if (sessionExpired()) clearSession();
  else if (redirectIfLoggedIn()) return;

  initPasswordToggles();
  initServerBox();
  $('#login-form').addEventListener('submit', handleLogin);
}

async function handleLogin(event) {
  event.preventDefault();
  const email = $('#email').value.trim();
  const password = $('#password').value;
  const button = $('#login-btn');

  if (!email || !password) {
    showMessage('Enter your email and password.', 'error');
    return;
  }
  setBusy(button, true, 'Logging in…');
  try {
    const res = await apiRequest('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    const token = res && (res.token || res.access_token || res.jwt);
    if (!token) throw new ApiError(500, 'NO_TOKEN', 'The server did not send a login token. Please tell the back-end team.');
    const user = normalizeUser((res && (res.user || res.data)) || {}, token);
    if (/inactive|deactivated/i.test(user.status || '')) {
      showMessage('This account is inactive. Please ask an administrator to restore it.', 'error');
      return;
    }
    saveSession(token, user);
    goTo(ROLE_HOME[user.role] || 'index.html');
  } catch (err) {
    const wrongLogin = err.status === 400 || err.status === 401;
    showMessage(wrongLogin ? 'Invalid email or password.' : err.message, 'error');
  } finally {
    setBusy(button, false);
  }
}

/* Register */
function initRegisterPage() {
  if (redirectIfLoggedIn()) return;
  initPasswordToggles();
  $('#register-form').addEventListener('submit', handleRegister);
}

async function handleRegister(event) {
  event.preventDefault();
  const fName = $('#fName').value.trim();
  const email = $('#email').value.trim();
  const password = $('#password').value;
  const confirmPassword = $('#confirmPassword').value;
  const button = $('#register-btn');

  if (!fName || !email || !password || !confirmPassword) {
    showMessage('Please fill in every field.', 'error');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showMessage('Enter a valid email address, for example name@example.com.', 'error');
    return;
  }
  if (password.length < 8) {
    showMessage('Use a password with at least 8 characters.', 'error');
    return;
  }
  if (password !== confirmPassword) {
    showMessage("The passwords don't match. Type the same password in both fields.", 'error');
    return;
  }

  setBusy(button, true, 'Creating account…');
  try {
    await apiRequest('/auth/register', { method: 'POST', body: { fName, email, password, confirmPassword }, auth: false });
    showMessage('Account created. Taking you to the login page…', 'success');
    setTimeout(() => goTo('Pages/Auth/login.html?registered=1'), 1200);
  } catch (err) {
    showMessage(err.status === 409 ? 'That email is already registered. Try logging in instead.' : err.message, 'error');
    setBusy(button, false);
  }
}

/* Start the right page */
document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  if (page === 'index') initIndexPage();
  else if (page === 'login') initLoginPage();
  else if (page === 'register') initRegisterPage();
});
