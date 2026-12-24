import { useState, type FormEvent } from "react";
import { Alert, Button, PasswordField } from "@windesign-ds/react";
import { api, errorText } from "../api";
import { Logo } from "../components/Logo";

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
    <main className="grid min-h-dvh place-items-center p-5">
      <form method="post" noValidate onSubmit={submit} className="flex w-full max-w-sm flex-col gap-6 rounded-surface border border-line bg-surface p-8 shadow-raised">
        <Logo />
        <div>
          <h1 className="text-display-sm text-fg">Welcome back</h1>
          <p className="mt-1 text-body-md text-fg-secondary">Log in to manage your Instagram auto-DMs.</p>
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
      </form>
    </main>
  );
}
