import { mount } from "svelte";
import "./lib/theme.css";
import { initInstall } from "./lib/install.svelte";
import { registerPwa } from "./lib/pwa";
import { bootTheme } from "./lib/theme";
import App from "./App.svelte";

bootTheme();
initInstall();
void registerPwa();

const app = mount(App, {
  target: document.getElementById("app")!,
});

export default app;
