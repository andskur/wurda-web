import "@wurda/design/fonts.css";
import "@wurda/design/tokens.css";
import "./styles/app.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { captureInitialPrerender } from "./lib/prerender";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element");
}

captureInitialPrerender(rootEl);

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
