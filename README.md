# BRITL website and platform

Brand line: **BRITL — Your Fabric. Your Tailor. Brought to Life.**

## Deployment layout

The repository is connected to two Render services:

- `britil-website`: static customer website.
- `britil-platform`: Node.js / Express application, database-backed account and marketplace APIs, and the platform pages.

The Express application serves static files from the repository root. Therefore the customer website can also be served from the Express service root, with the platform available at `/platform` and APIs at `/api`. Customer-facing sign-in links use the same host via the relative `/platform` path.

For a single-domain deployment, configure `vasundharapro.in` as a custom domain on the `britil-platform` Render web service and point the domain DNS records to the values Render provides. This repository change does not itself alter DNS or attach a custom domain.

## Website features

Boutique showcase, Find Stylist, Suggest Me style brief, tailor / boutique partner interest, appointment request, policies, grievance form, contact, testimonials/reviews section, and customer support links.

## Form behaviour and current limitations

- Partner interest, appointment requests, reviews, grievances, and general enquiries open a prefilled WhatsApp message to the published BRITL contact number. The visitor must review and press Send in WhatsApp; the website does not claim the request was submitted before that action.
- The style brief is generated locally in the browser and can be copied. It is not an AI recommendation service.
- WhatsApp messages are not automatically saved to the BRITL database.
- Appointment requests are not yet connected to a selected approved tailor, live availability, or a database booking record.
- Public tailor directory search and live profile filtering still require approved vendor directory data and a public API.
- Payments, automated notifications, identity verification, and AI fabric-image analysis are not implemented in the customer website.

## Local development

1. Clone this repository.
2. Install dependencies with `npm install`.
3. Configure the required environment variables for the Express platform and database.
4. Start the platform with `npm start`.
5. Open `http://localhost:3000` (or the configured `PORT`).

Do not commit secrets or production credentials to this repository.
