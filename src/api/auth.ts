import { createHmac, timingSafeEqual } from "node:crypto";
import { Express, NextFunction, Request, Response } from "express";

declare module "express-serve-static-core" {
  interface Request {
    /** Set by requireAuth once the session cookie is verified -- lets routes attribute an action to who did it. */
    username?: string;
  }
}

const SESSION_COOKIE = "event_sync_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is not configured");
  }
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

function issueToken(username: string): string {
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = `${username}:${expires}`;
  const signature = sign(payload);
  return Buffer.from(`${payload}:${signature}`).toString("base64url");
}

function verifyToken(token: string | undefined): string | null {
  if (!token) return null;
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const [username, expiresRaw, signature] = decoded.split(":");
    if (!username || !expiresRaw || !signature) return null;
    const expires = Number(expiresRaw);
    if (!Number.isFinite(expires) || Date.now() > expires) return null;

    const expected = sign(`${username}:${expiresRaw}`);
    const actual = Buffer.from(signature);
    const expectedBuf = Buffer.from(expected);
    if (actual.length !== expectedBuf.length || !timingSafeEqual(actual, expectedBuf)) return null;

    return username;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

function setSessionCookie(res: Response, token: string): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax`);
}

function clearSessionCookie(res: Response): void {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`);
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function mountAuthRoutes(app: Express): void {
  app.post("/api/login", (req: Request, res: Response) => {
    const { username, password } = (req.body ?? {}) as { username?: unknown; password?: unknown };
    const expectedUsername = process.env.ADMIN_USERNAME;
    const expectedPassword = process.env.ADMIN_PASSWORD;

    if (!expectedUsername || !expectedPassword) {
      res.status(500).json({ error: "Login is not configured on the server" });
      return;
    }
    if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
      res.status(400).json({ error: "username and password are required" });
      return;
    }
    if (!safeEqualString(username, expectedUsername) || !safeEqualString(password, expectedPassword)) {
      res.status(401).json({ error: "Invalid username or password" });
      return;
    }

    setSessionCookie(res, issueToken(username));
    res.json({ username });
  });

  app.post("/api/logout", (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.status(204).end();
  });

  app.get("/api/session", (req: Request, res: Response) => {
    const username = verifyToken(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
    if (!username) {
      res.status(401).json({ error: "Not logged in" });
      return;
    }
    res.json({ username });
  });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const username = verifyToken(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
  if (!username) {
    res.status(401).json({ error: "Not logged in" });
    return;
  }
  req.username = username;
  next();
}
