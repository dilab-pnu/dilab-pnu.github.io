// Shared Lab Suggestion Board D1 routes (/board) and real-name comment notifications.

import { sameLogin } from "../lib/http.js";
import { ensureCoreTablesSchema, verifyLabMember } from "../lib/auth.js";

export const ALLOWED_BOARD_CATEGORIES = new Set(["suggestion", "equipment", "environment", "seminar", "free"]);
export const ALLOWED_BOARD_STATUSES = new Set(["open", "reviewing", "resolved"]);

export function sanitizeBoardBody(raw) {
  const str = String(raw || "").trim();
  const imgRe = /\[IMG:(data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+)\]/g;
  let keptImg = "";
  const textOnly = str
    .replace(imgRe, (_, dataUrl) => {
      if (!keptImg && dataUrl.length <= 65000) {
        keptImg = dataUrl;
      }
      return "";
    })
    .trim()
    .slice(0, 4000);
  if (keptImg) {
    return textOnly ? `${textOnly}\n[IMG:${keptImg}]` : `[IMG:${keptImg}]`;
  }
  return textOnly;
}

export function parseUpvotesJson(raw) {
  try {
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x.trim()) : [];
  } catch (_) {
    return [];
  }
}

const notificationsSchemaPromises = new WeakMap();
export async function ensureNotificationsSchema(db) {
  if (!db) return;
  let p = notificationsSchemaPromises.get(db);
  if (!p) {
    p = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS board_notifications (
            id TEXT PRIMARY KEY,
            recipient_login TEXT NOT NULL,
            post_id TEXT NOT NULL,
            post_title TEXT NOT NULL,
            actor_login TEXT NOT NULL,
            actor_name TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT 'resolved',
            message TEXT NOT NULL,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare(
          "CREATE INDEX IF NOT EXISTS idx_board_notif_recipient ON board_notifications (recipient_login, is_read, created_at DESC)"
        )
        .run();
    })().catch((err) => {
      notificationsSchemaPromises.delete(db);
      throw err;
    });
    notificationsSchemaPromises.set(db, p);
  }
  return p;
}

export async function listUnreadBoardNotifications(db, viewerLogin) {
  const login = String(viewerLogin || "").trim();
  if (!login) return [];
  try {
    await ensureNotificationsSchema(db);
    const res = await db
      .prepare(
        `SELECT id, post_id, post_title, actor_login, actor_name, kind, message, is_read, created_at
         FROM board_notifications
         WHERE LOWER(recipient_login) = LOWER(?) AND is_read = 0
         ORDER BY created_at DESC
         LIMIT 20`
      )
      .bind(login)
      .all();
    const rows = Array.isArray(res && res.results) ? res.results : [];
    return rows.map((r) => ({
      id: r.id,
      postId: r.post_id,
      postTitle: r.post_title,
      actorLogin: r.actor_login,
      actorName: r.actor_name,
      kind: r.kind || "resolved",
      message: r.message,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at
    }));
  } catch (_) {
    return [];
  }
}

export async function listBoardPosts(db, viewerLogin) {
  const postsRes = await db
    .prepare(
      "SELECT id, category, status, pinned, title, body, author_login, author_name, author_avatar, upvotes_json, created_at, updated_at FROM board_posts ORDER BY pinned DESC, created_at DESC LIMIT 200"
    )
    .all();
  const postRows = Array.isArray(postsRes && postsRes.results) ? postsRes.results : [];
  const commentsByPost = {};
  if (postRows.length > 0) {
    const ids = postRows.map((p) => p.id).filter(Boolean);
    for (let i = 0; i < ids.length; i += 80) {
      const slice = ids.slice(i, i + 80);
      const placeholders = slice.map(() => "?").join(",");
      const commentsRes = await db
        .prepare(
          `SELECT id, post_id, body, author_login, author_name, author_avatar, created_at, updated_at FROM board_comments WHERE post_id IN (${placeholders}) ORDER BY created_at ASC`
        )
        .bind(...slice)
        .all();
      const commentRows = Array.isArray(commentsRes && commentsRes.results) ? commentsRes.results : [];
      for (const c of commentRows) {
        if (!commentsByPost[c.post_id]) commentsByPost[c.post_id] = [];
        commentsByPost[c.post_id].push({
          id: c.id,
          postId: c.post_id,
          body: c.body,
          authorLogin: c.author_login,
          authorName: c.author_name,
          authorAvatar: c.author_avatar || "",
          createdAt: c.created_at,
          updatedAt: c.updated_at
        });
      }
    }
  }

  return postRows.map((p) => {
    const upvotes = parseUpvotesJson(p.upvotes_json);
    return {
      id: p.id,
      category: ALLOWED_BOARD_CATEGORIES.has(p.category) ? p.category : "suggestion",
      status: ALLOWED_BOARD_STATUSES.has(p.status) ? p.status : "open",
      pinned: Boolean(p.pinned),
      title: p.title,
      body: p.body,
      authorLogin: p.author_login,
      authorName: p.author_name,
      authorAvatar: p.author_avatar || "",
      upvotes,
      upvoteCount: upvotes.length,
      upvotedByMe: upvotes.some((u) => sameLogin(u, viewerLogin)),
      comments: commentsByPost[p.id] || [],
      createdAt: p.created_at,
      updatedAt: p.updated_at
    };
  });
}

export async function handleBoardRoute(request, env, url, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (!env.CALENDAR_DB) {
    return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
  }

  const authCheck = await verifyLabMember(request, env);
  if (!authCheck.ok) {
    return Response.json(
      { error: authCheck.error },
      { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
    );
  }
  const member = authCheck.member;
  await ensureCoreTablesSchema(env.CALENDAR_DB);

  if (request.method === "GET") {
    const [posts, notifications] = await Promise.all([
      listBoardPosts(env.CALENDAR_DB, member.login),
      listUnreadBoardNotifications(env.CALENDAR_DB, member.login)
    ]);
    return Response.json(
      { ok: true, member, posts, notifications },
      { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
    );
  }

  if (request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {
      return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
    }

    const action = String((body && body.action) || "").trim();

    if (action === "create_post") {
      const rawCat = String(body.category || "suggestion").trim();
      const category = ALLOWED_BOARD_CATEGORIES.has(rawCat) ? rawCat : "suggestion";
      const title = String(body.title || "").trim().slice(0, 160);
      const content = sanitizeBoardBody(body.body);
      if (!title || !content) {
        return Response.json({ error: "제목과 내용을 모두 입력해 주세요." }, { status: 400, headers: corsHeaders });
      }
      const id = `brd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await env.CALENDAR_DB
        .prepare(
          `INSERT INTO board_posts (id, category, status, pinned, title, body, author_login, author_name, author_avatar, upvotes_json, created_at, updated_at)
           VALUES (?, ?, 'open', 0, ?, ?, ?, ?, ?, '[]', datetime('now'), datetime('now'))`
        )
        .bind(id, category, title, content, member.login, member.name, member.avatarUrl || "")
        .run();
    } else if (action === "update_post") {
      const id = String(body.id || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
        return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
      }
      const existing = await env.CALENDAR_DB
        .prepare("SELECT id, author_login FROM board_posts WHERE id = ?")
        .bind(id)
        .first();
      if (!existing) {
        return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
      }
      if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
        return Response.json({ error: "작성자 본인 또는 관리자만 수정할 수 있습니다." }, { status: 403, headers: corsHeaders });
      }
      const rawCat = String(body.category || "suggestion").trim();
      const category = ALLOWED_BOARD_CATEGORIES.has(rawCat) ? rawCat : "suggestion";
      const title = String(body.title || "").trim().slice(0, 160);
      const content = sanitizeBoardBody(body.body);
      if (!title || !content) {
        return Response.json({ error: "제목과 내용을 모두 입력해 주세요." }, { status: 400, headers: corsHeaders });
      }
      await env.CALENDAR_DB
        .prepare("UPDATE board_posts SET category = ?, title = ?, body = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(category, title, content, id)
        .run();
    } else if (action === "delete_post") {
      const id = String(body.id || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
        return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
      }
      const existing = await env.CALENDAR_DB
        .prepare("SELECT id, author_login FROM board_posts WHERE id = ?")
        .bind(id)
        .first();
      if (!existing) {
        return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
      }
      if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
        return Response.json({ error: "작성자 본인 또는 관리자만 삭제할 수 있습니다." }, { status: 403, headers: corsHeaders });
      }
      await ensureNotificationsSchema(env.CALENDAR_DB);
      await env.CALENDAR_DB.batch([
        env.CALENDAR_DB.prepare("DELETE FROM board_comments WHERE post_id = ?").bind(id),
        env.CALENDAR_DB.prepare("DELETE FROM board_notifications WHERE post_id = ?").bind(id),
        env.CALENDAR_DB.prepare("DELETE FROM board_posts WHERE id = ?").bind(id)
      ]);
    } else if (action === "set_status") {
      const id = String(body.id || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
        return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
      }
      const existing = await env.CALENDAR_DB
        .prepare("SELECT id, status, pinned, author_login, title FROM board_posts WHERE id = ?")
        .bind(id)
        .first();
      if (!existing) {
        return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
      }
      const hasStatusUpdate = body.status !== undefined;
      const hasPinUpdate = body.pinned !== undefined;
      if (!hasStatusUpdate && !hasPinUpdate) {
        return Response.json({ error: "변경할 상태 또는 고정 값이 없습니다." }, { status: 400, headers: corsHeaders });
      }
      let nextStatus = existing.status;
      if (hasStatusUpdate) {
        if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
          return Response.json({ error: "작성자 본인 또는 관리자만 상태를 변경할 수 있습니다." }, { status: 403, headers: corsHeaders });
        }
        const reqStatus = String(body.status || "").trim();
        if (!ALLOWED_BOARD_STATUSES.has(reqStatus)) {
          return Response.json({ error: "유효하지 않은 상태 값입니다." }, { status: 400, headers: corsHeaders });
        }
        nextStatus = reqStatus;
      }
      let nextPinned = existing.pinned ? 1 : 0;
      if (hasPinUpdate) {
        if (!member.isMaintainer) {
          return Response.json({ error: "상단 고정은 관리자만 변경할 수 있습니다." }, { status: 403, headers: corsHeaders });
        }
        nextPinned = body.pinned ? 1 : 0;
      }
      await env.CALENDAR_DB
        .prepare("UPDATE board_posts SET status = ?, pinned = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(nextStatus, nextPinned, id)
        .run();

      if (
        hasStatusUpdate &&
        nextStatus === "resolved" &&
        existing.status !== "resolved" &&
        existing.author_login &&
        existing.author_login.toLowerCase() !== member.login.toLowerCase()
      ) {
        await ensureNotificationsSchema(env.CALENDAR_DB);
        const notifId = `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const actorLabel = member.name || member.login;
        const postTitle = String(existing.title || "건의사항").slice(0, 160);
        const msg = `${actorLabel}님이 "${postTitle}" 건의사항을 반영완료 처리했습니다.`;
        await env.CALENDAR_DB
          .prepare(
            `INSERT INTO board_notifications (id, recipient_login, post_id, post_title, actor_login, actor_name, kind, message, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'resolved', ?, 0, datetime('now'))`
          )
          .bind(notifId, existing.author_login, id, postTitle, member.login, actorLabel, msg)
          .run();
      }
    } else if (action === "toggle_upvote") {
      const id = String(body.id || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
        return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
      }
      let updated = false;
      for (let attempt = 0; attempt < 3 && !updated; attempt++) {
        const existing = await env.CALENDAR_DB
          .prepare("SELECT id, upvotes_json FROM board_posts WHERE id = ?")
          .bind(id)
          .first();
        if (!existing) {
          return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
        }
        const prevJson = existing.upvotes_json || "[]";
        const list = parseUpvotesJson(prevJson);
        const idx = list.findIndex((u) => sameLogin(u, member.login));
        if (idx >= 0) {
          list.splice(idx, 1);
        } else {
          list.push(member.login);
        }
        const updRes = await env.CALENDAR_DB
          .prepare("UPDATE board_posts SET upvotes_json = ? WHERE id = ? AND COALESCE(NULLIF(upvotes_json, ''), '[]') = ?")
          .bind(JSON.stringify(list), id, prevJson)
          .run();
        if (updRes && updRes.meta && updRes.meta.changes > 0) {
          updated = true;
        }
      }
      if (!updated) {
        return Response.json({ error: "동시 추천 충돌이 발생했습니다. 다시 시도해 주세요." }, { status: 409, headers: corsHeaders });
      }
    } else if (action === "add_comment") {
      const postId = String(body.postId || "").trim();
      const content = String(body.body || "").trim().slice(0, 1500);
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(postId) || !content) {
        return Response.json({ error: "댓글 내용을 입력해 주세요." }, { status: 400, headers: corsHeaders });
      }
      const existingPost = await env.CALENDAR_DB
        .prepare("SELECT id FROM board_posts WHERE id = ?")
        .bind(postId)
        .first();
      if (!existingPost) {
        return Response.json({ error: "원본 게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
      }
      const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await env.CALENDAR_DB
        .prepare(
          `INSERT INTO board_comments (id, post_id, body, author_login, author_name, author_avatar, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
        )
        .bind(commentId, postId, content, member.login, member.name, member.avatarUrl || "")
        .run();
    } else if (action === "delete_comment") {
      const commentId = String(body.commentId || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(commentId)) {
        return Response.json({ error: "Invalid comment id" }, { status: 400, headers: corsHeaders });
      }
      const existing = await env.CALENDAR_DB
        .prepare("SELECT id, author_login FROM board_comments WHERE id = ?")
        .bind(commentId)
        .first();
      if (!existing) {
        return Response.json({ error: "댓글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
      }
      if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
        return Response.json({ error: "댓글 작성자 본인 또는 관리자만 삭제할 수 있습니다." }, { status: 403, headers: corsHeaders });
      }
      await env.CALENDAR_DB.prepare("DELETE FROM board_comments WHERE id = ?").bind(commentId).run();
    } else if (action === "mark_notifications_read") {
      await ensureNotificationsSchema(env.CALENDAR_DB);
      const notifId = String(body.notificationId || "").trim();
      if (notifId) {
        if (!/^[a-zA-Z0-9_-]{3,64}$/.test(notifId)) {
          return Response.json({ error: "Invalid notification id" }, { status: 400, headers: corsHeaders });
        }
        await env.CALENDAR_DB
          .prepare("UPDATE board_notifications SET is_read = 1 WHERE id = ? AND LOWER(recipient_login) = LOWER(?)")
          .bind(notifId, member.login)
          .run();
      } else {
        await env.CALENDAR_DB
          .prepare("UPDATE board_notifications SET is_read = 1 WHERE LOWER(recipient_login) = LOWER(?) AND is_read = 0")
          .bind(member.login)
          .run();
      }
    } else {
      return Response.json({ error: "Unsupported board action" }, { status: 400, headers: corsHeaders });
    }

    const [posts, notifications] = await Promise.all([
      listBoardPosts(env.CALENDAR_DB, member.login),
      listUnreadBoardNotifications(env.CALENDAR_DB, member.login)
    ]);
    return Response.json(
      { ok: true, member, posts, notifications },
      { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
    );
  }

  return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
}
