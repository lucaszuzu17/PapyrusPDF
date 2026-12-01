import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { migrateSettings } from "./state/storage.ts";
// The order of the styles is the order of the cascade: a later file wins over an earlier one.
import "./styles/base.css";
import "./styles/title-bar-and-ribbon.css";
import "./styles/sidebar.css";
import "./styles/reader.css";
import "./styles/dialogs-and-forms.css";
import "./styles/tabs.css";
import "./styles/text-tools.css";
import "./styles/compare-and-panels.css";
import "./styles/home.css";
import "./styles/backstage.css";
import "./styles/print.css";

migrateSettings(); // before anything reads a setting
createRoot(document.getElementById("root")!).render(<App />);
