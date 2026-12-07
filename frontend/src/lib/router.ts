import { getTool, type ToolDef } from "./tools";

export type Route =
  | { name: "home" }
  | { name: "settings" }
  | { name: "projects" }
  | { name: "privacy" }
  | { name: "tool"; tool: ToolDef }
  | { name: "unknown" };

function normalize(path: string): string {
  const clean = path.split("?")[0].split("#")[0] || "/";
  if (clean.length > 1 && clean.endsWith("/")) return clean.slice(0, -1);
  return clean || "/";
}

export function parsePath(pathname: string = location.pathname): Route {
  const path = normalize(pathname);
  if (path === "/" || path === "") return { name: "home" };
  if (path === "/settings") return { name: "settings" };
  if (path === "/projects") return { name: "projects" };
  if (path === "/privacy") return { name: "privacy" };
  if (path.startsWith("/tools/")) {
    const id = path.slice("/tools/".length).split("/")[0];
    const tool = getTool(id);
    if (tool) return { name: "tool", tool };
    return { name: "unknown" };
  }
  return { name: "unknown" };
}

export function navigate(path: string, replace = false): void {
  const url = path.startsWith("/") ? path : `/${path}`;
  if (normalize(location.pathname) === normalize(url)) {
    window.dispatchEvent(new PopStateEvent("popstate"));
    return;
  }
  if (replace) history.replaceState({}, "", url);
  else history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function routeTitle(route: Route): string {
  if (route.name === "home") return "BioLoom";
  if (route.name === "settings") return "Settings · BioLoom";
  if (route.name === "projects") return "Projects · BioLoom";
  if (route.name === "privacy") return "Privacy · BioLoom";
  if (route.name === "tool") return `${route.tool.name} · BioLoom`;
  return "BioLoom";
}
