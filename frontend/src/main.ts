import { mount } from "svelte";
import "./lib/theme.css";
import { bootTheme } from "./lib/theme";
import App from "./App.svelte";

bootTheme();

const app = mount(App, {
  target: document.getElementById("app")!,
});

export default app;
