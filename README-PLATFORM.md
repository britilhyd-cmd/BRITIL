# BRITIL Multi-vendor Platform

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
Create a separate Render Node web service from this repository. Set DATABASE_URL to the new BRITIL Neon database connection string, SESSION_SECRET to a long random secret, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD. Never reuse VEI credentials or its database. The current public landing-page service remains unchanged until the new platform is tested.

## Initial scope
This is a working foundation, not a payment gateway, production file-upload system, automated AI stylist, tax engine, or full booking calendar. Those integrations require separate setup and testing before accepting live customer payments or sensitive uploads.
