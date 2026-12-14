# LaFon Web Studio

**Build a website, connect your domain and list it.**

LaFon Web Studio (the app calls itself *LaFon Page Studio*) is a multi-website visual builder. You design pages in a drag-and-drop editor, publish them as fast static sites on Cloudflare's edge and connect domains you already own — without Wix, Squarespace or Webflow. Everything runs on free tiers.

| | |
|---|---|
| Editor | https://lafondevpages.web.app (Firebase Hosting) |
| API + site server | https://lafon-page-studio.cadinlafon.workers.dev (Cloudflare Worker) |
| Default site address | `https://lafon-page-studio.cadinlafon.workers.dev/s/<slug>/`, or your own domain |

**Quick start:** `npm install`, copy `.env.example` → `.env.local` and `worker/.dev.vars.example` → `worker/.dev.vars`, then run `npm run worker:dev` and `npm run dev` (http://localhost:5340). Full setup is in sections 2–5; deploying is in [section 7](#7-deploy-the-editor-app).

- **Editor app** — React + TypeScript + Vite + Tailwind + Puck (open-source visual editor), Firebase Auth + Firestore.
- **Edge Worker** — one Cloudflare Worker (https://lafon-page-studio.cadinlafon.workers.dev) that is both the private API (publishing, uploads, domains, previews) and the web server for every published website. Published sites live in Workers KV (free, no card); uploaded media lives in Backblaze B2.
- **Published sites** — plain static HTML/CSS rendered at publish time. No JavaScript is required for menus, FAQ, forms or analytics. They never depend on the editor being online.

```
┌──────────────────────┐   Firebase Auth ID token   ┌───────────────────────────┐
│ Editor app (SPA)     │ ─────────────────────────▶ │ Worker  /api/*            │
│ Firebase Hosting     │                            │  publish · rollback       │
│ Firestore (rules)    │ ◀── live data ──────────── │  uploads · domains        │
└──────────────────────┘                            │  previews · export        │
                                                    │ Worker  (any other host)  │
   visitors ──────── https://yourdomain.com ──────▶ │  serves sites from KV     │
                                                    │  forms · password pages   │
                                                    │  analytics (no cookies)   │
                                                    └─────────┬─────────────────┘
                                                              │ KV: sites/, routes/ · B2: media/
                                                              │ Firestore REST (service account)
```

---

## 1. What it does

| Area | What you get |
|---|---|
| Dashboard | Website cards with live thumbnails, URL, domain, status (Draft / Publishing / Published / Failed / Archived), last edited & published, edit / preview / settings / duplicate / archive / delete (typed confirmation). Search and status filter. |
| Editor | Fullscreen editor: undo/redo, page switcher, desktop/tablet/mobile canvas, autosave indicator + manual save (⌘S), preview, publish. Left rail: Add components, Layers (rename / hide / lock / reorder / duplicate / delete), Pages, Reusable components, Assets, History (named versions + restore). Right: content fields + responsive style panel. Inline text editing on the canvas. |
| Components | Section, Container, Columns (1–4, stacking rules), Grid, Spacer, Divider, Heading, Paragraph, Rich text, Button, List, Icon, Image (focal point, aspect, link, srcset), Gallery, Video (YouTube/Vimeo/Loom/upload), Header (CSS-only mobile menu), Navigation bar, Hero (3 layouts), Features, Call to action, Testimonials, Pricing, FAQ (accordion), Statistics, Logos, Social links, Footer, Contact form, Signup form, Custom HTML, Linked reusable component. |
| Styling | Per component and per device (desktop / tablet ≤1023px / mobile ≤639px): width, max width, min height, alignment, columns, gap, visibility, padding, margin, font, size, weight, line height, letter spacing, case, color, background color/gradient/image/overlay, border, radius, shadow, opacity. Site-wide theme: colors, fonts (incl. uploaded fonts), radius, content width. |
| Pages | Multiple pages, URL slugs, homepage, reorder, duplicate, per-page SEO + social image, noindex, password protection, custom 404 page. |
| Reusable components | Save any component; insert **linked** (updates everywhere on next publish) or as an **independent copy**; edit, rename, duplicate, delete. Shared across all websites in a workspace. |
| Templates | 10 starters (portfolio, SaaS, startup, business, product launch, agency, service business, coming soon, contact, one-page) + save any site as your own template. |
| Assets | Uploads go through the Worker → Backblaze B2 (private bucket, served and edge-cached by the Worker at `/media/…`; falls back to R2 if B2 isn't configured). Type detection by file signature, size limits, SVG security checks, client-side resize to WebP + 800px variant, crop tool, rename, per-site or global, delete. |
| Publishing | Validates, renders every page to static HTML, writes an immutable deployment to R2, verifies it, then flips a pointer — the old version stays live until the new one is complete. Deployment history with instant rollback (last 10 kept). ZIP export. Draft preview links that expire and can be revoked. |
| Domains | Bluehost-friendly wizard: inspects live DNS, detects email records (MX/SPF/DMARC + DKIM reminder), adds the domain to Cloudflare (importing existing records), shows exact nameserver steps, compares Bluehost vs Cloudflare records so nothing is lost, attaches the hostname to the Worker (automatic HTTPS), primary-domain redirects, reassign, remove. Optional CNAME mode via Cloudflare for SaaS. |
| Forms | Contact/signup forms work without JavaScript. Server-side validation against the published schema, honeypot, rate limiting, link-spam heuristic, submissions inbox with read/archive/spam, CSV export. |
| SEO | Title, description, canonical, Open Graph, Twitter card, favicon, JSON-LD, sitemap.xml, robots.txt, redirects (301/302), noindex — all in the static HTML. |
| Analytics | Server-side page views, approximate unique visitors (daily-rotating salted hash, nothing stored about the visitor), referrers, devices, popular pages, 7/30/90-day views. Bots filtered. Can be turned off per site. |
| Building blocks | Embeds (YouTube, Spotify, Google Maps, Calendly and more), freeze a block across pages (shared headers/footers), groups, an Elements panel, a Draw panel, pop-ups, and custom forms with your own fields. |
| AI agent | An in-editor assistant that can build and edit pages, running on free OpenRouter models (it picks the strongest current free model and skips gated ones). Needs `OPENROUTER_API_KEY` on the Worker. |
| Team | Google sign-in. Workspaces with Owner / Admin / Editor / Viewer roles. Invitations by Google email address (no email service needed). Enforced by Firestore rules and by the Worker. Audit log of administrative actions. |

---

## 2. Required software

- Node.js 20+ (developed on Node 26) and npm
- Firebase CLI (`npm i -g firebase-tools`) — and Java 17+ for the local emulators
- A Cloudflare account (free plan is enough). Wrangler is included as a dev dependency.
- A Firebase project (Spark/free plan is enough to start)

## 3. Install

```bash
cd lafon-page-studio
npm install
```

## 4. Run locally

The app uses the real Firebase project configured in `.env.local` (currently `farm-ops-app`). The Worker runs locally with simulated R2.

1. Create `worker/.dev.vars` from `worker/.dev.vars.example` and set `SESSION_SECRET` to a random string.
2. Give the local Worker access to Firestore: Firebase console → Project settings → **Service accounts** → **Generate new private key**, then:
   ```bash
   node scripts/set-service-account.mjs ~/Downloads/<downloaded-key>.json
   ```
3. In two terminals:
   ```bash
   npm run worker:dev
   ```
   ```bash
   npm run dev
   ```

Open http://localhost:5340 and click **Continue with Google**. Published sites appear at `http://127.0.0.1:8787/s/<site-slug>/`.

**Optional — fully offline with the Firebase emulators:** set `VITE_USE_EMULATORS=true` in `.env.local` and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` + `AUTH_EMULATOR=true` in `worker/.dev.vars`, run `npm run emulators`, and create fake Google accounts with `node scripts/seed-emulator.mjs`. The rules tests always use the emulator:

```bash
npm test
```

## 5. Configure Firebase (production)

1. Create a project at https://console.firebase.google.com (Spark plan is fine).
2. **Authentication → Sign-in method →** enable **Google** (it is the only sign-in method the app offers). Add your editor domain (e.g. the Cloudflare Pages URL and any custom domain) under *Settings → Authorized domains*, or the Google popup will be rejected.
3. **Firestore Database →** create it (production mode, a region near you).
4. **Project settings → Your apps →** add a Web app and copy the config into `.env.local`:
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` (public by design; security comes from the rules).
5. Point the CLI at it and deploy rules + indexes:
   ```bash
   firebase use --add
   ```
   ```bash
   npm run deploy:rules
   ```
6. **Service account for the Worker:** Google Cloud console → IAM → Service accounts → create one with role **Cloud Datastore User** → Keys → Add key (JSON). Keep the file private; it becomes the `FIREBASE_SERVICE_ACCOUNT` secret below.

## 6. Configure Cloudflare and R2

1. Published sites are stored in a Workers KV namespace (free, no card). It already exists and is bound as `SITES` in `worker/wrangler.toml`; to recreate it on another account run `npx wrangler kv namespace create lafon-page-studio-sites` and paste the new id. (R2 is still supported: see the commented block in `wrangler.toml`.)
2. Edit `worker/wrangler.toml` `[vars]`:
   - `FIREBASE_PROJECT_ID` — your project id
   - `PUBLIC_BASE_URL` / `API_HOST` — the Worker's address, e.g. `https://lafon-page-studio.<your-subdomain>.workers.dev` and `lafon-page-studio.<your-subdomain>.workers.dev` (or a custom API host such as `studio-api.example.com`)
   - `ALLOWED_ORIGINS` — the editor's URL(s), e.g. `https://studio.example.com`
   - clear `FIRESTORE_EMULATOR_HOST` and set `AUTH_EMULATOR = "false"`
3. Create a **least-privilege API token** (My Profile → API Tokens → Create custom token), scoped to your account:
   - Account → *Workers Scripts: Edit* (custom domains)
   - Zone → *Zone: Edit* (to add a domain's zone), *DNS: Edit*, *SSL and Certificates: Read*
   - (CNAME mode only) *SSL and Certificates: Edit* on the SaaS zone
4. Set secrets (from the `worker/` folder):
   ```bash
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT
   ```
   ```bash
   npx wrangler secret put CLOUDFLARE_API_TOKEN
   ```
   ```bash
   npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
   ```
   ```bash
   npx wrangler secret put SESSION_SECRET
   ```
   (`SESSION_SECRET`: e.g. the output of `openssl rand -hex 32`; the service account JSON pasted as one line.)
5. Backblaze B2 for media (see section 6b), then deploy the Worker with `npm run worker:deploy`, then check `https://<worker>/api/health`.

No R2 access keys are created or stored anywhere: the Worker uses an R2 *binding*.

## 6b. Configure Backblaze B2 (media storage)

Uploaded images, video, fonts and PDFs are stored in the private B2 bucket `lafon-pages` (endpoint `s3.us-west-004.backblazeb2.com`, set in `worker/wrangler.toml`). Browsers never talk to B2: the Worker signs requests with an application key and serves files from `/media/…`, caching them at Cloudflare's edge.

1. Backblaze → **Application Keys → Add a New Application Key**: name `lafon-page-studio`, **Allow access to bucket: lafon-pages** only, **Type of access: Read and Write**, leave file-name prefix and duration empty. Copy the **keyID** and **applicationKey** (the key is shown only once).
2. Bucket **Lifecycle Settings → Keep only the last version of the file**, so deleting an asset actually frees storage.
3. Keep the bucket **Private** and leave CORS off — nothing needs them.
4. Local: put the two values in `worker/.dev.vars` as `B2_KEY_ID` and `B2_APPLICATION_KEY`, restart `npm run worker:dev`, and check Settings → Infrastructure shows “Media storage (Backblaze B2)” as on. Deployed Worker:
   ```bash
   npx wrangler secret put B2_KEY_ID
   ```
   ```bash
   npx wrangler secret put B2_APPLICATION_KEY
   ```

## 7. Deploy the editor app

The editor is hosted on Firebase Hosting, site **`lafondevpages`** in the `farm-ops-app` project → https://lafondevpages.web.app. The production build reads `VITE_API_URL` from `.env.production` (the deployed Worker, `https://lafon-page-studio.cadinlafon.workers.dev`).

```bash
npm run deploy:app
```

**Deploy the Worker** with `npm run worker:deploy` (it runs `wrangler deploy` inside `worker/`). Never run `npx wrangler deploy` from the repo root: that deploys a Worker version without its secrets. After a Worker deploy, open `/api/health` (or Settings → Infrastructure) and check that every feature is green.

That builds and deploys only the `lafondevpages` site (the project's other Hosting sites are untouched). The editor's origin must be listed in `ALLOWED_ORIGINS` in `worker/wrangler.toml` (already done for `lafondevpages.web.app`) and in Firebase → Authentication → Settings → **Authorized domains**.

## 8. Publish a website

1. Dashboard → **Create website** → pick a template.
2. Edit in the editor — changes save automatically (watch the indicator; ⌘S saves immediately).
3. Click **Publish** (Admins/Owners). The site is live at `https://<worker>/s/<slug>/`, or at its domain once connected.
4. **Publishing tab**: deployment history, **Roll back**, **Export ZIP**, **Preview links**, **Unpublish**.

## 9. Connect a Bluehost domain

You keep Bluehost as the registrar. Recommended path (**Cloudflare-managed DNS**, works for `example.com` and `www.example.com`):

1. Domains → **Add domain** → enter `example.com`, pick the website. The wizard shows current nameservers, where the site currently points, and any **email records** (MX/SPF/DMARC).
2. Click **Add example.com to Cloudflare**. Cloudflare imports existing DNS records. The dialog lists any live record that is *missing* in Cloudflare — add those in the Cloudflare dashboard first. DKIM records (`*._domainkey`) can't be discovered automatically: copy them from Bluehost → Domains → DNS.
3. In Bluehost: **Domains → your domain → DNS/Nameservers → Custom nameservers**, replace `ns1/ns2.bluehost.com` with the two Cloudflare nameservers shown. Save.
4. Back in Page Studio click **Check now** (repeat after propagation — minutes to 24–48h). When the zone is active, the Worker attaches the hostname (Workers Custom Domain), Cloudflare issues the certificate, and the domain is marked **Connected**. If a record for that hostname still points at Bluehost hosting, you're asked before it is replaced; MX/TXT records are never touched.
5. Add `www.example.com` the same way and mark your preferred one **Primary** — the other redirects to it. Republish so canonical URLs and the sitemap use the domain.

**Alternative: keep DNS at Bluehost (CNAME)** — only for subdomains like `www.example.com`; root domains can't be a CNAME at Bluehost. Requires Cloudflare for SaaS on a zone you already have on Cloudflare (see costs): set `SAAS_ZONE_ID` and `SAAS_CNAME_TARGET` (a proxied hostname on that zone routed to this Worker, e.g. `sites.yourdomain.com` with a Worker route `*/*` on that zone). The wizard then shows the CNAME + TXT validation records to add in Bluehost.

Safety: a hostname can only be registered once in the app (the Firestore id *is* the hostname), domain records are server-write-only, and attaching requires control of the DNS (nameservers or TXT validation), so a domain can't be pointed at someone else's site.

## 10. Collaborators

Team → invite a Google email address with a role. Share the editor URL; they click **Continue with Google** with that account and accept the invitation on first sign-in.

| | Owner | Admin | Editor | Viewer |
|---|---|---|---|---|
| View sites, previews, submissions, analytics | ✓ | ✓ | ✓ | ✓ |
| Edit pages, upload assets, save versions, preview links, export | ✓ | ✓ | ✓ | |
| Create/duplicate/archive sites, pages, settings, templates, **publish**, rollback | ✓ | ✓ | | |
| Delete websites, domains, members & roles, audit log | ✓ | | | |

## 11. Troubleshooting

| Symptom | Fix |
|---|---|
| “Can’t reach the Page Studio API” | Worker not running/deployed, or `VITE_API_URL` wrong. Check `/api/health`. |
| API calls fail with CORS errors | Add the editor origin to `ALLOWED_ORIGINS` and redeploy the Worker. |
| “Firestore index required” | Run `npm run deploy:rules` (deploys `firestore.indexes.json`) and wait for indexes to build. |
| “FIREBASE_SERVICE_ACCOUNT secret is not configured” | Set the secret (section 6). |
| Publish fails with a validation message | Fix the named page (slug, homepage, duplicate URL) and publish again; the previous version stays live. |
| Domain stuck on “Awaiting nameservers” | Confirm Bluehost shows only the two Cloudflare nameservers (`dig NS example.com +short`). Propagation can take up to 48h. |
| “Cloudflare already has A example.com → …” | That record serves the old Bluehost site. Use “Replace that record and connect” when ready. |
| HTTPS “pending” | Certificates usually issue within minutes after connecting; click Check now again. |
| Email stopped after switching nameservers | A mail record was missing in Cloudflare — copy MX/TXT/DKIM from Bluehost into Cloudflare DNS. |
| “auth/unauthorized-domain” on sign-in | Add the editor’s domain under Firebase Authentication → Settings → Authorized domains. |
| Google popup closes immediately or is blocked | Allow popups for the editor; if the browser blocks them the app falls back to a full-page redirect. |
| Save shows “Conflict” | The page was saved elsewhere. Choose “Load their version” or “Keep mine”. Local edits are kept in the browser until resolved. |
| Local Worker: “requires compatibility date …” | Use the project’s wrangler (`npm run worker:dev`), not an older global install. |

## 12. Free tiers and limits

| Service | Free allowance (check current pricing pages) | How this app uses it |
|---|---|---|
| Cloudflare Workers (Free) | 100,000 requests/day, 10 ms CPU per request, 3 MB bundle | Every page view, media request and API call is one request. Publishing a large site is CPU-heavier; if you hit limits, Workers Paid ($5/mo) raises them. Bundle is ~0.8 MB (159 KB gzipped). |
| Cloudflare Workers KV | 1 GB storage, 100,000 reads/day, 1,000 writes (incl. deletes)/day, 1,000 lists/day — no card | Published sites. A page view ≈ 2–3 reads (edge-cached). A publish ≈ 1 write per page + ~6, plus the same again when the oldest deployment is pruned — roughly 25–50 publishes/day fit in the free tier. New publishes/rollbacks reach every Cloudflare location within ~60 s. |
| Backblaze B2 | First 10 GB storage free (then ~$6/TB/month); free egress up to 3× stored data, and free to Cloudflare under the Bandwidth Alliance; uploads free; 2,500 free download/list transactions per day | Media files. The Worker caches media at the edge, so repeat views don't count against B2 transactions. |
| Cloudflare Pages | Unlimited static requests, 500 builds/month | Hosts the editor app (direct upload). |
| Workers Custom Domains + certificates | Free | One per connected hostname; zone must be on your Cloudflare account. |
| Workers Rate Limiting binding | Free | Form and password-attempt limiting (per Cloudflare location). |
| Firebase Auth | Google sign-in free | Editors only — site visitors never touch Auth. |
| Firestore (Spark) | 1 GiB, 50k reads / 20k writes / 20k deletes per day | Editor usage, ~1 write per published page view (analytics) and per form submission. Sites with >~15k views/day would exceed free writes — turn analytics off for that site or move to Blaze (pay-as-you-go). |

**Optional features that can cost money:** Cloudflare for SaaS (CNAME mode only — check current plan requirements; the recommended nameserver method doesn't need it), Workers Paid if you outgrow the free limits, Firebase Blaze if analytics/forms exceed Spark quotas. Domains stay paid at Bluehost as before. No paid AI, editor or website-builder service is used.

## 13. Project layout

```
src/
  app/            router, auth + workspace context
  components/     UI kit (shadcn-style), app shell, website cards/dialogs
  editor/         Puck editor page, custom fields (style, asset, link, icon…), layers, autosave
  pages/          Dashboard, Websites, Website detail (pages/settings/publishing/forms/analytics),
                  Templates, Assets, Domains, Team, Settings
  services/       Firestore + API calls
  shared/         ← used by BOTH the editor and the Worker
    blocks/       component library (fields + render)
    render.tsx    page → static HTML document, sitemap, robots, link resolution
    style.ts      responsive style system → scoped CSS
    sanitize.ts   rich-text/URL/CSS sanitizers
    templates/    starter templates
worker/src/       API router, ID-token verification, Firestore REST, publishing, site server,
                  forms, assets, domains (Cloudflare API), previews, zip export
firestore.rules   security rules (tested in tests/rules)
```

## 14. Technical decisions

- **One Worker + R2 instead of one Cloudflare Pages project per site.** Pages projects have per-account limits and need an upload per site; a single Worker serving immutable deployments from R2 gives atomic publishes, instant rollback and unlimited sites on the free tier. Custom domains use Workers Custom Domains (free) with zones on your own account; Cloudflare for SaaS is only needed for the optional CNAME mode.
- **Rendering is shared code.** The same React components render in the editor canvas and to static HTML in the Worker, so what you see is what's published.
- **Page content is stored as a JSON string** (`contentJson`) to avoid Firestore's nested-array limit; the 1 MiB document limit caps a page at ~900 KB of structure (images are URLs, not data).
- **Optimistic concurrency**: every save carries a revision; Firestore rules require `revision == previous + 1`, so stale tabs can't overwrite newer content.
- **Custom code isolation**: custom HTML in the editor always renders in a sandboxed iframe without same-origin access; custom CSS/JS/head HTML only exist in published output, which is served from a different origin than the editor.
- **Password-protected pages** are stored outside the public path and served only after a PBKDF2 check (100k iterations — the Workers maximum) with an HMAC-signed, HttpOnly cookie scoped to that page.

## 15. Known limitations

- Domain flows (zone creation, custom-domain attach, certificates, SaaS hostnames) are implemented against the documented Cloudflare API but were **not exercised against a live Cloudflare account** during development — try them with a spare domain first.
- In default URL mode (`/s/<slug>/`) all sites share the Worker's origin; connect a custom domain for full isolation between sites that use custom JavaScript.
- Analytics visitor counts are approximate (de-duplicated per Cloudflare location per day).
- Exported ZIPs exclude password-protected pages; exported forms still post to the Page Studio server.
- Apex-domain detection covers common suffixes (`.com`, `.co.uk`, …), not the full public-suffix list.
