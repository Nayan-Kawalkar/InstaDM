import { Suspense, useCallback, useEffect, useState } from "react";
import { Button, EmptyState, Loading as Busy, Skeleton } from "./ui";
import { RiWifiOffLine } from "@remixicon/react";
import { api, sessionEnded } from "./api";
import { forgetAll, startKeeping } from "./cache";
import { Shell } from "./pages";
import { StoreProvider } from "./store";
import { Connect } from "./pages/Connect";
import { Login } from "./pages/Login";

/**
 * Starts loading the dashboard at once. If nobody is logged in, the server refuses the
 * first request and the login page takes over, so there's no separate check to wait for.
 */
export default function App() {
  const [loggedOut, setLoggedOut] = useState(false);
  const [passwordSet, setPasswordSet] = useState(true);
  const logOut = useCallback(() => {
    forgetAll();
    setLoggedOut(true);
  }, []);

  useEffect(() => {
    sessionEnded.addEventListener("end", logOut);
    return () => sessionEnded.removeEventListener("end", logOut);
  }, [logOut]);
  useEffect(() => {
    if (loggedOut) api<{ passwordConfigured: boolean }>("/api/auth").then((r) => setPasswordSet(r.passwordConfigured), () => {});
  }, [loggedOut]);

  if (loggedOut) return <Login passwordSet={passwordSet} onDone={() => { startKeeping(); setLoggedOut(false); }} />;
  if (location.pathname === "/connect") return <Connect />;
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
    <Busy label="Loading your dashboard" className="flex min-h-dvh">
      <div className="hidden w-60 shrink-0 p-4 lg:block">
        <Skeleton className="h-10" />
        <div className="mt-8 flex flex-col gap-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-6" />)}</div>
      </div>
      <div className="flex-1 bg-surface p-5 sm:p-9 lg:m-2 lg:ms-0 lg:rounded-xl lg:border">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="mt-8 h-96" />
      </div>
    </Busy>
  );
}
