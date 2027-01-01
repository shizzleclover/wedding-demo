# Toluwanimi & Olanrewaju wedding site

Plain HTML pages plus a few small Vercel functions. Everything lives in this one folder.

| Page | What it is |
|---|---|
| `index.html` | The invitation (envelope, 3D table, details, story, gifts) |
| `rsvp.html` | RSVP form, real QR entry pass, "Save pass image", find my pass |
| `gate.html` | Usher check-in: scans passes with the phone camera (PIN protected) |
| `admin.html` | Guest list, counts, check in / revoke / delete, seat limit, CSV export (password protected) |

`api/` holds the backend (`rsvp`, `find`, `public`, `gate`, `admin`), using MongoDB.
`vendor/` holds the QR generator (MIT) and QR scanner (Apache-2.0).

## Run locally
    node dev-server.js
Open http://localhost:3000. With no database set, it uses a temporary in-memory store,
admin password and gate PIN `password`.

To use the real database locally:
    npm install
    MONGODB_URI="..." ADMIN_PASSWORD="..." GATE_PIN="..." node dev-server.js

## Deploy to Vercel
1. MongoDB Atlas (free): create a cluster, add a database user, and under Network Access allow
   `0.0.0.0/0` (Vercel has no fixed IP). Copy the connection string.
2. Push this folder to GitHub, then in Vercel: Add New > Project > import the repo.
   Framework preset: Other. No build command.
3. In the Vercel project: Settings > Environment Variables:
   - `MONGODB_URI`     the Atlas connection string
   - `ADMIN_PASSWORD`  password for admin.html
   - `GATE_PIN`        PIN the ushers type on gate.html
   - `SEAT_LIMIT`      optional, default 500 (can also be changed in admin.html)
4. Redeploy. The admin and gate pages refuse to work until those variables are set.

## Notes
- One RSVP per phone number. RSVPing again with the same number updates it and keeps the same pass.
- A pass works once at the gate. A second scan shows "Already checked in" with the time.
- Revoking a guest in admin stops their pass and their "find my pass".
- The camera needs https (Vercel gives you that) or localhost.
- Photos: `photos/couple-*.jpg` are painted onto the prints on the 3D table (list in `PICS` in index.html).

## Approval and email (Resend)

New "yes" RSVPs wait for approval. The couple gets an email for each one, approves it on the admin page, and the guest is emailed their QR pass.

Vercel environment variables:
- `RESEND_API_KEY`: from resend.com
- `COUPLE_EMAIL`: who gets the "new RSVP" emails (comma separated for more than one)
- `RESEND_FROM`: e.g. `Tolu & Lanre <rsvp@toluandlanre.site>` once the domain is verified in Resend
- `SITE_URL`: `https://toluandlanre.site`

Until the domain is verified in Resend, it can only send to the Resend account's own email address.
