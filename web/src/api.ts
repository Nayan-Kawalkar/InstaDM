// Fires when the session has ended, so the app can go back to the login page.
export const sessionEnded = new EventTarget();

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? (options.body ? "POST" : "GET"),
      headers: options.body ? { "Content-Type": "application/json" } : {},
      body: options.body ? JSON.stringify(options.body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    throw new Error("Can't reach InstaDM. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/api/auth") {
    sessionEnded.dispatchEvent(new Event("end"));
    throw new Error("Your session expired. Please log in again.");
  }
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status})`);
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
