"use client";

import { useEffect, useState } from "react";
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";

const SCENARIOS = [
  { key: "business_hours_greeting", label: "Business hours" },
  { key: "after_hours_greeting", label: "After hours" },
  { key: "holiday_greeting", label: "Holiday" },
  { key: "fallback_message", label: "Call can't connect" },
] as const;

function fieldValue(id: string): string {
  const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  return el?.value.trim() ?? "";
}

/**
 * Plays what a caller would hear, using the browser's speech synthesis (not
 * the production voice provider, which isn't connected in this phase).
 * Reads the current, unsaved form values.
 */
export function GreetingPreview({ businessName }: { businessName: string }) {
  const [scenario, setScenario] = useState<(typeof SCENARIOS)[number]["key"]>("business_hours_greeting");
  const [script, setScript] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    // Feature detection has to run in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(typeof window !== "undefined" && "speechSynthesis" in window);
    return () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  function build(): string {
    const parts = scenario === "fallback_message"
      ? [fieldValue("fallback_message")]
      : [fieldValue("business_greeting"), fieldValue("welcome_message"), fieldValue(scenario)];
    return parts.filter(Boolean).join(" ");
  }

  function play() {
    const text = build();
    setScript(text);
    if (!supported || !text) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const pronunciation = fieldValue("name_pronunciation");
    const spoken = pronunciation && businessName ? text.split(businessName).join(pronunciation.replace(/-/g, " ")) : text;
    const utterance = new SpeechSynthesisUtterance(spoken);
    const lang = fieldValue("language") || "en-GB";
    utterance.lang = lang;
    utterance.rate = Number(fieldValue("speaking_rate")) || 1;
    const gender = fieldValue("voice_gender");
    const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
    const byGender = voices.find((v) => new RegExp(gender === "male" ? "male|daniel|george|david|james" : "female|samantha|serena|kate|susan|zira", "i").test(v.name));
    utterance.voice = byGender ?? voices[0] ?? null;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(utterance);
  }

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Scenario" className="flex flex-wrap gap-1.5">
        {SCENARIOS.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={scenario === s.key}
            onClick={() => setScenario(s.key)}
            className={
              scenario === s.key
                ? "rounded-full bg-navy px-3 py-1 text-xs font-semibold text-white"
                : "rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-navy/70 hover:bg-navy-50"
            }
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="button" onClick={play} variant="navy">
          <Play aria-hidden className="size-4" /> {supported ? "Play preview" : "Show script"}
        </Button>
        {speaking ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              window.speechSynthesis.cancel();
              setSpeaking(false);
            }}
          >
            <Square aria-hidden className="size-4" /> Stop
          </Button>
        ) : null}
      </div>
      <div aria-live="polite" className="rounded-lg bg-navy-50 p-4 text-sm leading-relaxed">
        {script ? <>&ldquo;{script}&rdquo;</> : <span className="text-navy/55">Press play to hear the greeting with your unsaved changes.</span>}
      </div>
      <p className="text-xs text-navy/55">
        {supported
          ? "Preview uses your browser's built-in voice, so it won't sound exactly like the phone line."
          : "Your browser can't play speech, so the preview shows the script only."}
      </p>
    </div>
  );
}
