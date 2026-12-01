// End-to-end script. Runs inside the main process (PAPYRUS_E2E=test/e2e.mjs)
// with real mouse/keyboard input and captures of the window.
import { createDriver, log, sleep } from "./e2e/driver.mjs";
import { featuresCase } from "./e2e/features-case.mjs";
import { formCase, ocrCase } from "./e2e/form-and-ocr-cases.mjs";
import { mainCase } from "./e2e/main-case.mjs";
import { tabsCase } from "./e2e/tabs-case.mjs";

export default async function run(win, tools) {
  const driver = createDriver(win, tools);
  const { js, waitFor, rendered, engine } = driver;

  await js("localStorage.clear()");
  win.setSize(1400, 950);
  await waitFor(`!!document.querySelector(".page")`, "document open", 20000);
  await rendered(0);
  await sleep(400);
  const info = await engine("info");
  log("document:", info.title, info.pageCount, "pages");

  if (process.env.PAPYRUS_E2E_CASE === "features") return featuresCase({ ...driver, info });
  if (process.env.PAPYRUS_E2E_CASE === "tabs") return tabsCase({ ...driver, info });
  if (/scanned/i.test(info.title)) return ocrCase({ ...driver, info });
  if (/form/i.test(info.title)) return formCase({ ...driver, info });
  return mainCase({ ...driver, info });
}
