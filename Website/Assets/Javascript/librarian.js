'use strict';

const PAGE_SIZE = 12;
let currentUser = null;
let bookCategories = [];

function isLibrarian() { return currentUser && currentUser.role === 'Librarian'; }

function stateBox(id, title, text) {
  const box = $(id);
  if (!box) return;
  box.innerHTML = title ? '<div class="empty"><strong>' + escapeHtml(title) + '</strong>' + escapeHtml(text || '') + '</div>' : '';
}
function loadingBox(id, text) {
  const box = $(id);
  if (box) box.innerHTML = '<div class="loading">' + escapeHtml(text || 'Loading…') + '</div>';
}

// Borrowing records may only hold ids.
function enrichBorrowings(rows, books, members) {
  const bookMap = {};
  const memberMap = {};
  books.forEach((b) => { bookMap[String(b.book_id)] = b; });
  members.forEach((m) => { memberMap[String(m.user_id)] = m; });
  return rows.map((r) => {
    const book = bookMap[String(r.book_id)] || {};
    const member = memberMap[String(r.user_id)] || {};
    return Object.assign({}, r, {
      title: r.title || r.bookTitle || book.title,
      fName: r.fName || r.memberName || member.fName,
      email: r.email || member.email,
    });
  });
}

/* BOOKS */
let allBooks = [];
let bookPage = 1;

async function loadBooks() {
  loadingBox('#books-state', 'Loading books…');
  $('#books-table').hidden = true;
  try {
    const [res, cats] = await Promise.all([apiRequest('/books'), loadCategories()]);
    allBooks = toList(res);
    bookCategories = cats;
    fillCategorySelect($('#book-filter-category'), cats, 'All categories');
    fillCategorySelect($('#category_id'), cats, 'Choose a category');
    renderBooks();
  } catch (err) {
    stateBox('#books-state');
    showMessage(err.message, 'error');
  }
}

function filteredBooks() {
  const q = $('#book-search').value.trim().toLowerCase();
  const cat = $('#book-filter-category').value;
  return allBooks.filter((b) => {
    if (cat && String(b.category_id) !== String(cat)) return false;
    if (!q) return true;
    return [b.title, b.author, b.publisher, b.shelfLoc].some((v) => String(v || '').toLowerCase().includes(q));
  });
}

function renderBooks() {
  const rows = filteredBooks();
  const body = $('#books-body');
  const maxPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (bookPage > maxPage) bookPage = maxPage;
  $('#books-count').textContent = rows.length + (rows.length === 1 ? ' book' : ' books');

  if (!rows.length) {
    $('#books-table').hidden = true;
    $('#books-pager').innerHTML = '';
    stateBox('#books-state', allBooks.length ? 'No books found' : 'No books yet', allBooks.length ? 'Try another search or category.' : 'Use "Add book" to put the first book in the catalog.');
    return;
  }
  stateBox('#books-state');
  $('#books-table').hidden = false;
  const slice = rows.slice((bookPage - 1) * PAGE_SIZE, bookPage * PAGE_SIZE);
  body.innerHTML = slice.map((b) =>
    '<tr>' +
      '<td data-label="Title" class="col-title">' + escapeHtml(b.title) + '<span class="cell-sub">' + escapeHtml(b.author || '') + '</span></td>' +
      '<td data-label="Publisher">' + escapeHtml(b.publisher || '—') + '<span class="cell-sub">' + escapeHtml(formatDate(b.datePublication)) + '</span></td>' +
      '<td data-label="Category">' + escapeHtml(categoryName(b, bookCategories)) + '</td>' +
      '<td data-label="Shelf"><code>' + escapeHtml(b.shelfLoc || '—') + '</code></td>' +
      '<td data-label="Status">' + statusBadge(b.status || 'Available') + '</td>' +
      '<td data-label="Actions"><div class="actions">' +
        '<button type="button" class="btn btn-secondary btn-sm" data-edit="' + escapeHtml(b.book_id) + '">Edit</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-delete="' + escapeHtml(b.book_id) + '">Delete</button>' +
      '</div></td>' +
    '</tr>').join('');
  renderPager('#books-pager', rows.length, bookPage, PAGE_SIZE, (p) => { bookPage = p; renderBooks(); });
}

function openBookDialog(book) {
  const dlg = $('#book-dialog');
  const form = $('#book-form');
  form.reset();
  $('#dialog-alerts').innerHTML = '';
  $('#book_id').value = book ? book.book_id : '';
  $('#book-dialog-title').textContent = book ? 'Edit book' : 'Add book';
  $('#book-save-btn').textContent = book ? 'Save changes' : 'Add book';
  $('#status-field').hidden = !book;
  if (book) {
    $('#title').value = book.title || '';
    $('#author').value = book.author || '';
    $('#publisher').value = book.publisher || '';
    $('#datePublication').value = String(book.datePublication || '').slice(0, 10);
    $('#category_id').value = book.category_id !== undefined ? String(book.category_id) : '';
    $('#shelfLoc').value = book.shelfLoc || '';
    $('#status').value = /borrow/i.test(book.status || '') ? 'Borrowed' : 'Available';
  }
  dlg.showModal();
  (book ? $('#title') : $('#isbn')).focus();
}

// ISBN auto-fill
async function lookupIsbn() {
  const raw = $('#isbn').value.replace(/[\s-]/g, '');
  const box = '#dialog-alerts';
  const button = $('#isbn-lookup-btn');
  if (!/^(\d{9}[\dXx]|\d{13})$/.test(raw)) {
    showMessage('An ISBN has 10 or 13 digits. Check the number, or type the book details by hand.', 'warning', box);
    return;
  }
  setBusy(button, true, 'Looking up…');
  try {
    const res = await apiRequest(ENDPOINTS.isbnLookup, { query: { isbn: raw } });
    const data = (res && (res.book || res.data)) || res || {};
    const title = pick(data, ['title']);
    if (!title) throw new ApiError(404, 'NOT_FOUND', 'No book found');
    let author = pick(data, ['author', 'authors'], '');
    if (Array.isArray(author)) author = author.map((a) => (a && a.name) || a).join(', ');
    let publisher = pick(data, ['publisher', 'publishers'], '');
    if (Array.isArray(publisher)) publisher = publisher.map((p) => (p && p.name) || p).join(', ');
    const date = pick(data, ['datePublication', 'publishDate', 'publish_date', 'publishedDate'], '');

    $('#title').value = title;
    if (author) $('#author').value = author;
    if (publisher) $('#publisher').value = publisher;
    const parsed = parseDate(date);
    if (parsed) $('#datePublication').value = parsed.getFullYear() + '-' + String(parsed.getMonth() + 1).padStart(2, '0') + '-' + String(parsed.getDate()).padStart(2, '0');
    else if (/^\d{4}$/.test(String(date))) $('#datePublication').value = date + '-01-01';
    showMessage('Details filled in. Check them, then choose a category and shelf location.', 'success', box);
  } catch (err) {
    showMessage('We could not find details for this ISBN. Type the title, author and publisher by hand.', 'warning', box);
    $('#title').focus();
  } finally {
    setBusy(button, false);
  }
}

async function saveBook(event) {
  event.preventDefault();
  const id = $('#book_id').value;
  const body = {
    title: $('#title').value.trim(),
    author: $('#author').value.trim(),
    publisher: $('#publisher').value.trim(),
    datePublication: $('#datePublication').value,
    category_id: Number($('#category_id').value),
    shelfLoc: $('#shelfLoc').value.trim(),
  };
  if (id) body.status = $('#status').value;
  if (!body.title || !body.author || !$('#category_id').value || !body.shelfLoc) {
    showMessage('Title, author, category and shelf location are required.', 'error', '#dialog-alerts');
    return;
  }
  const button = $('#book-save-btn');
  setBusy(button, true, 'Saving…');
  try {
    if (id) await apiRequest('/books/' + encodeURIComponent(id), { method: 'PUT', body });
    else await apiRequest('/books', { method: 'POST', body });
    $('#book-dialog').close();
    showMessage(id ? 'Book updated.' : 'Book added.', 'success');
    await loadBooks();
  } catch (err) {
    showMessage(err.message, 'error', '#dialog-alerts');
  } finally {
    setBusy(button, false);
  }
}

async function deleteBook(id) {
  const book = allBooks.find((b) => String(b.book_id) === String(id));
  const ok = await confirmDialog('Delete "' + (book ? book.title : 'this book') + '" from the catalog? This cannot be undone.', { title: 'Delete book', confirmText: 'Delete book', danger: true });
  if (!ok) return;
  try {
    await apiRequest('/books/' + encodeURIComponent(id), { method: 'DELETE' });
    showMessage('Book deleted.', 'success');
    await loadBooks();
  } catch (err) {
    showMessage(err.status === 409 ? 'This book has borrowing records, so it cannot be deleted.' : err.message, 'error');
  }
}

function initBooksPage() {
  $('#book-search').addEventListener('input', debounce(() => { bookPage = 1; renderBooks(); }, 250));
  $('#book-filter-category').addEventListener('change', () => { bookPage = 1; renderBooks(); });
  $('#add-book-btn').addEventListener('click', () => openBookDialog(null));
  $('#isbn-lookup-btn').addEventListener('click', lookupIsbn);
  $('#isbn').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupIsbn(); } });
  $('#book-form').addEventListener('submit', saveBook);
  $('#book-cancel').addEventListener('click', () => $('#book-dialog').close());
  $('#books-body').addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-delete]');
    if (edit) openBookDialog(allBooks.find((b) => String(b.book_id) === edit.dataset.edit));
    if (del) deleteBook(del.dataset.delete);
  });
  loadBooks();
}

/* MEMBERS */
let allMembers = [];
let memberPage = 1;

async function loadMembers() {
  loadingBox('#members-state', 'Loading members…');
  $('#members-table').hidden = true;
  try {
    allMembers = toList(await apiRequest('/members'));
    renderMembers();
  } catch (err) {
    stateBox('#members-state');
    showMessage(err.message, 'error');
  }
}

function renderMembers() {
  const q = $('#member-search').value.trim().toLowerCase();
  const st = $('#member-status').value;
  const rows = allMembers.filter((m) => {
    if (st && String(m.status || 'Active').toLowerCase() !== st) return false;
    return !q || [m.fName, m.email].some((v) => String(v || '').toLowerCase().includes(q));
  });
  const maxPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (memberPage > maxPage) memberPage = maxPage;
  $('#members-count').textContent = rows.length + (rows.length === 1 ? ' member' : ' members');

  if (!rows.length) {
    $('#members-table').hidden = true;
    $('#members-pager').innerHTML = '';
    stateBox('#members-state', allMembers.length ? 'No members found' : 'No members yet', allMembers.length ? 'Try another name or email.' : 'Members appear here after they register.');
    return;
  }
  stateBox('#members-state');
  $('#members-table').hidden = false;
  const slice = rows.slice((memberPage - 1) * PAGE_SIZE, memberPage * PAGE_SIZE);
  $('#members-body').innerHTML = slice.map((m) =>
    '<tr>' +
      '<td data-label="Name" class="col-title">' + escapeHtml(m.fName) + '</td>' +
      '<td data-label="Email">' + escapeHtml(m.email) + '</td>' +
      '<td data-label="Status">' + statusBadge(m.status || 'Active') + '</td>' +
      '<td data-label="Registered">' + escapeHtml(formatDate(m.dateRegister)) + '</td>' +
      '<td data-label="Actions"><div class="actions">' +
        (isLibrarian() ? '<button type="button" class="btn btn-secondary btn-sm" data-edit="' + escapeHtml(m.user_id) + '">Edit</button>' : '') +
        '<button type="button" class="btn btn-danger btn-sm" data-delete="' + escapeHtml(m.user_id) + '">Delete</button>' +
      '</div></td>' +
    '</tr>').join('');
  renderPager('#members-pager', rows.length, memberPage, PAGE_SIZE, (p) => { memberPage = p; renderMembers(); });
}

function editMember(id) {
  const m = allMembers.find((x) => String(x.user_id) === String(id));
  if (!m) return;
  $('#member_id').value = m.user_id;
  $('#m-fName').value = m.fName || '';
  $('#m-email').value = m.email || '';
  $('#member-alerts').innerHTML = '';
  $('#member-dialog').showModal();
  $('#m-fName').focus();
}

async function saveMember(event) {
  event.preventDefault();
  const id = $('#member_id').value;
  const body = { fName: $('#m-fName').value.trim(), email: $('#m-email').value.trim() };
  if (!body.fName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
    showMessage('Enter the member\'s name and a valid email address.', 'error', '#member-alerts');
    return;
  }
  const button = $('#member-save-btn');
  setBusy(button, true, 'Saving…');
  try {
    await apiRequest('/members/' + encodeURIComponent(id), { method: 'PUT', body });
    $('#member-dialog').close();
    showMessage('Member updated.', 'success');
    await loadMembers();
  } catch (err) {
    showMessage(err.status === 409 ? 'Another account already uses that email.' : err.message, 'error', '#member-alerts');
  } finally {
    setBusy(button, false);
  }
}

async function deleteMember(id) {
  const m = allMembers.find((x) => String(x.user_id) === String(id));
  const ok = await confirmDialog('Delete the account of ' + (m ? m.fName : 'this member') + '? This cannot be undone.', { title: 'Delete member', confirmText: 'Delete member', danger: true });
  if (!ok) return;
  try {
    await apiRequest('/members/' + encodeURIComponent(id), { method: 'DELETE' });
    showMessage('Member deleted.', 'success');
    await loadMembers();
  } catch (err) {
    showMessage(err.status === 409 ? 'This member still has borrowing records, so the account cannot be deleted.' : err.message, 'error');
  }
}

function initMembersPage() {
  if (!isLibrarian()) $('#admin-note').hidden = false;
  $('#member-search').addEventListener('input', debounce(() => { memberPage = 1; renderMembers(); }, 250));
  $('#member-status').addEventListener('change', () => { memberPage = 1; renderMembers(); });
  $('#member-form').addEventListener('submit', saveMember);
  $('#member-cancel').addEventListener('click', () => $('#member-dialog').close());
  $('#members-body').addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-delete]');
    if (edit) editMember(edit.dataset.edit);
    if (del) deleteMember(del.dataset.delete);
  });
  loadMembers();
}

/*LOANS */
let loanRows = [];
let loanBooks = [];
let loanMembers = [];
let loanFilter = 'all';
let loanPage = 1;

function toIsoDate(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

async function loadLoans() {
  loadingBox('#loans-state', 'Loading transactions…');
  $('#loans-table').hidden = true;
  try {
    const [b, m, l] = await Promise.all([apiRequest('/books'), apiRequest('/members'), apiRequest('/borrowings')]);
    loanBooks = toList(b);
    loanMembers = toList(m);
    loanRows = enrichBorrowings(toList(l), loanBooks, loanMembers)
      .sort((x, y) => (parseDate(y.dateBorrowed) || 0) - (parseDate(x.dateBorrowed) || 0));
    fillIssueLists();
    renderLoans();
  } catch (err) {
    stateBox('#loans-state');
    showMessage(err.message, 'error');
  }
}

function bookLabel(b) { return b.title + ' (' + (b.shelfLoc || 'no shelf') + ')'; }
function memberLabel(m) { return m.fName + ' (' + m.email + ')'; }

function fillIssueLists() {
  if (!isLibrarian()) return;
  $('#member-list').innerHTML = loanMembers
    .filter((m) => String(m.status || 'Active').toLowerCase() !== 'inactive')
    .map((m) => '<option value="' + escapeHtml(memberLabel(m)) + '"></option>').join('');
  $('#book-list').innerHTML = loanBooks
    .filter((b) => /available/i.test(b.status || 'Available'))
    .map((b) => '<option value="' + escapeHtml(bookLabel(b)) + '"></option>').join('');
}

async function issueBook(event) {
  event.preventDefault();
  const member = loanMembers.find((m) => memberLabel(m) === $('#issue-member').value.trim());
  const book = loanBooks.find((b) => bookLabel(b) === $('#issue-book').value.trim());
  const dueDate = $('#issue-due').value;
  if (!member) { showMessage('Pick a member from the list.', 'error'); return; }
  if (!book) { showMessage('Pick an available book from the list.', 'error'); return; }
  if (!dueDate) { showMessage('Choose a due date.', 'error'); return; }
  if (dueDate < toIsoDate(new Date())) { showMessage('The due date cannot be in the past.', 'error'); return; }

  const button = $('#issue-btn');
  setBusy(button, true, 'Issuing…');
  try {
    await apiRequest('/borrowings', {
      method: 'POST',
      body: { user_id: member.user_id, book_id: book.book_id, issued_by: currentUser.user_id, dueDate },
    });
    $('#issue-form').reset();
    $('#issue-due').value = defaultDue();
    showMessage('"' + book.title + '" issued to ' + member.fName + '. Due ' + formatDate(dueDate) + '.', 'success');
    await loadLoans();
  } catch (err) {
    showMessage(err.message, 'error');
  } finally {
    setBusy(button, false);
  }
}

function defaultDue() {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return toIsoDate(d);
}

async function returnBook(id) {
  const row = loanRows.find((r) => String(r.borrowing_id) === String(id));
  const ok = await confirmDialog('Mark "' + (row ? bookTitleOf(row) : 'this book') + '" as returned?', { title: 'Return book', confirmText: 'Mark as returned' });
  if (!ok) return;
  try {
    await apiRequest('/borrowings/' + encodeURIComponent(id) + '/return', { method: 'PATCH' });
    showMessage('Book returned and back on the shelf.', 'success');
    await reloadAfterReturn();
  } catch (err) {
    showMessage(err.message, 'error');
  }
}
function reloadAfterReturn() {
  return document.body.dataset.page === 'overdue' ? loadOverdue() : loadLoans();
}

function loanRowHtml(r, withReturn) {
  const status = borrowingStatus(r);
  const late = daysOverdue(r);
  return '<tr class="' + (status === 'Overdue' ? 'row-overdue' : '') + '">' +
    '<td data-label="Book" class="col-title">' + escapeHtml(bookTitleOf(r)) + '</td>' +
    '<td data-label="Member">' + escapeHtml(memberNameOf(r)) + (r.email ? '<span class="cell-sub">' + escapeHtml(r.email) + '</span>' : '') + '</td>' +
    '<td data-label="Borrowed">' + escapeHtml(formatDate(r.dateBorrowed)) + '</td>' +
    '<td data-label="Due date">' + escapeHtml(formatDate(r.dueDate)) +
      (status === 'Overdue' ? '<span class="cell-sub">' + late + (late === 1 ? ' day' : ' days') + ' overdue</span>' : '') + '</td>' +
    '<td data-label="Returned">' + escapeHtml(isReturned(r) ? formatDate(r.dateReturned) : '—') + '</td>' +
    '<td data-label="Status">' + statusBadge(status) + '</td>' +
    (withReturn ? '<td data-label="Action">' + (!isReturned(r) && isLibrarian()
      ? '<button type="button" class="btn btn-primary btn-sm" data-return="' + escapeHtml(r.borrowing_id) + '">Return</button>' : '') + '</td>' : '') +
  '</tr>';
}

function renderLoans() {
  const q = $('#loan-search').value.trim().toLowerCase();
  const rows = loanRows.filter((r) => {
    if (loanFilter !== 'all' && borrowingStatus(r).toLowerCase() !== loanFilter) return false;
    return !q || [bookTitleOf(r), memberNameOf(r)].some((v) => String(v).toLowerCase().includes(q));
  });
  const maxPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (loanPage > maxPage) loanPage = maxPage;
  if (!rows.length) {
    $('#loans-table').hidden = true;
    $('#loans-pager').innerHTML = '';
    stateBox('#loans-state', loanRows.length ? 'No transactions match' : 'No transactions yet', loanRows.length ? 'Try another tab or search.' : 'Issued books will be listed here.');
    return;
  }
  stateBox('#loans-state');
  $('#loans-table').hidden = false;
  $('#loans-body').innerHTML = rows.slice((loanPage - 1) * PAGE_SIZE, loanPage * PAGE_SIZE).map((r) => loanRowHtml(r, true)).join('');
  renderPager('#loans-pager', rows.length, loanPage, PAGE_SIZE, (p) => { loanPage = p; renderLoans(); });
}

function initLoansPage() {
  if (isLibrarian()) {
    $('#issue-section').hidden = false;
    $('#issue-due').value = defaultDue();
    $('#issue-due').min = toIsoDate(new Date());
    $('#issue-form').addEventListener('submit', issueBook);
  } else {
    $('#admin-note').hidden = false;
  }
  $$('.tab').forEach((tab) => tab.addEventListener('click', () => {
    loanFilter = tab.dataset.filter;
    loanPage = 1;
    $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    renderLoans();
  }));
  $('#loan-search').addEventListener('input', debounce(() => { loanPage = 1; renderLoans(); }, 250));
  $('#loans-body').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-return]');
    if (btn) returnBook(btn.dataset.return);
  });
  loadLoans();
}

/* OVERDUE */
async function loadOverdue() {
  loadingBox('#overdue-state', 'Checking due dates…');
  $('#overdue-table').hidden = true;
  try {
    const [b, m, l] = await Promise.all([apiRequest('/books'), apiRequest('/members'), apiRequest('/borrowings')]);
    const rows = enrichBorrowings(toList(l), toList(b), toList(m)).filter(isOverdue)
      .sort((x, y) => daysOverdue(y) - daysOverdue(x));
    loanRows = rows;
    $('#overdue-count').textContent = rows.length + (rows.length === 1 ? ' overdue book' : ' overdue books');
    if (!rows.length) {
      stateBox('#overdue-state', 'Nothing is overdue', 'Every borrowed book is still within its due date.');
      return;
    }
    stateBox('#overdue-state');
    $('#overdue-table').hidden = false;
    $('#overdue-body').innerHTML = rows.map((r) => loanRowHtml(r, true)).join('');
  } catch (err) {
    stateBox('#overdue-state');
    showMessage(err.message, 'error');
  }
}

function initOverduePage() {
  $('#overdue-body').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-return]');
    if (btn) returnBook(btn.dataset.return);
  });
  $('#send-reminders-btn').addEventListener('click', sendReminders);
  loadOverdue();
}

async function sendReminders() {
  const button = $('#send-reminders-btn');
  setBusy(button, true, 'Sending…');
  try {
    const res = await apiRequest('/notifications/send-reminders', { method: 'POST' });
    showMessage(
      'Sent ' + res.sent + ' of ' + res.total + ' reminder email(s).' + (res.failed ? ' ' + res.failed + ' failed.' : ''),
      'success'
    );
  } catch (err) {
    showMessage(err.message, 'error');
  } finally {
    setBusy(button, false);
  }
}

/* DASHBOARD */
async function loadDashboard() {
  loadingBox('#dash-state', 'Loading the library overview…');
  try {
    const [b, m, l] = await Promise.all([apiRequest('/books'), apiRequest('/members'), apiRequest('/borrowings')]);
    const books = toList(b);
    const members = toList(m);
    const loans = enrichBorrowings(toList(l), books, members);
    const out = loans.filter((r) => !isReturned(r));
    const overdue = loans.filter(isOverdue);
    const availableCount = books.filter((x) => /available/i.test(x.status || 'Available')).length;

    $('#dash-state').innerHTML = '';
    $('#stats').innerHTML =
      stat('Books in the catalog', books.length, '') +
      stat('Available now', availableCount, 'is-available') +
      stat('Borrowed now', out.length - overdue.length, 'is-borrowed') +
      stat('Overdue', overdue.length, 'is-overdue') +
      stat('Members', members.length, '');

    const recent = loans.slice().sort((x, y) => (parseDate(y.dateBorrowed) || 0) - (parseDate(x.dateBorrowed) || 0)).slice(0, 5);
    $('#recent').innerHTML = recent.length ? recent.map((r) =>
      '<li><span><span class="primary">' + escapeHtml(bookTitleOf(r)) + '</span><span class="cell-sub">' + escapeHtml(memberNameOf(r)) + ', ' + escapeHtml(formatDate(r.dateBorrowed)) + '</span></span>' +
      statusBadge(borrowingStatus(r)) + '</li>').join('') : '<li class="muted">No transactions yet.</li>';

    const late = overdue.slice().sort((x, y) => daysOverdue(y) - daysOverdue(x)).slice(0, 5);
    $('#overdue-list').innerHTML = late.length ? late.map((r) =>
      '<li><span><span class="primary">' + escapeHtml(bookTitleOf(r)) + '</span><span class="cell-sub">' + escapeHtml(memberNameOf(r)) + '</span></span>' +
      '<span class="badge badge-overdue">' + daysOverdue(r) + (daysOverdue(r) === 1 ? ' day' : ' days') + '</span></li>').join('') : '<li class="muted">Nothing is overdue.</li>';
    $('#dash-body').hidden = false;
  } catch (err) {
    stateBox('#dash-state');
    showMessage(err.message, 'error');
  }
}
function stat(label, value, cls) {
  return '<div class="stat ' + cls + '"><span class="stat-value">' + escapeHtml(value) + '</span><span class="stat-label">' + escapeHtml(label) + '</span></div>';
}

/*ANALYTICS */
let period = 'daily';

function barRows(items, brown) {
  const max = Math.max.apply(null, items.map((i) => i.value).concat([1]));
  return items.map((i) =>
    '<div class="bar-row"><span class="bar-label">' + escapeHtml(i.label) + (i.sub ? '<span class="cell-sub">' + escapeHtml(i.sub) + '</span>' : '') + '</span>' +
    '<span class="bar-value">' + escapeHtml(i.value) + '</span>' +
    '<span class="bar-track"><span class="bar-fill' + (brown ? ' is-brown' : '') + '" style="width:' + Math.round((i.value / max) * 100) + '%;display:block"></span></span></div>').join('');
}

function countOf(o) { return Number(pick(o, ['count', 'total', 'borrowCount', 'borrowed', 'borrowings', 'value'], 0)); }

async function loadAnalytics() {
  const stats = $('#stats-chart');
  stats.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const res = await apiRequest('/analytics/stats', { query: { period } });
    let items = [];
    const list = toList(res);
    if (list.length) {
      items = list.map((r) => ({ label: String(pick(r, ['label', 'period', 'date', 'month', 'year', 'day'], '')), value: countOf(r) }));
    } else if (res && typeof res === 'object') {
      items = Object.keys(res).filter((k) => typeof res[k] === 'number').map((k) => ({ label: k, value: res[k] }));
    }
    items = items.map((i) => (/^\d{4}-\d{2}-\d{2}/.test(i.label) ? Object.assign(i, { label: formatDate(i.label) }) : i));
    stats.innerHTML = items.length ? '<div class="bar-list">' + barRows(items, false) + '</div>'
      : '<div class="empty"><strong>No borrowings in this period</strong>Numbers appear here once books are borrowed.</div>';
  } catch (err) {
    stats.innerHTML = '';
    showMessage(err.message, 'error');
  }
}

async function loadRankings() {
  const [bookBox, memberBox] = [$('#most-borrowed'), $('#active-members')];
  try {
    const [b, m] = await Promise.all([apiRequest('/analytics/most-borrowed'), apiRequest('/analytics/active-members')]);
    const books = toList(b).map((r) => ({ label: r.title || r.bookTitle || 'Book #' + r.book_id, sub: r.author, value: countOf(r) }));
    const members = toList(m).map((r) => ({ label: r.fName || r.name || 'Member #' + r.user_id, sub: r.email, value: countOf(r) }));
    bookBox.innerHTML = books.length ? '<div class="bar-list">' + barRows(books.slice(0, 10), false) + '</div>' : '<div class="empty">No borrowing data yet.</div>';
    memberBox.innerHTML = members.length ? '<div class="bar-list">' + barRows(members.slice(0, 10), true) + '</div>' : '<div class="empty">No borrowing data yet.</div>';
  } catch (err) {
    bookBox.innerHTML = '';
    memberBox.innerHTML = '';
    showMessage(err.message, 'error');
  }
}

function initAnalyticsPage() {
  $$('.tab').forEach((tab) => tab.addEventListener('click', () => {
    period = tab.dataset.period;
    $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    loadAnalytics();
  }));
  loadAnalytics();
  loadRankings();
}

/* Start the right page */
document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  const shared = page === 'members' || page === 'loans';
  currentUser = initPage(shared ? ['Librarian', 'Admin'] : ['Librarian']);
  if (!currentUser) return;
  if (page === 'dashboard') loadDashboard();
  else if (page === 'books') initBooksPage();
  else if (page === 'members') initMembersPage();
  else if (page === 'loans') initLoansPage();
  else if (page === 'overdue') initOverduePage();
  else if (page === 'analytics') initAnalyticsPage();
});
