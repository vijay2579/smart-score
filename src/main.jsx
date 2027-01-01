import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { store } from "./store/store.js";
import { triggerGuardedChunkReload } from "./utils/lazyWithRetry.js";
import "./styles/tailwind.css";
import "./styles/_buttons.scss";

window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  triggerGuardedChunkReload();
});

createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </Provider>,
);
