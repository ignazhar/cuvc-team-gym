import type { NextFunction, Request, Response } from 'express';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PROD = process.env.NODE_ENV === 'production';

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Who is calling, for rate limits. On Fly the edge proxy sets Fly-Client-IP itself, so
 * clients can't fake it; anywhere else only the socket address can be trusted.
 */
export function clientIp(req: Request): string {
  const fromFly = process.env.FLY_APP_NAME ? req.get('fly-client-ip') : undefined;
  return fromFly || req.socket.remoteAddress || 'unknown';
}

/** A fixed-window counter per key, kept in memory (the app runs on one machine). */
export function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, e] of hits) if (e.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return {
    /** Seconds until `key` may try again; 0 if it's under the limit. */
    blockedFor(key: string): number {
      const e = hits.get(key);
      const left = e ? e.resetAt - Date.now() : 0;
      return e && e.n >= max && left > 0 ? Math.ceil(left / 1000) : 0;
    },
    hit(key: string): void {
      const now = Date.now();
      const e = hits.get(key);
      if (!e || e.resetAt <= now) hits.set(key, { n: 1, resetAt: now + windowMs });
      else e.n++;
    },
  };
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // React style={…} attributes
  "img-src 'self' data:", // data: for the photo preview before it's uploaded
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'geolocation=(), microphone=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (PROD) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

/**
 * Photos load through <img>, which can't send the x-team-code header, so a correct code
 * also earns an HttpOnly cookie that /uploads checks. Its value is an HMAC of the code
 * under a secret kept in the data dir: changing TEAM_CODE logs every phone out of photos too.
 */
export function teamCookie(dataDir: string, teamCode: string) {
  const NAME = 'tg_team';
  const secretFile = path.join(dataDir, 'cookie-secret');
  if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('base64url'), { mode: 0o600 });
  const value = createHmac('sha256', readFileSync(secretFile, 'utf8').trim()).update(teamCode).digest('base64url');

  const read = (req: Request): string => {
    for (const part of (req.get('cookie') ?? '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === NAME) return part.slice(i + 1).trim();
    }
    return '';
  };

  return {
    set(res: Response) {
      res.cookie(NAME, value, {
        path: '/uploads',
        maxAge: 365 * 24 * 3600 * 1000,
        httpOnly: true,
        sameSite: 'strict',
        secure: PROD,
      });
    },
    valid: (req: Request) => safeEqual(read(req), value),
  };
}

// C0/C1 control characters and the bidi overrides that can make text render backwards.
const UNSAFE_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩]/g;
// Zero-width characters, which would let "Sam" and "S​am" look identical but rank separately.
const INVISIBLE_CHARS = /[​-‏⁠﻿]/g;

/** For free text: keeps newlines, drops characters that can garble or disguise it. */
export function cleanText(s: string): string {
  return s.replace(UNSAFE_CHARS, '');
}

/** For names: no line breaks, no invisible characters, single spaces. */
export function cleanName(s: string): string {
  return cleanText(s).replace(INVISIBLE_CHARS, '').replace(/\s+/g, ' ').trim();
}
