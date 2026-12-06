import { inferKnownCategorySlug } from "./mcp";

const NAME_TO_DOMAIN: Record<string, string> = {
  amazon: "amazon.com",
  target: "target.com",
  walmart: "walmart.com",
  "urban outfitters": "urbanoutfitters.com",
  dsw: "dsw.com",
  nike: "nike.com",
  ulta: "ulta.com",
  sephora: "sephora.com",
  "best buy": "bestbuy.com",
  "old navy": "oldnavy.gap.com",
  gap: "gap.com",
  "dick's sporting goods": "dickssportinggoods.com",
};

function cleanHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

function hostFromRedirect(location: string): string | null {
  try {
    const loc = new URL(location);
    for (const [, value] of loc.searchParams) {
      if (/^https?:\/\//i.test(value)) {
        try {
          return cleanHost(new URL(value).hostname);
        } catch {
          // continue checking other params
        }
      }
    }
    return cleanHost(loc.hostname);
  } catch {
    return null;
  }
}

const domainCache = new Map<string, { domain: string | null; via: string | null }>();

export async function resolveGiftDomain(gift: {
  giftId?: number | string;
  giftUrl?: string;
  websiteDisplayName?: string;
}): Promise<{ domain: string | null; via: string | null }> {
  const cacheKey = String(gift.giftId ?? gift.giftUrl ?? gift.websiteDisplayName ?? "");
  if (cacheKey && domainCache.has(cacheKey)) {
    return domainCache.get(cacheKey)!;
  }

  let domain: string | null = null;
  let via: string | null = null;

  if (gift.giftUrl) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(gift.giftUrl, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "GiftProof-KidsRegistry/0.1" },
      });
      clearTimeout(timer);
      const location = res.headers.get("location");
      if (location) {
        const extracted = hostFromRedirect(location);
        if (extracted && !extracted.includes("myregistry.com")) {
          domain = extracted;
          via = "giftUrl redirect";
        }
      }
    } catch {
      // fall through to display name
    }
  }

  if (!domain) {
    const name = (gift.websiteDisplayName || "").trim();
    if (name.includes(".") && !name.includes(" ")) {
      domain = cleanHost(name);
      via = "websiteDisplayName";
    } else if (NAME_TO_DOMAIN[name.toLowerCase()]) {
      domain = NAME_TO_DOMAIN[name.toLowerCase()];
      via = "store name";
    }
  }

  const out = { domain, via };
  if (cacheKey) domainCache.set(cacheKey, out);
  return out;
}

const CATEGORY_METADATA: Record<
  string,
  { question: string; sampleClaim: string; tag: string }
> = {
  "running-shoes": {
    question: "gift for a teen who runs and wants all-day comfort and durability",
    sampleClaim: "More cushioning in a running shoe reduces injury risk.",
    tag: "Running Shoes",
  },
  footwear: {
    question: "gift sneakers or footwear for a teen, comfort and durability",
    sampleClaim: "Suede sneakers are less durable than leather sneakers.",
    tag: "Footwear",
  },
  "skincare-actives": {
    question: "gift skincare or body set for sensitive skin without marketing traps",
    sampleClaim: "Natural skincare ingredients are gentler on sensitive skin.",
    tag: "Skincare",
  },
  electronics: {
    question: "gift electronics for a teen or student, reliability and hidden costs",
    sampleClaim: "Wireless mice have noticeable input lag compared to wired mice.",
    tag: "Electronics",
  },
  headphones: {
    question: "gift headphones for a kid or teen, durability and safe listening",
    sampleClaim: "Active noise cancelling headphones damage hearing more than passive headphones.",
    tag: "Headphones",
  },
  toys: {
    question: "durability, repeat play value, and avoiding holiday plastic hype",
    sampleClaim: "Battery-powered talking toys teach language faster than open-ended wooden toys.",
    tag: "Toys",
  },
  "board-games": {
    question: "replay value, setup time, and family coordination for a holiday board game",
    sampleClaim: "Complex strategy board games get played more often by families than short rules-light games.",
    tag: "Board Games",
  },
  "baby-monitors": {
    question: "non-wifi vs wifi baby monitor reliability, night vision, and alert fatigue",
    sampleClaim: "Wi-Fi baby monitors are more reliable than dedicated FHSS monitors.",
    tag: "Baby Monitors",
  },
  "gaming-consoles": {
    question: "closed ecosystem game costs and holiday gift value for a kid or teen",
    sampleClaim: "Digital-only console games are cheaper over time than physical cartridges.",
    tag: "Gaming",
  },
  tablets: {
    question: "durability, storage, and kids usability for a holiday gift tablet",
    sampleClaim: "Budget tablets last just as long with OS updates as flagship tablets.",
    tag: "Tablets",
  },
  mattresses: {
    question: "gift mattress comfort, heat retention, and durability",
    sampleClaim: "Memory foam mattresses sleep hotter than innerspring mattresses.",
    tag: "Mattresses",
  },
  phones: {
    question: "gift phone longevity, camera value, and battery traps for a teen",
    sampleClaim: "More megapixels means better phone photos.",
    tag: "Phones",
  },
};

export function classifyGiftForAxioms(title: string) {
  const slug = inferKnownCategorySlug(title);
  if (slug && CATEGORY_METADATA[slug]) {
    const meta = CATEGORY_METADATA[slug];
    return {
      covered: true,
      categorySlug: slug,
      consultQuestion: meta.question,
      sampleClaim: meta.sampleClaim,
      tag: meta.tag,
    };
  }
  return {
    covered: false,
    categorySlug: undefined,
    consultQuestion: `durability, real value vs marketing hype, and gifting trade-offs for ${title.slice(0, 120)}`,
    sampleClaim: undefined,
    tag: "Charity Wish",
  };
}
