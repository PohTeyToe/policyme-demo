import type { ReactNode } from "react";
import { useAppDispatch, useAppSelector } from "../hooks";
import type { Route } from "../route";
import { routeHash } from "../route";
import { navigate, nextRoute, type NavOpts } from "../store";

// A real link (its href is the hash it leads to, so open-in-new-tab works) that navigates in place.
export function NavLink({ to, opts, className, current, children }: {
  to: Partial<Route>; opts?: NavOpts; className?: string; current?: boolean; children: ReactNode;
}) {
  const dispatch = useAppDispatch();
  const app = useAppSelector((s) => s.app);
  return (
    <a href={routeHash(nextRoute(app, to))} className={className} aria-current={current ? "page" : undefined}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        dispatch(navigate(to, opts));
      }}>{children}</a>
  );
}
