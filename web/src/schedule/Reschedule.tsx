import { useState } from "react";
import { fromDate, getLocalTimeZone, now } from "@internationalized/date";
import { bundleName, timeOf, type Bundle } from "./types";
import { Button, Modal } from "../ui";
import { DateTimePicker } from "../ui/date";

const ZONE = getLocalTimeZone();
const dayOf = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** A new time for a post, without opening the whole form. */
export function Reschedule({ b, slots, onSave, onClose }: { b: Bundle; slots: Date[]; onSave: (at: Date) => void; onClose: () => void }) {
  const old = b.find((p) => p.at)?.at, planned = old && Date.parse(old) > Date.now() ? new Date(old) : null;
  const [at, setAt] = useState<Date | null>(planned ?? slots[0] ?? null);
  const past = at !== null && at.getTime() < Date.now(), same = b.every((p) => p.status === "scheduled") && at?.getTime() === planned?.getTime();
  return (
    <Modal title={b.every((p) => p.status === "draft") ? "Schedule this draft" : "Reschedule"} description={bundleName(b).split("\n")[0].slice(0, 90)} onClose={onClose}
      footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button isDisabled={!at || past || same} onPress={() => { onSave(at!); onClose(); }}>{at && !past ? `Post on ${dayOf(at)}, ${timeOf(at.toISOString())}` : "Choose a time"}</Button></>}>
      <div className="flex flex-col gap-5">
        {slots.length > 0 && (
          <section aria-label="Free posting times">
            <h3 className="mb-2 text-sm font-medium">Next free posting times</h3>
            <div className="flex flex-wrap gap-2">{slots.map((t) => <Button key={t.getTime()} size="sm" variant={t.getTime() === at?.getTime() ? "primary" : "secondary"} aria-pressed={t.getTime() === at?.getTime()} onPress={() => setAt(t)}>{dayOf(t)}, {timeOf(t.toISOString())}</Button>)}</div>
          </section>
        )}
        <DateTimePicker label="Or choose any time" value={at ? fromDate(at, ZONE) : null} minValue={now(ZONE)} onChange={(v) => setAt(v ? v.toDate() : null)} />
        {past && <p role="alert" className="text-sm text-bad">That time has already passed. Choose a later one.</p>}
      </div>
    </Modal>
  );
}
