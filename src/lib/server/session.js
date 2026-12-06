import { createHash, randomBytes } from "node:crypto";
import { getDatabase } from "./db.js";

export const ADMIN_COOKIE_NAME = "noska_admin";
export const CUSTOMER_COOKIE_NAME = "noska_customer";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", [...existing, cookieStr]);
  } else {
    res.setHeader("Set-Cookie", [String(existing), cookieStr]);
  }
}

function serializeCookie(name, value, maxAgeSeconds) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function extractCookie(req, name) {
  if (req.cookies && typeof req.cookies[name] === "string") {
    return req.cookies[name];
  }
  const header = req.headers?.cookie;
  if (!header || typeof header !== "string") return "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      const val = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return "";
}

export async function createAdminSession(res, staffId) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const sql = getDatabase();
  await sql`
    insert into public.admin_sessions (token_hash, staff_id, expires_at)
    values (${tokenHash}, ${staffId}, ${expiresAt})
  `;
  appendSetCookie(res, serializeCookie(ADMIN_COOKIE_NAME, token, SESSION_MAX_AGE_SECONDS));
}

export async function readAdminSession(req) {
  const token = extractCookie(req, ADMIN_COOKIE_NAME);
  if (!token) return null;
  const sql = getDatabase();
  const tokenHash = hashToken(token);
  const rows = await sql`
    select
      s.id as staff_id,
      s.name as staff_name,
      s.email as staff_email,
      s.role_id,
      s.status as staff_status,
      s.last_active_at,
      r.name as role_name,
      r.permissions as role_permissions
    from public.admin_sessions sess
    join public.staff s on s.id = sess.staff_id
    join public.roles r on r.id = s.role_id
    where sess.token_hash = ${tokenHash}
      and sess.expires_at > now()
    limit 1
  `;
  const row = rows[0];
  if (!row) return null;

  const lastActiveMs = row.last_active_at ? new Date(row.last_active_at).getTime() : 0;
  if (!lastActiveMs || Date.now() - lastActiveMs > 5 * 60 * 1000) {
    await sql`update public.staff set last_active_at = now() where id = ${row.staff_id}`.catch(
      () => {},
    );
  }

  return {
    tokenHash,
    staff: {
      userId: row.staff_id,
      name: row.staff_name,
      email: row.staff_email,
      roleId: row.role_id,
      role: row.role_name,
      status: row.staff_status,
    },
    role: {
      id: row.role_id,
      name: row.role_name,
      permissions: Array.isArray(row.role_permissions) ? row.role_permissions : [],
    },
    permissions: Array.isArray(row.role_permissions) ? row.role_permissions : [],
  };
}

export async function destroyAdminSession(req, res) {
  const token = extractCookie(req, ADMIN_COOKIE_NAME);
  if (token) {
    const sql = getDatabase();
    await sql`delete from public.admin_sessions where token_hash = ${hashToken(token)}`.catch(
      () => {},
    );
  }
  appendSetCookie(res, serializeCookie(ADMIN_COOKIE_NAME, "", 0));
}

export async function createCustomerSession(res, customerId) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const sql = getDatabase();
  await sql`
    insert into public.customer_sessions (token_hash, customer_id, expires_at)
    values (${tokenHash}, ${customerId}, ${expiresAt})
  `;
  appendSetCookie(res, serializeCookie(CUSTOMER_COOKIE_NAME, token, SESSION_MAX_AGE_SECONDS));
}

export async function readCustomerSession(req) {
  const token = extractCookie(req, CUSTOMER_COOKIE_NAME);
  if (!token) return null;
  const sql = getDatabase();
  const tokenHash = hashToken(token);
  const rows = await sql`
    select
      c.id,
      c.name,
      c.email,
      c.phone,
      c.birthday,
      c.tier,
      c.preferences,
      c.status
    from public.customer_sessions sess
    join public.customers c on c.id = sess.customer_id
    where sess.token_hash = ${tokenHash}
      and sess.expires_at > now()
    limit 1
  `;
  const row = rows[0];
  if (!row || row.status === "Inactive") return null;
  return {
    tokenHash,
    customer: {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      birthday: row.birthday ? new Date(row.birthday).toISOString().slice(0, 10) : "",
      tier: row.tier,
      preferences:
        row.preferences && typeof row.preferences === "object"
          ? row.preferences
          : { email: true, sms: false, whatsapp: true },
      status: row.status,
    },
  };
}

export async function destroyCustomerSession(req, res) {
  const token = extractCookie(req, CUSTOMER_COOKIE_NAME);
  if (token) {
    const sql = getDatabase();
    await sql`delete from public.customer_sessions where token_hash = ${hashToken(token)}`.catch(
      () => {},
    );
  }
  appendSetCookie(res, serializeCookie(CUSTOMER_COOKIE_NAME, "", 0));
}
