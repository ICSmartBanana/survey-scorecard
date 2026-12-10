"use client";
/**
 * Hints / tutorial mode.
 *  - First visit to a screen: a short walk-through that dims the page, rings the element and points at it.
 *  - Idle for a while (no clicks or typing): "Need a hand? Are you looking for…" with links that point at
 *    the right button.
 *  - A "?" button on every screen to replay the walk-through or find something.
 *  - <Hint> for inline tips inside a page.
 * Everything except the "?" button respects the user's Hints setting (on by default). Signed-in users'
 * settings live on their account; people answering by link keep them in this browser.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { tourFor, type Audience, type TourStep } from "@/lib/tours";

const IDLE_MS = 40_000;
const LS_HINTS = "guide:hints";
const LS_DONE = "guide:done";
const LS_DISMISSED = "guide:dismissed";

interface Ctx { enabled: boolean; setEnabled: (on: boolean) => void; point: (target: string, label?: string) => void; startTour: () => void; dismissed: (id: string) => boolean; dismiss: (id: string) => void }
const GuideContext = createContext<Ctx>({ enabled: false, setEnabled: () => {}, point: () => {}, startTour: () => {}, dismissed: () => true, dismiss: () => {} });
export const useGuide = () => useContext(GuideContext);

function lsGet<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
function lsSet(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } }
function save(patch: Record<string, unknown>) {
  fetch("/api/me/preferences", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }).catch(() => {});
}

function findTarget(target: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`));
  return all.find((el) => el.getClientRects().length > 0 && el.offsetWidth + el.offsetHeight > 0) ?? null;
}

export function GuideProvider({ audience, signedIn, hints, toursDone, children }: { audience: Audience; signedIn: boolean; hints?: boolean; toursDone?: string[]; children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const tour = useMemo(() => tourFor(audience, pathname), [audience, pathname]);
  const [enabled, setEnabledState] = useState(hints ?? true);
  const [done, setDone] = useState<string[]>(toursDone ?? []);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [pointer, setPointer] = useState<{ target: string; label: string } | null>(null);
  const [idle, setIdle] = useState(false);
  const [menu, setMenu] = useState(false);
  const idleShown = useRef<string | null>(null);

  // Anonymous respondents keep their settings in this browser.
  useEffect(() => {
    setDismissedIds(lsGet<string[]>(LS_DISMISSED, []));
    // Tours finished in this browser count too (covers a save still in flight when the page was left).
    const local = lsGet<string[]>(LS_DONE, []);
    setDone((d) => [...new Set([...d, ...local])]);
    if (!signedIn) setEnabledState(lsGet<boolean>(LS_HINTS, hints ?? true));
  }, [signedIn, hints]);

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    setIdle(false);
    if (!on) setSteps(null);
    lsSet(LS_HINTS, on);
    if (signedIn) save({ hints: on });
  }, [signedIn]);

  const markDone = useCallback((id: string) => {
    setDone((d) => { const n = d.includes(id) ? d : [...d, id]; lsSet(LS_DONE, n); return n; });
    if (signedIn) save({ tourDone: id });
  }, [signedIn]);

  const available = useCallback(() => (tour?.steps ?? []).filter((s) => findTarget(s.target)), [tour]);

  const startTour = useCallback(() => {
    const s = available();
    setMenu(false); setIdle(false); setPointer(null);
    if (s.length) { setSteps(s); setIdx(0); }
  }, [available]);

  const endTour = useCallback(() => {
    setSteps(null);
    if (tour) markDone(tour.id);
  }, [tour, markDone]);

  const point = useCallback((target: string, label = "Here") => {
    setMenu(false); setIdle(false); setSteps(null);
    if (findTarget(target)) setPointer({ target, label });
  }, []);

  // New screen: reset, then auto-start the walk-through the first time (hints on).
  useEffect(() => {
    setSteps(null); setPointer(null); setIdle(false); setMenu(false);
    if (!enabled || !tour || done.includes(tour.id)) return;
    const t = setTimeout(() => {
      if (lsGet<string[]>(LS_DONE, []).includes(tour.id)) return;
      const s = available(); if (s.length) { setSteps(s); setIdx(0); }
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the screen changes or hints are switched on
  }, [pathname, enabled, tour?.id]);

  // "Stuck?" — no clicks or typing for a while.
  useEffect(() => {
    if (!enabled || !tour || steps || idleShown.current === pathname) return;
    let t = setTimeout(() => { idleShown.current = pathname; setIdle(true); }, IDLE_MS);
    const reset = () => { clearTimeout(t); t = setTimeout(() => { idleShown.current = pathname; setIdle(true); }, IDLE_MS); };
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", reset); window.removeEventListener("keydown", reset); };
  }, [enabled, tour, steps, pathname]);

  const dismissed = useCallback((id: string) => dismissedIds.includes(id), [dismissedIds]);
  const dismiss = useCallback((id: string) => setDismissedIds((d) => { const n = [...d, id]; lsSet(LS_DISMISSED, n); return n; }), []);

  const ctx = useMemo(() => ({ enabled, setEnabled, point, startTour, dismissed, dismiss }), [enabled, setEnabled, point, startTour, dismissed, dismiss]);
  const quick = (tour?.quick ?? []).filter((q) => typeof document !== "undefined" && findTarget(q.target));
  const raised = audience === "respondent";

  return (
    <GuideContext.Provider value={ctx}>
      {children}
      {steps && steps[idx] && (
        <Spotlight key={steps[idx].target + idx} step={steps[idx]} index={idx} total={steps.length} dim
          onBack={idx > 0 ? () => setIdx(idx - 1) : undefined}
          onNext={() => (idx < steps.length - 1 ? setIdx(idx + 1) : endTour())}
          onClose={endTour} onHintsOff={() => { endTour(); setEnabled(false); }} />
      )}
      {pointer && <Spotlight step={{ target: pointer.target, title: pointer.label, body: "" }} index={0} total={1} onNext={() => setPointer(null)} onClose={() => setPointer(null)} />}

      {idle && !steps && !pointer && (
        <div role="dialog" aria-label="Need a hand?" className={`fixed right-4 z-[60] w-72 rounded-3xl border border-line bg-white p-4 shadow-xl print:hidden ${raised ? "bottom-24" : "bottom-20"}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="font-hand text-2xl text-brand-700">Need a hand?</div>
            <button className="text-stone-400 hover:text-stone-700" aria-label="Close" onClick={() => setIdle(false)}>×</button>
          </div>
          {quick.length > 0 && <p className="mb-1 text-sm text-stone-600">Are you looking for…</p>}
          <ul className="space-y-1">{quick.map((q) => (
            <li key={q.label}><button className="w-full rounded-xl bg-mint/50 px-3 py-1.5 text-left text-sm hover:bg-mint" onClick={() => point(q.target, q.label)}>→ {q.label}</button></li>
          ))}</ul>
          <div className="mt-3 flex items-center justify-between text-xs">
            <button className="underline" onClick={startTour}>Show me around this page</button>
            <button className="text-stone-500 underline" onClick={() => setEnabled(false)}>Turn hints off</button>
          </div>
        </div>
      )}

      <div className={`fixed right-4 z-[55] print:hidden ${raised ? "bottom-20" : "bottom-4"}`}>
        {menu && (
          <div className="absolute bottom-12 right-0 w-72 rounded-3xl border border-line bg-white p-3 shadow-xl">
            <div className="mb-1 font-hand text-xl text-brand-700">{tour?.title ?? "Help"}</div>
            {tour && <button className="mb-2 w-full rounded-xl bg-brand-50 px-3 py-1.5 text-left text-sm font-semibold hover:bg-mint" onClick={startTour}>▶ Show me around this page</button>}
            {quick.length > 0 && <div className="mb-1 text-xs text-stone-500">Where do I…</div>}
            <ul className="space-y-1">{quick.map((q) => <li key={q.label}><button className="w-full rounded-xl px-3 py-1 text-left text-sm hover:bg-mint/60" onClick={() => point(q.target, q.label)}>→ {q.label}</button></li>)}</ul>
            <label className="mt-2 flex items-center gap-2 border-t border-line pt-2 text-xs text-stone-600">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} data-testid="hints-toggle" /> Hints &amp; tips {enabled ? "on" : "off"}
            </label>
          </div>
        )}
        <button aria-label="Help" data-testid="help-button" onClick={() => setMenu((m) => !m)}
          className="h-10 w-10 rounded-full border border-line bg-white font-hand text-2xl text-brand-700 shadow-md hover:bg-mint">?</button>
      </div>
    </GuideContext.Provider>
  );
}

/** Rings the target, optionally dims the rest of the page, and shows a note with an arrow pointing at it. */
function Spotlight({ step, index, total, dim, onNext, onBack, onClose, onHintsOff }: { step: TourStep; index: number; total: number; dim?: boolean; onNext: () => void; onBack?: () => void; onClose: () => void; onHintsOff?: () => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vw, setVw] = useState(1024);
  const [vh, setVh] = useState(768);

  useEffect(() => {
    const el = findTarget(step.target);
    if (!el) { onClose(); return; }
    const r0 = el.getBoundingClientRect();
    const tall = r0.height > window.innerHeight - 260;
    if (r0.top < 80 || r0.bottom > window.innerHeight - 80) el.scrollIntoView({ block: tall ? "start" : "center", behavior: "smooth" });
    let raf = 0;
    const measure = () => { setRect(el.getBoundingClientRect()); setVw(window.innerWidth); setVh(window.innerHeight); raf = requestAnimationFrame(measure); };
    measure();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-measure per target only
  }, [step.target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!rect) return null;
  const pad = 6;
  const W = Math.min(300, vw - 24);
  // Below the element if it fits, else above, else (very tall element) inside the visible part of it.
  const NOTE = 210;
  const place: "below" | "above" | "inside" = vh - rect.bottom >= NOTE ? "below" : rect.top >= NOTE ? "above" : "inside";
  const below = place === "below";
  const top = place === "below" ? rect.bottom + pad + 18 : place === "inside" ? Math.max(12, Math.min(rect.top + 16, vh - NOTE)) : undefined;
  const bottom = place === "above" ? vh - rect.top + pad + 18 : undefined;
  const cx = rect.left + rect.width / 2;
  const left = Math.max(12, Math.min(vw - W - 12, cx - W / 2));
  const arrowX = Math.max(18, Math.min(W - 18, cx - left));

  return (
    <div className="print:hidden" data-testid="guide-spotlight">
      {dim && <div className="fixed inset-0 z-[70]" onClick={onClose} aria-hidden />}
      <div aria-hidden className="pointer-events-none fixed z-[71] rounded-2xl ring-4 ring-brand-500/80 transition-all duration-200"
        style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: dim ? "0 0 0 9999px rgba(41, 37, 36, 0.38)" : "0 0 0 6px rgba(167, 214, 191, 0.45)" }}>
        {!dim && <span className="absolute inset-0 animate-ping rounded-2xl ring-2 ring-brand-500/60" />}
      </div>
      <div role="dialog" aria-label={step.title} className="fixed z-[72] rounded-3xl border border-line bg-white p-4 shadow-2xl" style={{ left, top, bottom, width: W }}>
        {place !== "inside" && <svg aria-hidden width="28" height="20" viewBox="0 0 28 20" className={`absolute ${below ? "-top-[18px]" : "-bottom-[18px] rotate-180"}`} style={{ left: arrowX - 14 }}>
          <path d="M14 1 C 12 7, 6 10, 2 19 L 26 19 C 22 10, 16 7, 14 1 Z" fill="white" stroke="#e7e1d6" />
        </svg>}
        <div className="flex items-start justify-between gap-2">
          <div className="font-hand text-2xl leading-tight text-brand-700">{dim ? step.title : `👉 ${step.title}`}</div>
          <button className="text-stone-400 hover:text-stone-700" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {step.body && <p className="mt-1 text-sm text-stone-700">{step.body}</p>}
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs text-stone-400">{total > 1 ? `${index + 1} of ${total}` : ""}</span>
          <div className="flex gap-2">
            {onBack && <button className="btn-secondary btn-sm" onClick={onBack}>Back</button>}
            <button className="btn-primary btn-sm" data-testid="guide-next" onClick={onNext} autoFocus>{index < total - 1 ? "Next" : "Got it"}</button>
          </div>
        </div>
        {onHintsOff && index === 0 && <button className="mt-2 text-xs text-stone-500 underline" onClick={onHintsOff}>I know my way around — turn hints off</button>}
      </div>
    </div>
  );
}

/** Inline tip shown only while hints are on; each can be dismissed for good (per browser). */
export function Hint({ id, children, className = "" }: { id: string; children: ReactNode; className?: string }) {
  const g = useGuide();
  if (!g.enabled || g.dismissed(id)) return null;
  return (
    <div className={`flex items-start gap-2 rounded-2xl border border-dashed border-brand-300 bg-butter/50 px-3 py-2 text-sm text-stone-700 ${className}`} data-testid={`hint-${id}`}>
      <span aria-hidden className="font-hand text-xl leading-none text-brand-700">✎</span>
      <div className="flex-1">{children}</div>
      <button className="text-stone-400 hover:text-stone-700" aria-label="Dismiss tip" onClick={() => g.dismiss(id)}>×</button>
    </div>
  );
}
