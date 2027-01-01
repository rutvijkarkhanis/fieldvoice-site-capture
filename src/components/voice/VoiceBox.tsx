import type { ReactNode } from "react";
import { Mic, Square } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { useSpeech } from "@/lib/use-speech";
import { cn } from "@/lib/utils";

export function VoiceBox({ text, onText, title, hint, children }: { text: string; onText: (t: string) => void; title: string; hint: string; children?: ReactNode }) {
  const { listening, error, start, stop } = useSpeech(text, onText);
  return (
    <section className="rounded-lg border-2 border-primary bg-card p-4 space-y-3" aria-label={title}>
      <button type="button" onClick={listening ? stop : start} aria-pressed={listening}
        className={cn("w-full flex items-center gap-4 rounded-lg p-4 text-left", listening ? "bg-destructive text-white" : "bg-primary text-primary-foreground")}>
        <span className={cn("h-14 w-14 shrink-0 rounded-full bg-background/25 grid place-items-center", listening && "animate-pulse")}>{listening ? <Square className="h-6 w-6" /> : <Mic className="h-7 w-7" />}</span>
        <span>
          <span className="display block text-xl leading-tight">{listening ? "Listening… tap to stop" : text ? "Tap to add more" : title}</span>
          {!listening && !text && <span className="block text-sm">{hint}</span>}
        </span>
      </button>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      <Textarea aria-label="What you said" placeholder="Your words appear here. You can also type, or use the keyboard's mic." value={text} readOnly={listening} onChange={(e) => onText(e.target.value)} rows={text ? 4 : 2} className="text-base" />
      {children}
    </section>
  );
}
