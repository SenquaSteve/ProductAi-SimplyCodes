"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gift,
  HeartHandshake,
  Loader2,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type {
  AxiomsCheckData,
  CheckoutResolveData,
  LivePriceResult,
  McpTraceEntry,
  MerchantVerificationData,
  GiftClaim,
  RegistryItem,
  TruthConsultData,
  VerifyCodeData,
} from "@/lib/types";

interface Props {
  item: RegistryItem;
  verification?: MerchantVerificationData;
  verifyingMerchant: boolean;
  onToggleClaim: (id: string) => void;
  onTrace: (trace: McpTraceEntry) => void;
  /**
   * Shared, signed-in claiming for gifts from a live MyRegistry list.
   * Left out for the curated demo gifts, whose Claim button stays a local toggle.
   */
  claiming?: {
    /** True until the site has said whether anyone holds this gift. */
    loading: boolean;
    signedIn: boolean;
    claim?: GiftClaim;
    busy: boolean;
    error?: string;
    onClaim: () => void;
    onRelease: () => void;
  };
}

function formatUntil(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "the hold ends";
  return d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}

function formatDate(iso?: string | null): string {
  if (!iso) return "unknown date";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function RegistryCard({
  item,
  verification,
  verifyingMerchant,
  onToggleClaim,
  onTrace,
  claiming,
}: Props) {
  const claim = claiming?.claim;
  const isClaimed = claiming ? Boolean(claim) : item.claimed;
  const [activeTab, setActiveTab] = useState<
    null | "truth" | "deals" | "price"
  >(null);

  const [truth, setTruth] = useState<TruthConsultData | null>(null);
  const [loadingTruth, setLoadingTruth] = useState(false);

  const [claimInput, setClaimInput] = useState(
    item.sampleClaim ||
      `Higher-priced ${item.tag.toLowerCase()} always last longer than mid-range options.`
  );
  const [checkData, setCheckData] = useState<AxiomsCheckData | null>(null);
  const [checkingClaim, setCheckingClaim] = useState(false);
  const [checkPollCount, setCheckPollCount] = useState(0);

  const [checkout, setCheckout] = useState<CheckoutResolveData | null>(null);
  const [loadingCheckout, setLoadingCheckout] = useState(false);

  const [priceData, setPriceData] = useState<LivePriceResult | null>(null);
  const [loadingPrice, setLoadingPrice] = useState(false);

  const [promoInput, setPromoInput] = useState("");
  const [verifyCodeResult, setVerifyCodeResult] =
    useState<VerifyCodeData | null>(null);
  const [verifyingCode, setVerifyingCode] = useState(false);

  const [reportedCodes, setReportedCodes] = useState<Record<string, string>>(
    {}
  );

  async function runTruthConsult() {
    setActiveTab("truth");
    if (truth) return;
    setLoadingTruth(true);
    try {
      const res = await fetch("/api/mcp/consult", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: item.categorySlug,
          topic: item.topicQuery,
          question: item.consultQuestion,
        }),
      });
      const json = await res.json();
      if (json.trace) onTrace(json.trace);
      setTruth(json.data);
    } catch (e) {
      setTruth({
        status: "error",
        laws: [],
        reason: e instanceof Error ? e.message : "Failed to consult Axioms",
      });
    } finally {
      setLoadingTruth(false);
    }
  }

  async function handleRunAxiomsCheck(e: React.FormEvent) {
    e.preventDefault();
    const claim = claimInput.trim();
    if (!claim) return;
    setCheckingClaim(true);
    setCheckData(null);
    setCheckPollCount(0);

    try {
      const startRes = await fetch("/api/mcp/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claim }),
      });
      let json = await startRes.json();
      if (json.trace) onTrace(json.trace);
      let current: AxiomsCheckData = json.data;
      setCheckData(current);

      // Poll async axioms_check if pending (usually 3-5 polls, ~15-20s)
      let attempts = 0;
      while (current?.status === "pending" && current.checkId && attempts < 14) {
        attempts += 1;
        setCheckPollCount(attempts);
        const delayMs = Math.min(Math.max(current.retryAfterMs || 3500, 2500), 5000);
        await new Promise((r) => setTimeout(r, delayMs));
        const pollRes = await fetch("/api/mcp/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ checkId: current.checkId }),
        });
        json = await pollRes.json();
        if (json.trace) onTrace(json.trace);
        current = json.data;
        setCheckData(current);
      }
    } catch (err) {
      setCheckData({
        status: "error",
        claims: [],
        reason: err instanceof Error ? err.message : "Claim check failed",
      });
    } finally {
      setCheckingClaim(false);
    }
  }

  async function runCheckoutResolve() {
    setActiveTab("deals");
    if (checkout) return;
    setLoadingCheckout(true);
    try {
      const res = await fetch("/api/mcp/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: item.merchant,
          limit: 4,
        }),
      });
      const json = await res.json();
      if (json.trace) onTrace(json.trace);
      setCheckout(json.data);
    } catch (e) {
      setCheckout({
        status: "error",
        offers: [],
        refusal: e instanceof Error ? e.message : "Failed to load deals",
      });
    } finally {
      setLoadingCheckout(false);
    }
  }

  async function runLivePrice() {
    setActiveTab("price");
    if (priceData) return;
    setLoadingPrice(true);
    try {
      const res = await fetch("/api/gemini/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "price",
          title: item.title,
          merchant: item.merchant,
        }),
      });
      const json = await res.json();
      if (json.trace) onTrace(json.trace);
      setPriceData(json.data);
    } catch (e) {
      setPriceData({
        available: false,
        notice: e instanceof Error ? e.message : "Failed to check live price",
      });
    } finally {
      setLoadingPrice(false);
    }
  }

  async function handleVerifyPromoCode(e: React.FormEvent) {
    e.preventDefault();
    const code = promoInput.trim();
    if (!code) return;
    setVerifyingCode(true);
    setVerifyCodeResult(null);
    try {
      const res = await fetch("/api/mcp/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: item.merchant,
          promoCode: code,
        }),
      });
      const json = await res.json();
      if (json.trace) onTrace(json.trace);
      setVerifyCodeResult(json.data);
    } catch (err) {
      setVerifyCodeResult({
        status: "error",
        offers: [],
        refusal: err instanceof Error ? err.message : "Check failed",
      });
    } finally {
      setVerifyingCode(false);
    }
  }

  async function handleReportOutcome(
    codeRef: string,
    outcome: "worked" | "failed"
  ) {
    setReportedCodes((prev) => ({ ...prev, [codeRef]: "sending" }));
    try {
      const res = await fetch("/api/mcp/report-outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: item.merchant,
          codeRef,
          outcome,
          issue: outcome === "failed" ? "invalid" : undefined,
          orderValue: item.estimatedPrice,
          notes: `Reported from GiftProof registry (${item.title.slice(0, 60)})`,
        }),
      });
      const json = await res.json();
      if (json.trace) onTrace(json.trace);
      setReportedCodes((prev) => ({ ...prev, [codeRef]: outcome }));
    } catch {
      setReportedCodes((prev) => ({ ...prev, [codeRef]: "error" }));
    }
  }

  const verdict = verification?.verdict;
  const isVerifiedOk = verdict === "VERIFIED_OK";
  const isConfidentNo = verdict === "CONFIDENT_NO";

  // "Pay less only where it's proven": drop codes that failed every recorded checkout test.
  const allOffers = checkout?.offers ?? [];
  const shownOffers = allOffers.filter(
    (o) => !(o.success_rate === 0 && (o.checkout_tests ?? o.attempts ?? 0) > 0)
  );
  const hiddenOffers = allOffers.length - shownOffers.length;

  return (
    <article
      className={`flex flex-col rounded-2xl border bg-white transition-all ${
        isClaimed
          ? "border-emerald-300 ring-1 ring-emerald-200"
          : "border-stone-200/90 hover:border-stone-300 shadow-xs"
      }`}
    >
      {/* Card Header */}
      <div className="p-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--season-deep)] px-2.5 py-0.5 text-xs font-semibold text-white">
              <Gift className="h-3 w-3 text-emerald-300" />
              {item.childName} · {item.ageGroup}
            </span>
            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
              {item.tag}
            </span>
            {item.axiomsCovered && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                Axioms Covered
              </span>
            )}
            {item.priority === "high" && (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                Top Wish
              </span>
            )}
          </div>

          {!claiming ? (
            <button
              onClick={() => onToggleClaim(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                item.claimed
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border border-stone-300 bg-white text-stone-700 hover:border-emerald-600 hover:text-emerald-800"
              }`}
            >
              {item.claimed ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Claimed
                </>
              ) : (
                <>
                  <HeartHandshake className="h-3.5 w-3.5" />
                  Claim Gift
                </>
              )}
            </button>
          ) : claiming.loading ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking claims
            </span>
          ) : claim?.mine ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">
              <Check className="h-3.5 w-3.5" />
              Claimed by you
            </span>
          ) : claim ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-stone-200 px-3 py-1 text-xs font-semibold text-stone-700">
              <Check className="h-3.5 w-3.5" />
              Claimed by {claim.by}
            </span>
          ) : !claiming.signedIn ? (
            <a
              href="/sign-in"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700 transition hover:border-emerald-600 hover:text-emerald-800"
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              Sign in to claim
            </a>
          ) : (
            <button
              onClick={claiming.onClaim}
              disabled={claiming.busy}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700 transition hover:border-emerald-600 hover:text-emerald-800 disabled:opacity-60"
            >
              {claiming.busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HeartHandshake className="h-3.5 w-3.5" />
              )}
              Claim gift
            </button>
          )}
        </div>

        {/* Title, Thumbnail & Listed Price */}
        <div className="mt-3 flex items-start gap-3">
          {item.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.imageUrl}
              alt={item.title}
              className="h-16 w-16 shrink-0 rounded-xl border border-stone-200 bg-stone-50 object-contain p-1"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-bold leading-snug text-stone-900 sm:text-base">
                {item.title}
              </h3>
              {item.estimatedPrice > 0 && (
                <div className="shrink-0 text-right">
                  <div className="text-base font-bold text-stone-900">
                    ${item.estimatedPrice}
                  </div>
                  {item.priceSourceLabel && (
                    <div className="text-[10px] text-stone-400">
                      {item.priceSourceLabel}
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              {item.wishNote}
            </p>
          </div>
        </div>

        {claiming?.error && (
          <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-900">
            {claiming.error}
          </p>
        )}

        {claiming && claim?.mine && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3">
            <p className="text-xs leading-relaxed text-emerald-950">
              <strong>This gift is held for you until {formatUntil(claim.expiresAt)}.</strong>{" "}
              MyRegistry shows the charity&apos;s shipping address and sends you to the store. After you pay,
              press &quot;I Bought this Gift Already&quot; there so it comes off the charity&apos;s list.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {item.purchaseUrl ? (
                <a
                  href={item.purchaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Buy on MyRegistry
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span className="text-xs text-emerald-900">
                  MyRegistry gave no purchase link for this gift. Open the registry to buy it.
                </span>
              )}
              <button
                onClick={claiming.onRelease}
                disabled={claiming.busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
              >
                Release claim
              </button>
            </div>
          </div>
        )}

        {/* Live SimplyCodes Store Verification Strip (0 promo-cap spend) */}
        <div className="mt-3.5 rounded-xl border border-stone-200/80 bg-stone-50/90 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-[11px] font-semibold text-stone-700">
                {item.merchant}
              </span>
              <span className="text-stone-300">•</span>
              {verifyingMerchant && !verification ? (
                <span className="inline-flex items-center gap-1 text-stone-500">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Scanning SimplyCodes…
                </span>
              ) : isVerifiedOk ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  SimplyCodes Verified · {verification?.workingCount ?? 0} working
                  ({verification?.testedCount ?? 0} tests)
                </span>
              ) : isConfidentNo ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  0 Working Public Codes Confirmed ({verification?.testedCount ?? 0}{" "}
                  tests)
                </span>
              ) : verification?.status === "refused" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                  <AlertTriangle className="h-3 w-3" />
                  {verification.refusal}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-200/90 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                  <AlertTriangle className="h-3 w-3" />
                  {verdict || "Unverified"} · No working rate asserted
                </span>
              )}
            </div>

            {verification?.lastVerifiedAt && (
              <span className="text-[11px] text-stone-500">
                Tested {formatDate(verification.lastVerifiedAt)}
              </span>
            )}
          </div>

          {isConfidentNo && (
            <p className="mt-1.5 text-[11px] text-amber-900/90">
              <strong>No proof, no promise:</strong> SimplyCodes confirmed 0 active
              public codes at {item.merchantDisplay}. Skip code hunting and check
              live prices instead.
            </p>
          )}
        </div>

        {/* Interactive Action Row */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              activeTab === "truth" ? setActiveTab(null) : runTruthConsult()
            }
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "truth"
                ? "bg-indigo-700 text-white"
                : "bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Is It a Good Gift?
            {activeTab === "truth" ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            onClick={() =>
              activeTab === "deals" ? setActiveTab(null) : runCheckoutResolve()
            }
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "deals"
                ? "bg-[var(--season-deep)] text-white"
                : isVerifiedOk
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            {isVerifiedOk ? "Reveal Verified Codes" : "Check Codes / Verify"}
            {activeTab === "deals" ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            onClick={() =>
              activeTab === "price" ? setActiveTab(null) : runLivePrice()
            }
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "price"
                ? "bg-amber-600 text-white"
                : "bg-amber-50 text-amber-900 hover:bg-amber-100"
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            Live Price
          </button>
        </div>
      </div>

      {/* Expandable Panel: Axioms Truth Graph (axioms_consult + axioms_check) */}
      {activeTab === "truth" && (
        <div className="border-t border-indigo-100 bg-indigo-50/40 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
              <ShieldCheck className="h-4 w-4 text-indigo-700" />
              Axioms.ai Truth Graph · Donor Buying Rules
            </div>
            {truth?.category && (
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-800">
                shelf: {truth.category} · {truth.corpus_epoch}
              </span>
            )}
          </div>

          {loadingTruth ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-indigo-700">
              <Loader2 className="h-4 w-4 animate-spin" />
              Consulting https://mcp.axioms.ai/mcp (axioms_consult)…
            </div>
          ) : truth?.status === "ok" && truth.laws.length > 0 ? (
            <div className="mt-3 space-y-2">
              {truth.laws.slice(0, 3).map((law) => (
                <div
                  key={law.id}
                  className="rounded-xl border border-indigo-100 bg-white p-3 text-xs leading-relaxed text-stone-800"
                >
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        law.tier === "forged"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {law.tier}
                    </span>
                    <span className="font-mono text-[10px] text-stone-400">
                      {law.id}
                    </span>
                  </div>
                  <p>{law.text}</p>
                </div>
              ))}
              {truth.consultFocus && (
                <p className="text-[11px] text-indigo-900/70">
                  <strong>Focus:</strong> {truth.consultFocus}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                Honest Fallback: Category Not Covered ({truth?.reason || "not_covered"})
              </div>
              <p className="mt-1 leading-relaxed text-amber-900/90">
                Axioms Truth Graph doesn&apos;t cover this category yet, so
                GiftProof refuses to invent buying claims.
              </p>
            </div>
          )}

          {/* Async Marketing Claim Verifier (axioms_check) */}
          <div className="mt-3.5 rounded-xl border border-indigo-200/70 bg-white p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-indigo-950">
              <Scale className="h-3.5 w-3.5 text-indigo-700" />
              Fact-Check a Product/Hype Claim (live axioms_check)
            </div>
            <form onSubmit={handleRunAxiomsCheck} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={claimInput}
                onChange={(e) => setClaimInput(e.target.value)}
                placeholder="Paste a product or TikTok claim to grade…"
                className="min-w-[180px] flex-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs focus:border-indigo-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={checkingClaim || !claimInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                {checkingClaim ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Grading{checkPollCount > 0 ? ` (poll ${checkPollCount})` : "…"}
                  </>
                ) : (
                  "Check Claim"
                )}
              </button>
            </form>

            {checkData && (
              <div className="mt-2.5 space-y-2">
                {checkData.status === "pending" && (
                  <p className="text-[11px] text-indigo-700">
                    Decomposing claim and grading against Axioms Truth Graph (~15s)…
                  </p>
                )}
                {checkData.claims.map((c) => (
                  <div
                    key={c.index}
                    className="rounded-lg border border-stone-200 bg-stone-50 p-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          c.state.includes("true") || c.state.includes("verified")
                            ? "bg-emerald-100 text-emerald-800"
                            : c.state.includes("false") || c.state.includes("refuted")
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {c.state.replace(/_/g, " ")}
                      </span>
                      <span className="font-semibold text-stone-800">
                        {c.text}
                      </span>
                    </div>
                    {c.plain_truth && (
                      <p className="mt-1 leading-relaxed text-stone-700">
                        {c.plain_truth}
                      </p>
                    )}
                    {c.reason && !c.plain_truth && (
                      <p className="mt-1 text-stone-500">{c.reason}</p>
                    )}
                    {c.what_would_change && (
                      <p className="mt-1 text-[11px] text-stone-500">
                        <strong>What would settle it:</strong>{" "}
                        {c.what_would_change}
                      </p>
                    )}
                  </div>
                ))}
                {checkData.reason && checkData.claims.length === 0 && (
                  <p className="text-xs text-rose-700">{checkData.reason}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Expandable Panel: SimplyCodes Deals & Code Verifier */}
      {activeTab === "deals" && (
        <div className="border-t border-emerald-100 bg-emerald-50/35 px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
              <BadgeCheck className="h-4 w-4 text-emerald-700" />
              SimplyCodes Verified Deals · {item.merchant}
            </div>
            {checkout?.verifiedAt && (
              <span className="text-[11px] text-stone-500">
                Verified {formatDate(checkout.verifiedAt)}
              </span>
            )}
          </div>

          {loadingCheckout ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-emerald-800">
              <Loader2 className="h-4 w-4 animate-spin" />
              Calling https://mcp.axioms.ai/mcp/deals (axioms_resolve_checkout)…
            </div>
          ) : checkout ? (
            <div className="mt-3 space-y-3">
              {checkout.capsule && (
                <div className="rounded-xl border border-emerald-200/80 bg-white p-3 text-xs leading-relaxed text-stone-700">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    SimplyCodes Proof Capsule
                  </div>
                  {checkout.capsule}
                </div>
              )}

              {hiddenOffers > 0 && (
                <div className="text-[11px] text-stone-500">
                  {hiddenOffers} more code{hiddenOffers > 1 ? "s" : ""} hidden: 0% success in
                  SimplyCodes&apos; checkout tests. No proof, no promise.
                </div>
              )}

              {shownOffers.length > 0 ? (
                <div className="space-y-2">
                  {shownOffers.map((offer) => {
                    const ratePct =
                      typeof offer.success_rate === "number"
                        ? Math.round(offer.success_rate * 100)
                        : null;
                    const reportState = reportedCodes[offer.code_ref];
                    return (
                      <div
                        key={offer.code_ref}
                        className="rounded-xl border border-stone-200 bg-white p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-block h-2 w-2 rounded-full ${
                                  offer.verified
                                    ? "bg-emerald-500"
                                    : "bg-amber-400"
                                }`}
                              />
                              <span className="text-xs font-bold text-stone-900">
                                {offer.title}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  offer.verified
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-amber-50 text-amber-800"
                                }`}
                              >
                                {offer.verified
                                  ? `Verified · ${ratePct ?? "?"}% working rate`
                                  : "Unproven (0 recorded successes)"}
                              </span>
                              {typeof offer.attempts === "number" && (
                                <span>{offer.attempts} checkout tests</span>
                              )}
                              {offer.last_verified_at && (
                                <span>
                                  Last verified {formatDate(offer.last_verified_at)}
                                </span>
                              )}
                            </div>
                          </div>

                          {offer.reveal_url && (
                            <a
                              href={offer.reveal_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--season-deep)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                            >
                              Reveal Code
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-stone-100 pt-2 text-[11px] text-stone-500">
                          <span>Used this at checkout? Report to SimplyCodes:</span>
                          {reportState === "worked" || reportState === "failed" ? (
                            <span className="font-semibold text-emerald-700">
                              Recorded ({reportState}) via report_code_outcome
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() =>
                                  handleReportOutcome(offer.code_ref, "worked")
                                }
                                disabled={reportState === "sending"}
                                className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2 py-0.5 text-stone-700 hover:border-emerald-400 hover:text-emerald-700"
                              >
                                <ThumbsUp className="h-3 w-3" />
                                Worked
                              </button>
                              <button
                                onClick={() =>
                                  handleReportOutcome(offer.code_ref, "failed")
                                }
                                disabled={reportState === "sending"}
                                className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2 py-0.5 text-stone-700 hover:border-rose-400 hover:text-rose-700"
                              >
                                <ThumbsDown className="h-3 w-3" />
                                Failed
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  <strong>No verified public codes available right now.</strong>{" "}
                  {checkout.refusal
                    ? `(${checkout.refusal})`
                    : "SimplyCodes confirmed no active revealable promo offers for this merchant today—no savings invented."}
                  {checkout.checkoutLink && (
                    <a
                      href={checkout.checkoutLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 font-semibold text-emerald-900 underline"
                    >
                      View SimplyCodes store page
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              {/* Inline Promo Code BS Checker */}
              <div className="rounded-xl border border-stone-200 bg-white p-3">
                <form
                  onSubmit={handleVerifyPromoCode}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder={`Test any code at ${item.merchant} (e.g. HOLIDAY20)`}
                    className="min-w-[180px] flex-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={verifyingCode || !promoInput.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                  >
                    {verifyingCode ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3 w-3" />
                    )}
                    Verify Code
                  </button>
                </form>

                {verifyCodeResult && (
                  <div className="mt-2 rounded-lg bg-stone-50 p-2.5 text-xs text-stone-700">
                    <span
                      className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        verifyCodeResult.verdict === "VERIFIED_OK"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {verifyCodeResult.verdict || verifyCodeResult.status}
                    </span>
                    {verifyCodeResult.capsule || verifyCodeResult.refusal}
                  </div>
                )}
              </div>

              <p className="text-[10px] text-stone-500">
                {checkout.attributionNote}
              </p>
            </div>
          ) : null}
        </div>
      )}

      {/* Expandable Panel: Gemini Live Price Search */}
      {activeTab === "price" && (
        <div className="border-t border-amber-100 bg-amber-50/40 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <Sparkles className="h-4 w-4 text-amber-600" />
              Live Retail Price Check (Google Search Grounding)
            </div>
            {priceData?.modelUsed && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                {priceData.modelUsed}
              </span>
            )}
          </div>
          {loadingPrice ? (
            <div className="mt-2.5 flex items-center gap-2 text-xs text-amber-800">
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching live December 2026 retail prices with Gemini 4 Neon…
            </div>
          ) : priceData?.available ? (
            <div className="mt-2.5 space-y-2 text-xs text-stone-800">
              {priceData.estimatedPrice && (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 shadow-2xs ring-1 ring-amber-200/80">
                  Live Price Spotted: {priceData.estimatedPrice}
                </div>
              )}
              <p className="leading-relaxed">{priceData.summary}</p>
              {priceData.sources && priceData.sources.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {priceData.sources.map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                    >
                      {s.title}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-amber-900/90">
              {priceData?.notice ||
                "Live price check unavailable. Add GEMINI_API_KEY in Vercel Environment Variables."}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
