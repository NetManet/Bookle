'use strict';

let searchToken = 0; // ignores answers that arrive after a newer search

/* Book search */
async function searchBooks() {
  const q = $('#q').value.trim();
  const category = $('#category').value;
  const year = $('#year').value.trim();
  const available = $('#available').checked;
  const list = $('#results');
  const count = $('#result-count');

  const mine = ++searchToken;
  list.innerHTML = '<div class="loading">Searching…</div>';
  count.textContent = '';
  clearMessages();

  try {
    const filtered = q || category || year || available;
    let res;
    if (filtered) {
      const query = {};
      if (q) query.q = q;
      if (category) query.category = category;
      if (year) query.year = year;
      if (available) query.available = 'true';
      res = await apiRequest('/books/search', { query });
    } else {
      res = await apiRequest('/books');
    }
    if (mine !== searchToken) return;
    let books = toList(res);

    // applies filter
    if (category) books = books.filter((b) => String(b.category_id) === String(category) || categoryName(b, window.__cats) === $('#category').selectedOptions[0].text);
    if (year) books = books.filter((b) => String(b.datePublication || '').slice(0, 4) === year);
    if (available) books = books.filter((b) => /available/i.test(b.status || ''));

    renderBookList(books);
  } catch (err) {
    if (mine !== searchToken) return;
    list.innerHTML = '';
    showMessage(err.message, 'error');
  }
}

function renderBookList(books) {
  const list = $('#results');
  const count = $('#result-count');
  if (!books.length) {
    count.textContent = '';
    list.innerHTML = '<div class="empty"><strong>No books found</strong>Try a different title, author or keyword, or clear the filters.</div>';
    return;
  }
  count.textContent = books.length + (books.length === 1 ? ' book found' : ' books found');
  list.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'book-list';
  books.forEach((b) => {
    const status = b.status || 'Available';
    const card = document.createElement('article');
    card.className = 'book-card ' + statusClass(status);
    const year = b.datePublication ? String(b.datePublication).slice(0, 4) : '';
    card.innerHTML =
      '<div>' +
        '<h2 class="book-title"><a href="bookDetail.html?id=' + encodeURIComponent(b.book_id) + '">' + escapeHtml(b.title) + '</a></h2>' +
        '<p class="book-author">' + escapeHtml(b.author || 'Unknown author') + '</p>' +
        '<p class="book-meta">' + escapeHtml([b.publisher, year].filter(Boolean).join(', ')) + '</p>' +
        '<span class="tag">' + escapeHtml(categoryName(b, window.__cats)) + '</span>' +
      '</div>' +
      '<div class="book-foot">' +
        '<span class="call-no"><small>Shelf</small><code>' + escapeHtml(b.shelfLoc || 'Ask the librarian') + '</code></span>' +
        statusBadge(status) +
      '</div>';
    wrap.appendChild(card);
  });
  list.appendChild(wrap);
}

async function initSearchPage() {
  try {
    window.__cats = await loadCategories();
    fillCategorySelect($('#category'), window.__cats, 'All categories');
  } catch (err) {
    window.__cats = [];
    showMessage('The category list could not be loaded. ' + err.message, 'warning');
  }
  const run = debounce(searchBooks, 350);
  $('#q').addEventListener('input', run);
  $('#year').addEventListener('input', run);
  $('#category').addEventListener('change', searchBooks);
  $('#available').addEventListener('change', searchBooks);
  $('#search-form').addEventListener('submit', (e) => { e.preventDefault(); searchBooks(); });
  $('#clear-filters').addEventListener('click', () => {
    $('#search-form').reset();
    searchBooks();
  });
  searchBooks();
}

/* Book detail */
async function loadBookDetail() {
  const host = $('#detail');
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id) {
    host.innerHTML = '<div class="empty"><strong>No book selected</strong>Go back to the search page and open a book from the results.</div>';
    return;
  }
  host.innerHTML = '<div class="loading">Loading book…</div>';
  try {
    const [res, cats] = await Promise.all([
      apiRequest('/books/' + encodeURIComponent(id)),
      loadCategories().catch(() => []),
    ]);
    const b = (res && res.book) || (res && res.data) || res || {};
    const status = b.status || 'Available';
    document.title = (b.title || 'Book') + ' · Bookle';
    host.innerHTML =
      '<article class="card detail-card">' +
        '<div class="detail-top"><h1>' + escapeHtml(b.title) + '</h1><p>by ' + escapeHtml(b.author || 'Unknown author') + '</p>' + statusBadge(status) + '</div>' +
        '<div class="detail-body">' +
          '<dl class="detail-list">' +
            '<dt>Title</dt><dd>' + escapeHtml(b.title) + '</dd>' +
            '<dt>Author</dt><dd>' + escapeHtml(b.author || '—') + '</dd>' +
            '<dt>Publisher</dt><dd>' + escapeHtml(b.publisher || '—') + '</dd>' +
            '<dt>Publication date</dt><dd>' + escapeHtml(formatDate(b.datePublication)) + '</dd>' +
            '<dt>Category</dt><dd>' + escapeHtml(categoryName(b, cats)) + '</dd>' +
            '<dt>Shelf location</dt><dd><span class="call-no"><code>' + escapeHtml(b.shelfLoc || '—') + '</code></span></dd>' +
            '<dt>Status</dt><dd>' + statusBadge(status) + '</dd>' +
          '</dl>' +
          '<div class="note-box">' + (/available/i.test(status)
            ? '<p>This book is on the shelf. Take it to the librarian to borrow it.</p>'
            : '<p>This book is borrowed right now. Check again later or ask the librarian.</p>') + '</div>' +
        '</div>' +
      '</article>';
  } catch (err) {
    host.innerHTML = '';
    showMessage(err.status === 404 ? 'That book could not be found. It may have been removed.' : err.message, 'error');
  }
}

/* Profile */
function loadProfile() {
  const user = getUser();
  if (!user) return;
  const name = fullName(user);
  $('#profile-initial').textContent = (name || '?').trim().charAt(0).toUpperCase();
  $('#profile-name-head').textContent = name;
  $('#p-name').textContent = name || '—';
  $('#p-email').textContent = user.email || '—';
  $('#p-status').innerHTML = statusBadge(user.status || 'Active');
  $('#p-role').textContent = user.role;
  const since = user.dateRegister ? formatDate(user.dateRegister) : '';
  if (since && since !== '—') {
    $('#p-since').textContent = since;
  } else {
    $('#p-since-row-label').hidden = true;
    $('#p-since').hidden = true;
  }
}

/*borrowed */
let myBorrowings = [];
let myFilter = 'all';

async function loadMyBorrowings() {
  const body = $('#loans-body');
  body.innerHTML = '';
  $('#loans-state').innerHTML = '<div class="loading">Loading your books…</div>';
  try {
    myBorrowings = toList(await apiRequest('/borrowings/me'));
    renderMyBorrowings();
  } catch (err) {
    $('#loans-state').innerHTML = '';
    showMessage(err.message, 'error');
  }
}

function dueNote(b) {
  if (isReturned(b)) return 'Returned ' + formatDate(b.dateReturned);
  const late = daysOverdue(b);
  if (late > 0) return late + (late === 1 ? ' day overdue' : ' days overdue');
  const left = daysBetween(startOfToday(), parseDate(b.dueDate));
  if (left === 0) return 'Due today';
  return left + (left === 1 ? ' day left' : ' days left');
}

function renderMyBorrowings() {
  const body = $('#loans-body');
  const rows = myBorrowings.filter((b) => myFilter === 'all' || borrowingStatus(b).toLowerCase() === myFilter);
  const overdueCount = myBorrowings.filter(isOverdue).length;
  const banner = $('#overdue-banner');
  banner.hidden = overdueCount === 0;
  banner.textContent = overdueCount
    ? 'You have ' + overdueCount + (overdueCount === 1 ? ' overdue book' : ' overdue books') + '. Please return ' + (overdueCount === 1 ? 'it' : 'them') + ' to the librarian.'
    : '';

  if (!rows.length) {
    $('#loans-table').hidden = true;
    $('#loans-state').innerHTML = '<div class="empty"><strong>' + (myBorrowings.length ? 'Nothing in this tab' : 'No borrowed books yet') + '</strong>' +
      (myBorrowings.length ? 'Pick another tab to see your other books.' : 'When you borrow a book, it shows up here with its due date.') + '</div>';
    return;
  }
  $('#loans-state').innerHTML = '';
  $('#loans-table').hidden = false;
  body.innerHTML = rows.map((b) => {
    const status = borrowingStatus(b);
    return '<tr class="' + (status === 'Overdue' ? 'row-overdue' : '') + '">' +
      '<td data-label="Book" class="col-title">' + escapeHtml(bookTitleOf(b)) + '</td>' +
      '<td data-label="Borrowed">' + escapeHtml(formatDate(b.dateBorrowed)) + '</td>' +
      '<td data-label="Due date">' + escapeHtml(formatDate(b.dueDate)) + '<div class="cell-sub">' + escapeHtml(dueNote(b)) + '</div></td>' +
      '<td data-label="Status">' + statusBadge(status) + '</td>' +
    '</tr>';
  }).join('');
}

function initBorrowPage() {
  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      myFilter = tab.dataset.filter;
      $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      renderMyBorrowings();
    });
  });
  loadMyBorrowings();
}

/* Start the right page */
document.addEventListener('DOMContentLoaded', () => {
  if (!initPage(['Member'])) return;
  const page = document.body.dataset.page;
  if (page === 'search') initSearchPage();
  else if (page === 'bookDetail') loadBookDetail();
  else if (page === 'bookBorrow') initBorrowPage();
  else if (page === 'profile') loadProfile();
});
