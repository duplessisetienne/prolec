# Pro-Lec website

**Live:** https://prolecconstruction.co.za (since 2026-12-18)
**Preview:** https://duplessisetienne.github.io/prolec/ (noindex; the contact form does not work there)

Static site: plain HTML, Bootstrap 5.3 (CDN), Bootstrap Icons, one CSS file, one JS file and one PHP file for the contact form. No build step.

```
site/
  index.html  about.html  services.html  projects.html  contact.html  privacy.html
  send-enquiry.php       contact form handler (SMTP); settings come from GitHub secrets
  .htaccess              HTTPS + non-www redirects, caching, blocks enquiry-config.php
  favicon.ico  robots.txt  sitemap.xml
  assets/css/style.css   brand colours are the tokens at the top of the file
  assets/js/main.js      footer year, project filters, enquiry form
  assets/img/            logo, favicons, photos
```

Header and footer are repeated in every page. Change them in all six files.

After changing `style.css` or `main.js`, bump the `?v=` number on their links in all six pages so browsers fetch the new file instead of a cached copy.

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
| Real project photos | Service, project and about photos are CC0 stock placeholders in `assets/img/stock/` (credits in `CREDITS.md`). Swap the `src` of each `<img class="card-img">`. **Project photos should be Pro-Lec's real work**; stock photos there misrepresent the company. Compress to under ~300 KB. |
| Project titles, locations, descriptions | `projects.html` (see the comment above the grid) and the 4 recent projects on `index.html` |
| DKIM | HostAfrica support (see Email) |
| Transparent logo (optional) | `assets/img/logo.png` is keyed out of a black background and only works on dark backgrounds. A transparent PNG or true SVG from the designer would be cleaner. |
| Messenger link check | Messenger links use the page ID (`m.me/61589092294598`). If it doesn't open a chat with Pro-Lec, set a page username and update the 2 `m.me` links. |
| Privacy notice approval | `privacy.html`: standard POPIA wording, Pro-Lec to confirm |

When pages change, update their `<lastmod>` in `sitemap.xml`.
