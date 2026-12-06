// Bridges between MyRegistry gifts and the other two servers:
//  - store domain for SimplyCodes (exact storefront host, never guessed)
//  - Axioms topic for the truth tools (keyword map; null = not covered)

const NAME_TO_DOMAIN = {
  amazon: 'amazon.com',
  target: 'target.com',
  walmart: 'walmart.com',
  'urban outfitters': 'urbanoutfitters.com',
};

function cleanHost(host) {
  return host.toLowerCase().replace(/^www\./, '');
}

// MyRegistry's giftUrl answers 302 to the retailer, often through an affiliate
// redirector whose query string carries the real product URL (u, url, murl).
function hostFromRedirect(location) {
  const loc = new URL(location);
  for (const [, value] of loc.searchParams) {
    if (/^https?:\/\//i.test(value)) return cleanHost(new URL(value).hostname);
  }
  return cleanHost(loc.hostname);
}

const domainCache = new Map();

export async function resolveGiftDomain(gift) {
  if (domainCache.has(gift.giftId)) return domainCache.get(gift.giftId);
  let domain = null;
  let via = null;
  try {
    const res = await fetch(gift.giftUrl, { redirect: 'manual' });
    const location = res.headers.get('location');
    if (location) {
      domain = hostFromRedirect(location);
      via = 'giftUrl redirect';
    }
  } catch { /* fall through */ }
  if (!domain) {
    const name = (gift.websiteDisplayName || '').trim();
    if (name.includes('.')) { domain = cleanHost(name); via = 'websiteDisplayName'; }
    else if (NAME_TO_DOMAIN[name.toLowerCase()]) { domain = NAME_TO_DOMAIN[name.toLowerCase()]; via = 'store name'; }
  }
  const out = { domain, via };
  domainCache.set(gift.giftId, out);
  return out;
}

// Order matters: first match wins.
const TOPICS = [
  { topic: 'mattresses', re: /\bmattress/i, question: 'gift for someone who sleeps hot', claim: 'Memory foam mattresses sleep hotter than innerspring mattresses.' },
  { topic: 'running shoes', re: /\brunning shoe|fresh foam|\brunner\b/i, question: 'gift for a teen who runs and wants all-day comfort', claim: 'More cushioning in a running shoe reduces injury risk.' },
  { topic: 'footwear', re: /\bshoe|sneaker|jordan|slide|adilette|boot\b|loafer|sandal/i, question: 'gift sneakers for a teen, comfort and durability', claim: 'Suede sneakers are less durable than leather sneakers.' },
  { topic: 'skincare', re: /serum|retinol|moisturi|cleanser|sunscreen|spf|body renewal|skincare|lotion|exfoli/i, question: 'gift skincare set for sensitive skin', claim: 'Natural skincare ingredients are gentler on sensitive skin.' },
  { topic: 'phones', re: /\biphone|galaxy s|pixel \d|smartphone(?! printer)/i, question: 'gift phone for a teen', claim: 'More megapixels means better phone photos.' },
  { topic: 'electronics', re: /mouse|printer|instax|headphone|earbud|speaker|camera|tablet|keyboard|smartwatch|airpods/i, question: 'gift electronics for a student', claim: 'Wireless mice have noticeable input lag compared to wired mice.' },
];

// Amazon titles end with their department ("Clothing, Shoes & Jewelry"), which is not the product.
const NOT_PRODUCT = /clothing, shoes & jewelry|\b(socks?|crew \(\d|t-shirt|tee)\b/i;

export function topicForGift(title = '') {
  const t = title.replace(/:\s*Clothing, Shoes & Jewelry.*$/i, '');
  if (NOT_PRODUCT.test(t) && !/running shoe|sneaker/i.test(t)) return null;
  const hit = TOPICS.find(x => x.re.test(t));
  return hit ? { topic: hit.topic, question: hit.question, claim: hit.claim } : null;
}
