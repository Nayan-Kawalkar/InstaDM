// The app's state: the selected account, its data and its reels.
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertDialog, toast } from "@windesign-ds/react";
import { api, errorText } from "./api";
import type { Automation, Data, Media } from "./types";

export const VIEWS = ["overview", "automations", "reels", "schedule", "activity", "accounts", "settings"] as const;
export type View = (typeof VIEWS)[number];

interface Confirm { title: string; body: string; action: string; danger?: boolean }
interface MediaState { items: Media[]; after: string | null; status: "loading" | "ready" | "error"; error: string }
export interface Draft { value: Automation; isNew: boolean }

interface Store {
  data: Data;
  view: View;
  go: (v: View) => void;
  switchAccount: (id: string | null) => void;
  reload: () => Promise<void>;
  /** Sends a change for the current account. Resolves to false if it failed (the person has been told). */
  change: (body: { action: string } & Record<string, unknown>, done?: string) => Promise<boolean>;
  media: MediaState;
  loadMedia: (more?: boolean) => void;
  confirm: (c: Confirm) => Promise<boolean>;
  draft: Draft | null;
  edit: (value: Automation, isNew?: boolean) => void;
  closeEditor: () => void;
  logout: () => void;
}

const Context = createContext<Store | null>(null);
export function useStore() {
  const s = use(Context);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}

const viewFromHash = (): View => VIEWS.find((v) => v === location.hash.slice(1)) ?? "overview";
const SAVED_ACCOUNT = "instadm_account";
const NO_MEDIA: MediaState = { items: [], after: null, status: "loading", error: "" };

export function StoreProvider({ children, fallback, onLogout }: { children: ReactNode; fallback: (error: string, retry: () => void) => ReactNode; onLogout: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState(viewFromHash);
  const [media, setMedia] = useState(NO_MEDIA);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [question, setQuestion] = useState<(Confirm & { answer: (yes: boolean) => void }) | null>(null);
  // The account being shown. Answers for any other account are out of date and dropped.
  const current = useRef<string | null>(localStorage.getItem(SAVED_ACCOUNT));

  const loadMedia = useCallback(async (more = false) => {
    const id = current.current;
    if (!id) return setMedia({ ...NO_MEDIA, status: "ready" });
    let after: string | null = null;
    setMedia((m) => {
      if (more) after = m.after;
      return more ? { ...m, status: "loading" } : NO_MEDIA;
    });
    await Promise.resolve(); // let the update above run, so `after` is set
    try {
      const page = await api<{ items: Media[]; after: string | null }>(`/api/media?account=${encodeURIComponent(id)}${after ? `&after=${encodeURIComponent(after)}` : ""}`);
      if (current.current === id) setMedia((m) => ({ items: more ? [...m.items, ...page.items] : page.items, after: page.after, status: "ready", error: "" }));
    } catch (e) {
      if (current.current === id) setMedia((m) => ({ ...m, status: "error", error: errorText(e) }));
    }
  }, []);

  const load = useCallback(async () => {
    const asked = current.current;
    const next = await api<Data>("/api/data" + (asked ? `?account=${encodeURIComponent(asked)}` : ""));
    if (current.current !== asked) return;
    current.current = next.accountId;
    if (next.accountId) localStorage.setItem(SAVED_ACCOUNT, next.accountId);
    setData(next);
  }, []);

  const start = useCallback(async () => {
    setError("");
    try {
      await load();
      void loadMedia();
    } catch (e) {
      setError(errorText(e));
    }
  }, [load, loadMedia]);

  useEffect(() => {
    void start();
    const onHash = () => {
      setView(viewFromHash());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, [start]);

  const store = useMemo<Store | null>(() => {
    if (!data) return null;
    return {
      data, view, media, draft, loadMedia,
      go: (v) => { location.hash = v; },
      switchAccount: (id) => {
        current.current = id;
        setData(null);
        setMedia(NO_MEDIA);
        void start();
      },
      reload: load,
      change: async (body, done) => {
        const id = current.current;
        try {
          const next = await api<Partial<Data>>("/api/data", { body: { account: id, ...body } });
          if (current.current === id) setData((d) => d && { ...d, ...next });
          if (done) toast.success(done, { timeout: 3000 });
          return true;
        } catch (e) {
          toast.error("That didn't work", { description: errorText(e) });
          return false;
        }
      },
      confirm: (c) => new Promise((answer) => setQuestion({ ...c, answer })),
      edit: (value, isNew = !value.id) => {
        const copy = structuredClone(value);
        if (!copy.delivery.resources.length) copy.delivery.resources.push({ title: "", url: "" });
        setDraft({ value: copy, isNew });
      },
      closeEditor: () => setDraft(null),
      logout: async () => {
        await api("/api/auth", { method: "DELETE" }).catch(() => {});
        onLogout();
      },
    };
  }, [data, view, media, draft, load, loadMedia, start, onLogout]);

  const reply = (yes: boolean) => {
    question?.answer(yes);
    setQuestion(null);
  };

  return (
    <>
      {store ? <Context value={store}>{children}</Context> : fallback(error, start)}
      {question && (
        <AlertDialog isOpen onOpenChange={(open) => !open && reply(false)} title={question.title} variant={question.danger ? "danger" : "default"} primaryActionLabel={question.action} onPrimaryAction={() => reply(true)} onCancel={() => reply(false)}>
          {question.body}
        </AlertDialog>
      )}
    </>
  );
}
