"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import type { SnackWeeks } from "@/lib/staff/food-weeks";
import { useRevenueVisibility } from "./masked-revenue";
import styles from "./snack-weeks.module.css";

type Period = SnackWeeks["current"];
type Metric = "cents" | "portions";

const euros = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const percent = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

function dates({ from, to }: Period) {
  const start = shortDate.format(new Date(from));
  return from === to ? start : start + " – " + shortDate.format(new Date(to));
}

function amount(value: number | null, metric: Metric) {
  if (value === null) return "–";
  return metric === "cents" ? euros.format(value / 100) : value + (value === 1 ? " Portion" : " Portionen");
}

function change(current: number, previous: number, metric: Metric) {
  const delta = current - previous;
  const signed = (delta > 0 ? "+" : delta < 0 ? "−" : "") + amount(Math.abs(delta), metric);
  return previous > 0 ? signed + " (" + percent.format(delta / previous) + ")" : signed;
}

export function SnackWeekComparison({ weeks }: { weeks: SnackWeeks }) {
  const { current, previous, full, until } = weeks;
  const [metric, setMetric] = useState<Metric>("cents");
  const [visible, setVisible] = useRevenueVisibility();
  const money = metric === "cents";
  const masked = money && !visible;
  const now = current[metric];
  const before = previous?.[metric] ?? null;
  const cutoff = until ? "Jeweils bis " + until + " Uhr" : "Jeweils bis " + weekday.format(new Date(current.to));
  const mask = "••••";

  function card(label: string, period: Period) {
    return <div className={styles.card}>
      <b>{label}</b>
      <small>{dates(period)}</small>
      <strong>{masked ? mask : amount(period[metric], metric)}</strong>
      {money && <small>{masked ? mask : amount(period.perGuestCents, "cents")} / Gast</small>}
    </div>;
  }

  return <section className={styles.weeks} aria-label="Wochenvergleich der Bar-Snacks">
    <div className={styles.controls}>
      <div className="service-switch" role="group" aria-label="Kennzahl im Wochenvergleich">
        <button type="button" aria-pressed={money} onClick={() => setMetric("cents")}>Umsatz</button>
        <button type="button" aria-pressed={!money} onClick={() => {
          setVisible(false);
          setMetric("portions");
        }}>Portionen</button>
      </div>
      {money && <button className={styles.eye} type="button" onClick={() => setVisible(!visible)}
        aria-label={visible ? "Wochenumsätze verbergen" : "Wochenumsätze für 5 Sekunden anzeigen"}>
        {visible ? <EyeOff size={20} aria-hidden="true"/> : <Eye size={20} aria-hidden="true"/>}
      </button>}
    </div>
    {previous ? <>
      <div className={styles.pair}>
        {card("Diese Woche", current)}
        {card("Vorwoche", previous)}
      </div>
      <div className={styles.delta}>
        {previous.evenings === 0 ? <small>Keine Zahlungen im Vergleichszeitraum der Vorwoche</small>
          : now === null || before === null ? <small>Umsatzdaten unvollständig</small>
          : <b>{masked ? mask : change(now, before, metric)}</b>}
        <small>{cutoff}</small>
      </div>
    </> : <div className={styles.delta}>Diese Woche noch keine Zahlungen</div>}
    <div className={styles.full}>
      <div><b>Vorwoche gesamt</b><small>{dates(full)}</small></div>
      <strong>{masked ? mask : amount(full[metric], metric)}</strong>
    </div>
    {money && previous && <small>SumUp-Snackumsatz je gebuchtem Gast laut Ticket Tailor</small>}
    {(full.uncategorized || current.uncategorized) && <small>Artikel ohne Kategorie sind nicht enthalten.</small>}
  </section>;
}
