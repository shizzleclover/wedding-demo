# Lorem & Ipsum wedding invitation

Plain HTML/JS, no build step.

- index.html   the invitation (envelope intro, 3D flat-lay table, events, aso-ebi, story, RSVP, gifts)
- rsvp.html    RSVP form, find-my-pass, 3D entry pass
- gate.html    usher check-in screen (demo data)
- three.min.js three.js r149, loaded locally by index.html

## Run locally
Serve the folder (fonts and textures need http, not file://):
    npx serve .        # or: python3 -m http.server 8080

## Deploy (free)
Cloudflare Pages: Create project > Direct upload > drag this folder in.
Netlify: app.netlify.com/drop > drag this folder in.
Add the couple's domain in the dashboard afterwards.

## Things to fill in
- index.html: `const WEDDING = ''` -> e.g. '2027-04-17T10:00:00+01:00' to start the countdown
- Names, dates, venues, account details: search for "Lorem", "Ipsum", "Dolor", "0123"
- Events list: the EVENTS array in index.html
- Dummy photos are drawn in code (photo() in index.html). To use real photos, load images
  with THREE.TextureLoader and pass them to flat(...) in place of photo(i, pol).
- RSVP and gate are front-end only for now; they need a backend (e.g. Supabase) to store
  RSVPs, issue unique codes and validate scans.
