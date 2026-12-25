import { useState } from "react";
import { RiAddLine, RiCloseLine } from "@remixicon/react";
import { Button, Modal, Segmented, Select } from "../ui";

const MAX = 6;
const two = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1)).map((id) => ({ id, label: id }));

/** Picks a time as 7 : 30 PM. The value stays "19:30", which is how it's saved. */
function TimePicker({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [h, m] = value.split(":").map(Number), pm = h >= 12;
  const set = (hour: number, minute: number, after: boolean) => onChange(`${two((hour % 12) + (after ? 12 : 0))}:${two(minute)}`);
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), m])].sort((a, b) => a - b).map((n) => ({ id: two(n), label: two(n) }));
  return (
    <div role="group" aria-label={label} className="flex flex-1 items-center gap-1.5">
      <Select aria-label="Hour" value={String(h % 12 || 12)} options={HOURS} onChange={(k) => set(Number(k), m, pm)} />
      <span aria-hidden>:</span>
      <Select aria-label="Minute" value={two(m)} options={minutes} onChange={(k) => set(h, Number(k), pm)} />
      <Segmented label="AM or PM" value={pm ? "pm" : "am"} options={[{ id: "am", label: "AM" }, { id: "pm", label: "PM" }]} onChange={(k) => set(h, m, k === "pm")} className="ms-1" />
    </div>
  );
}

/** The times of day someone usually posts. Changing them never moves a planned post. */
export function PostingTimes({ times, save, onClose }: { times: string[]; save: (times: string[]) => Promise<boolean>; onClose: () => void }) {
  const [list, setList] = useState(times);
  const [busy, setBusy] = useState(false);
  const clean = [...new Set(list)].sort();
  return (
    <Modal title="Posting times" description="Your free slots for every day. Posts you've already scheduled keep their time." onClose={onClose}
      footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button isPending={busy} isDisabled={!clean.length} onPress={async () => { setBusy(true); if (await save(clean)) onClose(); else setBusy(false); }}>Save</Button></>}>
      <ul className="flex flex-col gap-2">
        {list.map((t, i) => (
          <li key={i} className="flex items-center gap-2">
            <TimePicker label={`Posting time ${i + 1}`} value={t} onChange={(v) => setList(list.map((x, j) => (j === i ? v : x)))} />
            <Button iconOnly variant="tertiary" leadingIcon={RiCloseLine} aria-label={`Remove posting time ${i + 1}`} isDisabled={list.length === 1} onPress={() => setList(list.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ul>
      {list.length < MAX && <Button size="sm" variant="tertiary" leadingIcon={RiAddLine} className="mt-2" onPress={() => setList([...list, "13:00"])}>Add a time</Button>}
    </Modal>
  );
}
