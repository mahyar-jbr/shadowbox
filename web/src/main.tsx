import "@fontsource-variable/atkinson-hyperlegible-next";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/speakers.css";
import "./styles/layout.css";
import "./styles/case.css";
import "./styles/rehearsal.css";
import "./styles/info.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { configureApi } from "./api/client";
import { App } from "./App";

async function start() {
  const env = import.meta.env;
  const useMock = env.VITE_MOCK_API === "1" || (env.DEV && !env.VITE_API_BASE_URL);

  if (useMock) {
    const { createMockFetch } = await import("./api/mock");
    const mock = createMockFetch();
    configureApi({ baseUrl: "/api", fetch: mock, upload: mock.upload });
    // Dev only: lets us check what a photo looks like after the browser prepares it.
    Object.assign(window, { __mockUploads: mock.uploads });
  } else if (env.VITE_API_BASE_URL) {
    configureApi({ baseUrl: env.VITE_API_BASE_URL.replace(/\/+$/, "") });
  } else {
    console.error("VITE_API_BASE_URL isn't set, so the app can't reach the API.");
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  );
}

void start();
