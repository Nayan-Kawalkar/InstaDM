import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Button, EmptyState, Skeleton, SkeletonGroup } from "@windesign-ds/react";
import { RiWifiOffLine } from "@remixicon/react";
import { api, errorText, sessionEnded } from "./api";
import { StoreProvider } from "./store";
import { Login } from "./pages/Login";

const Shell = lazy(() => import("./Shell"));

type Session = { state: "checking" | "out" | "in" } | { state: "error"; error: string };

export default function App() {
  const [session, setSession] = useState<Session>({ state: "checking" });
  const [passwordSet, setPasswordSet] = useState(true);
  const logOut = useCallback(() => setSession({ state: "out" }), []);

  const check = useCallback(async () => {
    setSession({ state: "checking" });
    try {
      const r = await api<{ authed: boolean; passwordConfigured: boolean }>("/api/auth");
      setPasswordSet(r.passwordConfigured);
      setSession({ state: r.authed ? "in" : "out" });
    } catch (e) {
      setSession({ state: "error", error: errorText(e) });
    }
  }, []);

  useEffect(() => {
    void check();
    sessionEnded.addEventListener("end", logOut);
    return () => sessionEnded.removeEventListener("end", logOut);
  }, [check, logOut]);

  if (session.state === "checking") return <Loading />;
  if (session.state === "error") return <Failed error={session.error} retry={check} />;
  if (session.state === "out") return <Login passwordSet={passwordSet} onDone={() => setSession({ state: "in" })} />;
  return (
    <StoreProvider onLogout={logOut} fallback={(error, retry) => (error ? <Failed error={error} retry={retry} /> : <Loading />)}>
      <Suspense fallback={<Loading />}>
        <Shell />
      </Suspense>
    </StoreProvider>
  );
}

function Failed({ error, retry }: { error: string; retry: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <EmptyState icon={RiWifiOffLine} title="Couldn't load your dashboard" description={error} actions={<Button onPress={retry}>Try again</Button>} />
    </main>
  );
}

function Loading() {
  return (
    <SkeletonGroup label="Loading your dashboard" className="flex min-h-dvh">
      <div className="hidden w-64 shrink-0 border-e border-line bg-surface p-4 lg:block">
        <Skeleton className="h-10" />
        <div className="mt-8 flex flex-col gap-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-6" />)}</div>
      </div>
      <div className="mx-auto w-full max-w-7xl p-5 sm:p-8">
        <Skeleton className="h-9 w-48" />
        <div className="mt-8 grid grid-cols-2 gap-4 xl:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-36" />)}</div>
        <Skeleton className="mt-4 h-80" />
      </div>
    </SkeletonGroup>
  );
}
