// MetaLab network: booth layouts (/api/metalab-booths) and the signed-in member's identity.
// Every request can be aborted; results are plain objects and never touch the DOM or game state.

const READ_TIMEOUT_MS = 15000;
const SAVE_TIMEOUT_MS = 45000; // a booth with photos can be up to 1.5 MB

export function createMetalabNet({ apiOrigin, engine, defer, fetchImpl = (...args) => fetch(...args) }) {
  const origin = String(apiOrigin || "").replace(/\/+$/, "");
  const boothsUrl = `${origin}/api/metalab-booths`;
  const inFlight = new Set();
  let disposed = false;

  defer(() => {
    disposed = true;
    inFlight.forEach((controller) => controller.abort());
    inFlight.clear();
  });

  /** Resolves to { ok, status, json }. status 0 means the request never completed. */
  async function requestJson(url, init = {}, timeoutMs = READ_TIMEOUT_MS) {
    const failed = { ok: false, status: 0, json: null };
    if (disposed) return failed;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    inFlight.add(controller);
    try {
      const res = await fetchImpl(url, { ...init, signal: controller.signal });
      const json = await res.json().catch(() => null); // error pages may not be JSON
      return controller.signal.aborted ? failed : { ok: res.ok, status: res.status, json };
    } catch (_) {
      return failed;
    } finally {
      clearTimeout(timer);
      inFlight.delete(controller);
    }
  }

  const isRecord = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

  async function loadBooths() {
    if (!origin) return { ok: false };
    const { ok, json } = await requestJson(boothsUrl, { cache: "no-store" });
    if (!ok || !json || !isRecord(json.booths)) return { ok: false };
    return { ok: true, booths: json.booths, defaultOwners: isRecord(json.defaultOwners) ? json.defaultOwners : {} };
  }

  /** Resolves to { ok, booth } with the booth as stored, or { ok: false, status, error }. */
  async function saveBooth({ boothId, items, note }) {
    const tok = engine.getStoredAuthToken();
    const { ok, status, json } = await requestJson(
      boothsUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ boothId, items, note: note || "" })
      },
      SAVE_TIMEOUT_MS
    );
    if (ok && json && json.ok && isRecord(json.booth)) return { ok: true, booth: json.booth };
    return { ok: false, status, error: (json && json.error) || "" };
  }

  /**
   * Resolves to { status: "signed-out" | "error" | "ready", identity }.
   * Admin rights come only from the server's ws-ticket answer; a failed ticket means "not admin".
   */
  async function resolveCurrentGithubIdentity() {
    const tok = engine.getStoredAuthToken();
    await engine.fetchMemberLinks(true); // also refreshes the shared roster for signed-out visitors
    if (disposed || !tok) return { status: "signed-out", identity: null };

    const authHeader = { Authorization: `Bearer ${tok}` };
    const [user, ticket] = await Promise.all([
      requestJson("https://api.github.com/user", { headers: { ...authHeader, Accept: "application/vnd.github+json" } }),
      origin ? requestJson(`${origin}/api/ws-ticket`, { method: "POST", headers: authHeader }) : null
    ]);
    if (!user.ok || !user.json || !user.json.login) return { status: "error", identity: null };

    const login = String(user.json.login);
    return {
      status: "ready",
      identity: {
        ok: true,
        login,
        name: String(user.json.name || login),
        linkedMemberName: engine.getLinkedMemberName(login),
        isAdmin: Boolean(ticket && ticket.ok && ticket.json && ticket.json.isAdmin)
      }
    };
  }

  return {
    hasApi: Boolean(origin),
    loadBooths,
    saveBooth,
    resolveCurrentGithubIdentity,
    /** Resolves to { ok, error? }. */
    linkMember: (memberName) => engine.submitMemberLink(memberName, engine.getStoredAuthToken(), "link")
  };
}
