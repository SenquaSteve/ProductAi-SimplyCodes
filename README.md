# ProductAi × SimplyCodes: Holiday Shopping Demo

Team repo for the **Product AI hackathon (Dec 6, 2026)**. Goal: a working holiday-shopping demo that chains two MCP tools:

- **Truth Graph (axioms)**: verified product "ground truths".
  - **Consult**: multi-turn, guides a shopper from a vague need to a specific pick.
  - **Check**: quick verification of one or two product claims.
  - Rate-limited today, so cache results and don't loop on it.
- **SimplyCodes (deals)**: coupon/promo codes for the chosen merchant. Unlimited today. US merchants only.

The pitch in one line: **pick the right product with evidence, then pay less for it.**

## Timeline (local time)

| Time | What |
|------|------|
| ~3:00 PM | Optional pre-pitch for early feedback |
| **4:00 PM** | **Code freeze**: merge to `main` before this |
| 4:15 PM | Demos (5 minutes, live product beats slides) |

## How we're judged (100 pts)

| Category | Pts | What it means for us |
|----------|-----|----------------------|
| MCP craft | 30 | At least one **working** MCP call, live in the demo |
| Shopping utility | 30 | Solves a real shopper problem end to end |
| Trust & evidence | 25 | Show *why* a pick is right (cite axioms) and that a code works |
| Presentation | 15 | Clear 5-minute story |
| Team bonus | 5 | Teams of 2+ |

**Categories with good Truth Graph coverage:** skincare, footwear, phones/handhelds, electronics, mattresses. Sparse categories (e.g. stand mixers) return little, so stay inside these for the demo.

## Setup (5 minutes)

### 1. Get your own key
Each person uses **their own** Axioms key. Don't share keys and never paste one into code, issues, or chat logs. This repo is **public**.

```bash
cp .env.example .env      # then put your key in .env
export AXIOMS_API_KEY=...  # or export it in your shell
```

### 2. Connect the MCP servers

**Claude Code:** this repo ships a `.mcp.json` that reads `AXIOMS_API_KEY` from your environment. Export the variable, then run `claude` from the repo root and approve the two servers (`axioms`, `simplycodes`). Check with `/mcp`.

Or add them by hand:

```bash
claude mcp add --transport http axioms https://mcp.axioms.ai/mcp \
  --header "Authorization: Bearer $AXIOMS_API_KEY"

claude mcp add --transport http simplycodes https://mcp.axioms.ai/mcp/deals \
  --header "Authorization: Bearer $AXIOMS_API_KEY"
```

**Other MCP clients (Cursor, Claude Desktop, etc.):** add two HTTP (streamable) servers with the URLs above and an `Authorization: Bearer <your key>` header.

### 3. Smoke test
Ask your client something like:
- "Use axioms Consult to help me pick running shoes for flat feet under $150."
- "Use simplycodes to find current promo codes for nike.com."

If both answer, you're set.

## How we work

- **Claim an issue** before starting (assign yourself or comment). Keep tasks small.
- **Branch** off `main` as `yourname/short-topic`, open a PR, get one teammate to glance at it, merge.
- Don't commit `.env` or any key. If you do by accident, tell the team so the key gets rotated.
- After ~3:30 PM, only merge fixes for the demo path.

## Ideas on the table

No concept is locked yet. Pick one in the kickoff issue.

- **Gift finder with receipts:** Consult narrows a vague gift idea to a pick, Check verifies the key claims, SimplyCodes finds a working code at checkout.
- **"Is this claim true?" + best price:** paste a product page claim, verify it, then surface codes for that merchant.
- **Price-gap helper:** compare a product across retailers and close the gap with codes (US merchants only in SimplyCodes).

## Project layout

```
.
├── .env.example   # copy to .env, add your own key
├── .mcp.json      # MCP servers for Claude Code (uses $AXIOMS_API_KEY)
└── README.md
```

Add app code under `app/` (or similar) once the stack is chosen.
