import type { Blockquote, RootContent } from "mdast";
import { calloutNode, type CalloutType } from "./components.ts";
import type { SyntaxHandler } from "../types.ts";

export type AlertKind = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

const ALERTS: Readonly<Record<AlertKind, { type: CalloutType; title: string }>> = {
  NOTE: { type: "note", title: "Note" },
  TIP: { type: "tip", title: "Tip" },
  IMPORTANT: { type: "caution", title: "Important" },
  WARNING: { type: "caution", title: "Warning" },
  CAUTION: { type: "danger", title: "Caution" },
};

const MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/;

export type AlertBlock = { kind: AlertKind; children: RootContent[] };

export function splitAlert(node: Blockquote): AlertBlock | undefined {
  const [first, ...rest] = node.children;
  if (first?.type !== "paragraph") return undefined;
  const [lead, ...inline] = first.children;
  if (lead?.type !== "text") return undefined;
  const marker = MARKER.exec(lead.value);
  if (!marker) return undefined;
  const remainder = lead.value.slice(marker[0].length);
  const children = [...(remainder === "" ? [] : [{ ...lead, value: remainder }]), ...inline];
  return { kind: marker[1] as AlertKind, children: children.length === 0 ? rest : [{ ...first, children }, ...rest] };
}

function blogNoteTitle(children: RootContent[]): string | undefined {
  const first = children[0];
  if (children.length < 2 || first.type !== "paragraph" || first.children.length !== 1) return;
  const lead = first.children[0];
  if (lead.type !== "strong" || lead.children.length !== 1) return;
  const text = lead.children[0];
  if (text.type === "text" && !text.value.includes("\n")) return text.value;
}

export const alertSyntax: SyntaxHandler<"alert"> = {
  kind: "syntax",
  name: "alert",
  handle(alert, _at, context) {
    context.useComponent("Callout");
    const { type, title } = ALERTS[alert.kind];
    const heading = context.collection === "blog" && alert.kind === "NOTE" ? blogNoteTitle(alert.children) : undefined;
    return [calloutNode(type, heading ?? title, heading ? alert.children.slice(1) : alert.children)];
  },
};
