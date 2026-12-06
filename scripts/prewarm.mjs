// Rehearsal helper: warms the Axioms claim cache and records free SimplyCodes store checks,
// so the stage demo answers instantly. Makes NO promo lookups (no get_merchant_codes or
// axioms_resolve_checkout), so it never touches the daily promo cap.
// Run with the server up:  node scripts/prewarm.mjs   (PORT defaults to 3000)

const BASE = `http://localhost:${process.env.PORT || 3000}`;
const get = path => fetch(BASE + path).then(r => r.json());

const { gifts } = await get('/api/registry');
const covered = gifts.filter(g => g.axioms);
console.log(`${covered.length} Axioms-covered gifts on the list`);

const seenTopics = new Set();
const seenDomains = new Set();
for (const g of covered) {
  const { topic, question, claim } = g.axioms;
  if (!seenTopics.has(topic)) {
    seenTopics.add(topic);
    const t = await get(`/api/truth?topic=${encodeURIComponent(topic)}&question=${encodeURIComponent(question)}`);
    console.log(`consult ${topic}: ${t.data?.status ?? t.error} (${t.data?.pack?.laws?.length ?? 0} laws)`);
    let c = await get(`/api/check?claim=${encodeURIComponent(claim)}`);
    for (let i = 0; c.data?.status === 'pending' && i < 20; i++) {
      await new Promise(r => setTimeout(r, Math.min(c.data.retry_after_ms || 2000, 4000)));
      c = await get(`/api/check?checkId=${c.data.check_id}`);
    }
    console.log(`  check "${claim}": ${c.data?.status ?? c.error} ${c.data?.claims?.map(x => x.state).join(',') ?? ''}`);
  }
  const d = await get(`/api/domain?giftId=${g.giftId}`);
  if (d.domain && !seenDomains.has(d.domain)) {
    seenDomains.add(d.domain);
    const s = await get(`/api/store?domain=${encodeURIComponent(d.domain)}`);
    const v = s.data || {};
    console.log(`store ${d.domain}: ${s.isError ? 'error ' + JSON.stringify(v.error ?? v) : `${v.verdict} tested ${v.tested_count} working ${v.working_count} last ${v.last_verified_at}`}`);
  }
}
