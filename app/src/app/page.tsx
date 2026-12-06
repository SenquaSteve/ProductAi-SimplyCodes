"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bell,
  BellRing,
  CalendarPlus,
  Clock,
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import { McpTraceDrawer } from "@/components/McpTraceDrawer";
import { RegistryCard } from "@/components/RegistryCard";
import SeasonBar from "@/components/SeasonBar";
import {
  INITIAL_REGISTRY_ITEMS,
  QUICK_ADD_PRESETS,
} from "@/lib/registry-seed";
import {
  computeReminderSchedule,
  downloadWatchlistReminderIcs,
  evaluateGiftValue,
} from "@/lib/value-signal";
import type {
  CheckoutResolveData,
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
  const [showRest, setShowRest] = useState(false);

  // Watchlist & Buy Now / Watch Later value filter
  const [watchedIds, setWatchedIds] = useState<string[]>([]);
  const [checkoutsByMerchant, setCheckoutsByMerchant] = useState<
    Record<string, CheckoutResolveData>
  >({});
  const [valueFilter, setValueFilter] = useState<
    "all" | "buy_now" | "watch_later" | "watching"
  >("all");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("buyorbye-watchlist");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setWatchedIds(parsed.filter((v): v is string => typeof v === "string"));
        }
      }
    } catch {
      // ignore invalid localStorage data
    }
  }, []);

  const handleToggleWatch = useCallback((id: string) => {
    setWatchedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((itemId) => itemId !== id)
        : [id, ...prev];
      try {
        window.localStorage.setItem("buyorbye-watchlist", JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleCheckoutLoaded = useCallback(
    (merchant: string, data: CheckoutResolveData) => {
      setCheckoutsByMerchant((prev) => ({ ...prev, [merchant]: data }));
    },
    []
  );


  // Live custom wish intake bar
  const [wishInput, setWishInput] = useState("");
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
    ).slice(0, 40);
    uniqueMerchants.forEach((m) => {
      void verifyMerchant(m);
    });
  }, [activeItems, verifyMerchant]);

  const stats = useMemo(() => {
    const claimedItems = activeItems.filter((i) => i.claimed);
    const claimedTotal = claimedItems.reduce(
      (sum, i) => sum + i.estimatedPrice,
      0
    );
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
      verifiedStores,
      totalWorkingCodes,
    };
  }, [activeItems, verifications]);

  // Gifts whose store has codes SimplyCodes has proven lead the list. The rest
  // stay one click away, so nothing is hidden, only moved out of the way.
  const { provenItems, otherItems, checkingStores } = useMemo(() => {
    if (sourceMode !== "myregistry") {
      return { provenItems: activeItems, otherItems: [], checkingStores: false };
    }
    const hasProvenCodes = (merchant: string) => {
      const v = verifications[merchant];
      return v?.verdict === "VERIFIED_OK" && (v.workingCount ?? 1) > 0;
    };
    const proven = activeItems.filter((i) => hasProvenCodes(i.merchant));
    const others = activeItems.filter((i) => !hasProvenCodes(i.merchant));
    const checking = activeItems.some(
      (i) => !verifications[i.merchant] && i.merchant !== "unknown"
    );
    return { provenItems: proven, otherItems: others, checkingStores: checking };
  }, [sourceMode, activeItems, verifications]);
  const noneProven = provenItems.length === 0 && !checkingStores;
  const mainItems = noneProven ? activeItems : provenItems;
  const restItems = noneProven ? [] : otherItems;

  const valueSummary = useMemo(() => {
    const watchedSet = new Set(watchedIds);
    let buyNowCount = 0;
    let watchLaterCount = 0;
    const watchedItems: RegistryItem[] = [];

    for (const item of activeItems) {
      const signal = evaluateGiftValue(
        verifications[item.merchant],
        checkoutsByMerchant[item.merchant]
      );
      if (signal.status === "buy_now") buyNowCount += 1;
      else if (signal.status === "watch_later") watchLaterCount += 1;
      if (watchedSet.has(item.id)) watchedItems.push(item);
    }

    const measuredTtls = watchedItems
      .map((i) => verifications[i.merchant]?.ttlSeconds)
      .filter((v): v is number => typeof v === "number" && v > 0);
    const minTtl = measuredTtls.length > 0 ? Math.min(...measuredTtls) : null;
    const { reasonLabel: reminderTimingLabel } = computeReminderSchedule(minTtl);

    return {
      buyNowCount,
      watchLaterCount,
      watchingCount: watchedItems.length,
      watchedItems,
      reminderTimingLabel,
    };
  }, [activeItems, watchedIds, verifications, checkoutsByMerchant]);

  const filteredItems = useMemo(() => {
    if (valueFilter === "all") return null;
    if (valueFilter === "watching") {
      const watchedSet = new Set(watchedIds);
      return activeItems.filter((i) => watchedSet.has(i.id));
    }
    return activeItems.filter((i) => {
      const signal = evaluateGiftValue(
        verifications[i.merchant],
        checkoutsByMerchant[i.merchant]
      );
      return signal.status === valueFilter;
    });
  }, [activeItems, valueFilter, watchedIds, verifications, checkoutsByMerchant]);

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

  return (
    <div className="min-h-screen pb-20">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[var(--season-paper)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--season-deep)]">
              <Gift className="h-5 w-5 text-[var(--season-gold)]" />
            </span>
            <span className="season-display text-xl text-stone-900">GiftForward</span>
          </div>
          <button
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            title="Every live call this page has made to MyRegistry, Axioms and SimplyCodes"
          >
            <Activity className="h-3.5 w-3.5" />
            Live proof
            <span className="rounded-full bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-700">
              {liveMcpCount}
            </span>
          </button>
        </div>
      </header>

      <SeasonBar />

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        <section className="season-hero rounded-3xl px-6 py-8 text-white sm:px-10 sm:py-10">
          <h1 className="season-display text-[30px] leading-[1.12] sm:text-[42px]">
            Give smarter. Make every gift count.
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-white/85">
            Pick a wish from a real charity list. For each gift we show what the research says, and
            only the promo codes that have been proven to work.
          </p>
          <p className="mt-5 text-sm text-white/80">
            <span className="font-semibold text-white">
              {sourceMode === "myregistry"
                ? registryInfo?.title || "Children\u2019s Action Network SantaCAN"
                : "Demo wishes"}
            </span>
            {sourceMode === "myregistry" && registryInfo?.city ? `, ${registryInfo.city}` : ""}
            {!(sourceMode === "myregistry" && loadingRegistry) && (
              <>
                {" · "}
                {activeItems.length} {activeItems.length === 1 ? "gift" : "gifts"}
                {stats.verifiedStores > 0 &&
                  ` · ${stats.verifiedStores} ${stats.verifiedStores === 1 ? "store" : "stores"} with proven codes`}
              </>
            )}
          </p>
        </section>

        <section className="mt-5">
          {sourceMode === "myregistry" ? (
            <>
              <form onSubmit={handleSearchRegistries} className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="registry-search" className="sr-only">
                  Find another charity gift list
                </label>
                <input
                  id="registry-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find another charity gift list, for example Toy Drive"
                  className="flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm focus:border-[var(--season-deep)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searchingRegistries || !searchQuery.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--season-deep)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--season-deeper)] disabled:opacity-50"
                >
                  {searchingRegistries ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  Search lists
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
                      className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-left text-xs hover:border-[var(--season-deep)]"
                    >
                      <span className="font-bold text-stone-900">
                        {[r.firstName, r.lastName].filter(Boolean).join(" ") ||
                          `List #${r.registryId}`}
                      </span>
                      {r.city && <span className="ml-1.5 text-stone-500">{r.city}, {r.state}</span>}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <form onSubmit={handleAddCustomWish} className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="wish-input" className="sr-only">
                  Add a wish
                </label>
                <input
                  id="wish-input"
                  type="text"
                  value={wishInput}
                  onChange={(e) => setWishInput(e.target.value)}
                  placeholder="Add a wish, for example Nintendo Switch Lite at gamestop.com"
                  className="flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm focus:border-[var(--season-deep)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={addingWish || !wishInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--season-deep)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--season-deeper)] disabled:opacity-50"
                >
                  {addingWish ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Add wish
                </button>
              </form>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                {QUICK_ADD_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleQuickPreset(preset)}
                    className="rounded-full border border-stone-200 bg-white px-3 py-1 font-medium text-stone-700 hover:border-[var(--season-deep)]"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="mt-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-base font-bold text-stone-900">
              {sourceMode === "myregistry"
                ? noneProven
                  ? `${activeItems.length} gifts`
                  : `${provenItems.length} ${provenItems.length === 1 ? "gift" : "gifts"} with proven promo codes`
                : "Demo wishes"}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {sourceMode === "myregistry" && registryInfo && (
                <button
                  onClick={() => setCoveredOnly((v) => !v)}
                  className="font-medium text-stone-600 underline decoration-stone-300 underline-offset-4 hover:text-stone-900"
                >
                  {coveredOnly
                    ? `Show more of the ${registryInfo.totalGifts} on the list`
                    : "Show only gifts with research"}
                </button>
              )}
              <button
                onClick={() => setSourceMode(sourceMode === "myregistry" ? "curated" : "myregistry")}
                className="font-medium text-stone-600 underline decoration-stone-300 underline-offset-4 hover:text-stone-900"
              >
                {sourceMode === "myregistry" ? "Add your own wish" : "Back to the charity list"}
              </button>
            </div>
          </div>

          {/* Good Value Summary & Filter Pills */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setValueFilter("all")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                valueFilter === "all"
                  ? "bg-stone-900 text-white shadow-xs"
                  : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              All ({activeItems.length})
            </button>
            <button
              type="button"
              onClick={() => setValueFilter("buy_now")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                valueFilter === "buy_now"
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Buy Now ({valueSummary.buyNowCount})
            </button>
            <button
              type="button"
              onClick={() => setValueFilter("watch_later")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                valueFilter === "watch_later"
                  ? "bg-amber-600 text-white shadow-xs"
                  : "border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Watch Later ({valueSummary.watchLaterCount})
            </button>
            <button
              type="button"
              onClick={() => setValueFilter("watching")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                valueFilter === "watching"
                  ? "bg-indigo-700 text-white shadow-xs"
                  : "border border-indigo-200 bg-indigo-50 text-indigo-900 hover:bg-indigo-100"
              }`}
            >
              {valueSummary.watchingCount > 0 ? (
                <BellRing className="h-3.5 w-3.5" />
              ) : (
                <Bell className="h-3.5 w-3.5" />
              )}
              Watching ({valueSummary.watchingCount})
            </button>
          </div>

          {/* Compact Watchlist Tray */}
          {valueSummary.watchedItems.length > 0 && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <BellRing className="h-4 w-4 text-amber-700" />
                  Watchlist ({valueSummary.watchedItems.length})
                  <span className="font-normal text-amber-900/80">
                    · Best re-check: {valueSummary.reminderTimingLabel}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const unique = Array.from(
                        new Set(
                          valueSummary.watchedItems.map((i) => i.merchant)
                        )
                      );
                      unique.forEach((m) => void verifyMerchant(m, true));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Re-check Watched
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadWatchlistReminderIcs(
                        valueSummary.watchedItems,
                        verifications
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    <CalendarPlus className="h-3 w-3" />
                    Add Reminder (.ics)
                  </button>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {valueSummary.watchedItems.map((item) => {
                  const sig = evaluateGiftValue(
                    verifications[item.merchant],
                    checkoutsByMerchant[item.merchant]
                  );
                  return (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[11px] text-stone-800"
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          sig.status === "buy_now"
                            ? "bg-emerald-500"
                            : "bg-amber-400"
                        }`}
                      />
                      <span className="max-w-[180px] truncate font-semibold">
                        {item.title}
                      </span>
                      <span className="text-stone-400">({item.merchant})</span>
                      <button
                        type="button"
                        onClick={() => handleToggleWatch(item.id)}
                        className="text-stone-400 hover:text-stone-700"
                        aria-label={`Remove ${item.title} from watchlist`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {sourceMode === "myregistry" && loadingRegistry ? (
            <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-stone-200 bg-white py-16 text-sm text-stone-600">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              Loading the charity&rsquo;s gift list from MyRegistry
            </div>
          ) : sourceMode === "myregistry" && registryError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
              <strong>Could not load this gift list.</strong>{" "}
              {registryError}
              <button
                onClick={() => void loadMyRegistry(registryId)}
                className="ml-3 rounded-lg bg-rose-800 px-3 py-1 text-xs font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : filteredItems !== null ? (
            filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600">
                {valueFilter === "watching"
                  ? "No watched gifts yet. Click Watch on any gift card to save it here and set a deal re-check reminder."
                  : "No gifts match this deal filter right now."}
                <button
                  type="button"
                  onClick={() => setValueFilter("all")}
                  className="ml-3 rounded-lg bg-stone-900 px-3 py-1 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  Show all gifts
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
                {filteredItems.map((item) => (
                  <RegistryCard
                    key={item.id}
                    item={item}
                    verification={verifications[item.merchant]}
                    verifyingMerchant={Boolean(scanningMerchants[item.merchant])}
                    isWatched={watchedIds.includes(item.id)}
                    onToggleWatch={handleToggleWatch}
                    onCheckoutLoaded={handleCheckoutLoaded}
                    onToggleClaim={handleToggleClaim}
                    onTrace={pushTrace}
                  />
                ))}
              </div>
            )
          ) : (
            <>
              {noneProven && sourceMode === "myregistry" && activeItems.length > 0 && (
                <p className="mb-3 text-sm text-stone-600">
                  {activeItems.some((i) => verifications[i.merchant]?.status === "error")
                    ? "The store check with SimplyCodes did not finish, so the whole list is shown."
                    : "SimplyCodes has no proven codes for these stores right now, so the whole list is shown."}
                </p>
              )}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
                {mainItems.map((item) => (
                  <RegistryCard
                    key={item.id}
                    item={item}
                    verification={verifications[item.merchant]}
                    verifyingMerchant={Boolean(scanningMerchants[item.merchant])}
                    isWatched={watchedIds.includes(item.id)}
                    onToggleWatch={handleToggleWatch}
                    onCheckoutLoaded={handleCheckoutLoaded}
                    onToggleClaim={handleToggleClaim}
                    onTrace={pushTrace}
                  />
                ))}
              </div>
              {restItems.length > 0 && (
                <div className="mt-5">
                  <button
                    onClick={() => setShowRest((v) => !v)}
                    aria-expanded={showRest}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-3.5 text-left text-sm text-stone-700 hover:border-stone-300"
                  >
                    <span>
                      {checkingStores
                        ? `Checking stores for proven codes. ${restItems.length} more ${restItems.length === 1 ? "gift" : "gifts"} so far`
                        : `${restItems.length} more ${restItems.length === 1 ? "gift" : "gifts"}, no proven codes right now`}
                    </span>
                    <span className="font-medium underline decoration-stone-300 underline-offset-4">
                      {showRest ? "Hide" : "Show them"}
                    </span>
                  </button>
                  {showRest && (
                    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
                      {restItems.map((item) => (
                        <RegistryCard
                          key={item.id}
                          item={item}
                          verification={verifications[item.merchant]}
                          verifyingMerchant={Boolean(scanningMerchants[item.merchant])}
                          isWatched={watchedIds.includes(item.id)}
                          onToggleWatch={handleToggleWatch}
                          onCheckoutLoaded={handleCheckoutLoaded}
                          onToggleClaim={handleToggleClaim}
                          onTrace={pushTrace}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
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
