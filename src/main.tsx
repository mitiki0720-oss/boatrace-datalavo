import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import BoatStorageVerificationPage from "./pages/BoatStorageVerificationPage";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {new URLSearchParams(window.location.search).get("boatStorageS4") === "verify" ? <BoatStorageVerificationPage /> : <App />}
  </React.StrictMode>,
);