import Link from "next/link";
import { Search, X } from "lucide-react";

export interface FilterSelect {
  name: string;
  label: string;
  value?: string;
  options: readonly { value: string; label: string }[];
}

/**
 * Plain GET form for list filters: works without JavaScript and keeps every
 * filter in the URL. Values are validated again on the server.
 */
export function ListFilters({
  basePath,
  search,
  selects = [],
  texts = [],
  dates,
  hidden = {},
}: {
  basePath: string;
  search?: { name?: string; value?: string; placeholder: string };
  texts?: { name: string; label: string; value?: string; inputMode?: "tel" | "text" }[];
  selects?: FilterSelect[];
  dates?: { from?: string; to?: string };
  hidden?: Record<string, string | undefined>;
}) {
  const active =
    Boolean(search?.value) ||
    selects.some((s) => s.value) ||
    texts.some((t) => t.value) ||
    Boolean(dates?.from) ||
    Boolean(dates?.to);
  const control = "h-9 rounded-lg border border-line bg-white px-2.5 text-sm text-navy focus:border-teal focus:ring-4 focus:ring-teal/15 focus:outline-none";
  return (
    <form method="get" action={basePath} className="flex flex-wrap items-end gap-2 border-b border-line p-4" role="search">
      {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      {search ? (
        <div className="relative min-w-56 flex-1">
          <label htmlFor="filter-q" className="sr-only">Search</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-navy/40" />
          <input
            id="filter-q"
            name={search.name ?? "q"}
            defaultValue={search.value}
            placeholder={search.placeholder}
            maxLength={80}
            className={`${control} w-full pl-8`}
          />
        </div>
      ) : null}
      {texts.map((t) => (
        <div key={t.name}>
          <label htmlFor={`filter-${t.name}`} className="sr-only">{t.label}</label>
          <input
            id={`filter-${t.name}`}
            name={t.name}
            defaultValue={t.value}
            placeholder={t.label}
            maxLength={40}
            inputMode={t.inputMode}
            className={`${control} w-40`}
          />
        </div>
      ))}
      {selects.map((s) => (
        <div key={s.name}>
          <label htmlFor={`filter-${s.name}`} className="sr-only">{s.label}</label>
          <select id={`filter-${s.name}`} name={s.name} defaultValue={s.value ?? ""} className={control}>
            <option value="">{s.label}: All</option>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      ))}
      {dates ? (
        <>
          <div>
            <label htmlFor="filter-from" className="block text-[11px] font-medium text-navy/55">From</label>
            <input id="filter-from" type="date" name="from" defaultValue={dates.from} className={control} />
          </div>
          <div>
            <label htmlFor="filter-to" className="block text-[11px] font-medium text-navy/55">To</label>
            <input id="filter-to" type="date" name="to" defaultValue={dates.to} className={control} />
          </div>
        </>
      ) : null}
      <button type="submit" className="h-9 rounded-lg bg-navy px-3.5 text-sm font-semibold text-white hover:bg-navy-800">
        Filter
      </button>
      {active ? (
        <Link href={basePath} className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-medium text-navy/65 hover:bg-navy-50">
          <X aria-hidden className="size-3.5" /> Clear
        </Link>
      ) : null}
    </form>
  );
}
