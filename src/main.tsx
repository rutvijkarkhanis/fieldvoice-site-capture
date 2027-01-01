import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";
import "./styles.css";

const router = getRouter();
// a notification was tapped while the app was open
navigator.serviceWorker?.addEventListener("message", (e) => { if (typeof e.data?.go === "string") router.navigate({ to: e.data.go }); });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
