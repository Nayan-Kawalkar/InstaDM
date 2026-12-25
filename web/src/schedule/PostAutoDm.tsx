import { Keywords, Links } from "../components/AutoDmFields";
import { LIMIT, blankAutomation, flowOf, validate, withFlow, wordsIn } from "../lib";
import { useStore } from "../store";
import type { Automation } from "../types";
import { Button, Checkbox, Segmented, Select, Textarea } from "../ui";

export type AutoDmMode = "none" | "new" | "saved";

/** "Comment GUIDE and I'll send it" → guide */
const askedFor = (caption: string) => caption.match(/\bcomment\s+["'“‘]?([\p{L}\p{M}\p{N}]+)/iu)?.[1]?.toLowerCase();

/** One made along with a post. It stays off until the post is out, which adds the reel and switches it on. */
export const newAutoDm = (caption: string): Automation => {
  const blank = blankAutomation(), word = askedFor(caption);
  const known = word && !["below", "for", "and", "your", "if", "the", "on", "down", "a", "any"].includes(word) ? word : "link";
  return { ...blank, id: crypto.randomUUID(), enabled: false, trigger: { ...blank.trigger, keywords: [known] } };
};

/** What would stop it from working. The ready-made message promises something, so it needs a link. */
export const autoDmProblems = (d: Automation) => [
  ...validate({ ...d, name: "x", enabled: false }),
  ...(d.delivery.message === blankAutomation().delivery.message && !d.delivery.resources.some((r) => r.url.trim()) ? ["Add the link people should get, or write a message that works without one."] : []),
].map((e) => `Auto-DM: ${e}`);

interface Props {
  mode: AutoDmMode;
  onMode: (m: AutoDmMode) => void;
  dm: Automation | null;
  setDm: (d: Automation) => void;
  word: string;
  setWord: (w: string) => void;
  savedId: string | null;
  onSaved: (id: string) => void;
  caption: string;
  onCaption: (caption: string) => void;
}

/** Comment a word on this post, get a DM: set up here, or picked from the ones already made. */
export function PostAutoDm({ mode, onMode, dm, setDm, word, setWord, savedId, onSaved, caption, onCaption }: Props) {
  const { data, edit } = useStore();
  const saved = data.automations.filter((a) => a.scope === "media"), picked = saved.find((a) => a.id === savedId);
  const now = mode === "new" ? dm : mode === "saved" ? picked : undefined;
  const words = now ? wordsIn(now.trigger.keywords, mode === "new" ? word : "") : [];
  const asked = !now || now.trigger.anyComment || !words.length || words.some((w) => caption.toLowerCase().includes(w));
  return (
    <section aria-label="Auto-DM" className="flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-medium text-fg">Auto-DM on Instagram</h3>
        <p className="text-sm text-fg-2">People comment a word on this post and get your links by DM.</p>
      </div>
      <Segmented label="Auto-DM" value={mode} onChange={onMode} options={[{ id: "none", label: "None" }, { id: "new", label: "New" }, ...(saved.length ? [{ id: "saved" as const, label: "One I have" }] : [])]} />
      {mode === "saved" && (
        <div className="flex items-end gap-2">
          <Select aria-label="Which auto-DM" className="min-w-0 flex-1" value={savedId ?? ""} onChange={(k) => onSaved(String(k))} options={saved.map((a) => ({ id: a.id!, label: a.name }))} />
          {picked && <Button variant="secondary" onPress={() => edit(picked)}>Edit</Button>}
        </div>
      )}
      {mode === "new" && dm && (
        <div className="flex flex-col gap-5 rounded-lg border p-4">
          <div role="group" aria-labelledby="dm-word" className="flex flex-col gap-2">
            <span id="dm-word" className="text-sm font-medium text-fg">When someone comments</span>
            <Keywords value={dm.trigger.keywords} onChange={(keywords) => setDm({ ...dm, trigger: { ...dm.trigger, keywords } })} word={word} setWord={setWord} />
          </div>
          <Textarea label="Send this message" rows={2} maxLength={LIMIT.text} showCount placeholder="Here you go 🎉" value={dm.delivery.message} onChange={(message) => setDm({ ...dm, delivery: { ...dm.delivery, message } })} />
          <Links value={dm.delivery.resources} onChange={(resources) => setDm({ ...dm, delivery: { ...dm.delivery, resources } })} />
          <Checkbox isSelected={flowOf(dm) === "followers"} onChange={(on) => setDm(withFlow(dm, on ? "followers" : "button"))}>They must follow me first</Checkbox>
        </div>
      )}
      {!asked && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-2">Your caption doesn't ask people to comment {words[0].toUpperCase()}.
          <Button size="xs" variant="secondary" onPress={() => onCaption(`${caption.trimEnd()}${caption.trim() ? "\n\n" : ""}Comment ${words[0].toUpperCase()} and I'll DM it to you.`)}>Add it</Button>
        </p>
      )}
      {now && <p className="text-sm text-fg-2">It's switched on for this post as soon as the post is out.{mode === "new" && " You can change its other messages later in Auto-DMs."}</p>}
    </section>
  );
}
