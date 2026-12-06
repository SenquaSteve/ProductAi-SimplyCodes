"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BadgeCheck,
  Filter,
  Gift,
  Globe,
  Heart,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { McpTraceDrawer } from "@/components/McpTraceDrawer";
import { RegistryCard } from "@/components/RegistryCard";
import SeasonBar from "@/components/SeasonBar";
import {
  INITIAL_REGISTRY_ITEMS,
  QUICK_ADD_PRESETS,
} from "@/lib/registry-seed";
import type {
  ClaimsState,
  McpTraceEntry,
  MerchantVerificationData,
  MyRegistryInfo,
  MyRegistrySearchResult,
  RegistryItem,
} from "@/lib/types";

const DEFAULT_REGISTRY_ID = 379873; // Children's Action Network SantaCAN (LA)

export default function HomePage() {
  const [sourceMode, setSourceMode] = useState<"myregistry" | "curated">(
    "myregistry"
  );

  // Live MyRegistry state
  const [registryId, setRegistryId] = useState<number>(DEFAULT_REGISTRY_ID);
  const [registryInfo, setRegistryInfo] = useState<MyRegistryInfo | null>(null);
  const [myRegistryItems, setMyRegistryItems] = useState<RegistryItem[]>([]);
  const [loadingRegistry, setLoadingRegistry] = useState(true);
  const [registryError, setRegistryError] = useState<string | null>(null);
  const [coveredOnly, setCoveredOnly] = useState(true);

  // MyRegistry search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchingRegistries, setSearchingRegistries] = useState(false);
  const [searchResults, setSearchResults] = useState<MyRegistrySearchResult[]>(
    []
  );

  // Curated kids giving tree state
  const [curatedItems, setCuratedItems] = useState<RegistryItem[]>(
    INITIAL_REGISTRY_ITEMS.map((item) => ({
      ...item,
      source: "curated",
      axiomsCovered: Boolean(item.categorySlug),
    }))
  );

  // Shared merchant verifications & MCP trace log
  const [verifications, setVerifications] = useState<
    Record<string, MerchantVerificationData>
  >({});
  const [scanningMerchants, setScanningMerchants] = useState<
    Record<string, boolean>
  >({});
  const scannedRef = useRef<Set<string>>(new Set());
  const [traces, setTraces] = useState<McpTraceEntry[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Shared gift claims (WorkOS sign-in + claims store). Curated demo gifts keep a local toggle.
  const [claims, setClaims] = useState<ClaimsState>({
    configured: false,
    viewer: null,
    claims: {},
    maxPerPerson: 5,
  });
  const [claimBusy, setClaimBusy] = useState<Record<string, boolean>>({});
  const [claimErrors, setClaimErrors] = useState<Record<string, string>>({});
  // Until the site has answered once, nobody knows whether claiming is switched on.
  const [claimsLoaded, setClaimsLoaded] = useState(false);
  const [signInFailed, setSignInFailed] = useState(false);
  const claimsSeq = useRef(0);

  const loadClaims = useCallback(async (id: number) => {
    // Only the newest request may update the screen: a slow, older answer (an earlier poll, or a
    // registry the donor has left) must not overwrite a newer one.
    const seq = ++claimsSeq.current;
    try {
      const res = await fetch(`/api/claims?registryId=${id}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok && seq === claimsSeq.current) {
        setClaims(json as ClaimsState);
        setClaimsLoaded(true);
      }
    } catch {
      // Keep the last known claims; the next poll retries.
    }
  }, []);

  const sharedClaiming = claimsLoaded && claims.configured;

  // Load once, then, where shared claiming is on, refresh while the tab is visible: other donors claim gifts too.
  useEffect(() => {
    void loadClaims(registryId);
  }, [registryId, loadClaims]);
  useEffect(() => {
    if (!sharedClaiming || sourceMode !== "myregistry") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void loadClaims(registryId);
    }, 15000);
    return () => clearInterval(timer);
  }, [sharedClaiming, sourceMode, registryId, loadClaims]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("signin") !== "failed") return;
    setSignInFailed(true);
    url.searchParams.delete("signin");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);

  const changeClaim = useCallback(
    async (item: RegistryItem, method: "POST" | "DELETE") => {
      if (!item.giftId) return;
      const giftId = item.giftId;
      const id = registryId;
      setClaimBusy((prev) => ({ ...prev, [giftId]: true }));
      setClaimErrors((prev) => ({ ...prev, [giftId]: "" }));
      try {
        const res = await fetch("/api/claims", {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ registryId: id, giftId }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.status === 401) {
          window.location.href = "/sign-in";
          return;
        }
        if (!res.ok) {
          setClaimErrors((prev) => ({
            ...prev,
            [giftId]: json.error || `Could not update the claim (HTTP ${res.status})`,
          }));
          // The card itself shows who holds the gift after the refresh; the notice need not stay.
          setTimeout(() => setClaimErrors((prev) => ({ ...prev, [giftId]: "" })), 8000);
        }
      } catch {
        setClaimErrors((prev) => ({
          ...prev,
          [giftId]: "Could not reach the site. Check your connection and try again.",
        }));
      } finally {
        await loadClaims(id);
        setClaimBusy((prev) => ({ ...prev, [giftId]: false }));
      }
    },
    [registryId, loadClaims]
  );

  // Donor budget tracker
  const [donorBudget, setDonorBudget] = useState(250);

  // Live custom wish intake bar
  const [wishInput, setWishInput] = useState("");
  const [childInput, setChildInput] = useState("");
  const [addingWish, setAddingWish] = useState(false);

  const pushTrace = useCallback((trace: McpTraceEntry) => {
    setTraces((prev) => [trace, ...prev]);
  }, []);

  const pushTraces = useCallback((newTraces: McpTraceEntry[]) => {
    setTraces((prev) => [...newTraces.reverse(), ...prev]);
  }, []);

  const verifyMerchant = useCallback(
    async (merchant: string, forceRefresh = false) => {
      if (!merchant || merchant === "unknown") return;
      if (!forceRefresh && scannedRef.current.has(merchant)) return;
      scannedRef.current.add(merchant);
      setScanningMerchants((prev) => ({ ...prev, [merchant]: true }));
      try {
        const res = await fetch("/api/mcp/verify-merchant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ merchant, forceRefresh }),
        });
        const json = await res.json();
        if (json.trace) pushTrace(json.trace);
        if (json.data) {
          setVerifications((prev) => ({ ...prev, [merchant]: json.data }));
        }
      } catch (e) {
        setVerifications((prev) => ({
          ...prev,
          [merchant]: {
            status: "error",
            capsule: e instanceof Error ? e.message : "Scan failed",
          },
        }));
      } finally {
        setScanningMerchants((prev) => ({ ...prev, [merchant]: false }));
      }
    },
    [pushTrace]
  );

  const loadMyRegistry = useCallback(
    async (id: number) => {
      setLoadingRegistry(true);
      setRegistryError(null);
      try {
        const res = await fetch(`/api/myregistry/list?registryId=${id}`);
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        if (Array.isArray(json.traces)) pushTraces(json.traces);
        setRegistryInfo(json.registry || null);
        setMyRegistryItems(json.items || []);
        setRegistryId(id);
      } catch (e) {
        setRegistryError(
          e instanceof Error ? e.message : "Failed to load MyRegistry list"
        );
      } finally {
        setLoadingRegistry(false);
      }
    },
    [pushTraces]
  );

  // Load live SantaCAN MyRegistry list on mount
  useEffect(() => {
    void loadMyRegistry(DEFAULT_REGISTRY_ID);
  }, [loadMyRegistry]);

  const activeItems = useMemo(() => {
    if (sourceMode === "curated") return curatedItems;
    if (coveredOnly) {
      const covered = myRegistryItems.filter((i) => i.axiomsCovered);
      return covered.length > 0 ? covered : myRegistryItems;
    }
    return myRegistryItems;
  }, [sourceMode, curatedItems, myRegistryItems, coveredOnly]);

  // Auto-scan visible stores via FREE get_merchant_verification (0 promo-cap spend)
  useEffect(() => {
    const uniqueMerchants = Array.from(
      new Set(activeItems.map((i) => i.merchant))
    ).slice(0, 10);
    uniqueMerchants.forEach((m) => {
      void verifyMerchant(m);
    });
  }, [activeItems, verifyMerchant]);

  const stats = useMemo(() => {
    // Live list: every claim counts as taken, but only the donor's own claims come out of their budget.
    const live = sourceMode === "myregistry" && sharedClaiming;
    const claimOf = (i: RegistryItem) => (i.giftId ? claims.claims[i.giftId] : undefined);
    const claimedItems = activeItems.filter((i) => (live ? Boolean(claimOf(i)) : i.claimed));
    const claimedTotal = claimedItems
      .filter((i) => (live ? claimOf(i)?.mine : true))
      .reduce((sum, i) => sum + i.estimatedPrice, 0);
    const uniqueMerchants = Array.from(
      new Set(activeItems.map((i) => i.merchant))
    );
    const verifiedStores = uniqueMerchants.filter(
      (m) => verifications[m]?.verdict === "VERIFIED_OK"
    ).length;
    const totalWorkingCodes = uniqueMerchants.reduce(
      (sum, m) => sum + (verifications[m]?.workingCount ?? 0),
      0
    );
    return {
      claimedCount: claimedItems.length,
      claimedTotal,
      remainingBudget: donorBudget - claimedTotal,
      verifiedStores,
      totalWorkingCodes,
    };
  }, [activeItems, verifications, donorBudget, sourceMode, claims, sharedClaiming]);

  function handleToggleClaim(id: string) {
    if (sourceMode === "curated") {
      setCuratedItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, claimed: !item.claimed } : item
        )
      );
    } else {
      setMyRegistryItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, claimed: !item.claimed } : item
        )
      );
    }
  }

  async function handleSearchRegistries(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchingRegistries(true);
    setSearchResults([]);
    try {
      const res = await fetch(
        `/api/myregistry/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      const json = await res.json();
      if (json.trace) pushTrace(json.trace);
      setSearchResults(json.results || []);
    } finally {
      setSearchingRegistries(false);
    }
  }

  async function handleAddCustomWish(e: React.FormEvent) {
    e.preventDefault();
    if (!wishInput.trim()) return;
    setAddingWish(true);
    try {
      const res = await fetch("/api/gemini/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "parse_wish",
          rawInput: wishInput.trim(),
          childName: childInput.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (json.item) {
        const newItem: RegistryItem = {
          id: `wish-${Date.now()}`,
          source: "curated",
          priority: "standard",
          claimed: false,
          axiomsCovered: Boolean(json.item.categorySlug),
          ...json.item,
        };
        setCuratedItems((prev) => [newItem, ...prev]);
        setSourceMode("curated");
        setWishInput("");
        setChildInput("");
        void verifyMerchant(newItem.merchant, true);
      }
    } finally {
      setAddingWish(false);
    }
  }

  function handleQuickPreset(preset: (typeof QUICK_ADD_PRESETS)[number]) {
    const newItem: RegistryItem = {
      id: `wish-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      source: "curated",
      childName: preset.childName,
      ageGroup: preset.ageGroup,
      wishNote: preset.wishNote,
      title: preset.title,
      merchant: preset.merchant,
      merchantDisplay: preset.merchantDisplay,
      topicQuery: preset.title,
      consultQuestion: `durability, gift value, and hype traps for ${preset.title}`,
      estimatedPrice: preset.estimatedPrice,
      priority: "standard",
      claimed: false,
      tag: "Live Added",
    };
    setCuratedItems((prev) => [newItem, ...prev]);
    setSourceMode("curated");
    void verifyMerchant(newItem.merchant, true);
  }

  const liveMcpCount = traces.filter((t) => !t.cached).length;
  const activeServersCount = new Set(
    traces.filter((t) => t.server !== "gemini").map((t) => t.server)
  ).size;

  return (
    <div className="min-h-screen pb-20">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[var(--season-paper)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center season-dark rounded-xl bg-[var(--season-deep)] text-white shadow-xs">
              <Gift className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-stone-900">
                  GiftProof
                </span>
                <span className="hidden rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-900 sm:inline">
                  3 Live MCP Servers
                </span>
              </div>
              <p className="text-[11px] text-stone-500">
                MyRegistry Live Lists × Axioms.ai Truth Graph × SimplyCodes Deals
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {sharedClaiming &&
              (claims.viewer ? (
                <form action="/sign-out" method="post" className="flex items-center gap-2">
                  <span className="hidden text-xs text-stone-600 sm:inline">
                    Signed in as <strong className="text-stone-900">{claims.viewer.displayName}</strong>
                  </span>
                  <button
                    type="submit"
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Sign out
                  </button>
                </form>
              ) : (
                <a
                  href="/sign-in"
                  className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Sign in to claim
                </a>
              ))}
            <button
              onClick={() => {
                const unique = Array.from(
                  new Set(activeItems.map((i) => i.merchant))
                );
                unique.forEach((m) => void verifyMerchant(m, true));
              }}
              className="hidden items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:inline-flex"
              title="Re-scan visible stores via free get_merchant_verification"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-scan Stores
            </button>

            <button
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 season-dark rounded-xl bg-[var(--season-deep)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[var(--season-deeper)]"
            >
              <Activity className="h-3.5 w-3.5 text-emerald-300" />
              Live MCP Proof
              <span className="rounded-full bg-emerald-400/20 px-1.5 py-0.5 font-mono text-[11px] text-emerald-200">
                {liveMcpCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      <SeasonBar />

      {signInFailed && (
        <div role="alert" className="mx-auto mt-3 flex max-w-6xl items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-950 sm:px-6">
          <span>Sign-in did not finish, so nothing was claimed. Please try again.</span>
          <button onClick={() => setSignInFailed(false)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        {/* Hero Banner */}
        <section className="season-hero season-dark rounded-3xl p-6 text-white shadow-lg sm:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                <Heart className="h-3.5 w-3.5 text-rose-300" />
                {sourceMode === "myregistry"
                  ? `${registryInfo?.title || "Children's Action Network SantaCAN"} · ${
                      registryInfo?.city || "Los Angeles"
                    }, ${registryInfo?.state || "CA"} (MyRegistry #${registryId})`
                  : "Westside Kids Holiday Giving Tree · Curated Toys & Baby Essentials"}
              </div>
              <h1 className="season-display mt-3 text-[28px] leading-[1.15] sm:text-4xl">
                The right charity gift, with receipts—pay less only where
                it&apos;s proven.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-emerald-100/85">
                Reads real public charity wish lists live from{" "}
                <strong className="text-white">MyRegistry MCP</strong>, checks
                whether each gift is worth buying via{" "}
                <strong className="text-white">Axioms.ai Truth Graph</strong>,
                and verifies store promo codes live with{" "}
                <strong className="text-white">SimplyCodes</strong>. No
                hallucinated savings—ever.
              </p>
            </div>

            {/* Budget & Live MCP Impact Card */}
            <div className="grid shrink-0 grid-cols-3 gap-2.5 rounded-2xl bg-white/10 p-4 backdrop-blur-xs sm:min-w-[340px]">
              <div>
                <div className="text-[11px] text-emerald-200">Donor Budget</div>
                <div className="mt-0.5 text-lg font-extrabold">
                  ${donorBudget}
                </div>
                <input
                  type="range"
                  min={100}
                  max={500}
                  step={25}
                  value={donorBudget}
                  onChange={(e) => setDonorBudget(Number(e.target.value))}
                  className="mt-1 h-1 w-full accent-emerald-300"
                  aria-label="Donor holiday budget"
                />
              </div>

              <div className="border-l border-white/15 pl-3">
                <div className="text-[11px] text-emerald-200">Claimed</div>
                <div className="mt-0.5 text-lg font-extrabold">
                  {stats.claimedCount}/{activeItems.length}
                </div>
                <div
                  className={`text-[11px] ${
                    stats.remainingBudget < 0
                      ? "text-rose-300"
                      : "text-emerald-200"
                  }`}
                >
                  {stats.remainingBudget >= 0
                    ? `$${stats.remainingBudget} left`
                    : `$${Math.abs(stats.remainingBudget)} over`}
                </div>
              </div>

              <div className="border-l border-white/15 pl-3">
                <div className="text-[11px] text-emerald-200">Live Codes</div>
                <div className="mt-0.5 text-lg font-extrabold text-emerald-300">
                  {stats.totalWorkingCodes}
                </div>
                <div className="text-[11px] text-emerald-200">
                  {activeServersCount}/3 MCP servers
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Source Switcher: Live MyRegistry vs Curated Kids Toy Drive */}
        <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-stone-100 p-1">
              <button
                onClick={() => setSourceMode("myregistry")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  sourceMode === "myregistry"
                    ? "bg-[var(--season-deep)] text-white shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Live MyRegistry (SantaCAN LA #{registryId})
              </button>
              <button
                onClick={() => setSourceMode("curated")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  sourceMode === "curated"
                    ? "bg-[var(--season-deep)] text-white shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Gift className="h-3.5 w-3.5" />
                Kids Toys &amp; Baby Tree + Custom Add
              </button>
            </div>

            {sourceMode === "myregistry" && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setCoveredOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    coveredOnly
                      ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                      : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  {coveredOnly
                    ? `Axioms-Covered Only (${registryInfo?.coveredCount ?? "…"})`
                    : `Showing Top ${myRegistryItems.length} of ${
                        registryInfo?.totalGifts ?? "…"
                      } Gifts`}
                </button>
              </div>
            )}
          </div>

          {sourceMode === "myregistry" ? (
            <div>
              <form
                onSubmit={handleSearchRegistries}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search any public MyRegistry charity/holiday GiftList (e.g. 'Santacan', 'Toy Drive', 'Children')…"
                  className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searchingRegistries || !searchQuery.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  {searchingRegistries ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Search MyRegistry MCP
                </button>
              </form>

              {searchResults.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {searchResults.map((r) => (
                    <button
                      key={r.registryId}
                      onClick={() => {
                        setSearchResults([]);
                        void loadMyRegistry(r.registryId);
                      }}
                      className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-left text-xs hover:border-emerald-500 hover:bg-emerald-50"
                    >
                      <span className="font-bold text-stone-900">
                        {[r.firstName, r.lastName].filter(Boolean).join(" ") ||
                          `List #${r.registryId}`}
                      </span>
                      <span className="ml-1.5 text-stone-500">
                        #{r.registryId}
                        {r.city ? ` · ${r.city}, ${r.state}` : ""}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div>
              <form
                onSubmit={handleAddCustomWish}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <input
                  type="text"
                  value={childInput}
                  onChange={(e) => setChildInput(e.target.value)}
                  placeholder="Kid / Family (optional)"
                  className="rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none sm:w-44"
                />
                <input
                  type="text"
                  value={wishInput}
                  onChange={(e) => setWishInput(e.target.value)}
                  placeholder="Add any kid's wish or paste a store URL (e.g. 'Nintendo Switch Lite at gamestop.com')"
                  className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={addingWish || !wishInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--season-deep)] px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-950 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Add &amp; Verify Live
                </button>
              </form>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-stone-500">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Quick live demo adds:
                </span>
                {QUICK_ADD_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleQuickPreset(preset)}
                    className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 font-medium text-stone-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-900"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Registry Grid */}
        <section className="mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-stone-600">
              {sourceMode === "myregistry"
                ? `Live MyRegistry Gifts (${activeItems.length} shown${
                    registryInfo ? ` of ${registryInfo.totalGifts} available` : ""
                  })`
                : `Kids & Baby Toy Drive (${activeItems.length} gifts)`}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
              <span className="inline-flex items-center gap-1">
                <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                SimplyCodes verified
              </span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                Axioms.ai Truth Graph
              </span>
            </div>
          </div>

          {sourceMode === "myregistry" && loadingRegistry ? (
            <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-stone-200 bg-white py-16 text-sm text-stone-600">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              Loading live charity gift list from https://mcp.myregistry.com/mcp/v2…
            </div>
          ) : sourceMode === "myregistry" && registryError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
              <strong>Could not load MyRegistry #{registryId}:</strong>{" "}
              {registryError}
              <button
                onClick={() => void loadMyRegistry(registryId)}
                className="ml-3 rounded-lg bg-rose-800 px-3 py-1 text-xs font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {activeItems.map((item) => (
                <RegistryCard
                  key={item.id}
                  item={item}
                  verification={verifications[item.merchant]}
                  verifyingMerchant={Boolean(scanningMerchants[item.merchant])}
                  onToggleClaim={handleToggleClaim}
                  onTrace={pushTrace}
                  claiming={
                    // Shared claiming replaces the local toggle only where the site has it switched on.
                    item.source !== "myregistry" || !item.giftId || (claimsLoaded && !claims.configured)
                      ? undefined
                      : {
                          loading: !claimsLoaded,
                          signedIn: Boolean(claims.viewer),
                          claim: claims.claims[item.giftId],
                          busy: Boolean(claimBusy[item.giftId]),
                          error: claimErrors[item.giftId] || undefined,
                          onClaim: () => void changeClaim(item, "POST"),
                          onRelease: () => void changeClaim(item, "DELETE"),
                        }
                  }
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <McpTraceDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        traces={traces}
      />
    </div>
  );
}
