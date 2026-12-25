import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RiAddLine, RiCheckLine, RiCloseLine, RiDeleteBinLine } from "@remixicon/react";
import { Cover } from "./common";
import { Preview } from "./Preview";
import { LIMIT, captionShort, flowOf, forSaving, validate, withFlow, type Flow } from "../lib";
import { useStore, type Draft } from "../store";
import type { Automation, Resource } from "../types";
import { Alert, Button, Checkbox, Disclosure, Input, RadioCard, RadioGroup, SearchField, Segmented, Switch, Tags, Textarea, Workspace, cx } from "../ui";

const FLOWS: { id: Flow; title: string; text: string }[] = [
  { id: "followers", title: "Followers only", text: "They tap a button, then must follow you to get the links." },
  { id: "button", title: "Tap to get", text: "They get a DM with a button. Tapping it sends the links." },
  { id: "instant", title: "Send instantly", text: "The links go straight to their DMs, with no button." },
];

export default function Editor({ draft }: { draft: Draft }) {
  const { change, confirm, closeEditor } = useStore();
  const { isNew } = draft;
  const [d, setD] = useState(draft.value);
  const [word, setWord] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [tab, setTab] = useState<"setup" | "preview">("setup");
  const [saving, setSaving] = useState(false);
  const original = useRef(JSON.stringify(draft.value));
  const top = useRef<HTMLDivElement>(null);
  const flow = flowOf(d);
  const set = (patch: Partial<Automation>) => setD((x) => ({ ...x, ...patch }));

  const withWords = (x: Automation, text: string): Automation => {
    const words = text.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);
    return words.length ? { ...x, trigger: { ...x.trigger, keywords: [...new Set([...x.trigger.keywords, ...words])] } } : x;
  };
  const addWord = () => {
    setD((x) => withWords(x, word));
    setWord("");
  };

  const dirty = Boolean(word.trim()) || JSON.stringify(d) !== original.current;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function close() {
    if (saving) return;
    if (!dirty || (await confirm({ title: "Discard changes?", body: "Your edits to this auto-DM haven't been saved.", action: "Discard", danger: true }))) closeEditor();
  }
  async function save() {
    const final = withWords(d, word);
    setD(final);
    setWord("");
    const problems = validate(final);
    setErrors(problems);
    if (problems.length) {
      setTab("setup");
      requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
      return;
    }
    setSaving(true);
    if (await change({ action: "saveAutomation", automation: forSaving(final) }, isNew ? "Auto-DM created" : "Saved")) closeEditor();
    else setSaving(false);
  }
  async function remove() {
    if (!(await confirm({ title: `Delete “${draft.value.name}”?`, body: "People commenting on its reels won't get DMs anymore. This can't be undone.", action: "Delete", danger: true }))) return;
    if (await change({ action: "deleteAutomation", id: d.id }, "Auto-DM deleted")) closeEditor();
  }

  const links = d.delivery.resources.filter((r) => r.url.trim()).length;
  // The order things happen in on Instagram, which is also the order to set them up in.
  const parts: { id: string; label: string; done: boolean }[] = [
    { id: "reels", label: "Reels", done: d.scope === "all" || d.mediaIds.length > 0 },
    { id: "comment", label: "Comment", done: d.trigger.anyComment || d.trigger.keywords.length > 0 },
    { id: "follow", label: "Follow", done: true },
    { id: "links", label: "Links", done: links > 0 || Boolean(d.delivery.message.trim()) },
    ...(flow === "instant" ? [] : [{ id: "messages", label: "Messages", done: Boolean(d.opener.text.trim()) && (flow !== "followers" || Boolean(d.followPrompt.text.trim())) }]),
    { id: "reply", label: "Public reply", done: d.publicReplies.some((r) => r.trim()) },
  ];

  return (
    <Workspace
      title={isNew ? "New auto-DM" : draft.value.name}
      onClose={() => void close()}
      header={<Switch isSelected={d.enabled} onChange={(enabled) => set({ enabled })}>{d.enabled ? "On" : "Off"}</Switch>}
      footer={
        <>
          {!isNew && <Button variant="tertiary" leadingIcon={RiDeleteBinLine} onPress={remove}>Delete</Button>}
          <Button isPending={saving} onPress={save}>{isNew ? "Create auto-DM" : "Save changes"}</Button>
        </>
      }
    >
      <div ref={top} className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-9">
        <Segmented label="Editor view" className="mb-6 w-full! lg:hidden" value={tab} onChange={setTab} options={[{ id: "setup", label: "Setup" }, { id: "preview", label: "Preview" }]} />
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[9rem_minmax(0,1fr)_20rem]">
          <nav aria-label="Steps" className="sticky top-9 hidden xl:block">
            <ol>
              {parts.map((p, i) => (
                <li key={p.id} className="relative pb-5 last:pb-0">
                  {i < parts.length - 1 && <span aria-hidden className="absolute start-[0.6875rem] top-6 bottom-0 w-px bg-line" />}
                  <button type="button" onClick={() => document.getElementById(`part-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })} className="flex cursor-pointer items-center gap-2.5 rounded-sm text-start text-fg-2 outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <span aria-hidden className={cx("grid size-5.5 place-items-center rounded-full", p.done ? "bg-accent text-white" : "ring-1 ring-line-strong ring-inset")}>{p.done && <RiCheckLine className="size-3.5" />}</span>
                    {p.label}<span className="sr-only">{p.done ? " (done)" : " (to do)"}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <div className={cx("flex min-w-0 flex-col divide-y", tab === "preview" && "max-lg:hidden")}>
            {errors.length > 0 && (
              <div className="pb-6"><Alert tone="danger" title="Fix these to save" announce="assertive"><ul className="list-disc ps-4">{errors.map((e) => <li key={e}>{e}</li>)}</ul></Alert></div>
            )}
            <Section id="name" title="Name" text="Only you see this.">
              <Input aria-label="Name" placeholder="e.g. Free Figma kit" maxLength={80} value={d.name} onChange={(name) => set({ name })} />
            </Section>

            <Section id="reels" title="Which reels?" text={d.scope === "media" ? `${d.mediaIds.length} selected.` : `Runs on every post. Choose any to skip (${d.excludeMediaIds.length} skipped).`}>
              <Segmented label="Which reels" value={d.scope} onChange={(scope) => set({ scope })} options={[{ id: "media", label: "Specific reels" }, { id: "all", label: "All posts" }]} />
              <ReelPicker d={d} set={set} isNew={isNew} />
            </Section>

            <Section id="comment" title="What should they comment?" text="Capital letters don't matter. Press Enter after each word.">
              {d.trigger.keywords.length > 0 && (
                <Tags label="Keywords" items={d.trigger.keywords} onRemove={(keys) => set({ trigger: { ...d.trigger, keywords: d.trigger.keywords.filter((k) => !keys.has(k)) } })} />
              )}
              <div className="flex gap-2">
                <Input aria-label="Add a keyword" className="flex-1" placeholder="e.g. link" value={word} onChange={setWord} onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== ",") return;
                  e.preventDefault();
                  addWord();
                }} />
                <Button variant="secondary" isDisabled={!word.trim()} onPress={addWord}>Add</Button>
              </div>
              <Checkbox isSelected={d.trigger.anyComment} onChange={(anyComment) => set({ trigger: { ...d.trigger, anyComment } })}>Reply to every comment, even without a keyword</Checkbox>
              <Disclosure title="More options">
                <div className="flex flex-col gap-4">
                  <RadioGroup aria-label="How to match" value={d.trigger.matchMode} onChange={(m) => set({ trigger: { ...d.trigger, matchMode: m as "contains" | "word" } })}>
                    <RadioCard value="contains" title="Contains the word" description="“links pls” matches link." />
                    <RadioCard value="word" title="Exact word only" description="“links” doesn't match link." />
                  </RadioGroup>
                  <Checkbox isSelected={d.trigger.dmKeywords} onChange={(dmKeywords) => set({ trigger: { ...d.trigger, dmKeywords } })}>Also works if they DM you the word</Checkbox>
                </div>
              </Disclosure>
            </Section>

            <Section id="follow" title="How should it work?" text="You can change the messages below.">
              <RadioGroup aria-label="How it works" value={flow} className="sm:grid-cols-3" onChange={(f) => setD((x) => withFlow(x, f as Flow))}>
                {FLOWS.map((f) => <RadioCard key={f.id} value={f.id} title={f.title} description={f.text} />)}
              </RadioGroup>
            </Section>

            <Section id="links" title="What do they get?" text="Use {username} for their name.">
              <Textarea label="Message" rows={2} maxLength={LIMIT.text} showCount placeholder="Here you go 🎉" value={d.delivery.message} onChange={(message) => set({ delivery: { ...d.delivery, message } })} />
              <Links value={d.delivery.resources} onChange={(resources) => set({ delivery: { ...d.delivery, resources } })} />
              <Disclosure title="How links are shown">
                <div className="flex flex-col items-start gap-3">
                  <Segmented label="Link style" value={d.delivery.style} onChange={(style) => set({ delivery: { ...d.delivery, style } })} options={[{ id: "buttons", label: "Tappable buttons" }, { id: "text", label: "Plain links" }]} />
                  <p className="text-sm text-fg-2">Buttons work for up to 3 links, with button text of up to 20 characters. With more links, they're sent as plain links.</p>
                </div>
              </Disclosure>
            </Section>

            {flow !== "instant" && (
              <Section id="messages" title="Opening DM" text="The first message, with a button they tap.">
                <MessageWithButton value={d.opener} onChange={(v) => set({ opener: { ...d.opener, ...v } })} />
              </Section>
            )}
            {flow === "followers" && (
              <Section id="unfollowed" title="If they don't follow you yet" text="Tapping the button checks again.">
                <MessageWithButton value={d.followPrompt} onChange={(followPrompt) => set({ followPrompt })} />
              </Section>
            )}
            <Section id="reply" title="Reply under the comment" text="Optional. One per line. A random one is used, so replies don't look like spam.">
              <Textarea aria-label="Public replies" rows={3} placeholder="Sent you a DM! 📩" value={d.publicReplies.join("\n")} onChange={(t) => set({ publicReplies: t ? t.split("\n") : [] })} />
            </Section>
          </div>
          <aside aria-label="Preview" className={cx("lg:sticky lg:top-6 lg:max-h-[calc(100dvh-7.5rem)] lg:overflow-y-auto", tab === "setup" && "max-lg:hidden")}><Preview d={d} word={word} /></aside>
        </div>
      </div>
    </Workspace>
  );
}

const Section = ({ id, title, text, children }: { id: string; title: string; text: string; children: ReactNode }) => (
  <section id={`part-${id}`} className="flex scroll-mt-4 flex-col gap-4 py-7 first:pt-0">
    <div><h3 className="font-display text-xl font-semibold">{title}</h3><p className="text-fg-2">{text}</p></div>
    {children}
  </section>
);

function MessageWithButton({ value, onChange }: { value: { text: string; button: string }; onChange: (v: { text: string; button: string }) => void }) {
  const { text, button } = value;
  return (
    <>
      <Textarea label="Message" rows={3} maxLength={LIMIT.text} showCount value={text} onChange={(t) => onChange({ text: t, button })} />
      <Input label="Button text" maxLength={LIMIT.button} hint={`${button.length}/${LIMIT.button} characters`} value={button} onChange={(b) => onChange({ text, button: b })} />
    </>
  );
}

function Links({ value, onChange }: { value: Resource[]; onChange: (v: Resource[]) => void }) {
  const update = (i: number, patch: Partial<Resource>) => onChange(value.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium text-fg">Links</legend>
      {value.map((r, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
            <Input aria-label={`Link ${i + 1} button text`} placeholder="Button text, e.g. Get the kit" maxLength={80} value={r.title} onChange={(title) => update(i, { title })} />
            <Input aria-label={`Link ${i + 1} address`} type="url" placeholder="https://…" value={r.url} onChange={(url) => update(i, { url })} />
          </div>
          <Button iconOnly variant="tertiary" leadingIcon={RiCloseLine} aria-label={`Remove link ${i + 1}`} onPress={() => onChange(value.length > 1 ? value.filter((_, k) => k !== i) : [{ title: "", url: "" }])} />
        </div>
      ))}
      <Button size="sm" variant="secondary" leadingIcon={RiAddLine} className="self-start" isDisabled={value.length >= LIMIT.resources} onPress={() => onChange([...value, { title: "", url: "" }])}>Add link</Button>
    </fieldset>
  );
}

function ReelPicker({ d, set, isNew }: { d: Automation; set: (p: Partial<Automation>) => void; isNew: boolean }) {
  const { data, media, loadMedia } = useStore();
  const [query, setQuery] = useState("");
  const field = d.scope === "media" ? "mediaIds" : "excludeMediaIds";
  const chosen = d[field];
  const items = useMemo(() => {
    const q = query.toLowerCase().trim();
    return media.items.filter((m) => !q || m.caption?.toLowerCase().includes(q) || chosen.includes(m.id));
  }, [media.items, query, chosen]);

  if (media.status === "error" && !media.items.length) return <Alert tone="danger" title="Couldn't load reels">{media.error}</Alert>;
  if (!media.items.length) return <p className="text-sm text-fg-2">{media.status === "loading" ? "Loading your reels…" : "No posts found."}</p>;

  function toggle(id: string) {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    const name = isNew && field === "mediaIds" && next.length === 1 && !d.name.trim() ? captionShort(media.items.find((m) => m.id === next[0]), 36) : d.name;
    set({ [field]: next, name });
  }
  return (
    <>
      {media.items.length > 9 && <SearchField aria-label="Search reels by caption" placeholder="Search reels by caption" value={query} onChange={setQuery} />}
      <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-5">
        {items.map((m) => {
          const on = chosen.includes(m.id);
          const other = data.automations.find((a) => a.id !== d.id && a.scope === "media" && a.mediaIds.includes(m.id));
          return (
            <button key={m.id} type="button" aria-pressed={on} title={captionShort(m, 90)} aria-label={`${captionShort(m, 60)}${other ? `, used by ${other.name}` : ""}`} onClick={() => toggle(m.id)}
              className={`relative flex cursor-pointer flex-col overflow-hidden rounded-md border text-start focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${on ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong"}`}>
              <Cover media={m} className={`aspect-4/5 w-full ${on && d.scope === "all" ? "opacity-50" : ""}`} />
              <span className="block w-full truncate bg-sunken px-1.5 py-1 text-xs text-fg-2">{other ? other.name : captionShort(m, 30)}</span>
              {on && <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-accent text-white">{d.scope === "all" ? <RiCloseLine aria-hidden className="size-3.5" /> : <RiCheckLine aria-hidden className="size-3.5" />}</span>}
            </button>
          );
        })}
      </div>
      {!items.length && <p className="text-sm text-fg-2">No reels match.</p>}
      {media.after && <Button size="sm" variant="secondary" className="self-start" isPending={media.status === "loading"} onPress={() => loadMedia(true)}>Load older posts</Button>}
    </>
  );
}
