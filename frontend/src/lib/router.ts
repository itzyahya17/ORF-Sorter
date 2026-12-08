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
  // inApp marks a page reached from inside BioLoom, so the sidebar's Back button can return to it.
  if (replace) history.replaceState(history.state, "", url);
  else history.pushState({ inApp: true }, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Back to the page before, or Home when the tool was opened from a link. */
export function goBack(): void {
  if (history.state?.inApp) history.back();
  else navigate("/");
}

export function routeTitle(route: Route): string {
  if (route.name === "home") return "BioLoom · Free online bioinformatics tools";
  if (route.name === "settings") return "Settings · BioLoom";
  if (route.name === "projects") return "Projects · BioLoom";
  if (route.name === "privacy") return "Privacy · BioLoom";
  // Kept the same as the tool pages build/seo.mjs makes for Google.
  if (route.name === "tool") return `${route.tool.name} · Free online tool · BioLoom`;
  return "BioLoom";
}
