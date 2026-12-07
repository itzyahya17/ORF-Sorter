import { mount } from "svelte";
import "./lib/theme.css";
import { registerPwa } from "./lib/pwa";
import { bootTheme } from "./lib/theme";
import App from "./App.svelte";

bootTheme();
void registerPwa();

const app = mount(App, {
  target: document.getElementById("app")!,
});

export default app;
