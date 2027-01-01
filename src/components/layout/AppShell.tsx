import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useRouter, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, Mic } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { CaptureProvider, useCapture } from "@/components/app/Capture";
import { cn } from "@/lib/utils";

/** `bare`: the page draws its own top. Otherwise a back arrow and a title. */
export function AppShell({ children, title, wide, bare }: { children: ReactNode; title?: string; wide?: boolean; bare?: boolean }) {
  const { user, loading } = useAuth(), router = useRouter();
  const [stuck, setStuck] = useState(false);
  useEffect(() => { if (!loading) return; const t = setTimeout(() => setStuck(true), 10_000); return () => clearTimeout(t); }, [loading]);
  if (loading) return <div className="sheet-bg grid min-h-screen place-items-center">{stuck ? <button className="min-h-12 underline" onClick={() => window.location.reload()}>It's taking long. Try again</button> : <span className="text-muted-foreground">Opening…</span>}</div>;
  if (!user) return <Navigate to="/login" />;
  return (
    <CaptureProvider>
      <div className="min-h-screen bg-background pb-32">
        {!bare && (
          <header className="sticky top-0 z-30 bg-background pt-[env(safe-area-inset-top)]">
            <div className={cn("mx-auto flex items-center gap-1 px-2 py-2", wide ? "max-w-6xl" : "max-w-xl")}>
              <button type="button" aria-label="Back" onClick={() => (window.history.length > 1 ? router.history.back() : router.navigate({ to: "/" }))} className="grid h-12 w-12 place-items-center rounded-full"><ArrowLeft className="h-6 w-6" /></button>
              <h1 className="text-xl">{title}</h1>
            </div>
          </header>)}
        <main className={cn("mx-auto", wide ? "max-w-6xl" : "max-w-xl", !bare && "px-4 py-2")}>{children}</main>
      </div>
      <Bar />
    </CaptureProvider>
  );
}

function Bar() {
  const path = useRouterState({ select: (s) => s.location.pathname }), { open } = useCapture();
  if (path === "/add" || path.endsWith("/edit")) return null; // these have their own Save
  const tab = (to: "/" | "/leads", label: string, on: boolean) => <Link to={to} aria-current={on ? "page" : undefined} className={cn("grid h-14 flex-1 place-items-center rounded-full text-base font-semibold", on ? "text-foreground" : "text-muted-foreground")}>{label}</Link>;
  return (
    <nav aria-label="Main" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-5 pb-[max(env(safe-area-inset-bottom),0.9rem)]">
      <div className="pointer-events-auto mx-auto flex max-w-sm items-center rounded-full border border-border bg-popover px-2 shadow-2xl shadow-black/60">
        {tab("/", "Now", path === "/")}
        <button type="button" onClick={() => open()} aria-label="Speak" className="-my-3 grid h-20 w-20 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground ring-8 ring-background active:scale-95"><Mic className="h-9 w-9" /></button>
        {tab("/leads", "People", path.startsWith("/leads"))}
      </div>
    </nav>
  );
}
