# Pro-Lec website

**Live:** https://prolecconstruction.co.za (since 2026-12-18)
**Preview:** https://duplessisetienne.github.io/prolec/ (noindex; the contact form does not work there)

Static site: plain HTML, Bootstrap 5.3 (CDN), Bootstrap Icons, one CSS file, one JS file and a few PHP files for the contact and quote forms. No build step.

```
site/
  index.html  about.html  services.html  projects.html  contact.html  quote.html  privacy.html
  send-enquiry.php       contact form handler (SMTP); settings come from GitHub secrets
  send-quote.php         quote request handler: validates uploads, emails them with a calendar file
  mail-lib.php           shared SMTP/attachment code (blocked from direct web access)
  .user.ini              PHP upload limits for the quote form
  .htaccess              HTTPS + non-www redirects, caching, blocks enquiry-config.php / mail-lib.php
  favicon.ico  robots.txt  sitemap.xml
  assets/css/style.css   brand colours are the tokens at the top of the file
  assets/js/main.js      footer year, project filters, enquiry form, quote form (photo resizing, uploads)
  assets/img/            logo, favicons, photos
```

Header and footer are repeated in every page. Change them in all seven files.

After changing `style.css` or `main.js`, bump the `?v=` number on their links in all seven pages so browsers fetch the new file instead of a cached copy.

## Preview locally

```bash
python -m http.server 8080 --directory site
```

Then open http://localhost:8080. The contact form needs PHP and the SMTP settings, so it only works on the live site.

## Hosting

| | |
|---|---|
| Host | HostAfrica shared hosting, **DirectAdmin** panel: `https://prolecconstruction.co.za:2222` |
| Server | `da45.host-ww.net` (use this name for FTP and SMTP; its certificate matches it) |
| Web root | `/home/prolecco/domains/prolecconstruction.co.za/public_html` |
| Domain and DNS | `prolecconstruction.co.za`, HostAfrica nameservers (`dan1`–`dan4.host-ww.net`); records edited in DirectAdmin > DNS Management |
| SSL | Let's Encrypt for `prolecconstruction.co.za` + `*.prolecconstruction.co.za`, auto-renewed by DirectAdmin |
| Redirects | Done by `.htaccess` (`http` → `https`, `www` → bare domain, `/index.html` → `/`). Leave DirectAdmin's "Force SSL", "Force redirect" and HSTS **off** so the rules don't clash. |

### Email

| | |
|---|---|
| Mailbox | `info@prolecconstruction.co.za` (IMAP 993 SSL / SMTP 587 STARTTLS on `da45.host-ww.net`) |
| MX | `10 da45.host-ww.net.` |
| SPF | `v=spf1 +a +mx include:relay.mailchannels.net ~all` (outgoing mail relays via MailChannels; Gmail rejects it without SPF) |
| DKIM | Not available in the DirectAdmin panel; ask HostAfrica support to enable it |

**If the `info@` password changes, update the `SMTP_PASS` secret and redeploy**, or the contact form stops sending.

### Quote request form (`quote.html`)

- Required: name, phone, email, project address, description (no word limit). Optional: type of work, start, rooms/areas, dimensions, finishes, a link to files, and a preferred site visit (date + slot: weekday morning/afternoon or Saturday morning; tomorrow to 6 months ahead, no Sundays) with an optional second choice.
- Address: Google Maps Platform in Pro-Lec's own Google Cloud project. Suggestions as you type (Places API New, `AutocompleteSuggestion`, South Africa only, Western Cape first, 300 ms pause and 3+ characters), a map with a draggable pin (Maps JavaScript API, `AdvancedMarkerElement`) and naming a tapped or dragged pin (Geocoding API). Place Details asks only for `formattedAddress` and `location`, which keeps it in the Essentials tier; don't add fields like `displayName` (Pro tier). Nothing loads from Google until the address box is focused or "Use my location" is tapped. The lead email gets the address and a Google Maps link (pin coordinates if pinned); the .ics gets LOCATION and GEO.
- Google setup: the live deploy writes the `MAPS_KEY` and `MAPS_MAP_ID` repository secrets into `MAPS_KEY` and `MAP_ID` at the top of the address section in `assets/js/main.js` (never commit the key; the repo is public). While `MAPS_KEY` is the `YOUR_GOOGLE_MAPS_KEY` placeholder (or the key is refused, or Google is unreachable), the map and "Use my location" are hidden and the address is a plain required field. The key is public in the page by design: in Google Cloud restrict it to websites `https://prolecconstruction.co.za/*` and to those 3 APIs, set daily quotas, and keep the budget alert. Use a separate key restricted to `http://localhost:*/*` for local testing. Create a Map ID (JavaScript, vector) for `MAP_ID`; `DEMO_MAP_ID` is only for testing.
- Uploads: up to **10 files, 15 MB each, 40 MB in total**, PDF/JPG/PNG. The browser shrinks photos over 1.5 MB to 2000 px JPEG first. The server checks extension, detected type and real content (`%PDF-` header / readable image) and rejects anything else.
- **Files are never saved on the website**: they are read from PHP's temporary upload area straight into the email (POPIA). Larger files: customers paste a Google Drive/Dropbox/OneDrive/WeTransfer link.
- Each request gets a reference (`PL-YYMMDD-XXXX`). Pro-Lec gets one email with a fixed layout, the files and a tentative `.ics` calendar entry for the requested visit; the customer gets a receipt with the reference and requested slot (never a quote).
- Limits are set in three places that must agree: `send-quote.php` constants, `assets/js/main.js` constants, `.user.ini` (PHP: `upload_max_filesize` 16M, `post_max_size` 48M). After the first deploy, confirm HostAfrica applied `.user.ini` by sending a ~20 MB test; if it fails with "too large", set the same values in DirectAdmin > PHP settings.
- Spam: honeypot field, 1 request per minute and 5 per hour per connection.

### Analytics and cookie banner (Q-002 optional add-on)

- Google Analytics 4 is wired into `assets/js/main.js` but **off until a real measurement ID is set**: `var GA_ID = "G-XXXXXXXXXX";`. While it is the placeholder (and always on the GitHub Pages preview and localhost) there is no banner and nothing loads.
- To switch on: Pro-Lec creates the GA4 property with their own Google account (analytics.google.com) and adds ET Dev as Editor. Copy the measurement ID (Admin > Data streams > Web, `G-...`) into `GA_ID`, bump `?v=` on all pages, deploy.
- Visitors see an Accept / Reject banner. GA only loads after Accept; Reject (or no choice) loads nothing and deletes any `_ga` cookies. The choice is kept in the browser (localStorage) for 12 months. "Cookie settings" in every footer reopens the banner. Privacy notice: section `#cookies`.
- Events (no personal details are sent): `quote_request_submit` (work_type, files_attached, site_visit_requested), `contact_form_submit` (enquiry_type), `phone_tap` (phone_number = Pro-Lec's number tapped, page), `whatsapp_tap` (page).
- After the first events arrive, mark `quote_request_submit` and `contact_form_submit` as key events in GA4 (Admin > Events). Reading or explaining reports is not part of the work.

### Google

- Search Console: Domain property `prolecconstruction.co.za`, verified by a `google-site-verification` TXT record (don't delete it). Sitemap submitted.
- Google Business Profile: owned and managed by Pro-Lec.

## Deployment

Workflow: `.github/workflows/pages.yml`.

- **Preview:** every push to `main` that changes `site/` publishes to GitHub Pages (noindex, robots disallow).
- **Live:** run by hand: Actions > Deploy site > Run workflow > tick "Also publish to the live site". It writes `enquiry-config.php` from the secrets, then uploads `site/` over FTPS (`README.md` is not uploaded). Only changed files are sent.

Repository secrets (Settings > Secrets and variables > Actions > **Repository secrets**):

| Secret | Value |
|---|---|
| `FTP_SERVER` | `da45.host-ww.net` |
| `FTP_USERNAME`, `FTP_PASSWORD` | FTP account `deploy@prolecconstruction.co.za` (DirectAdmin > FTP Management; its home is the web root) |
| `FTP_DIR` | `./` |
| `SMTP_HOST` | `da45.host-ww.net` |
| `SMTP_PORT` | `587` |
| `SMTP_USER`, `SMTP_PASS` | `info@prolecconstruction.co.za` and its password |
| `ENQUIRY_TO` | where enquiries go (currently `info@prolecconstruction.co.za`; comma-separate several) |

To change where enquiries go: edit `ENQUIRY_TO`, then run the live deploy. No code change needed.

## Still to do

| Item | Where it goes |
|---|---|
| Quote form go-live | Built and tested locally on branch `feature/quote-form` (Q-002). After merge + live deploy: phone test with a detailed description, one PDF and two photos, then one without files; check `info@` has enough mailbox space. |
| Real project photos | Service, project and about photos are CC0 stock placeholders in `assets/img/stock/` (credits in `CREDITS.md`). Swap the `src` of each `<img class="card-img">`. **Project photos should be Pro-Lec's real work**; stock photos there misrepresent the company. Compress to under ~300 KB. |
| Project titles, locations, descriptions | `projects.html` (see the comment above the grid) and the 4 recent projects on `index.html` |
| DKIM | HostAfrica support (see Email) |
| Transparent logo (optional) | `assets/img/logo.png` is keyed out of a black background and only works on dark backgrounds. A transparent PNG or true SVG from the designer would be cleaner. |
| Messenger link check | Messenger links use the page ID (`m.me/61589092294598`). If it doesn't open a chat with Pro-Lec, set a page username and update the 2 `m.me` links. |
| Privacy notice approval | `privacy.html`: standard POPIA wording, Pro-Lec to confirm |

When pages change, update their `<lastmod>` in `sitemap.xml`.
