// Order chat, quotation, packing-video upload and call links for BRITL.
// Registered from server.js. All routes enforce access on the server.
const express = require('express');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

// Uploads live OUTSIDE the static web root so they can never be fetched without a session check.
// On Render, point UPLOAD_DIR at a persistent disk mount (e.g. /var/data/uploads) or the files are lost on redeploy.
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(os.tmpdir(), 'britil-uploads');
const MAX_VIDEO_BYTES = Number(process.env.MAX_VIDEO_MB || 60) * 1024 * 1024;
const VIDEO_TYPES = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };
const SPEEDS = ['standard', 'fast', 'express'];
const PAYMENT_TYPES = {
  pay_after_approval: 'Pay after quotation approval',
  advance_balance: 'Advance now, balance on delivery',
  cash_on_delivery: 'Cash on delivery',
  full_before_dispatch: 'Full payment before dispatch'
};

const schema = `
CREATE TABLE IF NOT EXISTS order_messages(id BIGSERIAL PRIMARY KEY,order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,sender_id BIGINT NOT NULL REFERENCES users(id),sender_role TEXT NOT NULL,body TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_order_messages_order ON order_messages(order_id,id);
CREATE TABLE IF NOT EXISTS order_videos(id BIGSERIAL PRIMARY KEY,order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,uploader_id BIGINT NOT NULL REFERENCES users(id),file_name TEXT NOT NULL,mime TEXT NOT NULL,size_bytes BIGINT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_order_videos_order ON order_videos(order_id,id);
ALTER TABLE vendors ADD COLUMN IF NOT EXISTS service_pincodes TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS showcase_products(id BIGSERIAL PRIMARY KEY,vendor_id BIGINT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,name TEXT NOT NULL,category TEXT NOT NULL,gender TEXT NOT NULL,fabric TEXT NOT NULL DEFAULT '',colour TEXT NOT NULL DEFAULT '',price NUMERIC(10,2) NOT NULL,description TEXT NOT NULL DEFAULT '',image TEXT NOT NULL DEFAULT '',active BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_showcase_products_vendor ON showcase_products(vendor_id,id);
`;

async function ensureSchema(pool) {
  await pool.query(schema);
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function register(app, { pool, roles, clean }) {
  const money = (v) => {
    const n = Number(v === '' || v == null ? 0 : v);
    return Number.isFinite(n) && n >= 0 && n <= 10000000 ? Math.round(n * 100) / 100 : null;
  };

  // Returns the order only if this user is its customer, its vendor, or an admin.
  async function orderFor(req, rawId) {
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1) return null;
    const u = req.session.user;
    const q = await pool.query(
      'SELECT o.*, v.user_id AS vendor_user_id FROM orders o JOIN vendors v ON v.id=o.vendor_id WHERE o.id=$1', [id]);
    const o = q.rows[0];
    if (!o) return null;
    const mine = (u.role === 'customer' && String(o.customer_id) === String(u.id)) ||
                 (u.role === 'vendor' && String(o.vendor_user_id) === String(u.id)) ||
                 u.role === 'admin';
    return mine ? o : null;
  }
  const signedIn = roles('customer', 'vendor', 'admin');
  app.get('/api/order-policy', (req, res) => res.json({ autoConfirmDays: AUTO_CONFIRM_DAYS }));

  // Locks the order row, lets `change` edit its details JSON (and optionally amount/status), then saves — so a
  // customer's speed choice and a tailor's quotation can never overwrite each other.
  async function changeOrder(id, change) {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const cur = await c.query('SELECT details, amount, status FROM orders WHERE id=$1 FOR UPDATE', [id]);
      const next = change({ details: cur.rows[0].details || {}, amount: cur.rows[0].amount, status: cur.rows[0].status });
      await c.query('UPDATE orders SET details=$1::jsonb, amount=$2, status=$3 WHERE id=$4',
        [JSON.stringify(next.details), next.amount, next.status, id]);
      await c.query('COMMIT');
      return next;
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  }

  // Chat is polled, so it gets its own, higher limit (the global /api limiter skips these paths).
  const chatLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 1500, standardHeaders: true, legacyHeaders: false });
  app.use('/api/orders/:id/messages', chatLimiter);

  app.get('/api/orders/:id/messages', signedIn, async (req, res) => {
    try {
      const o = await orderFor(req, req.params.id);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      const after = Math.max(0, Number(req.query.after) || 0);
      const q = await pool.query(
        `SELECT m.id, m.sender_role, m.body, m.created_at, u.name AS sender_name
         FROM order_messages m JOIN users u ON u.id=m.sender_id
         WHERE m.order_id=$1 AND m.id>$2 ORDER BY m.id LIMIT 200`, [o.id, after]);
      res.setHeader('Cache-Control', 'no-store');
      res.json(q.rows);
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not load messages' }); }
  });

  app.post('/api/orders/:id/messages', signedIn, async (req, res) => {
    try {
      const o = await orderFor(req, req.params.id);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      const body = clean(req.body.body);
      if (!body || body.length > 1000) return res.status(400).json({ error: 'Message must be 1–1000 characters' });
      const u = req.session.user;
      const q = await pool.query(
        'INSERT INTO order_messages(order_id,sender_id,sender_role,body) VALUES($1,$2,$3,$4) RETURNING id,sender_role,body,created_at',
        [o.id, u.id, u.role, body]);
      res.status(201).json({ ...q.rows[0], sender_name: u.name });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not send message' }); }
  });

  // Video-call room (unguessable name) and the other party's phone number for this order.
  app.get('/api/orders/:id/call', signedIn, async (req, res) => {
    try {
      const o = await orderFor(req, req.params.id);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      const room = 'BRITL-' + crypto.createHmac('sha256', process.env.SESSION_SECRET).update('call:' + o.id).digest('hex').slice(0, 20);
      const role = req.session.user.role;
      const other = await pool.query('SELECT phone FROM users WHERE id=$1', [role === 'vendor' ? o.customer_id : o.vendor_user_id]);
      res.json({ videoUrl: 'https://meet.jit.si/' + room, phone: other.rows[0]?.phone || '' });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not start call' }); }
  });

  // Customer chooses the delivery speed they want quoted.
  // ---- Showcase: vendors list their own products; customers browse them ----
  const CATEGORIES = ['Blouse', 'Saree & ethnic wear', 'Lehenga', 'Kurta / salwar', 'Shirt / trousers', 'Suit / sherwani', 'Dress / western', 'Kidswear'];
  const GENDERS = ['Women', 'Men', 'Girls', 'Boys'];
  const IMG_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
  const MAX_IMG = 450000; // characters of base64 (about 330 KB)
  const PUBLIC_COLS = "p.id,p.name,p.category,p.gender,p.fabric,p.colour,p.price,p.description,p.vendor_id,(p.image<>'') AS has_image,v.business_name,v.city";

  app.get('/api/showcase/products', async (req, res) => {
    try {
      const where = ['p.active=true', "u.status='active'"], args = [];
      if (CATEGORIES.includes(req.query.category)) { args.push(req.query.category); where.push('p.category=$' + args.length); }
      if (GENDERS.includes(req.query.gender)) { args.push(req.query.gender); where.push('p.gender=$' + args.length); }
      const q = String(req.query.q || '').trim().slice(0, 60).toLowerCase();
      if (q) {
        args.push('%' + q.replace(/[%_\\]/g, ' ') + '%');
        const n = '$' + args.length;
        where.push('(lower(p.name) LIKE ' + n + ' OR lower(p.fabric) LIKE ' + n + ' OR lower(p.colour) LIKE ' + n + ' OR lower(p.category) LIKE ' + n + ')');
      }
      const r = await pool.query('SELECT ' + PUBLIC_COLS + ' FROM showcase_products p JOIN vendors v ON v.id=p.vendor_id JOIN users u ON u.id=v.user_id WHERE ' + where.join(' AND ') + ' ORDER BY p.id DESC LIMIT 120', args);
      res.json(r.rows);
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not load products' }); }
  });

  app.get('/api/showcase/products/:id/image', async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) return res.status(404).end();
      const r = await pool.query("SELECT p.image FROM showcase_products p JOIN vendors v ON v.id=p.vendor_id JOIN users u ON u.id=v.user_id WHERE p.id=$1 AND p.active=true AND u.status='active'", [id]);
      const img = r.rows[0] && r.rows[0].image;
      if (!img || !IMG_RE.test(img)) return res.status(404).end();
      res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
      res.send(Buffer.from(img.split(',')[1], 'base64'));
    } catch (e) { res.status(500).end(); }
  });

  app.get('/api/vendor/products', roles('vendor'), async (req, res) => {
    try {
      const r = await pool.query("SELECT p.id,p.name,p.category,p.gender,p.fabric,p.colour,p.price,p.description,p.active,(p.image<>'') AS has_image FROM showcase_products p JOIN vendors v ON v.id=p.vendor_id WHERE v.user_id=$1 ORDER BY p.id DESC", [req.session.user.id]);
      res.json(r.rows);
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not load your products' }); }
  });

  app.post('/api/vendor/products', roles('vendor'), async (req, res) => {
    try {
      const b = req.body || {}, name = String(b.name || '').trim(), price = money(b.price);
      if (name.length < 2 || name.length > 90) return res.status(400).json({ error: 'Enter a product name (2-90 characters)' });
      if (!CATEGORIES.includes(b.category)) return res.status(400).json({ error: 'Choose a category' });
      if (!GENDERS.includes(b.gender)) return res.status(400).json({ error: 'Choose who it is for' });
      if (price == null || price <= 0) return res.status(400).json({ error: 'Enter a valid starting price' });
      const image = String(b.image || '');
      if (image && (image.length > MAX_IMG || !IMG_RE.test(image))) return res.status(400).json({ error: 'Product photo must be a JPEG under about 330 KB' });
      const v = await pool.query('SELECT v.id FROM vendors v WHERE v.user_id=$1', [req.session.user.id]);
      if (!v.rowCount) return res.status(404).json({ error: 'Vendor profile not found' });
      const cnt = await pool.query('SELECT count(*)::int AS n FROM showcase_products WHERE vendor_id=$1', [v.rows[0].id]);
      if (cnt.rows[0].n >= 200) return res.status(400).json({ error: 'Product limit reached (200)' });
      const r = await pool.query('INSERT INTO showcase_products(vendor_id,name,category,gender,fabric,colour,price,description,image) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
        [v.rows[0].id, name, b.category, b.gender, String(b.fabric || '').trim().slice(0, 40), String(b.colour || '').trim().slice(0, 30), price, String(b.description || '').trim().slice(0, 400), image]);
      res.status(201).json({ id: r.rows[0].id });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not save the product' }); }
  });

  app.delete('/api/vendor/products/:id', roles('vendor'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) return res.status(404).json({ error: 'Not found' });
      const r = await pool.query('DELETE FROM showcase_products WHERE id=$1 AND vendor_id IN (SELECT id FROM vendors WHERE user_id=$2)', [id, req.session.user.id]);
      if (!r.rowCount) return res.status(404).json({ error: 'Not found' });
      res.json({ ok: true });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not remove the product' }); }
  });

  // Vendor sets the PIN codes they serve (comma/space separated, 6 digits each)
  app.patch('/api/vendor/service-areas', roles('vendor'), async (req, res) => {
    try {
      const pins = [...new Set(String(req.body.pincodes || '').split(/[\s,;]+/).filter(Boolean))];
      if (pins.some((p) => !/^[1-9][0-9]{5}$/.test(p))) return res.status(400).json({ error: 'Each PIN code must be 6 digits' });
      if (pins.length > 200) return res.status(400).json({ error: 'Too many PIN codes (max 200)' });
      const r = await pool.query('UPDATE vendors SET service_pincodes=$1 WHERE user_id=$2 RETURNING service_pincodes', [pins.join(','), req.session.user.id]);
      if (!r.rowCount) return res.status(404).json({ error: 'Vendor profile not found' });
      res.json({ pincodes: r.rows[0].service_pincodes });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not save PIN codes' }); }
  });

  app.post('/api/customer/orders/:id/preferences', roles('customer'), async (req, res) => {
    try {
      const o = await orderFor(req, req.params.id);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      if (['delivered', 'cancelled'].includes(o.status)) return res.status(400).json({ error: 'This order is closed' });
      const patch = {};
      if (req.body.speed !== undefined) {
        if (!SPEEDS.includes(req.body.speed)) return res.status(400).json({ error: 'Invalid delivery speed' });
        patch.speed = req.body.speed;
      }
      if (req.body.customizationNotes !== undefined) {
        const n = clean(req.body.customizationNotes);
        if (n.length > 600) return res.status(400).json({ error: 'Customization notes are too long (max 600 characters)' });
        patch.customizationNotes = n;
      }
      if (req.body.paymentType !== undefined) {
        if (!PAYMENT_TYPES[req.body.paymentType]) return res.status(400).json({ error: 'Invalid payment type' });
        patch.paymentType = req.body.paymentType;
        patch.paymentPreference = PAYMENT_TYPES[req.body.paymentType];
      }
      if (!Object.keys(patch).length) return res.status(400).json({ error: 'Nothing to save' });
      await changeOrder(o.id, s => ({ ...s, details: { ...s.details, ...patch } }));
      res.json({ ok: true });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not save preference' }); }
  });

  // Tailor sets the quotation after discussing with the customer.
  app.patch('/api/vendor/orders/:id/quote', roles('vendor'), async (req, res) => {
    try {
      const o = await orderFor(req, req.params.id);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      if (['delivered', 'cancelled'].includes(o.status)) return res.status(400).json({ error: 'This order is closed' });
      const base = money(req.body.amount), fast = money(req.body.fastFee), custom = money(req.body.customizationFee), pickup = money(req.body.pickupFee);
      const days = Math.round(Number(req.body.deliveryDays) || 0);
      if ([base, fast, custom, pickup].includes(null) || !(base > 0)) return res.status(400).json({ error: 'Enter a valid stitching amount and charges' });
      const total = Math.round((base + fast + custom + pickup) * 100) / 100;
      const quote = { base, fast, custom, pickup, total, deliveryDays: days > 0 && days < 365 ? days : null, quotedAt: new Date().toISOString(), approved: false };
      await changeOrder(o.id, s => ({ ...s, amount: total, details: { ...s.details, quote } }));
      await pool.query("INSERT INTO order_events(order_id,actor_id,actor_role,event_type,note) VALUES($1,$2,'vendor','quoted',$3)",
        [o.id, req.session.user.id, 'Quotation shared: ₹' + total]);
      res.json({ ok: true, quote });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not save quotation' }); }
  });

  // Customer approves the quotation they were shown.
  app.post('/api/customer/orders/:id/approve-quote', roles('customer'), async (req, res) => {
    try {
      const o = await orderFor(req, req.params.id);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      if (!o.details?.quote?.total) return res.status(400).json({ error: 'The tailor has not shared a quotation yet' });
      // approve only the quote the customer actually saw
      if (Number(req.body.total) !== Number(o.details.quote.total)) return res.status(409).json({ error: 'The quotation changed. Please review it again.' });
      await changeOrder(o.id, s => ({ ...s, status: s.status === 'requested' ? 'accepted' : s.status, details: { ...s.details, quote: { ...s.details.quote, approved: true } } }));
      await pool.query("INSERT INTO order_events(order_id,actor_id,actor_role,event_type,note) VALUES($1,$2,'customer','quote_approved',$3)",
        [o.id, req.session.user.id, 'Customer approved ₹' + o.details.quote.total]);
      res.json({ ok: true });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not approve quotation' }); }
  });

  // Tailor uploads the packing video. Stored privately; only the order's customer, vendor and admins can watch it.
  app.post('/api/vendor/orders/:id/packing-video', roles('vendor'),
    express.raw({ type: Object.keys(VIDEO_TYPES), limit: MAX_VIDEO_BYTES }),
    async (req, res) => {
      try {
        const o = await orderFor(req, req.params.id);
        if (!o) return res.status(404).json({ error: 'Order not found' });
        if (['delivered', 'cancelled', 'requested'].includes(o.status)) return res.status(400).json({ error: 'Packing video can be added once the order is accepted and before delivery' });
        const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        if (!VIDEO_TYPES[mime]) return res.status(415).json({ error: 'Upload an MP4, WebM or MOV video' });
        if (!Buffer.isBuffer(req.body) || req.body.length < 1024) return res.status(400).json({ error: 'The video file is empty or too small' });
        const name = o.id + '-' + crypto.randomBytes(12).toString('hex') + VIDEO_TYPES[mime];
        await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
        await fs.promises.writeFile(path.join(UPLOAD_DIR, name), req.body, { flag: 'wx' });
        await pool.query('INSERT INTO order_videos(order_id,uploader_id,file_name,mime,size_bytes) VALUES($1,$2,$3,$4,$5)',
          [o.id, req.session.user.id, name, mime, req.body.length]);
        await pool.query("INSERT INTO order_events(order_id,actor_id,actor_role,event_type,note,media_url) VALUES($1,$2,'vendor','packing_video',$3,$4)",
          [o.id, req.session.user.id, 'Packing video shared', '/api/orders/' + o.id + '/packing-video']);
        res.status(201).json({ ok: true, url: '/api/orders/' + o.id + '/packing-video' });
      } catch (e) {
        if (e.type === 'entity.too.large') return res.status(413).json({ error: 'Video is too large (max ' + Math.round(MAX_VIDEO_BYTES / 1048576) + ' MB)' });
        console.error(e); res.status(500).json({ error: 'Could not store the video' });
      }
    });

  app.get('/api/orders/:id/packing-video', signedIn, async (req, res) => {
    try {
      const o = await orderFor(req, req.params.id);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      const q = await pool.query('SELECT file_name,mime FROM order_videos WHERE order_id=$1 ORDER BY id DESC LIMIT 1', [o.id]);
      if (!q.rowCount) return res.status(404).json({ error: 'No packing video yet' });
      const file = path.join(UPLOAD_DIR, path.basename(q.rows[0].file_name));
      res.setHeader('Content-Type', q.rows[0].mime);
      res.setHeader('Cache-Control', 'private, no-store');
      res.sendFile(file, { headers: { 'Content-Type': q.rows[0].mime } }, (err) => {
        if (err && !res.headersSent) res.status(404).json({ error: 'Video file is no longer available' });
      });
    } catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: 'Could not load video' }); }
  });
}

// If the customer does not confirm the packing video within AUTO_CONFIRM_DAYS (default 3) of the order being
// marked packed, it is confirmed automatically so the tailor can dispatch. Recorded as a "system" event.
const AUTO_CONFIRM_DAYS = Number(process.env.AUTO_CONFIRM_DAYS || 3);

async function autoConfirmPacked(pool) {
  const cutoff = new Date(Date.now() - AUTO_CONFIRM_DAYS * 86400000);
  const due = await pool.query(
    `SELECT e.order_id, max(e.created_at) AS packed_at
     FROM order_events e JOIN orders o ON o.id=e.order_id
     WHERE o.status='packed' AND e.event_type='packed'
     GROUP BY e.order_id`);
  let n = 0;
  for (const row of due.rows) {
    if (new Date(row.packed_at) >= cutoff) continue;
    // The status guard makes this safe if the customer confirms at the same moment.
    const u = await pool.query("UPDATE orders SET status='confirmed' WHERE id=$1 AND status='packed' RETURNING id", [row.order_id]);
    if (!u.rowCount) continue;
    await pool.query("INSERT INTO order_events(order_id,actor_id,actor_role,event_type,note) VALUES($1,NULL,'system','review_confirmed',$2)",
      [row.order_id, 'Packing video auto-confirmed: no response within ' + AUTO_CONFIRM_DAYS + ' days']);
    n++;
  }
  return n;
}

function startAutoConfirm(pool) {
  const every = Number(process.env.AUTO_CONFIRM_SWEEP_MS || 3600000);
  const run = () => autoConfirmPacked(pool).then(n => { if (n) console.log('Auto-confirmed packing video on ' + n + ' order(s)'); })
    .catch(e => console.error('Auto-confirm sweep failed', e));
  run();
  setInterval(run, every).unref();
}

module.exports = { register, ensureSchema, startAutoConfirm, AUTO_CONFIRM_DAYS };
