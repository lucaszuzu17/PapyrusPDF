import { autoDetectFields, signWithA1, verifySignatures } from "../features/sign.ts";
import type { Tab } from "./ribbon-types.ts";

export const fillTab: Tab = {
  id: "fill",
  labelKey: "tab.fill",
  groups: [
    {
      labelKey: "grp.signature",
      cmds: [
        { id: "sig", labelKey: "cmd.sig", icon: "sign", tool: "signature", needsDoc: true, titleKey: "cmd.sig.tip" },
        {
          id: "sigNew",
          labelKey: "cmd.sigNew",
          icon: "ink",
          run: async (a) => {
            const s = await a.ask({ kind: "signature", title: a.t("ribbon.newSigTitle") });
            if (s) {
              a.setSignature(s);
              a.setTool("signature");
            }
          },
        },
        {
          id: "sigClr",
          labelKey: "cmd.sigClr",
          icon: "clear",
          enabled: (a) => !!a.signature,
          run: (a) => {
            a.setSignature(null);
            a.notify(a.t("ribbon.sigRemoved"));
          },
        },
      ],
    },
    {
      labelKey: "grp.freeText",
      cmds: [
        {
          id: "ft2",
          labelKey: "cmd.ft2",
          icon: "freetext",
          tool: "freetext",
          needsDoc: true,
          titleKey: "cmd.ft2.tip",
        },
      ],
    },
    {
      labelKey: "grp.createForm",
      cmds: [
        {
          id: "addFld",
          labelKey: "cmd.addFld",
          icon: "formField",
          tool: "addfield",
          needsDoc: true,
          titleKey: "cmd.addFld.tip",
        },
        {
          id: "autoFld",
          labelKey: "cmd.autoFld",
          icon: "autoForm",
          needsDoc: true,
          run: autoDetectFields,
          titleKey: "cmd.autoFld.tip",
        },
      ],
    },
    {
      labelKey: "grp.certA1",
      cmds: [
        {
          id: "certSign",
          labelKey: "cmd.certSign",
          icon: "certSign",
          needsDoc: true,
          run: signWithA1,
          titleKey: "cmd.certSign.tip",
        },
        {
          id: "certVerify",
          labelKey: "cmd.certVerify",
          icon: "certVerify",
          needsDoc: true,
          run: verifySignatures,
          titleKey: "cmd.certVerify.tip",
        },
      ],
    },
  ],
};
