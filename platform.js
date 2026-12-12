const $ = (s) => document.querySelector(s);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));
const formValues = (form) => Object.fromEntries(new FormData(form).entries());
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
function message(selector, text, error = false) {
  const el = $(selector);
  if (el) { el.textContent = text; el.className = 'status ' + (error ? 'err' : 'ok'); }
}
function table(rows, columns, renderActions) {
  if (!rows.length) return '<div class="empty-state"><strong>Nothing here yet</strong><p class="muted">New activity will appear here when it arrives.</p></div>';
  return '<div class="table-wrap"><table class="table"><thead><tr>' +
    columns.map(c => '<th>' + c[1] + '</th>').join('') +
    (renderActions ? '<th>Actions</th>' : '') +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' +
    columns.map(c => '<td>' + escapeHtml(row[c[0]] ?? '—') + '</td>').join('') +
    (renderActions ? '<td class="table-actions">' + renderActions(row) + '</td>' : '') +
    '</tr>').join('') + '</tbody></table></div>';
}
function metric(label, value, detail) {
  return '<article class="metric-card"><span>' + label + '</span><strong>' + escapeHtml(value) + '</strong><small>' + detail + '</small></article>';
}
function statusPill(value) {
  const s = String(value || 'unknown').toLowerCase().replace(/[^a-z0-9_-]/g,'');
  return '<span class="status-pill status-' + s + '">' + escapeHtml(value || 'Unknown') + '</span>';
}
function portalNav(items, active) {
  return '<nav class="admin-nav" aria-label="Dashboard sections">' + items.map(item =>
    '<button type="button" data-tab="' + item[0] + '" class="' + (item[0] === active ? 'active' : '') + '">' + item[1] + '</button>'
  ).join('') + '</nav>';
}
function activateTabs(root) {
  root.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.tab;
    root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b === button));
    root.querySelectorAll('[data-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.panel !== key));
  }));
}
async function loadDashboard() {
  const auth = $('#auth'), dashboard = $('#dashboard'), portalChooser = $('#portalChooser');
  try {
    const { user } = await api('/auth/me');
    if (!user) { auth?.classList.remove('hidden'); dashboard?.classList.add('hidden'); portalChooser?.classList.remove('hidden'); return; }
    auth?.classList.add('hidden'); dashboard?.classList.remove('hidden'); portalChooser?.classList.add('hidden');
    $('#welcome').textContent = 'Welcome, ' + user.name;
    $('#roleLabel').textContent = user.role.toUpperCase() + ' WORKSPACE';
    $('#adminSettingsQuick')?.classList.toggle('hidden', user.role !== 'admin');
    if (user.role === 'admin') await loadAdmin();
    else if (user.role === 'vendor') await loadVendor();
    else await loadCustomer();
  } catch (error) {
    auth?.classList.remove('hidden'); dashboard?.classList.add('hidden'); portalChooser?.classList.remove('hidden');
    message('#loginMsg', error.message, true);
  }
}
async function loadAdmin() {
  const [stats, vendors, customers, orders] = await Promise.all([
    api('/admin/overview'),
    api('/admin/users?role=vendor'),
    api('/admin/users?role=customer'),
    api('/admin/orders')
  ]);
  const pending = vendors.filter(v => v.status === 'pending').length;
  const root = $('#dashContent');
  root.innerHTML = portalNav([['overview','Overview'],['vendors','Vendors'],['customers','Customers'],['orders','Orders'],['settings','Settings']], 'overview') +
    '<section data-panel="overview" class="admin-panel"><div class="metric-grid">' +
    metric('Customers', stats.customers, 'Registered customer accounts') +
    metric('Vendor partners', stats.vendors, 'All partner profiles') +
    metric('Awaiting review', stats.pending_vendors, 'Vendor applications') +
    metric('Total orders', stats.orders, 'All platform orders') +
    metric('Active orders', stats.active_orders, 'Currently in progress') +
    metric('Paid revenue', '₹' + Number(stats.paid_revenue || 0).toLocaleString('en-IN'), 'Payments marked as paid') +
    '</div><div class="dashboard-columns"><section class="card"><div class="card-heading"><div><span class="eyebrow">NEEDS ATTENTION</span><h3>Vendor applications</h3></div><span class="count-badge">' + pending + ' pending</span></div><p class="muted">Review new partners before they become visible to customers.</p><button class="btn" data-jump="vendors">REVIEW VENDORS</button></section><section class="card"><div class="card-heading"><div><span class="eyebrow">PLATFORM ACTIVITY</span><h3>Latest orders</h3></div></div>' +
    table(orders.slice(0,5), [['id','Order'],['customer_name','Customer'],['business_name','Partner'],['status','Status']]) + '</section></div></section>' +
    '<section data-panel="vendors" class="admin-panel hidden"><div class="card"><div class="card-heading"><div><span class="eyebrow">PARTNER MANAGEMENT</span><h3>Vendor directory</h3></div><span class="count-badge">' + vendors.length + ' partners</span></div><p class="muted">Approve, reject, suspend or reactivate partner access. Pending vendors cannot sign in or appear in customer discovery.</p>' +
    table(vendors, [['business_name','Business'],['business_type','Category'],['name','Contact'],['email','Email'],['city','City'],['status','Status']], v => {
      const state = String(v.status || '').toLowerCase();
      const controls = state === 'pending'
        ? '<button class="btn small" data-vendor-status="active" data-user-id="' + v.id + '">Approve</button><button class="btn alt small" data-vendor-status="rejected" data-user-id="' + v.id + '">Reject</button>'
        : state === 'active'
          ? '<button class="btn alt small" data-vendor-status="suspended" data-user-id="' + v.id + '">Suspend</button>'
          : '<button class="btn small" data-vendor-status="active" data-user-id="' + v.id + '">Reactivate</button>';
      return controls;
    }) + '<p id="adminActionMessage" class="status" aria-live="polite"></p></div></section>' +
    '<section data-panel="customers" class="admin-panel hidden"><div class="card"><div class="card-heading"><div><span class="eyebrow">CUSTOMER RELATIONSHIPS</span><h3>Customer directory</h3></div><span class="count-badge">' + customers.length + ' customers</span></div>' +
    table(customers, [['name','Customer'],['email','Email'],['phone','Phone'],['status','Account status'],['created_at','Joined']]) + '</div></section>' +
    '<section data-panel="orders" class="admin-panel hidden"><div class="card"><div class="card-heading"><div><span class="eyebrow">FULFILMENT</span><h3>All orders</h3></div><span class="count-badge">' + orders.length + ' orders</span></div>' +
    table(orders, [['id','Order'],['customer_name','Customer'],['business_name','Vendor'],['description','Requirement'],['status','Status'],['amount','Amount'],['payment_status','Payment']]) + '</div></section>' +
    '<section data-panel="settings" class="admin-panel hidden"><div class="card"><span class="eyebrow">SECURITY & ACCOUNT</span><h3>Administrator settings</h3><p class="muted">Keep your administrator password private and use a unique password.</p><form id="passwordForm" class="settings-form"><label class="field">Current password<input name="currentPassword" type="password" required autocomplete="current-password"></label><label class="field">New password (minimum 15 characters)<input name="newPassword" type="password" minlength="15" required autocomplete="new-password"></label><label class="field">Confirm new password<input name="confirmPassword" type="password" minlength="15" required autocomplete="new-password"></label><button class="btn">UPDATE PASSWORD</button><p id="passwordMsg" class="status" aria-live="polite"></p></form><div class="settings-links"><a href="https://britil-platform.onrender.com/admin">Admin login ↗</a><a href="https://britil-platform.onrender.com/vendor">Vendor login ↗</a><a href="https://britil-website-gcu2.onrender.com">Customer website ↗</a></div></div></section>';
  activateTabs(root);
  root.querySelector('[data-jump="vendors"]')?.addEventListener('click', () => root.querySelector('[data-tab="vendors"]')?.click());
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-vendor-status]');
    if (!button) return;
    const id = button.dataset.userId, status = button.dataset.vendorStatus;
    if (!id || !['active','rejected','suspended'].includes(status)) return;
    const verb = status === 'active' ? 'approve/reactivate' : status;
    if (!confirm('Are you sure you want to ' + verb + ' this vendor?')) return;
    button.disabled = true;
    try {
      await api('/admin/users/' + encodeURIComponent(id) + '/status', {method:'PATCH',body:JSON.stringify({status})});
      await loadAdmin();
      root.querySelector('[data-tab="vendors"]')?.click();
      message('#adminActionMessage', 'Vendor access updated.');
    } catch (error) { message('#adminActionMessage', error.message, true); button.disabled = false; }
  });
  root.querySelector('#passwordForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const result = await api('/admin/change-password', {method:'POST',body:JSON.stringify(formValues(event.currentTarget))});
      message('#passwordMsg', result.message); event.currentTarget.reset();
    } catch (error) { message('#passwordMsg', error.message, true); }
  });
  $('#adminSettingsQuick')?.addEventListener('click', () => root.querySelector('[data-tab="settings"]')?.click());
}
async function loadVendor() {
  const [profile, orders, services, appointments] = await Promise.all([
    api('/vendor/me'), api('/vendor/orders'), api('/vendor/services'), api('/vendor/appointments')
  ]);
  const root = $('#dashContent');
  root.innerHTML = '<div class="vendor-summary card"><div><span class="eyebrow">YOUR BUSINESS</span><h2>' + escapeHtml(profile.business_name) + '</h2><p class="muted">' + escapeHtml(profile.business_type) + ' · ' + escapeHtml(profile.city) + '</p></div><div class="vendor-summary-meta"><span>Commission rate</span><strong>' + escapeHtml(profile.commission_rate) + '%</strong></div></div>' +
    portalNav([['orders','Orders'],['services','Services'],['appointments','Appointments'],['profile','Business profile']], 'orders') +
    '<section data-panel="orders" class="admin-panel"><div class="card"><div class="card-heading"><div><span class="eyebrow">CUSTOMER REQUESTS</span><h3>Order management</h3></div><span class="count-badge">' + orders.length + ' orders</span></div>' +
    table(orders, [['id','Order'],['customer_name','Customer'],['description','Requirement'],['status','Status'],['amount','Amount']], o => '<select aria-label="Update order status" data-order-status="' + o.id + '">' + ['accepted','in_progress','ready','delivered','cancelled'].map(s => '<option value="' + s + '"' + (o.status === s ? ' selected' : '') + '>' + s.replace('_',' ') + '</option>').join('') + '</select><button class="btn small" data-save-order="' + o.id + '">Update</button>') +
    '<p id="orderMessage" class="status" aria-live="polite"></p></div></section>' +
    '<section data-panel="services" class="admin-panel hidden"><div class="card"><div class="card-heading"><div><span class="eyebrow">WHAT YOU OFFER</span><h3>Your services</h3></div></div>' +
    table(services, [['name','Service'],['description','Description'],['price','Price (₹)'],['duration_minutes','Duration (min)'],['active','Visible']]) +
    '<form id="serviceForm" class="settings-form"><h3>Add a service</h3><label class="field">Service name<input name="name" required placeholder="e.g. Custom blouse stitching"></label><label class="field">Description<input name="description" placeholder="Describe your service"></label><label class="field">Price (₹)<input name="price" type="number" min="0" step="1" required></label><label class="field">Duration (minutes)<input name="duration" type="number" min="15" step="15" value="60"></label><button class="btn">ADD SERVICE</button><p id="serviceMessage" class="status" aria-live="polite"></p></form></div></section>' +
    '<section data-panel="appointments" class="admin-panel hidden"><div class="card"><span class="eyebrow">YOUR CALENDAR</span><h3>Appointment requests</h3>' +
    table(appointments, [['customer_name','Customer'],['scheduled_at','Date & time'],['note','Notes'],['status','Status']]) + '</div></section>' +
    '<section data-panel="profile" class="admin-panel hidden"><div class="card"><span class="eyebrow">PARTNER PROFILE</span><h3>' + escapeHtml(profile.business_name) + '</h3><p><b>Category:</b> ' + escapeHtml(profile.business_type) + '</p><p><b>City:</b> ' + escapeHtml(profile.city) + '</p><p><b>About:</b> ' + escapeHtml(profile.description || 'Add a business description when profile editing is enabled.') + '</p><p><b>Account status:</b> ' + statusPill('Active') + '</p><p class="muted">Profile editing and document uploads are not enabled in this release.</p></div></section>';
  activateTabs(root);
  root.querySelector('#serviceForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await api('/vendor/services', {method:'POST',body:JSON.stringify(formValues(event.currentTarget))});
      message('#serviceMessage','Service added successfully.'); await loadVendor();
      root.querySelector('[data-tab="services"]')?.click();
    } catch (error) { message('#serviceMessage',error.message,true); }
  });
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-save-order]');
    if (!button) return;
    const id = button.dataset.saveOrder, select = root.querySelector('[data-order-status="' + id + '"]');
    if (!select) return;
    button.disabled = true;
    try {
      await api('/vendor/orders/' + encodeURIComponent(id), {method:'PATCH',body:JSON.stringify({status:select.value})});
      message('#orderMessage','Order status updated.'); await loadVendor();
    } catch (error) { message('#orderMessage',error.message,true); button.disabled = false; }
  });
}
async function loadCustomer() {
  const [vendors, orders] = await Promise.all([api('/customer/vendors'), api('/customer/orders')]);
  $('#dashContent').innerHTML = '<section class="card"><span class="eyebrow">DISCOVER</span><h3>Approved tailoring partners</h3>' +
    table(vendors, [['business_name','Business'],['business_type','Category'],['city','City'],['rating','Rating'],['review_count','Reviews']]) +
    '</section><section class="card"><span class="eyebrow">YOUR ACTIVITY</span><h3>My orders</h3>' +
    table(orders, [['id','Order'],['business_name','Partner'],['description','Requirement'],['status','Status'],['amount','Amount']]) + '</section>';
}
$('#showForgot')?.addEventListener('click', () => { $('#auth').classList.add('hidden'); $('#forgotPanel').classList.remove('hidden'); });
$('#backToLogin')?.addEventListener('click', () => { $('#forgotPanel').classList.add('hidden'); $('#auth').classList.remove('hidden'); });
$('#forgotForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try { const result = await api('/auth/forgot-password',{method:'POST',body:JSON.stringify(formValues(event.currentTarget))}); message('#forgotMsg',result.message); }
  catch(error){message('#forgotMsg',error.message,true);}
});
$('#resetForm')?.addEventListener('submit', async event => {
  event.preventDefault(); const data=formValues(event.currentTarget); data.token=new URLSearchParams(location.search).get('resetToken')||'';
  try { const result=await api('/auth/reset-password',{method:'POST',body:JSON.stringify(data)}); message('#resetMsg',result.message); if(result.ok) setTimeout(()=>location.assign('/admin'),1500); }
  catch(error){message('#resetMsg',error.message,true);}
});
$('#role')?.addEventListener('change',()=>$('#vendorFields')?.classList.toggle('hidden',$('#role').value!=='vendor'));
$('#register')?.addEventListener('submit',async event=>{
  event.preventDefault();
  try { const result=await api('/auth/register',{method:'POST',body:JSON.stringify(formValues(event.currentTarget))}); message('#registerMsg',result.message||'Application submitted.'); event.currentTarget.reset(); if(document.body.dataset.portal==='vendor')$('#role').value='vendor'; $('#vendorFields')?.classList.toggle('hidden',$('#role')?.value!=='vendor'); }
  catch(error){message('#registerMsg',error.message,true);}
});
$('#logout')?.addEventListener('click',async()=>{try{await api('/auth/logout',{method:'POST'});location.assign('/admin');}catch(error){alert(error.message);}});
const resetToken=new URLSearchParams(location.search).get('resetToken');
const recovery=new URLSearchParams(location.search).get('recover')==='1'||location.pathname.endsWith('/platform/recover');
if(resetToken){$('#auth')?.classList.add('hidden');$('#forgotPanel')?.classList.add('hidden');$('#resetPanel')?.classList.remove('hidden');}
else if(recovery){$('#auth')?.classList.add('hidden');$('#forgotPanel')?.classList.remove('hidden');$('#resetPanel')?.classList.add('hidden');}
loadDashboard();
