import { FlaskConical } from "lucide-react";

/** Shown on every page of a demo organization. */
export function SampleDataBanner() {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-xl border border-dashed border-amber-500/70 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>
        <strong className="font-semibold">Demo organization: SAMPLE DATA.</strong> Calls, enquiries and messages here were generated for
        demonstration. Integrations are <strong>DEMO ONLY</strong> or <strong>NOT CONNECTED</strong>: no real calls or WhatsApp messages are
        sent.
      </p>
    </div>
  );
}
