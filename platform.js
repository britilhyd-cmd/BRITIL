const $ = (s) => document.querySelector(s);
const all = (s) => Array.from(document.querySelectorAll(s));
async function api(path, options = {}) {
  const response = await fetch('/api' + path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed (' + response.status + ')');
  return data;
}
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));
function showMessage(selector, message, error = false) {
  const el = $(selector);
  if (!el) return;
  el.textContent = message;
  el.className = 'status ' + (error ? 'err' : 'ok');
}
function makeTable(rows, columns) {
  if (!rows.length) return '<p class="muted">No records yet.</p>';
  return '<div style="overflow:auto"><table class="table"><thead><tr>' +
    columns.map((col) => '<th>' + col[1] + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map((row) => '<tr>' +
    columns.map((col) => '<td>' + escapeHtml(row[col[0]] ?? '—') + '</td>').join('') +
    '</tr>').join('') + '</tbody></table></div>';
}
function formValues(form) { return Object.fromEntries(new FormData(form).entries()); }

async function loadDashboard() {
  const auth = $('#auth');
  const dashboard = $('#dashboard');
  try {
    const result = await api('/auth/me');
    const user = result.user;
    if (!user) {
      auth?.classList.remove('hidden');
      dashboard?.classList.add('hidden');
      return;
    }
    auth?.classList.add('hidden');
    dashboard?.classList.remove('hidden');
    $('#welcome').textContent = 'Welcome, ' + user.name;
    $('#roleLabel').textContent = user.role.toUpperCase() + ' PORTAL';
    $('#adminSettingsQuick')?.classList.toggle('hidden', user.role !== 'admin');
    if (user.role === 'admin') await loadAdmin();
    else if (user.role === 'vendor') await loadVendor();
    else await loadCustomer();
  } catch (error) {
    auth?.classList.add('hidden');
    dashboard?.classList.remove('hidden');
    $('#roleLabel').textContent = 'DASHBOARD';
    $('#welcome').textContent = 'Your account is signed in';
    $('#dashContent').innerHTML = '<section class="card"><h3>Dashboard could not load</h3><p class="err">' +
      escapeHtml(error.message) + '</p><p class="muted">Your session may be active. Reload this page to retry.</p></section>';
  }
}

async function loadAdmin() {
  const stats = await api('/admin/overview');
  const users = await api('/admin/users?role=vendor');
  const orders = await api('/admin/orders');
  const vendorRows = users.map((user) => {
    const status = String(user.status || '').toLowerCase();
    const actions = status === 'pending'
      ? '<button class="btn" data-vendor-status="active" data-user-id="' + encodeURIComponent(user.id) + '">APPROVE</button> <button class="btn alt" data-vendor-status="rejected" data-user-id="' + encodeURIComponent(user.id) + '">REJECT</button>'
      : status === 'active'
        ? '<button class="btn alt" data-vendor-status="suspended" data-user-id="' + encodeURIComponent(user.id) + '">SUSPEND</button>'
        : '<button class="btn" data-vendor-status="active" data-user-id="' + encodeURIComponent(user.id) + '">REACTIVATE</button>';
    return '<tr><td>' + escapeHtml(user.id) + '</td><td>' + escapeHtml(user.business_name || '—') +
      '</td><td>' + escapeHtml(user.business_type || '—') + '</td><td>' + escapeHtml(user.name) +
      '</td><td>' + escapeHtml(user.email) + '</td><td>' + escapeHtml(user.city || '—') +
      '</td><td>' + escapeHtml(status) + '</td><td>' + actions + '</td></tr>';
  }).join('');
  $('#dashContent').innerHTML =
    '<nav class="admin-nav" aria-label="Admin sections"><button type="button" class="active" data-admin-tab="overview">OVERVIEW</button><button type="button" data-admin-tab="settings">SETTINGS</button></nav>' +
    '<div id="adminOverview" class="admin-panel"><div class="grid">' +
    [['Customers', stats.customers], ['Vendors', stats.vendors], ['Pending approvals', stats.pending_vendors],
     ['Orders', stats.orders], ['Active orders', stats.active_orders],
     ['Paid revenue', '₹' + Number(stats.paid_revenue).toLocaleString('en-IN')]]
      .map((item) => '<article class="card"><span class="muted">' + item[0] +
        '</span><div class="metric">' + item[1] + '</div></article>').join('') +
    '</div><section class="card"><h3>Vendor applications & access control</h3>' +
    '<p class="muted">Review the business details before approving a vendor. Pending vendors cannot sign in or appear in customer listings.</p>' +
    '<p id="adminActionMessage" class="status"></p><div id="adminVendors" style="overflow:auto">' +
    (users.length ? '<table class="table"><thead><tr><th>User ID</th><th>Business</th><th>Type</th><th>Contact name</th><th>Email</th><th>City</th><th>Status</th><th>Admin action</th></tr></thead><tbody>' + vendorRows + '</tbody></table>' : '<p class="muted">No vendor applications yet.</p>') +
    '</div></section><section class="card"><h3>All orders</h3>' +
    makeTable(orders, [['id','Order'], ['customer_name','Customer'], ['business_name','Vendor'], ['status','Status'], ['amount','Amount']]) +
    '</section></div>' +
    '<section id="adminSettings" class="admin-panel hidden"><div class="card"><div class="eyebrow">ACCOUNT & ACCESS</div><h3>Settings</h3><p class="muted">Manage administrator security and open the separate BRITIL portals from here.</p><form id="passwordForm"><h4>Change administrator password</h4><label class="field">Current password<input name="currentPassword" type="password" required autocomplete="current-password"></label><label class="field">New password (minimum 15 characters)<input name="newPassword" type="password" minlength="15" required autocomplete="new-password"></label><label class="field">Confirm new password<input name="confirmPassword" type="password" minlength="15" required autocomplete="new-password"></label><button class="btn alt">CHANGE PASSWORD</button><p id="passwordMsg" class="status"></p></form><div class="settings-links"><a href="/admin">Admin sign-in ↗</a><a href="/vendor">Vendor sign-in ↗</a><a href="/">Customer website ↗</a></div><p class="settings-note">Vendor access is managed through vendor approval in Overview. Portal links are kept here rather than on the main dashboard.</p></div></section>';
  $('#adminSettingsQuick')?.addEventListener('click', () => { const tab = $('#dashContent [data-admin-tab="settings"]'); tab?.click(); $('#adminSettings')?.scrollIntoView({behavior:'smooth',block:'start'}); });
  $('#dashContent')?.querySelectorAll('[data-admin-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      const settings = button.getAttribute('data-admin-tab') === 'settings';
      $('#adminOverview')?.classList.toggle('hidden', settings);
      $('#adminSettings')?.classList.toggle('hidden', !settings);
      $('#dashContent').querySelectorAll('[data-admin-tab]').forEach((item) => item.classList.toggle('active', item === button));
    });
  });
  $('#adminVendors')?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-vendor-status]');
    if (!button) return;
    const id = button.getAttribute('data-user-id');
    const status = button.getAttribute('data-vendor-status');
    if (!id || !['active','rejected','suspended'].includes(status)) return;
    const action = status === 'active' ? 'approve/reactivate' : status;
    if (!confirm('Are you sure you want to ' + action + ' this vendor?')) return;
    button.disabled = true;
    try {
      await api('/admin/users/' + encodeURIComponent(id) + '/status', {
        method: 'PATCH', body: JSON.stringify({ status })
      });
      showMessage('#adminActionMessage', 'Vendor status updated successfully.');
      await loadAdmin();
    } catch (error) {
      showMessage('#adminActionMessage', error.message, true);
      button.disabled = false;
    }
  });
}
async function loadVendor() {
  const [profile, orders, services] = await Promise.all([
    api('/vendor/me'), api('/vendor/orders'), api('/vendor/services')
  ]);
  $('#dashContent').innerHTML =
    '<section class="card"><div class="eyebrow">YOUR BUSINESS</div><h2>' +
    escapeHtml(profile.business_name) + '</h2><p class="muted">' +
    escapeHtml(profile.business_type) + ' · ' + escapeHtml(profile.city) +
    '</p><p>Commission rate: ' + escapeHtml(profile.commission_rate) + '%</p></section>' +
    '<section class="card"><h3>Your orders</h3>' +
    makeTable(orders, [['id','Order'], ['customer_name','Customer'], ['description','Requirement'], ['status','Status'], ['amount','Amount']]) +
    '</section><section class="card"><h3>Your services</h3>' +
    makeTable(services, [['id','ID'], ['name','Service'], ['price','Price'], ['active','Active']]) +
    '<form id="serviceForm"><label class="field">Service name<input name="name" required></label>' +
    '<label class="field">Description<input name="description"></label>' +
    '<label class="field">Price (₹)<input name="price" type="number" min="0" required></label>' +
    '<button class="btn">ADD SERVICE</button><p id="serviceMessage" class="status"></p></form></section>';
  $('#serviceForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/vendor/services', { method: 'POST', body: JSON.stringify(formValues(event.currentTarget)) });
      showMessage('#serviceMessage', 'Service added.');
      await loadVendor();
    } catch (error) { showMessage('#serviceMessage', error.message, true); }
  });
}

async function loadCustomer() {
  const [vendors, orders] = await Promise.all([api('/customer/vendors'), api('/customer/orders')]);
  $('#dashContent').innerHTML = '<section class="card"><h3>Available vendors</h3>' +
    makeTable(vendors, [['business_name','Business'], ['business_type','Type'], ['city','City'], ['rating','Rating']]) +
    '</section><section class="card"><h3>My orders</h3>' +
    makeTable(orders, [['id','Order'], ['business_name','Vendor'], ['description','Requirement'], ['status','Status'], ['amount','Amount']]) +
    '</section>';
}

$('#showForgot')?.addEventListener('click', () => {
  $('#auth').classList.add('hidden'); $('#forgotPanel').classList.remove('hidden');
});
$('#backToLogin')?.addEventListener('click', () => {
  $('#forgotPanel').classList.add('hidden'); $('#auth').classList.remove('hidden');
});
$('#forgotForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const result = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify(formValues(event.currentTarget)) });
    showMessage('#forgotMsg', result.message);
  } catch (error) { showMessage('#forgotMsg', error.message, true); }
});
$('#resetForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = formValues(event.currentTarget);
  data.token = new URLSearchParams(location.search).get('resetToken') || '';
  try {
    const result = await api('/auth/reset-password', { method: 'POST', body: JSON.stringify(data) });
    showMessage('#resetMsg', result.message);
    if (result.ok) setTimeout(() => location.assign('/admin'), 1500);
  } catch (error) { showMessage('#resetMsg', error.message, true); }
});
$('#role')?.addEventListener('change', () => {
  $('#vendorFields').classList.toggle('hidden', $('#role').value !== 'vendor');
});
$('#register')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = formValues(event.currentTarget);
  try {
    const result = await api('/auth/register', { method: 'POST', body: JSON.stringify(data) });
    showMessage('#registerMsg', result.message || 'Account created.');
    event.currentTarget.reset();
    $('#vendorFields')?.classList.add('hidden');
  } catch (error) { showMessage('#registerMsg', error.message, true); }
});
$('#logout')?.addEventListener('click', async () => {
  try { await api('/auth/logout', { method: 'POST' }); location.assign('/admin'); }
  catch (error) { alert(error.message); }
});
$('#passwordForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const result = await api('/admin/change-password', { method: 'POST', body: JSON.stringify(formValues(event.currentTarget)) });
    showMessage('#passwordMsg', result.message);
    event.currentTarget.reset();
  } catch (error) { showMessage('#passwordMsg', error.message, true); }
});

const resetToken = new URLSearchParams(location.search).get('resetToken');
const recovery = new URLSearchParams(location.search).get('recover') === '1' || location.pathname.endsWith('/platform/recover');
if (resetToken) {
  $('#auth')?.classList.add('hidden'); $('#forgotPanel')?.classList.add('hidden'); $('#resetPanel')?.classList.remove('hidden');
} else if (recovery) {
  $('#auth')?.classList.add('hidden'); $('#forgotPanel')?.classList.remove('hidden'); $('#resetPanel')?.classList.add('hidden');
}
loadDashboard();
