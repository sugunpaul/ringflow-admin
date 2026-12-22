import { BarChart3, MessageCircle, PhoneIncoming, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";

// Same split layout as the Phase 1 website's auth pages, in the workspace palette.
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-32 -right-32 size-[30rem] rounded-full bg-teal/20 blur-3xl" />
          <div className="absolute -bottom-40 -left-20 size-[26rem] rounded-full bg-cream/10 blur-3xl" />
        </div>
        <Logo tone="light" href="/login" className="relative" />
        <div className="relative max-w-md">
          <p className="font-display text-4xl leading-tight font-bold text-white">Every call. Every enquiry. One workspace.</p>
          <p className="mt-5 text-white/65">
            See your calls, follow up enquiries and track WhatsApp messages for your business, all in one place.
          </p>
          <ul className="mt-10 space-y-4 text-sm text-white/80">
            {[
              { icon: PhoneIncoming, text: "Every incoming call, answered or missed" },
              { icon: MessageCircle, text: "WhatsApp follow-ups and delivery status" },
              { icon: BarChart3, text: "Reports for your whole team" },
              { icon: ShieldCheck, text: "Your data is only ever visible to your organization" },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 text-teal-100">
                  <Icon aria-hidden className="size-4" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/45">© RingFlow. All rights reserved.</p>
      </aside>

      <div className="flex flex-col bg-white">
        <div className="px-5 py-5 sm:px-10 lg:hidden">
          <Logo href="/login" />
        </div>
        <main id="main" className="flex flex-1 items-center justify-center px-5 pb-16 sm:px-10">
          <div className="w-full max-w-md">{children}</div>
        </main>
      </div>
    </div>
  );
}
