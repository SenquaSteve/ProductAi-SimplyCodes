import type {
  CheckoutResolveData,
  MerchantVerificationData,
  RegistryItem,
  SimplyCodesOffer,
} from "./types";

export type ValueVerdict = "buy_now" | "watch_later" | "scanning";

export const MAX_FRESH_DAYS = 30;

export function isStaleTimestamp(
  iso?: string | null,
  maxDays = MAX_FRESH_DAYS
): boolean {
  if (!iso) return false;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return false;
  return Date.now() - ms > maxDays * 24 * 60 * 60 * 1000;
}

/**
 * Drops codes that failed their latest test (status === "red"), failed all tests,
 * or haven't had a recorded checkout success in over 30 days (retired zombie codes).
 */
export function isOfferStaleOrFailing(offer: SimplyCodesOffer): boolean {
  if (offer.status === "red") return true;
  if (offer.success_rate === 0 && (offer.checkout_tests ?? offer.attempts ?? 0) > 0) {
    return true;
  }
  if (
    typeof offer.days_since_last_success === "number" &&
    offer.days_since_last_success > MAX_FRESH_DAYS
  ) {
    return true;
  }
  if (isStaleTimestamp(offer.last_verified_at, MAX_FRESH_DAYS)) {
    return true;
  }
  return false;
}

export function isOfferReliable(offer: SimplyCodesOffer): boolean {
  if (isOfferStaleOrFailing(offer)) return false;
  if (offer.verified !== true) return false;
  if (typeof offer.success_rate !== "number" || offer.success_rate < 0.5) {
    return false;
  }
  if (typeof offer.attempts === "number" && offer.attempts < 3) {
    return false;
  }
  return true;
}

export interface GiftValueSignal {
  status: ValueVerdict;
  badgeLabel: string;
  freshnessHint: string | null;
  bestDiscountLabel: string | null;
}

export function formatTtlDuration(ttlSeconds?: number | null): string | null {
  if (typeof ttlSeconds !== "number" || ttlSeconds <= 0) return null;
  const hours = ttlSeconds / 3600;
  if (hours < 1.5) return "~1h";
  if (hours < 36) return `~${Math.round(hours)}h`;
  return `~${Math.round(hours / 24)}d`;
}

export function formatFreshnessHint(
  ttlSeconds?: number | null,
  decayRate?: number | null
): string | null {
  const ttl = formatTtlDuration(ttlSeconds);
  if (!ttl && typeof decayRate !== "number") return null;

  const parts: string[] = [];
  if (ttl) parts.push(`Check valid ${ttl}`);
  if (typeof decayRate === "number") {
    if (decayRate >= 0.5) {
      parts.push("high code churn");
    } else if (decayRate >= 0.15) {
      parts.push(`${Math.round(decayRate * 100)}%/day churn`);
    } else if (decayRate > 0) {
      parts.push("stable codes");
    }
  }
  return parts.join(" · ");
}

/**
 * Only returns a label when ends_on is today or in the future.
 * Past dates are suppressed because SimplyCodes merchants frequently leave expired dates on still-working codes.
 */
export function formatFutureEndsOn(endsOn?: string | null): string | null {
  if (!endsOn) return null;
  const parsed = new Date(endsOn);
  if (Number.isNaN(parsed.getTime())) return null;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (parsed.getTime() < startOfToday.getTime()) return null;
  return `Ends ${parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  })}`;
}

function getBestVerifiedDiscount(offers: SimplyCodesOffer[]): string | null {
  const verified = offers.filter(
    (o) => o.verified === true && !isOfferStaleOrFailing(o)
  );
  if (verified.length === 0) return null;

  let bestPct = 0;
  let bestAmtCents = 0;
  for (const o of verified) {
    if (typeof o.percent_off === "number" && o.percent_off > bestPct) {
      bestPct = o.percent_off;
    }
    if (typeof o.amount_off === "number" && o.amount_off > bestAmtCents) {
      bestAmtCents = o.amount_off;
    }
  }
  if (bestPct > 0) return `${Math.round(bestPct)}% off verified`;
  if (bestAmtCents >= 100) return `$${Math.round(bestAmtCents / 100)} off verified`;
  return `${verified.length} verified`;
}

export function evaluateGiftValue(
  verification?: MerchantVerificationData,
  checkout?: CheckoutResolveData | null
): GiftValueSignal {
  const ttlSeconds = checkout?.ttlSeconds ?? verification?.ttlSeconds ?? null;
  const decayRate =
    checkout?.expectedDecayRate ?? verification?.expectedDecayRate ?? null;
  const freshnessHint = formatFreshnessHint(ttlSeconds, decayRate);

  // Tier 2: exact verified offers from axioms_resolve_checkout once Deals tab is opened
  if (checkout && checkout.status === "ok") {
    const bestDiscountLabel = getBestVerifiedDiscount(checkout.offers ?? []);
    if (bestDiscountLabel) {
      return {
        status: "buy_now",
        badgeLabel: `Buy Now · ${bestDiscountLabel}`,
        freshnessHint,
        bestDiscountLabel,
      };
    }
    return {
      status: "watch_later",
      badgeLabel: "Watch Later · No verified codes",
      freshnessHint,
      bestDiscountLabel: null,
    };
  }

  // Tier 1: free get_merchant_verification scan on page load
  if (!verification) {
    return {
      status: "scanning",
      badgeLabel: "Checking deal value…",
      freshnessHint: null,
      bestDiscountLabel: null,
    };
  }

  if (
    verification.verdict === "VERIFIED_OK" &&
    (verification.workingCount ?? 0) > 0
  ) {
    if (isStaleTimestamp(verification.lastVerifiedAt, MAX_FRESH_DAYS)) {
      return {
        status: "watch_later",
        badgeLabel: "Watch Later · Stale store check",
        freshnessHint,
        bestDiscountLabel: null,
      };
    }
    const count = verification.workingCount ?? 0;
    return {
      status: "buy_now",
      badgeLabel: `Buy Now · ${count} working ${count === 1 ? "code" : "codes"}`,
      freshnessHint,
      bestDiscountLabel: null,
    };
  }

  if (verification.verdict === "CONFIDENT_NO") {
    return {
      status: "watch_later",
      badgeLabel: "Watch Later · 0 active codes",
      freshnessHint,
      bestDiscountLabel: null,
    };
  }

  return {
    status: "watch_later",
    badgeLabel: "Watch Later · Unproven store",
    freshnessHint,
    bestDiscountLabel: null,
  };
}

export function computeReminderSchedule(ttlSeconds?: number | null): {
  targetDate: Date;
  reasonLabel: string;
} {
  if (typeof ttlSeconds === "number" && ttlSeconds > 0) {
    const clampedSec = Math.min(Math.max(ttlSeconds, 3600), 72 * 3600);
    const targetDate = new Date(Date.now() + clampedSec * 1000);
    const ttlLabel = formatTtlDuration(clampedSec) ?? "~8h";
    return {
      targetDate,
      reasonLabel: `in ${ttlLabel} (SimplyCodes TTL)`,
    };
  }
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return {
    targetDate: tomorrow,
    reasonLabel: "tomorrow 9:00 AM",
  };
}

function toIcsUtc(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function downloadWatchlistReminderIcs(
  items: RegistryItem[],
  verifications: Record<string, MerchantVerificationData>
): void {
  if (items.length === 0) return;

  // Use the shortest measured TTL among watched stores so the reminder catches fast-churning codes
  const measuredTtls = items
    .map((i) => verifications[i.merchant]?.ttlSeconds)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const minTtl = measuredTtls.length > 0 ? Math.min(...measuredTtls) : null;
  const { targetDate, reasonLabel } = computeReminderSchedule(minTtl);
  const endDate = new Date(targetDate.getTime() + 15 * 60 * 1000);

  const summary =
    items.length === 1
      ? `GiftForward: Re-check deals for ${items[0].title.slice(0, 48)}`
      : `GiftForward: Re-check ${items.length} watched holiday gifts`;

  const lines = items.map((i) => {
    const v = verifications[i.merchant];
    const codeInfo =
      v?.verdict === "VERIFIED_OK"
        ? `${v.workingCount ?? 0} working codes`
        : v?.verdict || "unverified";
    return `- ${i.title} (${i.merchant}, ~$${i.estimatedPrice}) [${codeInfo}]`;
  });

  const description = [
    `Re-check live SimplyCodes promo codes on GiftForward (scheduled ${reasonLabel}):`,
    ...lines,
  ].join("\n");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GiftForward//Holiday Gift Watchlist//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:giftforward-${Date.now()}@giftforward.local`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(targetDate)}`,
    `DTEND:${toIcsUtc(endDate)}`,
    `SUMMARY:${escapeIcs(summary)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    items.length === 1
      ? `giftforward-${items[0].merchant.replace(/[^a-z0-9]/gi, "-")}.ics`
      : "giftforward-watchlist.ics";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
