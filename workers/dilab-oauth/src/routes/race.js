// 311 Grand Prix race leaderboard routes (/race).

import { ensureCoreTablesSchema, verifyLabMember } from "../lib/auth.js";

export async function handleRaceRoute(request, env, url, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (!env.CALENDAR_DB) {
    return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
  }

  const listRaceResults = async () => {
    await ensureCoreTablesSchema(env.CALENDAR_DB);
    const res = await env.CALENDAR_DB
      .prepare(
        "SELECT id, title, duration_sec AS durationSec, rankings_json, created_at AS createdAt FROM race_results ORDER BY created_at DESC LIMIT 30"
      )
      .all();
    const rows = Array.isArray(res && res.results) ? res.results : [];
    return rows.map((r) => {
      let rankings = [];
      try {
        const parsed = JSON.parse(r.rankings_json || "[]");
        if (Array.isArray(parsed)) rankings = parsed;
      } catch (_) {}
      return {
        id: r.id,
        title: r.title,
        durationSec: Number(r.durationSec) || 30,
        rankings,
        createdAt: r.createdAt
      };
    });
  };

  if (request.method === "GET") {
    const results = await listRaceResults();
    return Response.json({ ok: true, results }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
  }

  if (request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {
      return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
    }

    if (body && body.action === "delete") {
      const authCheck = await verifyLabMember(request, env);
      if (!authCheck.ok) {
        return Response.json(
          { error: "기록 삭제는 연구실 구성원(dilab-pnu) 로그인 후 가능합니다." },
          { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }
      const delId = String(body.id || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(delId)) {
        return Response.json({ error: "Invalid race id" }, { status: 400, headers: corsHeaders });
      }
      await ensureCoreTablesSchema(env.CALENDAR_DB);
      await env.CALENDAR_DB.prepare("DELETE FROM race_results WHERE id = ?").bind(delId).run();
      const results = await listRaceResults();
      return Response.json({ ok: true, results }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
    }

    const authCheck = await verifyLabMember(request, env);
    if (!authCheck.ok) {
      return Response.json(
        { error: "공유 기록 저장은 연구실 구성원(dilab-pnu) 로그인 후 가능합니다." },
        { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }

    const title = String((body && body.title) || "시험감독 정하기 달리기").trim().slice(0, 120) || "시험감독 정하기 달리기";
    const durationSec = Math.max(1, Math.min(180, Number(body && body.durationSec) || 30));
    const rawRankings = Array.isArray(body && body.rankings) ? body.rankings.slice(0, 30) : [];
    if (rawRankings.length < 2) {
      return Response.json({ error: "최소 2명 이상의 순위 데이터가 필요합니다." }, { status: 400, headers: corsHeaders });
    }
    const rankings = rawRankings.map((item, idx) => ({
      rank: Number(item && item.rank) || idx + 1,
      nameKo: String((item && item.nameKo) || "").trim().slice(0, 40),
      nameEn: String((item && item.nameEn) || "").trim().slice(0, 60),
      photo: String((item && item.photo) || "").trim().slice(0, 200),
      finishTime: Number(item && item.finishTime) || 0,
      gapSec: Math.max(0, Number(item && item.gapSec) || 0),
      trips: Math.max(0, parseInt((item && item.trips) || 0, 10) || 0),
      boosts: Math.max(0, parseInt((item && item.boosts) || 0, 10) || 0),
      isPicked: Boolean(item && item.isPicked)
    }));
    const id = `race_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await ensureCoreTablesSchema(env.CALENDAR_DB);
    await env.CALENDAR_DB
      .prepare(
        "INSERT INTO race_results (id, title, duration_sec, rankings_json, created_at) VALUES (?, ?, ?, ?, datetime('now'))"
      )
      .bind(id, title, durationSec, JSON.stringify(rankings))
      .run();
    const results = await listRaceResults();
    return Response.json({ ok: true, id, results }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
  }

  return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
}
