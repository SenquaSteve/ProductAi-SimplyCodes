"use client";

import { useEffect, useState } from "react";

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
  const colors = ["var(--season-gold)", "#e5566d", "var(--season-silver)", "#ffffff"];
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
  const [today, setToday] = useState<Date | null>(null);

  // Runs in the browser only, so the server render never disagrees about the date.
  useEffect(() => setToday(new Date()), []);

  if (!today) return <div className="season-bar h-[58px]" aria-hidden="true" />;

  const night = hanukkahNight(today);
  const days = daysUntilChristmas(today);
  const hanukkah = night > 0 ? `${ORDINALS[night - 1]} night of Hanukkah` : null;
  const christmas = days === 0 ? "Merry Christmas" : `${days} ${days === 1 ? "day" : "days"} until Christmas`;

  return (
    <div className="season-bar">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          {hanukkah && <Hanukkiah night={night} />}
          <p className="season-display text-[15px] leading-snug text-white">
            {hanukkah ? `${hanukkah}. ${christmas}.` : `${christmas}.`}
          </p>
        </div>
        <div className="hidden min-w-0 sm:block">
          <LightString days={days} />
        </div>
      </div>
    </div>
  );
}
