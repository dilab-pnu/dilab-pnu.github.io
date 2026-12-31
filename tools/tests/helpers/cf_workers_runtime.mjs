// Node 22+ Cloudflare Workers test runtime helper.
// Registers a native ESM loader hook for `cloudflare:workers` (DurableObject) and installs
// minimal WebSocketPair / WebSocketRequestResponsePair / 101-Response shims so Workers
// and Durable Object modules can be imported directly without brittle regex string rewriting.

import assert from "node:assert/strict";
import path from "node:path";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

let runtimeInstalled = false;

export function ensureCloudflareTestRuntime() {
  if (runtimeInstalled) return;

  const hookSrc = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "cloudflare:workers") {
    return {
      shortCircuit: true,
      url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"
    };
  }
  return nextResolve(specifier, context);
}
`;
  register("data:text/javascript," + encodeURIComponent(hookSrc));

  const NativeResponse = globalThis.Response;
  if (!NativeResponse.__cf101Wrapped) {
    class WorkerCompatResponse extends NativeResponse {
      constructor(body, init) {
        if (init && init.status === 101) {
          return {
            status: 101,
            ok: false,
            webSocket: init.webSocket || null,
            headers: new Headers(init.headers || {})
          };
        }
        super(body, init);
      }
    }
    WorkerCompatResponse.__cf101Wrapped = true;
    globalThis.Response = WorkerCompatResponse;
  }

  if (typeof globalThis.WebSocket === "undefined") {
    globalThis.WebSocket = { OPEN: 1 };
  } else if (globalThis.WebSocket.OPEN == null) {
    globalThis.WebSocket.OPEN = 1;
  }

  if (typeof globalThis.WebSocketPair === "undefined") {
    globalThis.WebSocketPair = class WebSocketPair {
      constructor() {
        this[0] = { sent: [] };
        this[1] = {
          readyState: 1,
          sent: [],
          _att: null,
          serializeAttachment(v) {
            this._att = v;
          },
          deserializeAttachment() {
            return this._att;
          },
          send(m) {
            this.sent.push(m);
          },
          close() {
            this.readyState = 3;
          }
        };
      }
    };
  }

  if (typeof globalThis.WebSocketRequestResponsePair === "undefined") {
    globalThis.WebSocketRequestResponsePair = class WebSocketRequestResponsePair {
      constructor(request, response) {
        this.request = request;
        this.response = response;
      }
    };
  }

  runtimeInstalled = true;
}

let cachedYhihModPromise = null;

export async function loadYhihWorkerModule() {
  ensureCloudflareTestRuntime();
  if (!cachedYhihModPromise) {
    const entryUrl = pathToFileURL(path.join(REPO_ROOT, "workers/yhih-multiplayer/src/index.js")).href;
    cachedYhihModPromise = import(entryUrl);
  }
  return cachedYhihModPromise;
}

export async function openWorldRoom(worldMeta, env = {}) {
  const [{ DatabaseSync }, yhihMod] = await Promise.all([
    import("node:sqlite"),
    loadYhihWorkerModule()
  ]);
  if (typeof yhihMod.clearGhAuthCache === "function") {
    yhihMod.clearGhAuthCache();
  }
  const { WorldRoom } = yhihMod;
  const db = new DatabaseSync(":memory:");
  const query = (text, ...binds) => db.prepare(text).all(...binds);
  const sql = {
    exec(text, ...binds) {
      let rows = [];
      if (binds.length === 0 && /;\s*\S/.test(text)) db.exec(text);
      else rows = query(text, ...binds);
      return {
        toArray: () => rows,
        one: () => {
          assert.equal(rows.length, 1, `one() expects exactly one row: ${text}`);
          return rows[0];
        }
      };
    }
  };
  const transactionSync = (fn) => {
    db.exec("BEGIN");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  };
  const events = [];
  const observer = {
    readyState: 1,
    deserializeAttachment: () => ({ cid: "observer", player: null }),
    send: (raw) => events.push(JSON.parse(raw))
  };
  const acceptedSockets = [];
  const alarmCalls = [];
  let ready = null;
  const ctx = {
    storage: {
      sql,
      transactionSync,
      setAlarm: async (ts) => {
        alarmCalls.push(ts);
      },
      deleteAlarm: async () => {
        alarmCalls.push(null);
      }
    },
    getWebSockets: () => [observer, ...acceptedSockets],
    acceptWebSocket: (ws) => {
      acceptedSockets.push(ws);
    },
    blockConcurrencyWhile: (fn) => {
      ready = fn();
    },
    setWebSocketAutoResponse: () => {}
  };
  const room = new WorldRoom(ctx, env);
  await ready;
  if (worldMeta) {
    room.setWorldMeta(
      worldMeta.worldId,
      worldMeta.ownerKey,
      worldMeta.ownerName,
      worldMeta.allowVisitors,
      worldMeta.visitorAccess
    );
  }

  let callNo = 0;
  const act = async (auth, data) => {
    const res = await room.handleAction({ cid: `c_${++callNo}`, ...data }, null, auth);
    return { status: res.status, body: JSON.parse(JSON.stringify(res.body)) };
  };
  const count = (table) => query(`SELECT COUNT(*) AS c FROM ${table}`)[0].c;
  const cell = (k) =>
    query("SELECT block_id, author_key, guest_cid, expires_at, placed_at FROM diff_add WHERE k = ?", k)[0];

  return { room, db, query, act, count, cell, events, acceptedSockets, alarmCalls };
}
