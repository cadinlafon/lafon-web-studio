# Connecting domains (the "just add a DNS record" way)

Page Studio users connect a domain the way they would on Squarespace or Wix:

1. Type their domain.
2. Add **one CNAME record** at the company they bought it from (GoDaddy, Namecheap, Squarespace…).
3. Press **Check connection**. Page Studio verifies the domain, sets up HTTPS and puts the site live.

They never need a Cloudflare account and never change nameservers. Behind the scenes this uses
**Cloudflare for SaaS** on one domain you own. That needs a one-time setup, in Part 1.

---

## Part 1 — One-time setup (you, about 15 minutes)

These steps use **thelafarm.com**, which is already on your Cloudflare account. Every customer's CNAME will point at
`sites.thelafarm.com`. Customers see that name once, when they copy it into their DNS. You can use another domain on
your Cloudflare account instead: replace `thelafarm.com` everywhere below.

> **Heads-up:** `www.thelafarm.com` currently points at your farm app (`farm-ops-app.web.app`). Step 4 excludes it so the
> farm app keeps working.

### Step 1 — Turn on Cloudflare for SaaS

1. Go to <https://dash.cloudflare.com> and click **thelafarm.com**.
2. In the left menu open **SSL/TLS → Custom Hostnames**. (If you can't find it, search "Custom Hostnames" in the
   dashboard's search box.)
3. Click **Enable Cloudflare for SaaS** and follow the prompts. Cloudflare asks for a payment method. The first
   **100 custom hostnames are free**, then it's about $0.10 per domain per month. Check the current price on that
   screen before you confirm.

### Step 2 — Create the address customers point to

1. Still on thelafarm.com, open **DNS → Records → Add record**.
2. Fill in:
   - **Type:** `AAAA`
   - **Name:** `sites`
   - **IPv6 address:** `100::`
   - **Proxy status:** **Proxied** (orange cloud — this matters)
   - TTL: Auto
3. **Save.**

`100::` is a placeholder address. Requests never reach it, because the Worker answers first (Step 4).

### Step 3 — Set the fallback origin

1. Go back to **SSL/TLS → Custom Hostnames**.
2. Under **Fallback Origin**, enter `sites.thelafarm.com` and click **Add Fallback Origin**.
3. Wait until its status says **Active** (usually under a minute; refresh the page).

### Step 4 — Send that traffic to Page Studio

1. On thelafarm.com open **Workers Routes** (left menu; sometimes under **Workers & Pages → your domain**).
2. Click **Add route**:
   - **Route:** `*/*`
   - **Worker:** `lafon-page-studio`
   - Save.
3. Add two more routes that **exclude your own sites**, so the farm app and root domain aren't taken over:
   - **Route:** `www.thelafarm.com/*` — **Worker:** **None**. Save.
   - **Route:** `thelafarm.com/*` — **Worker:** **None**. Save.

   Cloudflare always uses the most specific route, so these two win over `*/*`. If you add more subdomains to
   thelafarm.com later, add a **None** route for each one too.

### Step 5 — Give the API token one more permission

1. Go to **My Profile → API Tokens** (top-right person icon → My Profile → API Tokens).
2. Find the token you made for Page Studio and click **Edit**.
3. Change **Zone → SSL and Certificates** from **Read** to **Edit**.
4. Make sure **Zone Resources** still includes thelafarm.com (for example, "All zones from an account"). Click
   **Continue to summary → Update token**.

Editing a token keeps the same token value, so you don't need to re-add it to the Worker.

### Step 6 — Send Claude the Zone ID

1. Open thelafarm.com's **Overview** page.
2. In the right column, under **API**, copy the **Zone ID** (32 letters and numbers).
3. Paste it to Claude. Claude sets `SAAS_ZONE_ID` and `SAAS_CNAME_TARGET = "sites.thelafarm.com"` in
   `worker/wrangler.toml`, redeploys the Worker and tests a real domain.

**Done when:** **Settings → Infrastructure** shows **Cloudflare for SaaS (CNAME domains)** with a green check.
The Domains wizard then defaults to the simple method.

---

## Part 2 — What your users do (every domain)

Users see all of this inside Page Studio. You can also send it as a help article.

1. **Domains → Add domain.** Type the domain, for example `mybakery.com`, choose which website it shows, and
   click **Continue**.
   - If they type the root domain (`mybakery.com`), Page Studio connects **`www.mybakery.com`** and helps them forward
     `mybakery.com` to it (see step 4).
   - Subdomains such as `shop.mybakery.com` connect directly.
2. **Add the record.** Page Studio detects where the domain's DNS is managed and shows steps for that company. The
   user can also pick from the **"My domain is at"** list. They add:

   | Type  | Host / Name | Value / Points to     | TTL     |
   |-------|-------------|-----------------------|---------|
   | CNAME | `www`       | `sites.thelafarm.com` | Default |

   If a `www` record already exists, they edit it or delete it first. Email records (MX, SPF and so on) are left
   alone, so email keeps working.
3. **Check connection.** The window checks on its own every 20 seconds while it's open. The user can also press
   **Check connection**. Progress shows as:
   **DNS record found → Domain verified → Secure (HTTPS) → Live.**
   Most domains go live within 5–15 minutes. Some providers take up to an hour.
   - If the record is missing or still points to an old host, the first step says exactly what's wrong in plain words.
4. **Forward the root domain** (only when they started with `mybakery.com`). Page Studio shows that provider's
   forwarding steps: forward `mybakery.com` to `https://www.mybakery.com` as a permanent (301) redirect. A last check
   turns green once it works.
5. Optional: **Make primary**, then republish, so canonical URLs and the sitemap use the new address.

**If it's stuck on "Verifying" for over an hour:** open **"Stuck on Verifying…"** in the domain window and add the
backup TXT records it shows. Some providers hide CNAME records behind their own proxy, and the TXT records let
Cloudflare verify another way.

**Removing a domain:** Domains → the domain → **Remove**. The user can then delete the CNAME at their provider.

---

## Providers with built-in guides

GoDaddy, Namecheap, Squarespace Domains (formerly Google Domains), Bluehost, HostGator, Hostinger, IONOS,
Porkbun, Cloudflare, Wix, Hover, Amazon Route 53, Network Solutions and DreamHost. Anything else gets generic steps.
The guides live in `src/shared/dnsProviders.ts`. Menu names at these companies change now and then, so update the
text there if a customer reports a difference.

## Limits to know

- **Root domains can't use the simple method by themselves.** No DNS provider allows a CNAME on the bare domain, and
  Cloudflare's fixed IP addresses for this are an Enterprise feature. That's why the wizard uses www plus forwarding.
  Users who want the bare domain as the address can pick **Advanced → Change nameservers**, the old method, which
  still works.
- **Wix and Route 53 have no simple forwarding.** Their guides explain the workaround.
- **Cost:** the first 100 connected domains are free on Cloudflare for SaaS, then roughly $0.10 per domain per month.
