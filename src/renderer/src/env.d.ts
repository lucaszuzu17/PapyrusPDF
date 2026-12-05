import type { PapyrusApi } from "../../preload/index.ts";

declare global {
  interface Window {
    papyrus: PapyrusApi;
  }
}
