import type { Dispatch, SetStateAction } from "react";
import type { PrintJobOptions } from "../../../shared/print-types.ts";

/** The print options and the ways to change them, shared by the parts of the print dialog. */
export interface PrintOptionsProps {
  opts: PrintJobOptions;
  setOpts: Dispatch<SetStateAction<PrintJobOptions>>;
  set: <K extends keyof PrintJobOptions>(key: K, val: PrintJobOptions[K]) => void;
}
