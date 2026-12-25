// Parts used both by the auto-DM editor and while scheduling a post.
import { RiAddLine, RiCloseLine } from "@remixicon/react";
import { LIMIT, wordsIn } from "../lib";
import type { Resource } from "../types";
import { Button, Input, Tags } from "../ui";

/** `word` is what's typed but not added yet, so saving can include it. */
export function Keywords({ value, onChange, word, setWord }: { value: string[]; onChange: (v: string[]) => void; word: string; setWord: (v: string) => void }) {
  const add = () => {
    onChange(wordsIn(value, word));
    setWord("");
  };
  return (
    <>
      {value.length > 0 && <Tags label="Keywords" items={value} onRemove={(keys) => onChange(value.filter((k) => !keys.has(k)))} />}
      <div className="flex gap-2">
        <Input aria-label="Add a keyword" className="flex-1" placeholder="e.g. link" value={word} onChange={setWord} onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== ",") return;
          e.preventDefault();
          add();
        }} />
        <Button variant="secondary" isDisabled={!word.trim()} onPress={add}>Add</Button>
      </div>
    </>
  );
}

export function Links({ value, onChange }: { value: Resource[]; onChange: (v: Resource[]) => void }) {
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
