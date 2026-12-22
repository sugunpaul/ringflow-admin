"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarRange } from "lucide-react";
import { Spinner } from "@/components/ui/form";
import { RANGE_OPTIONS, type RangeKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** Date presets plus a custom range. Writes ?range=&from=&to= and keeps other filters. */
export function DateRangeFilter({ value, from, to, timezone }: { value: RangeKey; from: string; to: string; timezone: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(value === "custom");
  const [range, setRange] = useState({ from, to });

  function apply(next: Record<string, string | null>) {
    const q = new URLSearchParams(params.toString());
    q.delete("page");
    for (const [k, v] of Object.entries(next)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    start(() => router.push(`${pathname}?${q.toString()}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Date range" className="inline-flex flex-wrap rounded-lg border border-line bg-white p-0.5">
        {RANGE_OPTIONS.map((o) => {
          const selected = o.key === "custom" ? custom : !custom && value === o.key;
          return (
            <button
              key={o.key}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                if (o.key === "custom") setCustom(true);
                else {
                  setCustom(false);
                  apply({ range: o.key, from: null, to: null });
                }
              }}
              className={cn(
                "rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors",
                selected ? "bg-navy text-white" : "text-navy/70 hover:bg-navy-50",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {custom ? (
        <form
          className="flex flex-wrap items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (range.from && range.to && range.from <= range.to) apply({ range: "custom", from: range.from, to: range.to });
          }}
        >
          <CalendarRange aria-hidden className="size-4 text-navy/50" />
          <label className="sr-only" htmlFor="range-from">From</label>
          <input
            id="range-from"
            type="date"
            value={range.from}
            max={range.to}
            onChange={(e) => setRange({ ...range, from: e.target.value })}
            className="h-8 rounded-lg border border-line bg-white px-2 text-xs"
          />
          <span className="text-xs text-navy/50">to</span>
          <label className="sr-only" htmlFor="range-to">To</label>
          <input
            id="range-to"
            type="date"
            value={range.to}
            min={range.from}
            onChange={(e) => setRange({ ...range, to: e.target.value })}
            className="h-8 rounded-lg border border-line bg-white px-2 text-xs"
          />
          <button type="submit" className="h-8 rounded-lg bg-navy px-3 text-xs font-semibold text-white hover:bg-navy-800">
            Apply
          </button>
        </form>
      ) : null}
      {pending ? <Spinner className="text-navy/50" /> : null}
      <span className="text-xs text-navy/45">Times in {timezone}</span>
    </div>
  );
}
