import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { fetchPage } from "./pages";
import { viewFromHash } from "./store";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ThemeProvider, Toaster } from "./ui";
import "./index.css";

// Side by side with the data, rather than one after the other.
if (location.pathname !== "/connect") {
  fetchPage("shell");
  fetchPage(viewFromHash());
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <Toaster />
    </ThemeProvider>
  </StrictMode>,
);
