# BRITL Multi-vendor Platform

## Modules
- Super Admin: platform metrics, vendor approvals, user status management and all-order visibility.
- Vendor: separate account, business profile, service catalogue, order list and order status workflow.
- Customer: registration, approved-vendor discovery, order requests and order tracking.

## Security
- Passwords hashed with bcrypt (12 rounds).
- Server-side PostgreSQL sessions; HTTP-only, SameSite=Lax cookies; Secure cookies in production.
- Role checks enforced on server routes, not only in the UI.
- Helmet security headers, request-size limit and API rate limiting.
- Vendor/customer self-registration cannot create an admin. Vendor accounts require admin approval.
- Audit log table for admin status changes.

## Deploy
Create a separate Render Node web service from this repository. Set DATABASE_URL to the new BRITL Neon database connection string, SESSION_SECRET to a long random secret, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD. Never reuse VEI credentials or its database. The current public landing-page service remains unchanged until the new platform is tested.

## Initial scope
This is a working foundation, not a payment gateway, production file-upload system, automated AI stylist, tax engine, or full booking calendar. Those integrations require separate setup and testing before accepting live customer payments or sensitive uploads.

## Find stylist: orders, chat, quotation and packing video
Customer page: `/find-stylist.html` (10 steps). Signed-in customers place real orders with approved tailors; everyone else sees a clearly labelled sample demo.

- Chat: `GET/POST /api/orders/:id/messages` (polled). Only the order's customer, its vendor and admins can read or write.
- Calls: `GET /api/orders/:id/call` returns an unguessable video-call room (meet.jit.si) and the other party's phone number.
- Charges: customer picks delivery speed; the tailor shares a quotation (`PATCH /api/vendor/orders/:id/quote`: stitching, fast-delivery, customization, pickup & drop); the customer approves it before the order proceeds.
- Packing video: the tailor uploads it in the vendor portal (`POST /api/vendor/orders/:id/packing-video`, MP4/WebM/MOV, `MAX_VIDEO_MB` default 60). An order cannot be marked **packed** without it. It is streamed only to the order's customer, vendor and admins.
- Stages: requested → accepted (customer approves quotation) → in_progress → packed (video uploaded) → confirmed (customer confirms the video, or it is auto-confirmed after `AUTO_CONFIRM_DAYS`, default 3, with no response) → dispatched (tailor can only dispatch after that) → delivered (customer confirms receipt).
- Customer add-ons and payment type: `POST /api/customer/orders/:id/preferences` (`speed`, `customizationNotes`, `paymentType`). Payment type is only recorded; there is no payment gateway.

**Video storage:** files are written to `UPLOAD_DIR` (default: the OS temp folder). On Render the container disk is wiped on every deploy, so attach a Render persistent disk and set `UPLOAD_DIR` to its mount path (for example `/var/data/uploads`) before relying on this in production.

## Showcase, PIN codes and customer terms

- **Boutique showcase** (`/showcase.html`): a browse-by-category product page. Vendors add their own products in the vendor portal, **My products** tab (name, category, who it is for, fabric, colour, starting price, a JPEG photo). Public API: `GET /api/showcase/products?category=&gender=&q=`, product photos at `GET /api/showcase/products/:id/image`. Vendor API: `GET/POST /api/vendor/products`, `DELETE /api/vendor/products/:id`. Products of suspended vendors are hidden. Items tagged SAMPLE on the page are demo listings built into the page; remove the `P` list in `showcase.html` when real vendors are live.
- **Service PIN codes**: vendors set the PIN codes they serve (vendor portal, Business profile, `PATCH /api/vendor/service-areas`). In Find stylist the customer enters address, city and PIN code and only tailors serving that PIN are listed (tailors with no PIN codes saved are shown to everyone).
- **Virtual try-on with AI fitment** (`tryon.js`) and the style engine (`style-engine.js`) are rule-based demo estimates, not a machine-learning model.
- **Customer terms** (`/policies.html`, also the customer portal **Terms & policies** tab): zero platform charges, delivery dates fixed by the vendor (BRITL does not interfere), free alteration within 10 days then charges apply. This is draft wording and needs review by your legal adviser.

## Go-live checklist (Render)

1. Create a managed Postgres database and set `DATABASE_URL` on the web service.
2. Set `BOOTSTRAP_ADMIN_EMAIL` and a strong `BOOTSTRAP_ADMIN_PASSWORD` (the first admin). `SESSION_SECRET` is generated for you.
3. Packing videos are stored on disk. `render.yaml` now mounts a 5 GB persistent disk at `/var/data` and sets `UPLOAD_DIR=/var/data/uploads`; this is a paid add-on on Render. Without it, videos disappear on every deploy.
4. Optional: `SMTP_*` and `APP_BASE_URL` for password-reset emails; `AUTO_CONFIRM_DAYS` (default 3) for the packing-video auto-confirm.
5. Server-side files (`server.js`, `orders-extra.js`, `package.json`, `render.yaml`, `*.md`) are blocked from being served as static files.
6. After deploy: register a test vendor and customer, approve the vendor in the admin portal, add a product, place an order, quote, approve, upload the packing video, confirm and dispatch.
7. The login buttons on the home page currently point to `https://vasundharapro.in/customer` and `/vendor`. Change them to your live domain if it differs.
8. Review `policies.html` (customer terms, vendor terms, refund, return, shipping, privacy, booking and cancellation) with your legal adviser; it is draft wording.
