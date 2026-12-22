"use client";

import { useEffect, useState } from "react";

export interface TemplateContent {
  header: string | null;
  body: string;
  footer: string | null;
  variables: string[];
}

/** Fills {{n}} with readable sample values for the preview. */
function render(body: string, variables: string[], samples: Record<string, string>) {
  return body.replace(/\{\{(\d{1,2})\}\}/g, (_, n: string) => {
    const name = variables[Number(n) - 1];
    return name ? (samples[name] || `[${name.replace(/_/g, " ")}]`) : `{{${n}}}`;
  });
}

/** A WhatsApp-style message bubble. */
export function TemplateBubble({ content, samples = {} }: { content: TemplateContent; samples?: Record<string, string> }) {
  return (
    <div className="rounded-xl bg-[#e6ddd4] p-4">
      <div className="max-w-xs rounded-lg rounded-tl-none bg-white p-3 text-sm shadow-sm">
        {content.header ? <p className="mb-1 font-semibold">{content.header}</p> : null}
        <p className="whitespace-pre-wrap">{render(content.body, content.variables, samples)}</p>
        {content.footer ? <p className="mt-1.5 text-xs text-navy/50">{content.footer}</p> : null}
      </div>
    </div>
  );
}

/** Live preview of the template form's current (unsaved) values, with editable sample values. */
export function LiveTemplatePreview({ initial }: { initial: TemplateContent }) {
  const [content, setContent] = useState(initial);
  const [samples, setSamples] = useState<Record<string, string>>({});

  useEffect(() => {
    const ids = ["header", "body", "footer", "variables"] as const;
    const read = () => {
      const get = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? "";
      setContent({
        header: get("header") || null,
        body: get("body"),
        footer: get("footer") || null,
        variables: get("variables")
          .split(",")
          .map((v) => v.trim().toLowerCase())
          .filter(Boolean),
      });
    };
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    els.forEach((el) => el.addEventListener("input", read));
    return () => els.forEach((el) => el.removeEventListener("input", read));
  }, []);

  return (
    <div className="space-y-4">
      <TemplateBubble content={content} samples={samples} />
      {content.variables.length ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-navy/60 uppercase">Try sample values</p>
          {content.variables.map((v, i) => (
            <label key={`${v}-${i}`} className="flex items-center gap-2 text-sm">
              <code className="w-36 shrink-0 truncate text-xs text-navy/60">
                {`{{${i + 1}}}`} {v}
              </code>
              <input
                value={samples[v] ?? ""}
                onChange={(e) => setSamples({ ...samples, [v]: e.target.value })}
                className="h-8 min-w-0 flex-1 rounded-lg border border-line px-2 text-sm"
                maxLength={60}
              />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
