"use client";

import { useEffect, useState } from "react";

type Season = "christmas" | "hanukkah";

// First night (sundown) of Hanukkah by year. The eighth night is seven days later.
const HANUKKAH_FIRST_NIGHT: Record<number, [number, number]> = {
  2026: [11, 4], // Dec 4, 2026
  2027: [11, 24], // Dec 24, 2027
};

const ORDINALS = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth"];
const DAY = 24 * 60 * 60 * 1000;

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Which night of Hanukkah falls on this calendar date: 1 to 8, or 0 outside the holiday. */
function hanukkahNight(today: Date): number {
  const first = HANUKKAH_FIRST_NIGHT[today.getFullYear()];
  if (!first) return 0;
  const start = new Date(today.getFullYear(), first[0], first[1]);
  const night = Math.round((startOfDay(today).getTime() - start.getTime()) / DAY) + 1;
  return night >= 1 && night <= 8 ? night : 0;
}

function daysUntilChristmas(today: Date): number {
  const t = startOfDay(today);
  let xmas = new Date(t.getFullYear(), 11, 25);
  if (t > xmas) xmas = new Date(t.getFullYear() + 1, 11, 25);
  return Math.round((xmas.getTime() - t.getTime()) / DAY);
}

/** A hanukkiah: eight candles and a taller helper candle, lit for tonight's count. */
function Hanukkiah({ night }: { night: number }) {
  // Candles are placed right to left and the newest is lit first, as on a real menorah.
  const slots = [0, 1, 2, 3, "shamash", 4, 5, 6, 7] as const;
  return (
    <svg viewBox="0 0 150 40" className="h-9 w-auto" role="img" aria-label={`Hanukkiah with ${night} of 8 candles lit`}>
      <rect x="6" y="34" width="138" height="3" rx="1.5" fill="var(--season-gold)" />
      {slots.map((slot, i) => {
        const x = 12 + i * 15.75;
        const isShamash = slot === "shamash";
        const lit = isShamash ? night > 0 : 7 - slot < night;
        const top = isShamash ? 10 : 16;
        return (
          <g key={i}>
            <rect x={x - 2} y={top} width="4" height={34 - top} rx="1.5" fill={lit ? "#ffffff" : "rgba(255,255,255,0.28)"} />
            {lit && (
              <path
                className="season-flame"
                style={{ animationDelay: `${i * 0.23}s` }}
                d={`M${x} ${top - 8} C ${x + 3.2} ${top - 4.5}, ${x + 2.4} ${top - 0.8}, ${x} ${top - 0.8} C ${x - 2.4} ${top - 0.8}, ${x - 3.2} ${top - 4.5}, ${x} ${top - 8} Z`}
                fill="var(--season-gold)"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** A string of lights: one bulb for each day left, up to 25. */
function LightString({ days }: { days: number }) {
  const bulbs = Math.max(1, Math.min(days, 25));
  const colors = ["var(--season-gold)", "#ffffff", "var(--season-accent-soft)"];
  const width = 12 + bulbs * 11;
  return (
    <svg viewBox={`0 0 ${width} 40`} className="h-9 w-auto max-w-full" role="img" aria-label={`${days} days until Christmas`}>
      <path d={`M2 12 Q ${width / 2} 22 ${width - 2} 12`} stroke="rgba(255,255,255,0.45)" strokeWidth="1" fill="none" />
      {Array.from({ length: bulbs }, (_, i) => {
        const t = (i + 0.5) / bulbs;
        const x = 2 + t * (width - 4);
        const y = 12 + 10 * (1 - Math.pow(2 * t - 1, 2)) * 0.5 + 4;
        return <ellipse key={i} cx={x} cy={y + 3} rx="3" ry="4.2" fill={colors[i % colors.length]} />;
      })}
    </svg>
  );
}

export default function SeasonBar() {
  const [season, setSeason] = useState<Season | null>(null);
  const [today, setToday] = useState<Date | null>(null);

  // Runs in the browser only, so the server render never disagrees about the date.
  useEffect(() => {
    const now = new Date();
    setToday(now);
    const saved = window.localStorage.getItem("giftproof-season");
    setSeason(saved === "christmas" || saved === "hanukkah" ? saved : hanukkahNight(now) > 0 ? "hanukkah" : "christmas");
  }, []);

  useEffect(() => {
    if (season) document.documentElement.dataset.season = season;
  }, [season]);

  function choose(next: Season) {
    setSeason(next);
    window.localStorage.setItem("giftproof-season", next);
  }

  if (!season || !today) return <div className="season-bar h-[60px]" aria-hidden="true" />;

  const night = hanukkahNight(today);
  const days = daysUntilChristmas(today);
  const first = HANUKKAH_FIRST_NIGHT[today.getFullYear()];
  const message =
    season === "hanukkah"
      ? night > 0
        ? `${ORDINALS[night - 1]} night of Hanukkah tonight. ${night < 8 ? `${8 - night} more ${8 - night === 1 ? "night" : "nights"} to give.` : "The last night to give."}`
        : first
        ? `Hanukkah begins at sundown on ${new Date(today.getFullYear(), first[0], first[1]).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.`
        : "Eight nights, eight chances to give."
      : days === 0
      ? "Merry Christmas. Every wish below is still open."
      : `${days} ${days === 1 ? "day" : "days"} until Christmas. Every wish below is still open.`;

  return (
    <div className="season-bar">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          {season === "hanukkah" ? <Hanukkiah night={night} /> : <LightString days={days} />}
          <p className="season-display text-[15px] leading-snug text-white">{message}</p>
        </div>
        <div role="group" aria-label="Holiday theme" className="flex shrink-0 rounded-full bg-white/12 p-0.5 text-xs font-semibold">
          {(["christmas", "hanukkah"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={season === s}
              onClick={() => choose(s)}
              className={`rounded-full px-3 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                season === s ? "bg-white text-[var(--season-deep)]" : "text-white/85 hover:text-white"
              }`}
            >
              {s === "christmas" ? "Christmas" : "Hanukkah"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
