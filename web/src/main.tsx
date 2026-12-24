import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider, Toaster } from "@windesign-ds/react";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="system">
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <Toaster position="bottom-end" />
    </ThemeProvider>
  </StrictMode>,
);
