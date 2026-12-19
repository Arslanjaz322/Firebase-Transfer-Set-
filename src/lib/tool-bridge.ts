/** Shape of the connector exposed by the embedded tool (public/pdt/tool.html → window.PDT_BRIDGE). */
export type ToolState = {
  v: number;
  form?: Record<string, string>;
  applied?: Record<string, string>;
  cats?: string[];
  shown?: string[];
  doc?: { v: number; pages: unknown[] };
};

export type PdtBridge = {
  ready: Promise<boolean>;
  getState: () => ToolState;
  /** The pages of the selected document category (what a "file save" keeps) plus the category ids and names. */
  filePayload: () => { cats: string[]; catNames: string[]; pages: unknown[] };
  setState: (s: ToolState) => void;
  reset: () => void;
  pageCount: () => number;
  onChange: (fn: () => void) => () => void;
  openTemplateAdmin: () => Promise<void>;
  clearLocal: () => void;
};

export const TOOL_SRC = "/pdt/tool.html";

export async function waitForBridge(frame: HTMLIFrameElement, timeoutMs = 20000): Promise<PdtBridge> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const w = frame.contentWindow as (Window & { PDT_BRIDGE?: PdtBridge }) | null;
    if (w?.PDT_BRIDGE) {
      await w.PDT_BRIDGE.ready;
      return w.PDT_BRIDGE;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("The document tool did not finish loading.");
}

/** Only the filled-in work (fields, chosen documents, shown sections). Generated pages are rebuilt by the tool when a file opens. */
export function fillOnly(state: ToolState): ToolState {
  const { doc, ...fill } = state;
  void doc;
  return fill;
}
