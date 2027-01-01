import { useCallback, useEffect, useRef, useState } from "react";

const recogniser = () => (typeof window === "undefined" ? null : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null));
const KEYBOARD = "Use the microphone on your keyboard in the box below; it works the same way.";

/** One microphone. What is said is added to `text`, so a pause, a second tap or typing never loses earlier words. */
export function useSpeech(text: string, onText: (t: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const rec = useRef<any>(null), stopped = useRef(false);
  const send = useRef(onText); send.current = onText;

  const stop = useCallback(() => { stopped.current = true; try { rec.current?.stop(); } catch { /* already stopped */ } setListening(false); }, []);
  const start = useCallback((already?: string) => {
    setError(""); stopped.current = false;
    const Ctor = recogniser();
    if (!Ctor) { setError(`This browser can't listen by itself. ${KEYBOARD}`); return; }
    try { rec.current?.abort(); } catch { /* nothing running */ }
    const before = (already ?? text).trim(), r = new Ctor(), began = Date.now(); let any = false;
    r.continuous = true; r.interimResults = true; r.lang = "en-IN";
    // every result is read again each time: some phones revise or repeat earlier pieces
    r.onresult = (e: any) => {
      if (rec.current !== r) return; any = true;
      const said = Array.from(e.results as ArrayLike<any>, (x) => x[0].transcript.trim()).filter(Boolean)
        .reduce((all: string, x: string) => (x.toLowerCase().startsWith(all.toLowerCase()) ? x : `${all} ${x}`), "").trim(); // Android can send the whole sentence so far as a new piece
      send.current([before, said].filter(Boolean).join(" "));
    };
    r.onerror = (e: any) => {
      if (rec.current !== r || e.error === "aborted") return; any = true;
      setError(e.error === "no-speech" ? "Didn't hear anything. Tap the mic and try again."
        : e.error === "network" ? `Listening needs internet. ${KEYBOARD}`
        : e.error === "not-allowed" || e.error === "service-not-allowed" ? `The microphone isn't allowed here. ${KEYBOARD}` : `Couldn't listen. ${KEYBOARD}`);
    };
    r.onend = () => { if (rec.current !== r) return; setListening(false); if (!any && !stopped.current && Date.now() - began < 1500) setError(`This phone isn't letting the app listen here. ${KEYBOARD}`); };
    rec.current = r;
    try { r.start(); setListening(true); } catch { setListening(false); setError(`Couldn't listen. ${KEYBOARD}`); }
  }, [text]);
  useEffect(() => () => { const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* gone */ } }, []);
  return { listening, error, start, stop };
}
