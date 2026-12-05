import type { I18nKey } from "../shared/i18n.ts";
import type { Checked, FileCallProblem } from "./ipc-args.ts";
import { mt } from "./main-state.ts";

const FILE_CALL_MESSAGES: Record<FileCallProblem, I18nKey> = {
  badPath: "main.badPath",
  badBytes: "main.badBytes",
  outsideFolder: "main.outsideFolder",
};
/** The checked argument of a file call, or an error in the user's language. */
export function valid<T>(checked: Checked<T>): T {
  if (!checked.ok) throw new Error(mt(FILE_CALL_MESSAGES[checked.problem]));
  return checked.value;
}
