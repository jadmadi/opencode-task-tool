// Concurrent task tool calls share one session store. This model checks that
// every successful add survives and that ids stay unique and parented.
import { mock } from "bun:test";
import { assert, choice, expect, host, test } from "@anomaly/tear/mbt";

mock.module("@opencode/plugin", () => ({
  Plugin: { define: <T>(value: T): T => value },
}));
const plugin = (await import("./task-tool.ts")).default;

type Act =
  | { op: "add"; title: string; parent?: string }
  | { op: "update"; id: string; status: "open" | "doing" | "done" }
  | { op: "clear" }
  | { op: "list" };

type Reply = { ok: true; content: string } | { ok: false; error: string };
interface Item { id: string; title: string; status: string; parent?: string }
interface Snap { items: Item[] }
interface State { added: number }

const storeHost = host<{ tools: any[]; store: Map<string, unknown> }, Act, Reply, Snap>({
  async open() {
    const store = new Map<string, unknown>();
    const tools: any[] = [];
    const ctx: any = {
      storage: {
        get: async (key: string) => {
          await Promise.resolve();
          return store.get(key);
        },
        set: async (key: string, value: unknown) => {
          await Promise.resolve();
          store.set(key, structuredClone(value));
        },
      },
      tool: { transform: (cb: any) => cb({ add: (definition: any) => tools.push(definition) }) },
    };
    await (plugin as any).setup(ctx);
    return { tools, store };
  },
  async act(app, action) {
    const tool = app.tools.find((entry) => entry.name === "task");
    const input =
      action.op === "add"
        ? { action: "add", title: action.title, ...(action.parent ? { parent: action.parent } : {}) }
        : action.op === "update"
          ? { action: "update", id: action.id, status: action.status }
          : { action: action.op };
    try {
      const result = await tool.execute(input, { sessionID: "ses_1" });
      return { ok: true, content: result.content };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  },
  observe(app) {
    const items = (app.store.get("tasks/ses_1") as Item[] | undefined) ?? [];
    return { items: structuredClone(items) };
  },
});

export default test<Act, State, { store: typeof storeHost }>({
  id: "task-tool-tree",
  description: "task tree concurrent adds and updates keep every accepted add",
  maxSteps: 10,
  concurrency: 2,
  hosts: { store: storeHost },
  state: () => ({ added: 0 }),
  choices(w) {
    const items = w.snapshots.store.items;
    const out = [
      choice<Act>({ op: "add", title: "root-a" }, 2),
      choice<Act>({ op: "add", title: "root-b" }, 2),
      choice<Act>({ op: "list" }),
      choice<Act>({ op: "clear" }),
    ];
    for (const item of items) {
      out.push(choice<Act>({ op: "add", title: `child-${item.id}`, parent: item.id }));
      out.push(choice<Act>({ op: "update", id: item.id, status: "done" }));
      out.push(choice<Act>({ op: "update", id: item.id, status: "doing" }));
    }
    return out;
  },
  act(w, a) {
    w.hosts.store.send(a);
  },
  reply(w, sent, reply) {
    const r = reply as Reply;
    if (!r.ok && sent.action.op === "add" && sent.action.parent) {
      assert(r.error.includes("unknown parent"), "stale-child-rejected", r.error);
      return;
    }
    if (!r.ok && sent.action.op === "update") {
      assert(r.error.includes("unknown task id"), "stale-update-rejected", r.error);
      return;
    }
    assert(r.ok, "accepted-call", r.ok ? "" : r.error);
    if (r.ok && sent.action.op === "add" && !sent.action.parent) w.state.added += 1;
    if (r.ok && sent.action.op === "clear") w.state.added = 0;
  },
  check(w) {
    const items = w.snapshots.store.items;
    const ids = items.map((item) => item.id);
    assert(new Set(ids).size === ids.length, "unique-ids", `duplicate ids: ${ids.join(",")}`);
    for (const item of items) {
      if (item.parent) {
        assert(items.some((other) => other.id === item.parent), "parent-exists", `${item.id} lost ${item.parent}`);
      }
    }
    const roots = items.filter((item) => !item.parent);
    assert(
      roots.length === w.state.added,
      "root-adds-survive",
      `accepted ${w.state.added} root adds, store holds ${roots.length} root task(s)`,
    );
  },
});
