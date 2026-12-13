import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import BoatStorageVerificationPage from "./pages/BoatStorageVerificationPage";
import { initializeBoatIdbTest } from "./lib/boatIndexedDbEngine";

const root=ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
if (new URLSearchParams(window.location.search).get("boatStorageS4") === "verify") {
  root.render(<BoatStorageVerificationPage />);
} else void initializeBoatIdbTest().then(()=>root.render(<React.StrictMode><App /></React.StrictMode>)).catch(error=>{
  console.error("[boat-storage] migration HOLD",error);
  root.render(<main role="alert">競艇保存の移行を保留しました。旧データは変更していません。検証用URLを確認してください。</main>);
});