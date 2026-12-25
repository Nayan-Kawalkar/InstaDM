// The bigger pages, downloaded when they're needed.
import { lazy, type ComponentType } from "react";

/** After an update the old files are gone, and a download can hang. One reload fixes both. */
const steady = <T,>(name: string, get: () => Promise<T>) => async () => {
  const TRIED = "instadm_reloaded:" + name; // per page, or one that works would let a broken one reload forever
  try {
    const page = await Promise.race([get(), new Promise<never>((_, no) => setTimeout(() => no(new Error("This page took too long to load")), 15_000))]);
    sessionStorage.removeItem(TRIED);
    return page;
  } catch (e) {
    if (sessionStorage.getItem(TRIED)) throw e;
    sessionStorage.setItem(TRIED, "1");
    location.reload();
    return new Promise<never>(() => {});
  }
};

const get = {
  shell: () => import("./Shell"),
  overview: () => import("./pages/Overview"),
  schedule: () => import("./pages/Schedule"),
};
const page = (name: string, load: () => Promise<{ default: ComponentType }>) => lazy(steady(name, load));
export const Shell = page("shell", get.shell), Overview = page("overview", get.overview), Schedule = page("schedule", get.schedule);

/** Starts a download early. A failure is dealt with when the page is opened. */
export const fetchPage = (name: string) => void (name in get && get[name as keyof typeof get]().catch(() => {}));
