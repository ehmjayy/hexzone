import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import { App } from "./App.tsx";
import { initI18n } from "./i18n.ts";
import { getInitialLocale } from "./locale.ts";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element");
}

const initialLocale = getInitialLocale();

void initI18n(initialLocale).then(() => {
  createRoot(rootEl).render(
    <StrictMode>
      <App initialLocale={initialLocale} />
    </StrictMode>,
  );
});
