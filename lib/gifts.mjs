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
    const res = await fetch(gift.giftUrl, { redirect: 'manual', signal: AbortSignal.timeout(6000) });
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
  if (domain) domainCache.set(gift.giftId, out); // a failed lookup is retried on the next click
  return out;
}

// Order matters: first match wins. `topic` is what we send to axioms_consult and `shelf` is the
// research category Axioms must answer with (each pair confirmed live on 2026-12-06). If Axioms
// answers with any other shelf, the UI shows no claims rather than research about the wrong product.
const TOPICS = [
  { topic: 'mattresses', shelf: 'mattresses', re: /\bmattress/i, question: 'gift for someone who sleeps hot', claim: 'Memory foam mattresses sleep hotter than innerspring mattresses.' },
  { topic: 'running shoes', shelf: 'running-shoes', re: /\brunning shoe|fresh foam|\brunner\b/i, question: 'gift for a teen who runs and wants all-day comfort', claim: 'More cushioning in a running shoe reduces injury risk.' },
  // Axioms has no sneaker shelf of its own: it files sneakers under running-shoes, and the UI says so.
  { topic: 'sneakers', shelf: 'running-shoes', re: /sneaker|\bjordan\b|\bshoes?\b/i, question: 'gift sneakers for a teen, comfort and durability', claim: 'Suede sneakers are less durable than leather sneakers.' },
  { topic: 'skincare', shelf: 'skincare-actives', re: /(?<!hair )serum|retinol|moisturi|cleanser|sunscreen|\bspf\b|body renewal|skincare|lotion|exfoli/i, question: 'gift skincare set for sensitive skin', claim: 'Natural skincare ingredients are gentler on sensitive skin.' },
  { topic: 'hair care', shelf: 'hair-care', re: /\bhair (styling|clay|care|mask|oil)|shampoo|conditioner/i, question: 'gift hair styling product for a teen', claim: 'Sulfate-free shampoo is better for your hair.' },
  { topic: 'phones', shelf: 'smartphones', re: /\biphone|galaxy s\d|pixel \d|smartphone(?! printer)/i, question: 'gift phone for a teen', claim: 'More megapixels means better phone photos.' },
  { topic: 'printers', shelf: 'printers', re: /\bprinter\b/i, question: 'gift photo printer for a teen', claim: 'Inkjet printers cost more per page than laser printers.' },
  { topic: 'cameras', shelf: 'cameras', re: /\bcamera\b/i, question: 'gift instant camera for a teen', claim: 'More megapixels means better photos.' },
  { topic: 'headphones', shelf: 'headphones', re: /headphone/i, question: 'gift headphones for a student', claim: 'Noise-cancelling headphones protect your hearing.' },
  { topic: 'tablets', shelf: 'tablets', re: /\btablet\b|\bipad\b/i, question: 'gift tablet for a student', claim: 'More RAM always makes a tablet faster.' },
  { topic: 'smartwatches', shelf: 'smartwatches', re: /smartwatch|apple watch/i, question: 'gift smartwatch for a teen', claim: 'Smartwatch calorie counts are accurate.' },
  { topic: 'cookware', shelf: 'cookware', re: /cookware|pots and pans|\bskillet\b/i, question: 'gift cookware set for a family', claim: 'Nonstick pans are unsafe to cook with.' },
  { topic: 'standing desk', shelf: 'standing-desks', re: /stand(ing)?[ -]up desk|standing desk/i, question: 'gift standing desk for a student', claim: 'Standing desks burn significantly more calories than sitting.' },
  { topic: 'handbag', shelf: 'bags-wallets', re: /shoulder bag|handbag|\btote\b|\bwallet\b/i, question: 'gift everyday bag for a teen', claim: 'Genuine leather is the highest grade of leather.' },
  { topic: 'jewelry', shelf: 'jewelry', re: /earring|necklace|bracelet/i, question: 'gift earrings for a teen with sensitive ears', claim: 'Gold-plated jewelry is safe for people with nickel allergies.' },
  { topic: 'board games', shelf: 'board-games', re: /board games?/i, question: 'gift board game for a family with kids', claim: 'Playing board games improves children\'s math skills.' },
  { topic: 'toys', shelf: 'toys', re: /\blego\b|\bdolls?\b|barbie|hot wheels|playset|plush|squishmallow|stuffed animal|remote control (stunt )?(car|truck)|\brc (car|truck)s?\b|action figure|fidget|slime|play tent|magnetic tiles|\btoys?\b/i, question: 'gift toy for a child, safe and right for their age', claim: 'Educational toys make children smarter.' },
];

// Never a covered product: Amazon's department suffix, clothing basics, and footwear Axioms has no shelf for.
const NOT_PRODUCT = /\b(socks?|crew \(\d|t-shirt|tee|slides?|slide-in|sandals?|adilette|boots?|jersey|hoodie|cases?|covers?|protectors?|chargers?|cables?|shoe (rack|organizer|cabinet)|table runner|(camera|tablet|ipad|laptop) bag|printer (paper|ink)|ink cartridges?)\b/i;

export function topicForGift(title = '') {
  const t = title.replace(/\s*[:|]\s*(Clothing, Shoes & Jewelry|Toys & Games|Electronics|Baby)\s*$/i, '');
  if (NOT_PRODUCT.test(t)) return null;
  const hit = TOPICS.find(x => x.re.test(t));
  return hit ? { topic: hit.topic, shelf: hit.shelf, question: hit.question, claim: hit.claim } : null;
}
