# Gift-List Workbench: team handoff

**Product AI holiday shopping hackathon, Dec 6, 2026.** Code freeze 4:00 PM Pacific. The demo is 2.5 minutes plus 1.5 minutes of Q&A, and the demo link goes in the shared queue by 4:00 PM.

**Pitch:** the right gift, with receipts. Pay less only where it's proven.

**What it does:** opens a real MyRegistry gift list (Children's Action Network SantaCAN, Los Angeles, list 379873). For each gift it checks the category against the **Axioms** truth tools, then shows **SimplyCodes'** dated record for the gift's store and click-to-reveal verified codes with a checkout link. Every MCP call shows up live in a log at the bottom of the screen.

> **Keys:** this repo is public. Never put a key in any file that git tracks, in an issue, or in chat. Each teammate uses their own event key. Put it in your shell or in `.env`, which git ignores.

---

## 1. Run it (2 minutes)

```bash
git clone https://github.com/SenquaSteve/ProductAi-SimplyCodes.git
cd ProductAi-SimplyCodes
git checkout claude/project-thread-yotlsk   # until the PR is merged
```

Give it your own key, using **one** of these:

```bash
export AXIOMS_API_KEY=ax_live_...          # this shell only
```
```bash
echo 'AXIOMS_API_KEY=ax_live_...' > .env    # this folder; .env is git-ignored
```

Start it (Node 20 or newer, no npm install needed, no dependencies):

```bash
npm start            # http://localhost:3000
```

The top right says **● Axioms key loaded** when the key is picked up. Without a key, MyRegistry still works and the Axioms and SimplyCodes cards say "unauthorized" plainly.

**Before the demo, warm the caches** (makes no promo lookups, so it's safe to run often):

```bash
node scripts/prewarm.mjs
```

It grades each demo claim so it answers instantly on stage. It also records each store's SimplyCodes verification and prints which stores have proven codes. **Pick the demo gift from a store that prints `VERIFIED_OK` with `working` above 0.**

---

## 2. The demo flow (what judges see)

| Step | Screen | MCP call | Server |
|---|---|---|---|
| 1 | Gift list loads, 68 available gifts, "Axioms-covered" filter on | `get_registry`, `list_gifts_registry` | MyRegistry |
| 2 | Click a gift; the exact store appears (e.g. `dsw.com`) | none (follows MyRegistry's `giftUrl` redirect) | — |
| 3 | "Is it the right gift?" shows 2 to 3 research laws with forged or probable tier badges, plus one trap | `axioms_consult` | Axioms truth |
| 4 | "Check claim" grades a marketing claim (verified, failed, not settled…) | `axioms_check` | Axioms truth |
| 5 | "Can it cost less?" says "Verified by SimplyCodes, last tested <date>", with tested, working, rate and verdict | `get_merchant_verification` (free) | SimplyCodes |
| 6 | "Show verified codes" lists offers in SimplyCodes' order, each with success rate, tests and last-verified date, plus "Reveal code" and "Go to checkout" buttons | `axioms_resolve_checkout` (**uses 1 promo lookup**) | SimplyCodes |

### 2.5-minute script

1. **(15s)** "Gift lists tell you what someone wants, not whether it's a good pick or whether that coupon is real."
2. **(30s)** The SantaCAN list is already open: a real Los Angeles charity toy drive, read live from MyRegistry. Point at the call log at the bottom.
3. **(45s)** Click the **New Balance Fresh Foam running shoe** (dsw.com). Show the Axioms running-shoe laws and their tiers. Click **Check claim** on "More cushioning reduces injury risk" and read out the plain-truth answer.
4. **(45s)** The SimplyCodes card: "Verified by SimplyCodes, N codes tested, M working, last tested <date>." Click **Show verified codes**, then **Reveal code**, then **Go to checkout**.
5. **(15s)** The trust beat: click a gift whose store has no proof. "No proof, no promise. We don't show a code we can't back."

Switch to a different footwear or electronics gift in step 3 if the prewarm shows its store has better SimplyCodes proof.

### How this maps to judging

- **Live MCP craft (30):** three servers, eight tools, all live, every call visible in the log with arguments and latency. Real MCP protocol (initialize, session id, one request per call), not a REST wrapper.
- **Shopper utility (30):** a real gift list, an honest "is it a good pick", then a verified way to pay less, in one screen.
- **Trust and evidence (25):** names SimplyCodes with the date, shows tested and working counts, shows evidence tiers for every law, says "not covered" or "no proof" plainly, and never shows a savings dollar amount.
- **Polish (15):** one clean page; a cached fallback (labelled with its time) if the venue network drops.

---

## 3. How it's built

```
server.mjs          Node http server (no deps). API routes + static page. Reads AXIOMS_API_KEY.
lib/mcp.mjs         ~150-line streamable-HTTP MCP client: initialize → session id →
                    notifications/initialized → tools/call. Retries rate_limited once after
                    retry_after. Keeps the live call log.
lib/gifts.mjs       The two bridges: gift → exact store domain, gift title → Axioms topic.
public/index.html   The whole UI (vanilla JS).
scripts/prewarm.mjs Rehearsal helper (no promo lookups).
.cache/             Last good answer per call (git-ignored). Fallback + promo-cap guard.
```

API routes (all GET unless noted): `/api/status`, `/api/registry?id=`, `/api/search?q=`, `/api/domain?giftId=`, `/api/truth?topic=&question=`, `/api/check?claim=` or `?checkId=`, `/api/store?domain=`, `/api/codes?domain=[&fresh=1]`, `POST /api/report`, `/api/log`.

### The three servers

| Server | URL | Auth | Tools we use |
|---|---|---|---|
| MyRegistry | `https://mcp.myregistry.com/mcp/v2` | none for public lists | `search_registries`, `get_registry`, `list_gifts_registry` |
| Axioms Truth & Verification | `https://mcp.axioms.ai/mcp` | `Authorization: Bearer <your key>` | `axioms_consult`, `axioms_check` (`axioms_ground` also available) |
| SimplyCodes Verified Deals | `https://mcp.axioms.ai/mcp/deals` | same key | `get_merchant_verification`, `axioms_resolve_checkout`, `report_code_outcome` (`get_merchant_codes`, `verify_promo_code` also available) |

Truth tools only answer on `/mcp`, deal tools only on `/mcp/deals`. The wrong endpoint answers `tool_moved`.

### Confirmed call shapes

MyRegistry results are in `result.structuredContent`, except `get_registry`, which returns JSON inside the text content. The server handles both.

```jsonc
// search_registries
{"request": {"keywords": "Santacan", "registryTypes": ["GiftList"], "resultCount": 10}}
// → data[]: registryId, registryType, firstName, lastName, city, state, registryUrl

// list_gifts_registry  (also: favorite, minPrice, maxPrice)
{"registryId": 379873, "purchaseStatus": "available"}
// → data.gifts[]: giftId, title, websiteDisplayName, price, currencyCode, giftUrl,
//   giftPurchaseUrl, imageUrl, desired, received, isPurchased, isUnavailable

// axioms_consult
{"topic": "running shoes", "question": "gift for a teen who runs and wants all-day comfort"}
// → status ok|not_covered|refused; pack.laws[] {id, text, tier forged|probable, layer}, pack.gates[]

// axioms_check
{"claim": "More cushioning in a running shoe reduces injury risk."}
// → status graded|pending(check_id, retry_after_ms)|budget_deferred|...; claims[] {state, plain_truth,
//   tier, what_would_change, graded_at}. Poll pending with {"check_id": "chk_..."}.

// get_merchant_verification   (FREE, doesn't count toward the cap)
{"merchant": "dsw.com"}
// → verdict VERIFIED_OK|CONFIDENT_NO|UNTESTED|WITHHELD, tested_count, working_count,
//   working_rate, last_verified_at, freshness, capsule, merchant{name,domain}

// axioms_resolve_checkout     (COUNTS toward the daily promo cap)
{"merchant": "dsw.com", "limit": 3}
// → status, simplycodes{offers[], deals[], capsule, meta}, checkout_link, checkout_link_kind,
//   price: null, price_status: "no_live_price_source"
// offers[]: title, percent_off, amount_off (CENTS), minimum_spend_cents, storewide,
//   status green|yellow|red|untested, verified, success_rate, checkout_tests,
//   last_verified_at, ends_on, code_ref, reveal_url (free tier: no literal code)

// report_code_outcome
{"merchant": "dsw.com", "code_ref": "<from offer>", "outcome": "worked|failed|expired|not_applicable"}
```

### The two bridges (where the servers don't line up)

1. **Gift → store domain.** MyRegistry gives no domain, only a display name ("Amazon", "ulta.com", "Urban Outfitters"). SimplyCodes needs the **exact** storefront domain, and a guessed one returns `merchant_not_found`. `giftUrl` (`myregistry.com/GetLink.ashx?giftId=…`) answers 302, usually to an affiliate redirector whose query string holds the real product URL (`u=`, `url=`, `murl=`). We take that host: DSW goes to `dsw.com`, Nike to `nike.com`, Old Navy to `oldnavy.gap.com`. If there's no redirect we fall back to the display name only when it's a domain or a known store. Otherwise we show "couldn't confirm the store" and skip codes. We never link shoppers through MyRegistry's affiliate URL.
2. **Gift → Axioms category.** MyRegistry has no category field. `lib/gifts.mjs` maps title keywords to an Axioms `topic` (mattresses, running shoes, footwear, skincare, phones, electronics), with a default shopper question and a sample claim each. Anything else shows "not covered, so no claims". Amazon department suffixes like "Clothing, Shoes & Jewelry" are stripped so socks and T-shirts don't count as footwear.

On the SantaCAN list, 8 of 68 available gifts are covered: New Balance running shoe (dsw.com), Air Jordan (nike.com), Puma sneakers (urbanoutfitters.com), adidas slides, Borghese body set (ulta.com), Instax printer, Logitech mouse and Polaroid camera (amazon.com).

---

## 4. Rules that can bite

- **Promo cap:** `get_merchant_codes`, `verify_promo_code` and `axioms_resolve_checkout` count toward a daily cap per account, which resets at midnight UTC (4:00 PM Pacific). The app caches each store's codes answer in `.cache/` and reuses it unless you call `/api/codes?domain=…&fresh=1`. **Fetch each demo store's codes once in rehearsal, then the demo is served from that answer**, and the screen labels it with its time.
- `get_merchant_verification` is free, so use it for exploring.
- **Reveal-only:** event keys get `reveal_url`, never the code text. Don't try to show the raw code.
- **No prices:** SimplyCodes `price` is always null. The MyRegistry price is "as listed on MyRegistry", not live. **Never show a "you save $X" amount.**
- **Keep SimplyCodes' order** of offers, name SimplyCodes, and show the date. Relay links unchanged.
- **One merchant per lookup**, no JSON-RPC batches (answers 400), and every call after `initialize` needs `Mcp-Session-Id`.
- **`rate_limited`:** the client waits `retry_after` (up to 15s) and retries once, and the log shows "rate_limited, retrying".
- **Axioms coverage** is strong for skincare, footwear, phones, electronics and mattresses. Makeup and perfume will likely say `not_covered`, which is honest and fine.
- `axioms_check` on a new claim answers `pending` first. The UI polls it, and prewarm makes it instant on stage.

---

## 5. Status and what's left

**Done and tested live (Dec 6, ~12:55 PM PT):** MyRegistry list and registry loading, the gift-to-domain bridge (DSW, Old Navy and Amazon confirmed), the category mapping, the UI, and the call log. Missing-key errors show cleanly.

**Not yet tested live:** the Axioms and SimplyCodes calls. Stephen's machine didn't have `AXIOMS_API_KEY` set during the build. Their request and response handling follows the official schemas (developers.axioms.ai/tools.json), so **the first person to run it with a key should:**

1. `npm start`, then `node scripts/prewarm.mjs`. Check that consult returns `ok` with laws and that the stores show verdicts.
2. If a field renders blank, open `/api/truth?...` or `/api/store?domain=dsw.com` in the browser to see the raw response, and adjust the matching render function in `public/index.html` (`renderTruth`, `renderStore`, `renderCodes`).
3. If an Axioms `topic` comes back `not_covered`, try the slug form (e.g. `footwear`, `skincare-actives`) in `lib/gifts.mjs`.
4. Pick the demo store from the prewarm output, click **Show verified codes** once to record it, and rehearse.

**Nice to have if time allows:**
- A "Report outcome" button per offer (the route already exists: `POST /api/report`).
- A registry search box wired to `/api/search` (the route exists; the UI currently takes a list id).
- Deploy for the demo link: `npm start` on a laptop plus a tunnel (e.g. `cloudflared tunnel --url http://localhost:3000`) is the fastest path. Set the key there as an environment variable.

**Docs:** developers.axioms.ai (full manual at `/llms-full.txt`, schemas at `/tools.json`).
