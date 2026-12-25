import { useState, type FormEvent } from "react";
import { api, errorText } from "../api";
import { Logo } from "../components/Logo";
import { Alert, Button, PasswordField } from "../ui";

export function Login({ passwordSet, onDone }: { passwordSet: boolean; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth", { body: { password } });
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <form method="post" noValidate onSubmit={submit} className="mx-auto flex w-full max-w-sm flex-col justify-center gap-7 px-6 py-12">
        <Logo />
        <div>
          <h1 className="font-display text-3xl font-semibold">Welcome back</h1>
          <p className="mt-2 text-lg text-fg-2">Your password opens your brand: its Instagram, YouTube and schedule.</p>
        </div>
        {passwordSet ? (
          <>
            <PasswordField label="Password" name="password" autoComplete="current-password" autoFocus isRequired value={password} onChange={(v) => { setPassword(v); setError(""); }} isInvalid={Boolean(error)} errorMessage={error} />
            <Button type="submit" isPending={busy} className="w-full">Log in</Button>
          </>
        ) : (
          <Alert tone="warning" title="Set a dashboard password first">
            In Vercel, open Settings → Environment Variables, add DASHBOARD_PASSWORD, then redeploy.
          </Alert>
        )}
        <a href="/privacy.html" className="w-fit text-fg-2 underline underline-offset-4 hover:text-fg">Privacy policy</a>
      </form>
      <div aria-hidden className="m-2 hidden flex-col justify-center gap-3 rounded-xl bg-accent px-[12%] text-lg text-white lg:flex">
        <p className="w-fit rounded-2xl rounded-bl-md bg-white/15 px-4 py-2.5">link please 🙏</p>
        <p className="w-fit self-end rounded-2xl rounded-br-md bg-white px-4 py-2.5 text-black">Sent you a DM! 📩</p>
        <p className="mt-10 max-w-md font-display text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.03em]">They comment. You've already replied.</p>
      </div>
    </main>
  );
}
