import { NextResponse } from "next/server";
import { getAxiomsConfig } from "@/lib/env";
import { inferKnownCategorySlug } from "@/lib/mcp";
import type { LivePriceResult, McpTraceEntry } from "@/lib/types";

function extractDomainFromText(text: string): string | null {
  const urlMatch = text.match(/https?:\/\/([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  if (urlMatch) {
    return urlMatch[1].replace(/^www\./, "").toLowerCase();
  }
  const bareDomain = text.match(/\b([a-zA-Z0-9-]+\.(?:com|org|net|co|io))\b/i);
  if (bareDomain) {
    return bareDomain[1].replace(/^www\./, "").toLowerCase();
  }
  return null;
}

const KNOWN_BRAND_DOMAINS: Array<[RegExp, string, string]> = [
  [/yoto/i, "us.yotoplay.com", "Yoto"],
  [/melissa\s*&?\s*doug/i, "melissaanddoug.com", "Melissa & Doug"],
  [/fat\s*brain/i, "fatbraintoys.com", "Fat Brain Toys"],
  [/babylist/i, "babylist.com", "Babylist"],
  [/carter'?s/i, "carters.com", "Carter's"],
  [/lego/i, "lego.com", "LEGO"],
  [/lovevery/i, "lovevery.com", "Lovevery"],
  [/kiwico/i, "kiwico.com", "KiwiCo"],
  [/target/i, "target.com", "Target"],
  [/best\s*buy/i, "bestbuy.com", "Best Buy"],
  [/gamestop/i, "gamestop.com", "GameStop"],
  [/sephora/i, "sephora.com", "Sephora"],
  [/casper/i, "casper.com", "Casper"],
  [/bose/i, "bose.com", "Bose"],
  [/nike/i, "nike.com", "Nike"],
  [/pottery\s*barn\s*kids/i, "potterybarnkids.com", "Pottery Barn Kids"],
];

function localParseWish(raw: string, childName?: string, ageGroup?: string) {
  const domain = extractDomainFromText(raw);
  let merchant = domain || "";
  let merchantDisplay = domain || "";

  if (!merchant) {
    for (const [re, dom, name] of KNOWN_BRAND_DOMAINS) {
      if (re.test(raw)) {
        merchant = dom;
        merchantDisplay = name;
        break;
      }
    }
  } else {
    const matched = KNOWN_BRAND_DOMAINS.find(([, dom]) => dom === merchant);
    merchantDisplay = matched
      ? matched[2]
      : merchant.split(".")[0].replace(/^\w/, (c) => c.toUpperCase());
  }

  if (!merchant) {
    merchant = "target.com";
    merchantDisplay = "Target";
  }

  const priceMatch = raw.match(/\$\s*(\d{1,4})/);
  const estimatedPrice = priceMatch ? Number(priceMatch[1]) : 45;

  const cleanedTitle = raw
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\b[a-zA-Z0-9-]+\.(?:com|org|net|co|io)\b/gi, "")
    .replace(/\$\s*\d+/g, "")
    .replace(/\bat\b\s*$/i, "")
    .trim();

  const title = cleanedTitle || `${merchantDisplay} Holiday Gift`;
  const categorySlug = inferKnownCategorySlug(raw);

  return {
    childName: childName?.trim() || "Holiday Wish",
    ageGroup: ageGroup?.trim() || "Kid",
    title,
    merchant,
    merchantDisplay,
    categorySlug,
    topicQuery: title,
    consultQuestion: `durability, real value vs marketing hype, and gifting trade-offs for ${title}`,
    estimatedPrice,
    wishNote: `Added live from donor/registry intake: "${raw.slice(0, 140)}"`,
    tag: categorySlug ? categorySlug.replace(/-/g, " ") : "Custom Wish",
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      mode?: "price" | "parse_wish";
      title?: string;
      merchant?: string;
      rawInput?: string;
      childName?: string;
      ageGroup?: string;
    };

    const { geminiApiKey } = getAxiomsConfig();
    const mode = body.mode || "price";

    if (mode === "parse_wish") {
      const rawInput = (body.rawInput || "").trim();
      if (!rawInput) {
        return NextResponse.json({ error: "rawInput is required" }, { status: 400 });
      }
      const parsed = localParseWish(rawInput, body.childName, body.ageGroup);
      return NextResponse.json({ item: parsed });
    }

    // Live price check via Gemini + Google Search grounding
    const title = (body.title || "").trim();
    const merchant = (body.merchant || "").trim();
    if (!title) {
      return NextResponse.json({ error: "title is required" }, { status: 400 });
    }

    if (!geminiApiKey) {
      const data: LivePriceResult = {
        available: false,
        notice:
          "Live web price search needs GEMINI_API_KEY in .env (Axioms Truth Graph & SimplyCodes MCP calls do not include live SKU prices, and are running 100% live).",
      };
      return NextResponse.json({ data });
    }

    const started = Date.now();
    const prompt = `Find the current December 2026 US retail price for "${title}" (especially at ${merchant || "major US stores"}).
Reply in 2 concise sentences:
1) State the current live price range and which US retailers have it in stock right now.
2) Note any return window or bundle tip for holiday gift donors.
Do not invent promo codes.`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
      }),
      cache: "no-store",
    });

    const latencyMs = Date.now() - started;
    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({
        data: {
          available: false,
          notice: `Gemini live price check returned HTTP ${res.status}: ${errText.slice(0, 180)}`,
        } as LivePriceResult,
      });
    }

    const json = (await res.json()) as Record<string, unknown>;
    const candidates = (json.candidates as Array<Record<string, unknown>> | undefined) ?? [];
    const first = candidates[0] ?? {};
    const content = (first.content as { parts?: Array<{ text?: string }> } | undefined) ?? {};
    const summary = (content.parts ?? [])
      .map((p) => p.text || "")
      .join(" ")
      .trim();

    const gm = (first.groundingMetadata as Record<string, unknown> | undefined) ?? {};
    const chunks =
      (gm.groundingChunks as Array<{ web?: { title?: string; uri?: string } }> | undefined) ??
      [];
    const sources = chunks
      .map((c) => ({
        title: c.web?.title || "Source",
        url: c.web?.uri || "",
      }))
      .filter((s) => s.url)
      .slice(0, 4);

    const priceHit = summary.match(/\$\s?\d{1,4}(?:\.\d{2})?/);

    const data: LivePriceResult = {
      available: true,
      summary: summary || "No live price summary returned.",
      estimatedPrice: priceHit ? priceHit[0] : undefined,
      sources,
    };

    const trace: McpTraceEntry = {
      id: `${Date.now()}-gem`,
      server: "gemini",
      endpoint: "gemini-2.5-flash + google_search",
      tool: "google_search_live_price",
      args: { title, merchant },
      latencyMs,
      timestamp: new Date().toISOString(),
      cached: false,
      status: "ok",
      promoCapImpact: false,
    };

    return NextResponse.json({ data, trace });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
