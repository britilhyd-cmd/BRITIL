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
    const expectedPortal = document.body.dataset.portal;
    if (['customer','vendor','admin'].includes(expectedPortal) && user.role !== expectedPortal) {
      try { await api('/auth/logout', { method: 'POST' }); } catch (logoutError) { console.error('Could not clear the previous portal session', logoutError); }
      auth?.classList.remove('hidden'); dashboard?.classList.add('hidden'); portalChooser?.classList.remove('hidden');
      message('#loginMsg', 'Your previous account session was signed out. Please sign in to the ' + expectedPortal + ' portal.', true);
      return;
    }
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
      return controls + '<button class="btn alt small" data-reset-vendor="'+v.id+'">Reset password</button>';
    }) + '<p id="adminActionMessage" class="status" aria-live="polite"></p></div></section>' +
    '<section data-panel="customers" class="admin-panel hidden"><div class="card"><div class="card-heading"><div><span class="eyebrow">CUSTOMER RELATIONSHIPS</span><h3>Customer directory</h3></div><span class="count-badge">' + customers.length + ' customers</span></div>' +
    table(customers, [['name','Customer'],['email','Email'],['phone','Phone'],['status','Account status'],['created_at','Joined']]) + '</div></section>' +
    '<section data-panel="orders" class="admin-panel hidden"><div class="card"><div class="card-heading"><div><span class="eyebrow">FULFILMENT</span><h3>All orders</h3></div><span class="count-badge">' + orders.length + ' orders</span></div>' +
    table(orders, [['id','Order'],['customer_name','Customer'],['business_name','Vendor'],['description','Requirement'],['status','Status'],['amount','Amount'],['payment_status','Payment']]) + '</div></section>' +
    '<section data-panel="settings" class="admin-panel hidden"><div class="card"><span class="eyebrow">SECURITY & ACCOUNT</span><h3>Administrator settings</h3><p class="muted">Keep your administrator password private and use a unique password.</p><form id="passwordForm" class="settings-form"><label class="field">Current password<input name="currentPassword" type="password" required autocomplete="current-password"></label><label class="field">New password (minimum 15 characters)<input name="newPassword" type="password" minlength="15" required autocomplete="new-password"></label><label class="field">Confirm new password<input name="confirmPassword" type="password" minlength="15" required autocomplete="new-password"></label><button class="btn">UPDATE PASSWORD</button><p id="passwordMsg" class="status" aria-live="polite"></p></form><div class="settings-links"><a href="https://vasundharapro.in/admin">Admin login ↗</a><a href="https://vasundharapro.in/vendor">Vendor login ↗</a><a href="https://vasundharapro.in">Customer website ↗</a></div></div></section>';
  activateTabs(root);
  root.querySelector('[data-jump="vendors"]')?.addEventListener('click', () => root.querySelector('[data-tab="vendors"]')?.click());
  root.addEventListener('click', async event => {
    const resetButton=event.target.closest('[data-reset-vendor]');if(resetButton){const temp=prompt('Set a temporary password for this vendor (minimum 8 characters). Share it privately.');if(!temp)return;if(temp.length<8){message('#adminActionMessage','Use at least 8 characters.',true);return;}resetButton.disabled=true;try{const r=await api('/admin/users/'+encodeURIComponent(resetButton.dataset.resetVendor)+'/reset-password',{method:'POST',body:JSON.stringify({newPassword:temp})});message('#adminActionMessage',r.message);resetButton.disabled=false;}catch(err){message('#adminActionMessage',err.message,true);resetButton.disabled=false;}return;}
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
    const form = event.currentTarget;
    try {
      const result = await api('/admin/change-password', {method:'POST',body:JSON.stringify(formValues(form))});
      message('#passwordMsg', result.message); if (form && typeof form.reset === 'function') form.reset();
    } catch (error) { message('#passwordMsg', error.message, true); }
  });
  $('#adminSettingsQuick')?.addEventListener('click', () => root.querySelector('[data-tab="settings"]')?.click());
}
async function loadVendor() {
  const [profile, orders, services, appointments] = await Promise.all([
    api('/vendor/me'), api('/vendor/orders'), api('/vendor/services'), api('/vendor/appointments')
  ]);
  const root = $('#dashContent');
  if (!root) { throw new Error('Customer dashboard container is missing. Please refresh the page or contact BRITL support.'); }
  const stageOptions = ['accepted','in_progress','ready_for_review','cancelled'];
  const orderCards = orders.length ? orders.map(o => {
    const d=o.details||{};
    return '<article class="card"><div class="card-heading"><div><span class="eyebrow">ORDER #'+escapeHtml(o.id)+'</span><h3>'+escapeHtml(o.customer_name)+'</h3><p class="muted">'+escapeHtml(d.category||o.description||'Custom tailoring request')+' · '+escapeHtml(d.gender||'')+'</p></div>'+statusPill(o.status)+'</div>'+
    '<p class="muted"><b>Age:</b> '+escapeHtml(d.age||'—')+' &nbsp; <b>Fabric:</b> '+escapeHtml(d.fabric||'—')+' &nbsp; <b>Colour:</b> '+escapeHtml(d.colour||'—')+'</p>'+
    '<p class="muted"><b>Measurements:</b> '+escapeHtml(['chest','waist','hip','shoulder','length','sleeve'].filter(k=>d[k]).map(k=>k+': '+d[k]+' in').join(' · ')||'Not supplied')+'</p>'+
    '<p class="muted"><b>Specifications:</b> '+escapeHtml(d.specifications||d.comments||'—')+'</p>'+
    (d.referenceImage?'<p><a target="_blank" rel="noopener" href="'+escapeHtml(d.referenceImage)+'">View customer reference image ↗</a></p>':'')+
    '<div class="grid"><label class="field">Update order stage<select data-order-stage="'+o.id+'">'+stageOptions.map(s=>'<option value="'+s+'" '+(o.status===s?'selected':'')+'>'+s.replaceAll('_',' ')+'</option>').join('')+'</select></label><label class="field">Video / proof link (optional)<input data-order-media="'+o.id+'" type="url" placeholder="https://…"></label></div>'+
    '<label class="field">Message to customer<input data-order-note="'+o.id+'" placeholder="Progress update, fitting details or collection instructions"></label><button class="btn small" data-save-order="'+o.id+'">SAVE UPDATE</button></article>';
  }).join('') : '<div class="empty-state"><strong>No customer orders yet</strong><p class="muted">New tailoring requests will appear here.</p></div>';
  root.innerHTML = '<div class="vendor-summary card"><div><span class="eyebrow">YOUR BUSINESS</span><h2>' + escapeHtml(profile.business_name) + '</h2><p class="muted">' + escapeHtml(profile.business_type) + ' · ' + escapeHtml(profile.city) + '</p></div><div class="vendor-summary-meta"><span>Commission rate</span><strong>' + escapeHtml(profile.commission_rate) + '%</strong></div></div>' +
    portalNav([['orders','Orders'],['services','Services'],['appointments','Appointments'],['profile','Business profile'],['security','Security']], 'orders') +
    '<section data-panel="orders" class="admin-panel"><div class="card"><div class="card-heading"><div><span class="eyebrow">CUSTOMER REQUESTS</span><h3>Order processing</h3></div><span class="count-badge">' + orders.length + ' orders</span></div><p class="muted">Accept requests, update progress, and share a completed-work video link for customer review. Use a secure video link; file upload storage is not enabled yet.</p>'+orderCards+'<p id="orderMessage" class="status" aria-live="polite"></p></div></section>' +
    '<section data-panel="services" class="admin-panel hidden"><div class="card"><div class="card-heading"><div><span class="eyebrow">WHAT YOU OFFER</span><h3>Your services</h3></div></div>' +
    table(services, [['name','Service'],['description','Description'],['price','Price (₹)'],['duration_minutes','Duration (min)'],['active','Visible']]) +
    '<form id="serviceForm" class="settings-form"><h3>Add a service</h3><label class="field">Service name<input name="name" required placeholder="e.g. Custom blouse stitching"></label><label class="field">Description<input name="description" placeholder="Describe your service"></label><label class="field">Price (₹)<input name="price" type="number" min="0" step="1" required></label><label class="field">Duration (minutes)<input name="duration" type="number" min="15" step="15" value="60"></label><button class="btn">ADD SERVICE</button><p id="serviceMessage" class="status" aria-live="polite"></p></form></div></section>' +
    '<section data-panel="appointments" class="admin-panel hidden"><div class="card"><span class="eyebrow">YOUR CALENDAR</span><h3>Appointment requests</h3>' +
    table(appointments, [['customer_name','Customer'],['scheduled_at','Date & time'],['note','Notes'],['status','Status']]) + '</div></section>' +
    '<section data-panel="profile" class="admin-panel hidden"><div class="card"><span class="eyebrow">PARTNER PROFILE</span><h3>' + escapeHtml(profile.business_name) + '</h3><p><b>Category:</b> ' + escapeHtml(profile.business_type) + '</p><p><b>City:</b> ' + escapeHtml(profile.city) + '</p><p><b>About:</b> ' + escapeHtml(profile.description || 'Business profile') + '</p><p><b>Account status:</b> ' + statusPill('Active') + '</p></div></section><section data-panel="security" class="admin-panel hidden"><div class="card"><span class="eyebrow">ACCOUNT SECURITY</span><h3>Change your password</h3><p class="muted">Use your current password to set a new password. No email or OTP is needed.</p><form id="vendorPasswordForm" class="settings-form"><label class="field">Current password<input name="currentPassword" type="password" required autocomplete="current-password"></label><label class="field">New password (minimum 8 characters)<input name="newPassword" type="password" minlength="8" required autocomplete="new-password"></label><label class="field">Confirm new password<input name="confirmPassword" type="password" minlength="8" required autocomplete="new-password"></label><button class="btn">CHANGE PASSWORD</button><p id="vendorPasswordMsg" class="status"></p></form></div></section>';
  activateTabs(root);
  root.querySelector('#vendorPasswordForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;try{const r=await api('/vendor/change-password',{method:'POST',body:JSON.stringify(formValues(form))});message('#vendorPasswordMsg',r.message);if(form&&typeof form.reset==='function')form.reset();}catch(err){message('#vendorPasswordMsg',err.message,true);}});
  root.querySelector('#serviceForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    try { await api('/vendor/services', {method:'POST',body:JSON.stringify(formValues(event.currentTarget))}); message('#serviceMessage','Service added successfully.'); await loadVendor(); root.querySelector('[data-tab="services"]')?.click(); }
    catch (error) { message('#serviceMessage',error.message,true); }
  });
  root.onclick = async event => {
    const button = event.target.closest('[data-save-order]');
    if (!button) return;
    const id=button.dataset.saveOrder, status=root.querySelector('[data-order-stage="'+id+'"]')?.value;
    const note=root.querySelector('[data-order-note="'+id+'"]')?.value||'';
    const mediaUrl=root.querySelector('[data-order-media="'+id+'"]')?.value||'';
    button.disabled=true;
    try { await api('/vendor/orders/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({status,note,mediaUrl})}); await loadVendor(); root.querySelector('[data-tab="orders"]')?.click(); message('#orderMessage','Order #'+id+' updated.'); }
    catch(error){message('#orderMessage',error.message,true);button.disabled=false;}
  };
}
async function loadCustomer() {
  const [vendors, orders] = await Promise.all([api('/customer/vendors'), api('/customer/orders')]);
  const root=$('#dashContent');
  if (!root) { throw new Error('Customer dashboard container is missing. Please refresh the page or contact BRITL support.'); }
  const orderRows=orders.map(o=>{
    const d=o.details||{}, events=o.events||[];
    const statusLabel=String(o.status||'requested').replaceAll('_',' ');
    const eventList=events.map(e=>'<div class="milestone"><i>✓</i><div><b>'+escapeHtml(String(e.event_type||'update').replaceAll('_',' '))+'</b><small>'+escapeHtml(e.note||'')+' · '+escapeHtml(new Date(e.created_at).toLocaleString())+(e.media_url?' · <a href="'+escapeHtml(e.media_url)+'" target="_blank" rel="noopener">Open video / proof ↗</a>':'')+'</small></div></div>').join('');
    return '<article class="card"><div class="card-heading"><div><span class="eyebrow">ORDER #'+escapeHtml(o.id)+'</span><h3>'+escapeHtml(d.category||o.description)+'</h3><p class="muted">'+escapeHtml(o.business_name)+' · '+escapeHtml(o.city||'')+'</p></div>'+statusPill(statusLabel)+'</div>'+
    '<p class="muted"><b>Gender:</b> '+escapeHtml(d.gender||'—')+' &nbsp; <b>Age:</b> '+escapeHtml(d.age||'—')+' &nbsp; <b>Fabric:</b> '+escapeHtml(d.fabric||'—')+' / '+escapeHtml(d.colour||'—')+'</p>'+
    '<p class="muted"><b>Specifications:</b> '+escapeHtml(d.specifications||'—')+'<br><b>Payment:</b> '+escapeHtml(d.paymentPreference||'Quotation pending')+' · '+escapeHtml(o.payment_status||'unpaid')+'</p>'+
    '<div class="timeline">'+(eventList||'<p class="muted">Your order timeline will appear here.</p>')+'</div>'+
    (o.status==='ready_for_review'?'<div class="notice">Your tailor has marked the work ready for review. Check the shared video / proof above, then confirm below.</div><label class="field">Review comments<input data-review-note="'+o.id+'" placeholder="Looks good / changes requested"></label><label class="field">Video link (if received separately)<input data-review-media="'+o.id+'" type="url" placeholder="https://…"></label><button class="btn small" data-customer-event="review_confirmed" data-order-id="'+o.id+'">CONFIRM WORK / SEND FEEDBACK</button>':'')+
    (o.status==='confirmed'?'<label class="field">Receiving video link (optional)<input data-receive-media="'+o.id+'" type="url" placeholder="https://…"></label><button class="btn small" data-customer-event="received_recording" data-order-id="'+o.id+'">CONFIRM RECEIPT RECORDING</button>':'')+
    (o.status==='received'?'<button class="btn small" data-customer-event="delivery_confirmed" data-order-id="'+o.id+'">CONFIRM FINAL DELIVERY</button>':'')+
    '<p class="muted">WhatsApp tracking: <a target="_blank" rel="noopener" href="https://wa.me/919642124442?text='+encodeURIComponent('Please share an update for BRITL order #'+o.id)+'">Message BRITL about this order ↗</a></p></article>';
  }).join('');
  const vendorOptions=vendors.map(v=>'<option value="'+escapeHtml(v.id)+'">'+escapeHtml(v.business_name)+' · '+escapeHtml(v.business_type)+' · '+escapeHtml(v.city)+' · '+(Number(v.rating)>0?'★ '+escapeHtml(v.rating)+' ('+escapeHtml(v.review_count)+' reviews)':'New partner / no reviews yet')+'</option>').join('');
  root.innerHTML='<div class="metric-grid">'+metric('Approved tailors',vendors.length,'Partners available to select')+metric('My orders',orders.length,'Your submitted requests')+metric('In progress',orders.filter(o=>!['delivered','cancelled'].includes(o.status)).length,'Orders being processed')+'</div>'+
  portalNav([['neworder','Create an order'],['myorders','My orders'],['partners','Tailors']], 'neworder')+
  '<section data-panel="neworder" class="admin-panel"><div class="card"><span class="eyebrow">15-STEP CUSTOMER JOURNEY</span><h3>Product selection & tailoring request</h3><p class="muted">Complete the steps below. Your order will be sent to the one tailor you select. Images are resized in your browser before being included with the order request.</p>'+
  '<div class="progress" id="customerProgress" style="display:grid;grid-template-columns:repeat(15,1fr);gap:4px;margin:20px 0"><span></span>'.repeat(0)+'</div><div id="customerStepLabel" class="muted">Step 1 of 15</div><form id="customerOrderForm"><div id="customerStepBody"></div><div class="row" style="justify-content:space-between;margin-top:20px"><button type="button" class="btn alt" id="customerBack" disabled>BACK</button><button type="button" class="btn" id="customerNext">CONTINUE</button></div><p id="customerOrderMsg" class="status"></p></form></div></section>'+
  '<section data-panel="myorders" class="admin-panel hidden"><div class="card"><span class="eyebrow">TRACKING & CONFIRMATION</span><h3>My orders</h3>'+(orderRows||'<div class="empty-state"><strong>No orders yet</strong><p class="muted">Create your first tailoring request to see order tracking here.</p></div>')+'</div></section>'+
  '<section data-panel="partners" class="admin-panel hidden"><div class="card"><span class="eyebrow">APPROVED PARTNERS</span><h3>Tailor directory</h3>'+table(vendors,[['business_name','Business'],['business_type','Category'],['city','City'],['rating','Rating'],['review_count','Reviews']])+'</div></section>';
  activateTabs(root);
  const steps=[
  {title:'Product selection',html:'<h3>How would you like to start?</h3><div class="choices"><label class="choice"><input type="radio" name="source" value="Upload picture" required> <strong>Upload picture</strong><small>Reference fabric, outfit or design.</small></label><label class="choice"><input type="radio" name="source" value="Regular product"> <strong>Regular product</strong><small>Choose a garment category.</small></label></div><label class="field">Reference picture<input type="file" name="referenceFile" id="referenceFile" accept="image/*"></label><img id="customerImagePreview" class="preview" alt="Reference preview"><p class="muted">Only upload an image you are comfortable sharing with the selected tailor.</p>'},
  {title:'Gender & product',html:'<h3>Select gender and product</h3><label class="field">Gender<select name="gender" required><option value="">Select</option><option>Male</option><option>Female</option><option>Kids</option></select></label><label class="field">Product category<select name="category" required><option value="">Select product</option><optgroup label="Women"><option>Designer saree</option><option>Blouse</option><option>Lehenga</option><option>Two-piece set</option><option>Kurta / salwar suit</option><option>Dress / western wear</option></optgroup><optgroup label="Men"><option>Shirt</option><option>Pant / trousers</option><option>Pant and shirt set</option><option>Sherwani</option><option>Kurta</option><option>Suit / blazer</option></optgroup><optgroup label="Kids"><option>Kids dress</option><option>Kids ethnic wear</option><option>Kids set</option></optgroup><option>Other / custom design</option></select></label><label class="field">Occasion<input name="occasion" placeholder="Wedding, office, festival…"></label>'},
  {title:'Age selection',html:'<h3>Age selection</h3><label class="field">Age group<select name="age" required><option value="">Select</option><option>Below 5 years</option><option>5–12 years</option><option>13–19 years</option><option>20–39 years</option><option>40–59 years</option><option>60 years and above</option></select></label>'},
  {title:'Measurements & verification',html:'<h3>Body measurements</h3><p class="muted">Measurements in inches. Leave blank if you need assistance.</p><div class="grid">'+[['chest','Chest / bust'],['waist','Waist'],['hip','Hip'],['shoulder','Shoulder'],['length','Length'],['sleeve','Sleeve']].map(([n,l])=>'<label class="field">'+l+' (in)<input name="'+n+'" type="number" min="0" step=".5"></label>').join('')+'</div><label class="field">Measurement verification<select name="measurementHelp"><option>Self-measured — verify with tailor</option><option>Need measurement guidance</option><option>Self-guided video call</option><option>In-person measurement</option></select></label><label class="field">Fit preference<select name="fit"><option>Regular fit</option><option>Slim fit</option><option>Relaxed fit</option><option>Custom fit</option></select></label>'},
  {title:'Fabric type & colour',html:'<h3>Fabric type & colour</h3><div class="grid"><label class="field">Fabric type<input name="fabric" placeholder="Silk, cotton, linen…"></label><label class="field">Colour<input name="colour" placeholder="Wine, ivory, teal…"></label></div><label class="field">Fabric details<textarea name="fabricDetails" placeholder="Texture, print, work, material preferences…"></textarea></label>'},
  {title:'Fabric pickup / drop',html:'<h3>Fabric pickup or drop</h3><label class="field">Handover preference<select name="fabricHandover"><option>Pickup required</option><option>I will drop fabric at tailor</option><option>Need tailor to advise</option><option>Not applicable</option></select></label><label class="field">Pickup / drop area<input name="handoverArea" placeholder="Area, city"></label><label class="field">Preferred date<input name="handoverDate" type="date"></label><label class="field">Address / instructions<textarea name="handoverNotes"></textarea></label>'},
  {title:'Specifications & comments',html:'<h3>Specifications / comments</h3><label class="field">Special requirements<textarea name="specifications" placeholder="Neckline, sleeves, embroidery, lining, stitching, finishing…"></textarea></label><label class="field">Additional customization comments<textarea name="comments"></textarea></label>'},
  {title:'Selection preference',html:'<h3>How should we find your tailor?</h3><label class="field">Preference<select name="selectionPreference"><option>All — show all suitable approved tailors</option><option>Specific — I have a tailor in mind</option><option>Suggestion — recommend a suitable tailor</option></select></label><label class="field">Preferred tailor name (if specific)<input name="preferredTailor"></label><label class="field">City / location<input name="city" placeholder="Hyderabad"></label>'},
  {title:'Select one tailor',html:'<h3>Select one tailor</h3><label class="field">Choose exactly one approved tailor<select name="vendorId" required><option value="">Select a tailor</option>'+vendorOptions+'</select></label><p class="muted">Ratings are based on recorded customer reviews. Partners with no reviews are labelled accordingly.</p>'},
  {title:'Add-ons',html:'<h3>Optional add-ons</h3><label class="field">Faster delivery<select name="fastDelivery"><option>No — standard delivery</option><option>Yes — request priority delivery quote</option></select></label><label class="field">Extra customization<select name="customization"><option>No extra customization</option><option>Yes — include extra customization quote</option></select></label><label class="field">Other add-ons<textarea name="addons"></textarea></label>'},
  {title:'Payment & order confirmation',html:'<h3>Quotation and payment</h3><p class="notice">This platform release records the order request and payment preference. A payment gateway is not connected yet. The tailor must confirm the quotation before payment is collected.</p><label class="field">Payment preference<select name="paymentPreference"><option>Request quotation first; pay after approval</option><option>Discuss advance payment with tailor</option><option>Discuss full payment after final quotation</option></select></label><label class="field">Customer notes<textarea name="paymentNotes"></textarea></label>'},
  {title:'Tailor processing',html:'<h3>Tailor processing</h3><p class="muted">After you submit, your selected tailor receives the request in their vendor dashboard and can accept it and update the progress. This step is automatic after submission.</p><div class="notice">Order assignment is recorded against the one tailor you selected.</div>'},
  {title:'Video & confirmation',html:'<h3>Video & confirmation</h3><p class="muted">When the tailor marks the work ready, they can share a video link. You can review it in My Orders and confirm or send feedback.</p>'},
  {title:'Receiving with recording',html:'<h3>Receiving with recording</h3><p class="muted">After work confirmation, use My Orders to record receipt confirmation and optionally attach a receiving video link.</p>'},
  {title:'Final delivery',html:'<h3>Final delivery</h3><p class="muted">The final delivery stage is confirmed by you after receiving the product. Your order timeline keeps the confirmation history.</p>'}
  ];
  let step=0, referenceImage='', collected={};
  const body=root.querySelector('#customerStepBody'), label=root.querySelector('#customerStepLabel'), progress=root.querySelector('#customerProgress');
  if (!body || !label || !progress) { throw new Error('Customer order form could not load. Please refresh the page.'); }
  progress.innerHTML=Array.from({length:15},()=>'<span style="height:5px;background:#eadfe4;border-radius:5px"></span>').join('');
  function collectStep(){body.querySelectorAll('input,select,textarea').forEach(el=>{if(!el.name||el.type==='file')return;if((el.type==='radio'||el.type==='checkbox')&&!el.checked)return;collected[el.name]=el.value;});}
  function showStep(){body.innerHTML=steps[step].html;label.textContent='Step '+(step+1)+' of 15 · '+steps[step].title;Array.from(progress.children).forEach((n,i)=>n.style.background=i<=step?'#57162e':'#eadfe4');root.querySelector('#customerBack').disabled=step===0;root.querySelector('#customerNext').textContent=step===14?'SUBMIT ORDER REQUEST':'CONTINUE';const file=body.querySelector('#referenceFile');if(file)file.addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;if(!f.type.startsWith('image/')){message('#customerOrderMsg','Please select an image file.',true);return;}const data=await new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(f);img.onload=()=>{const canvas=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(img.width,img.height));canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);resolve(canvas.toDataURL('image/jpeg',.68));};img.onerror=reject;img.src=url;});referenceImage=data;const preview=body.querySelector('#customerImagePreview');preview.src=data;preview.style.display='block';});}
  function validateStep(){const required=body.querySelectorAll('[required]');for(const el of required){if(!el.value){el.reportValidity();return false;}}if(step===0&&!body.querySelector('[name=source]:checked')){message('#customerOrderMsg','Choose upload picture or regular product.',true);return false;}if(step===7&&!body.querySelector('[name=vendorId]').value){message('#customerOrderMsg','Please select one approved tailor.',true);return false;}return true;}
  root.querySelector('#customerBack').addEventListener('click',()=>{if(step>0){collectStep();step--;showStep();}});
  root.querySelector('#customerNext').addEventListener('click',async()=>{
    if(!validateStep())return;
    if(step<14){collectStep();step++;showStep();return;}
    collectStep();const data={...collected};
    data.source=data.source||'Regular product';
    data.referenceImage=referenceImage;
    const vendorId=Number(data.vendorId);
    const description=[data.category,data.gender,data.fabric,data.colour,data.specifications].filter(Boolean).join(' · ');
    const btn=root.querySelector('#customerNext');btn.disabled=true;btn.textContent='SUBMITTING…';
    try{const order=await api('/customer/orders',{method:'POST',body:JSON.stringify({vendorId,description,details:data})});message('#customerOrderMsg','Order request created successfully. Order ID: #'+order.id+'. Open My Orders to track it.');await loadCustomer();root.querySelector('[data-tab="myorders"]').click();}
    catch(error){message('#customerOrderMsg',error.message,true);btn.disabled=false;btn.textContent='SUBMIT ORDER REQUEST';}
  });
  showStep();
  root.onclick=async event=>{
    const btn=event.target.closest('[data-customer-event]');if(!btn)return;
    const id=btn.dataset.orderId,type=btn.dataset.customerEvent;
    const note=root.querySelector('[data-review-note="'+id+'"]')?.value||'';
    const mediaUrl=root.querySelector('[data-review-media="'+id+'"]')?.value||root.querySelector('[data-receive-media="'+id+'"]')?.value||'';
    btn.disabled=true;
    try{await api('/customer/orders/'+encodeURIComponent(id)+'/events',{method:'POST',body:JSON.stringify({eventType:type,note,mediaUrl})});await loadCustomer();root.querySelector('[data-tab="myorders"]').click();}
    catch(error){alert(error.message);btn.disabled=false;}
  };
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
function syncVendorRegistrationFields(){const vendor=$('#role')?.value==='vendor',box=$('#vendorFields');box?.classList.toggle('hidden',!vendor);box?.querySelectorAll('input,select,textarea').forEach(el=>{el.required=vendor&&['businessName','businessType','city'].includes(el.name);});}
$('#role')?.addEventListener('change',syncVendorRegistrationFields);
syncVendorRegistrationFields();
$('#register')?.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget,pw=form.elements.password,confirm=form.elements.confirmPassword;
  if(pw.value!==confirm.value){confirm.setCustomValidity('Passwords do not match.');confirm.reportValidity();confirm.setCustomValidity('');return;}
  if(!form.reportValidity())return;
  try { const result=await api('/auth/register',{method:'POST',body:JSON.stringify(formValues(form))}); message('#registerMsg',result.message||'Application submitted.'); if(form&&typeof form.reset==='function')form.reset(); if(document.body.dataset.portal==='vendor')$('#role').value='vendor'; syncVendorRegistrationFields(); }
  catch(error){message('#registerMsg',error.message,true);}
});
$('#logout')?.addEventListener('click',async()=>{try{await api('/auth/logout',{method:'POST'});location.assign('/admin');}catch(error){alert(error.message);}});
const resetToken=new URLSearchParams(location.search).get('resetToken');
const recovery=new URLSearchParams(location.search).get('recover')==='1'||location.pathname.endsWith('/platform/recover');
if(resetToken){$('#auth')?.classList.add('hidden');$('#forgotPanel')?.classList.add('hidden');$('#resetPanel')?.classList.remove('hidden');}
else if(recovery){$('#auth')?.classList.add('hidden');$('#forgotPanel')?.classList.remove('hidden');$('#resetPanel')?.classList.add('hidden');}
loadDashboard();
