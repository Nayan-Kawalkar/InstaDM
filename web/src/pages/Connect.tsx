// Where Claude sends the owner to log in and choose what it may open.
import { useEffect, useState } from "react";
import { RiArrowLeftRightLine, RiCalendarScheduleLine, RiChat3Line, RiCheckLine, RiClaudeFill, RiFlashlightLine } from "@remixicon/react";
import { api, errorText, sessionEnded } from "../api";
import { BrandMark } from "../components/Brand";
import { Mark } from "../components/Logo";
import { brandLabel } from "../lib";
import type { Account } from "../types";
import { Alert, Button, Checkbox, Loading, Skeleton } from "../ui";

interface Request { app: "claude" | "code"; owner: boolean; brands: Account[] }
const CAN = [
  { icon: RiCalendarScheduleLine, text: "Plan, change, publish and delete posts" },
  { icon: RiFlashlightLine, text: "Make, change and delete auto-DMs" },
  { icon: RiChat3Line, text: "Read and answer comments and messages" },
];

export function Connect() {
  const [info, setInfo] = useState<Request | null>(null);
  const [error, setError] = useState("");
  const [every, setEvery] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const [state, setState] = useState<"asking" | "busy" | "done">("asking");
  const request = Object.fromEntries(new URLSearchParams(location.search));

  useEffect(() => {
    document.title = "Connect Claude · InstaDM";
    api<Request>(`/api/auth?oauth=request&${new URLSearchParams(location.search)}`).then(setInfo, (e) => setError(errorText(e)));
  }, []);

  async function allow() {
    setState("busy");
    setError("");
    try {
      const { to } = await api<{ to: string }>("/api/auth?oauth=allow", { body: { request, brands: every ? null : chosen } });
      setState("done");
      location.href = to;
    } catch (e) {
      setError(errorText(e));
      setState("asking");
    }
  }
  function refuse() {
    const to = new URL(request.redirect_uri);
    to.searchParams.set("error", "access_denied");
    if (request.state) to.searchParams.set("state", request.state);
    location.href = to.href;
  }
  async function otherLogin() {
    await api("/api/auth", { method: "DELETE" }).catch(() => {});
    sessionEnded.dispatchEvent(new Event("end"));
  }

  const name = info?.app === "code" ? "Claude Code" : "Claude";
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div aria-hidden className="mb-6 flex items-center justify-center gap-4">
          <Mark className="size-12" /><RiArrowLeftRightLine className="size-5 text-fg-3" />
          <span className="grid size-12 place-items-center rounded-xl bg-surface ring-1 ring-line ring-inset"><RiClaudeFill className="size-7 text-[#d97757]" /></span>
        </div>
        {!info ? (
          error ? <Alert tone="danger" title="Couldn't connect Claude">{error}</Alert> : <Loading label="Loading"><Skeleton className="h-96" /></Loading>
        ) : state === "done" ? (
          <div className="text-center" role="status">
            <h1 className="flex items-center justify-center gap-2 font-display text-2xl font-semibold"><RiCheckLine aria-hidden className="size-6 text-good" />Allowed</h1>
            <p className="mt-2 text-fg-2">Going back to {name}. You can close this page once it says it's connected.</p>
          </div>
        ) : !info.owner ? (
          <div className="flex flex-col items-center gap-5 text-center">
            <div><h1 className="font-display text-2xl font-semibold">Only the owner can connect Claude</h1><p className="mt-2 text-fg-2">You're logged in with a login for one brand. Log in with the main password instead.</p></div>
            <Button onPress={otherLogin}>Log in as the owner</Button>
          </div>
        ) : (
          <>
            <h1 className="text-center font-display text-2xl font-semibold text-balance">Let {name} manage your InstaDM?</h1>
            <section className="mt-6 rounded-lg border bg-surface">
              <div className="p-5">
                <h2 className="text-sm text-fg-2">It will be able to</h2>
                <ul className="mt-3 flex flex-col gap-3">{CAN.map(({ icon: Icon, text }) => <li key={text} className="flex items-center gap-3"><Icon aria-hidden className="size-5 shrink-0 text-fg-2" />{text}</li>)}</ul>
              </div>
              <fieldset className="border-t p-5">
                <legend className="sr-only">Brands it can open</legend>
                <p aria-hidden className="text-sm text-fg-2">Brands it can open</p>
                <div className="mt-3 flex flex-col gap-3">
                  <Checkbox isSelected={every} onChange={setEvery}><span>Every brand<span className="block text-sm text-fg-2">Also ones you add later</span></span></Checkbox>
                  {!every && info.brands.map((b) => (
                    <Checkbox key={b.id} isSelected={chosen.includes(b.id)} onChange={(on) => setChosen(on ? [...chosen, b.id] : chosen.filter((x) => x !== b.id))}>
                      <span className="flex min-w-0 items-center gap-2.5"><BrandMark brand={b} size="sm" /><span className="truncate">{brandLabel(b)}</span></span>
                    </Checkbox>
                  ))}
                </div>
              </fieldset>
            </section>
            {error && <div className="mt-4"><Alert tone="danger" title="That didn't work">{error}</Alert></div>}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <Button variant="secondary" isDisabled={state === "busy"} onPress={refuse}>Cancel</Button>
              <Button isPending={state === "busy"} isDisabled={!every && !chosen.length} onPress={allow}>Allow</Button>
            </div>
            <p className="mt-4 text-center text-sm text-fg-2">Only allow this if you just started it in {info.app === "code" ? "Claude Code on this computer" : "Claude"}. You can disconnect it at any time on InstaDM's Claude page.</p>
          </>
        )}
      </div>
    </main>
  );
}
