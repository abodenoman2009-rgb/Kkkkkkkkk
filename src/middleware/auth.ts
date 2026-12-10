import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  findUserBySessionToken,
  getOrCreateUser,
  type AuthenticatedDbUser,
} from '../db/repository.ts';
import { parseSessionCookie, verifyCookieCsrfOrigin } from '../lib/auth-security.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken | { uid: string; email?: string; name?: string };
  authUser?: AuthenticatedDbUser;
  authMethod?: 'pg_session' | 'firebase';
  sessionToken?: string;
}

async function resolveRequestAuth(req: AuthRequest): Promise<{
  authUser: AuthenticatedDbUser;
  method: 'pg_session' | 'firebase';
  sessionToken?: string;
  firebaseToken?: DecodedIdToken;
} | null> {
  // 1. Check PostgreSQL HttpOnly session cookie first
  const cookieToken = parseSessionCookie(req);
  if (cookieToken) {
    const pgUser = await findUserBySessionToken(cookieToken);
    if (pgUser) {
      return { authUser: pgUser, method: 'pg_session', sessionToken: cookieToken };
    }
  }

  // 2. Check Authorization: Bearer <token> (either PostgreSQL session token or Firebase ID JWT)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;

    // Firebase JWTs always contain 3 dot-separated segments; opaque session tokens do not
    if (!token.includes('.')) {
      const pgUser = await findUserBySessionToken(token);
      if (pgUser) {
        return { authUser: pgUser, method: 'pg_session', sessionToken: token };
      }
      return null;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? '',
      (decoded.name as string | undefined) ?? null,
    );
    return {
      authUser: {
        id: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        displayName: dbUser.displayName,
        authProvider: dbUser.authProvider,
      },
      method: 'firebase',
      firebaseToken: decoded,
    };
  }

  return null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const resolved = await resolveRequestAuth(req);
    if (!resolved) {
      res.status(401).json({ error: 'Unauthorized: Missing or invalid credentials' });
      return;
    }

    // Enforce same-origin CSRF protection for cookie-authenticated state-changing requests
    if (
      resolved.method === 'pg_session' &&
      !req.headers.authorization &&
      !verifyCookieCsrfOrigin(req)
    ) {
      res.status(403).json({ error: 'Forbidden: Cross-site request blocked' });
      return;
    }

    req.authUser = resolved.authUser;
    req.authMethod = resolved.method;
    req.sessionToken = resolved.sessionToken;
    req.user = {
      uid: resolved.authUser.uid,
      email: resolved.authUser.email,
      name: resolved.authUser.displayName ?? undefined,
    };
    next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const resolved = await resolveRequestAuth(req);
    if (resolved) {
      if (
        resolved.method !== 'pg_session' ||
        req.headers.authorization ||
        verifyCookieCsrfOrigin(req)
      ) {
        req.authUser = resolved.authUser;
        req.authMethod = resolved.method;
        req.sessionToken = resolved.sessionToken;
        req.user = {
          uid: resolved.authUser.uid,
          email: resolved.authUser.email,
          name: resolved.authUser.displayName ?? undefined,
        };
      }
    }
  } catch {
    // Ignore invalid optional token and continue as guest
  }
  next();
};
