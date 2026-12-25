import { useState } from "react";
import { RiAddLine, RiCloseLine } from "@remixicon/react";
import { boxClass, Button, Modal, cx } from "../ui";

const MAX = 6;

/** The times of day someone usually posts. Changing them never moves a planned post. */
export function PostingTimes({ times, save, onClose }: { times: string[]; save: (times: string[]) => Promise<boolean>; onClose: () => void }) {
  const [list, setList] = useState(times);
  const [busy, setBusy] = useState(false);
  const clean = [...new Set(list.filter(Boolean))].sort();
  return (
    <Modal title="Posting times" description="Your free slots for every day. Posts you've already scheduled keep their time." onClose={onClose}
      footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button isPending={busy} isDisabled={!clean.length} onPress={async () => { setBusy(true); if (await save(clean)) onClose(); else setBusy(false); }}>Save</Button></>}>
      <ul className="flex flex-col gap-2">
        {list.map((t, i) => (
          <li key={i} className="flex items-center gap-2">
            <input type="time" value={t} aria-label={`Posting time ${i + 1}`} onChange={(e) => setList(list.map((x, j) => (j === i ? e.target.value : x)))} className={cx(boxClass, "h-9 px-3 focus:ring-2 focus:ring-accent")} />
            <Button iconOnly variant="tertiary" leadingIcon={RiCloseLine} aria-label={`Remove posting time ${i + 1}`} isDisabled={list.length === 1} onPress={() => setList(list.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ul>
      {list.length < MAX && <Button size="sm" variant="tertiary" leadingIcon={RiAddLine} className="mt-2" onPress={() => setList([...list, "13:00"])}>Add a time</Button>}
    </Modal>
  );
}
