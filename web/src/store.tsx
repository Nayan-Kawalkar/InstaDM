// The app's state: the selected account, its data and its reels.
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorText, warm } from "./api";
import { recall, remember } from "./cache";
import type { Automation, Data, Media } from "./types";
import { Button, Modal, toast } from "./ui";

export const VIEWS = ["overview", "automations", "activity", "schedule", "instagram", "youtube", "accounts", "claude", "settings"] as const;
export type View = (typeof VIEWS)[number];

interface Confirm { title: string; body: string; action: string; danger?: boolean }
interface MediaState { items: Media[]; /** False if the token may not read views, shares and saves. */ insights: boolean; after: string | null; status: "loading" | "ready" | "error"; error: string }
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
  /** True while someone has asked for a new post and the Schedule page has yet to open its form. */
  composing: boolean;
  compose: (on: boolean) => void;
  logout: () => void;
}

const Context = createContext<Store | null>(null);
export function useStore() {
  const s = use(Context);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}

export const viewFromHash = (): View => (location.hash === "#reels" ? "instagram" : VIEWS.find((v) => v === location.hash.slice(1)) ?? "overview"); // "reels" is its old name
const SAVED_ACCOUNT = "instadm_account";
const NO_MEDIA: MediaState = { items: [], insights: true, after: null, status: "loading", error: "" };

const seenData = (id: string | null) => (id ? recall<Data>("data:" + id) : null);
const seenMedia = (id: string | null): MediaState => (id && recall<MediaState>("media:" + id)) || NO_MEDIA;
const scheduleOf = (id: string) => `/api/schedule?account=${encodeURIComponent(id)}`;

export function StoreProvider({ children, fallback, onLogout }: { children: ReactNode; fallback: (error: string, retry: () => void) => ReactNode; onLogout: () => void }) {
  // Starts with what was here last time, if anything, and refreshes it.
  const [data, setData] = useState(() => seenData(localStorage.getItem(SAVED_ACCOUNT)));
  const [error, setError] = useState("");
  const [view, setView] = useState(viewFromHash);
  const [media, setMedia] = useState(() => seenMedia(localStorage.getItem(SAVED_ACCOUNT)));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [composing, setComposing] = useState(false);
  const [question, setQuestion] = useState<(Confirm & { answer: (yes: boolean) => void }) | null>(null);
  // The account being shown. Answers for any other account are out of date and dropped.
  const current = useRef<string | null>(localStorage.getItem(SAVED_ACCOUNT));

  const changes = useRef(0); // finished ones, so a refresh from before one can't undo it

  const loadMedia = useCallback(async (more = false) => {
    const id = current.current;
    if (!id) return setMedia({ ...NO_MEDIA, status: "ready" });
    let after: string | null = null;
    setMedia((m) => {
      if (more) after = m.after;
      return more ? { ...m, status: "loading" } : seenMedia(id);
    });
    await Promise.resolve(); // let the update above run, so `after` is set
    try {
      const page = await api<{ items: Media[]; insights: boolean; after: string | null }>(`/api/media?account=${encodeURIComponent(id)}${after ? `&after=${encodeURIComponent(after)}` : ""}`);
      if (current.current !== id) return;
      const first: MediaState = { items: page.items, insights: page.insights, after: page.after, status: "ready", error: "" };
      setMedia((m) => (more ? { ...first, items: [...m.items, ...page.items] } : first));
      if (!more) remember("media:" + id, first);
    } catch (e) {
      if (current.current === id) setMedia((m) => ({ ...m, status: "error", error: errorText(e) }));
    }
  }, []);

  const load = useCallback(async (): Promise<void> => {
    const asked = current.current, before = changes.current;
    const next = await api<Data>("/api/data" + (asked ? `?account=${encodeURIComponent(asked)}` : ""));
    if (current.current !== asked) return;
    if (changes.current !== before) return load();
    current.current = next.accountId;
    if (next.accountId) localStorage.setItem(SAVED_ACCOUNT, next.accountId);
    setData(next);
  }, []);

  const start = useCallback(async () => {
    setError("");
    const known = current.current;
    if (known) {
      void loadMedia();
      if (["overview", "schedule"].includes(viewFromHash())) warm(scheduleOf(known));
    }
    try {
      await load();
      if (current.current !== known) void loadMedia(); // the first visit, or that brand is gone
    } catch (e) {
      if (known && seenData(known)) toast.error("Couldn't refresh", { description: errorText(e) });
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

  useEffect(() => { if (data?.accountId) remember("data:" + data.accountId, data); }, [data]);

  const store = useMemo<Store | null>(() => {
    if (!data) return null;
    return {
      data, view, media, draft, composing, loadMedia,
      go: (v) => { location.hash = v; },
      switchAccount: (id) => {
        current.current = id;
        if (id) localStorage.setItem(SAVED_ACCOUNT, id);
        else localStorage.removeItem(SAVED_ACCOUNT);
        setData(seenData(id));
        setMedia(seenMedia(id));
        void start();
      },
      reload: load,
      change: async (body, done) => {
        const id = current.current;
        try {
          const next = await api<Partial<Data>>("/api/data", { body: { account: id, ...body } });
          changes.current++;
          if (current.current === id) setData((d) => d && { ...d, ...next });
          if (done) toast.success(done);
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
      compose: (on) => {
        setComposing(on);
        if (on) location.hash = "schedule";
      },
      logout: async () => {
        await api("/api/auth", { method: "DELETE" }).catch(() => {});
        onLogout();
      },
    };
  }, [data, view, media, draft, composing, load, loadMedia, start, onLogout]);

  const reply = (yes: boolean) => {
    question?.answer(yes);
    setQuestion(null);
  };

  return (
    <>
      {store ? <Context value={store}>{children}</Context> : fallback(error, start)}
      {question && (
        <Modal role="alertdialog" title={question.title} description={question.body} onClose={() => reply(false)}
          footer={<><Button variant="secondary" onPress={() => reply(false)}>Cancel</Button><Button variant={question.danger ? "danger" : "primary"} onPress={() => reply(true)}>{question.action}</Button></>} />
      )}
    </>
  );
}
