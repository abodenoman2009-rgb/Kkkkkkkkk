# Security Summary

**Reviewed Files**: 36
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unvalidated User Preferences Update | `server.ts` | 174 | `PATCH /api/preferences` accepted raw request body fields without strict type/enum/range validation before passing them to the database layer. | Medium | Fixed | Added `sanitizePreferencesPatch`, `sanitizeAppearance`, and enum/range checks in `server.ts` (`141–205`) plus server-side type checks and numeric clamping in `src/db/repository.ts`. |
| Unfiltered External Source URLs | `server.ts`, `src/App.tsx`, `src/components/SearchDrawer.tsx` | 1255, 1322, 18 | External URLs returned from search results were rendered directly as clickable `href` links without verifying their URL scheme. | High | Fixed | Added `isSafeHttpUrl()` validation across `server.ts`, `src/App.tsx`, and `src/components/SearchDrawer.tsx` to permit only `http:` and `https:` URLs. |
| Cross-Origin WebSocket Upgrade & Reverse-Proxy Host Check | `server.ts` | 1545 | `/ws/live` upgrades accepted connections from any `Origin` or failed behind reverse proxies forwarding `x-forwarded-host`, and lacked frame payload limits. | Medium | Fixed | Configured `maxPayload: 256 * 1024` on `WebSocketServer` and enforced `isAllowedBrowserOrigin()` checking `Origin` against `x-forwarded-host`, `host`, and `APP_URL`. |
| Unchecked Numeric Route Parameters & Audio Upload Input | `server.ts` | 883, 943, 1460 | Delete/update routes and `/api/transcribe` did not strictly reject non-positive/non-integer IDs or normalize/allowlist audio MIME types and payload sizes. | Medium | Fixed | Enforced positive integer ID checks, allowlisted `ALLOWED_AUDIO_MIMES`, normalized MIME parameters, and capped base64 audio payloads. |
| Unbounded Chat Prompt & History Inputs | `server.ts` | 1129 | `POST /api/chat` accepted arbitrarily long messages, unvalidated conversation IDs, and unvalidated history entries. | Medium | Fixed | Bounded `message` to 4,000 characters, validated positive integer `conversationId`, validated `history` roles and lengths (`<= 2000`), and sanitized dialect/language/tone values. |
| Internal Error Message Leakage & Missing CORS Allowlist | `server.ts` | 459, 1300, 1435 | Catch blocks in `/api/chat` and `/api/tts` returned raw `error.message` strings to clients, malformed JSON lacked a clean 400 JSON handler, and cross-origin rules were implicit. | Medium | Fixed | Added `isAllowedBrowserOrigin` non-wildcard CORS middleware, sanitized `500` error responses to safe user-facing messages, and added an Express JSON syntax error guard (`400`) plus upstream timeouts (`504`). |
| Multi-Hop Proxy CSRF Header Parsing | `src/lib/auth-security.ts` | 117 | `verifyCookieCsrfOrigin` compared `Origin` against raw comma-separated `x-forwarded-host` values instead of the client-facing host segment. | Low | Fixed | Extracted the first host segment from `x-forwarded-host` before matching against request `Origin`. |
| API & Authenticated Response Caching in PWA | `server.ts`, `vite.config.ts` | 480, 52 | Authenticated `/api/*` endpoints lacked explicit `Cache-Control: no-store` headers and Service Worker `NetworkOnly` rules. | Medium | Fixed | Enforced `Cache-Control: no-store` on `/api/` responses in Express and added an explicit `NetworkOnly` runtime caching rule for `/^\/(api|ws)\//` in Workbox. |
| Missing Server Security Headers & Catch-All API Guard | `server.ts` | 458, 1525 | Express omitted protective browser headers and did not explicitly return JSON 404 for unknown `/api/*` paths in production static mode. | Low | Fixed | Disabled `x-powered-by`, enabled `trust proxy`, set `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy: microphone=(self)`, and returned JSON `404` for unmatched `/api/*` paths. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `GEMINI_API_KEY` is read strictly from `process.env` on the Express server and is never exposed to client bundles or endpoints. |
| Authentication & Token Verification | `src/middleware/auth.ts` | Protected routes verify Firebase ID tokens cryptographically with `adminAuth.verifyIdToken()` on every request and reject missing or invalid tokens with HTTP `401`. |
| Ownership & Access Control | `src/db/repository.ts` | All conversation and memory reads/writes/deletes join or filter explicitly by both record ID and the authenticated user's internal ID (`and(eq(..., id), eq(..., user.id))`). |
| Parameterized Database Queries | `src/db/repository.ts` | Uses Drizzle ORM query builders (`eq`, `and`, `desc`) with parameterized PostgreSQL bindings; never concatenates SQL strings. |
| Safe React Rendering | `src/App.tsx`, `src/components/*.tsx` | All chat messages, memories, and search summaries render via JSX text interpolation without `dangerouslySetInnerHTML` or raw HTML injection. |

## PoC Verification

### 1. Unvalidated User Preferences Update
#### Summary
| Field | Value |
|---|---|
| Issue Type | Improper Input Validation / Mass Assignment |
| Impact | Medium |
| Affected File | `server.ts:148`, `server.ts:419`, `src/db/repository.ts:41` |
| Test Scenario | `PATCH /api/preferences` with `{"voicePreset":"<script>","speechRate":999,"uid":"other-user"}` |

#### How It Was Fixed
Incoming preference updates are filtered through an explicit field allowlist (`sanitizePreferencesPatch`) with strict enum sets, hex color regex checks, and numeric bounds, then clamped again in `updateUserPreferences`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `PATCH /api/preferences` (`server.ts:419`) | Passes `requireAuth` only with a valid Firebase ID token |
| 2 | `sanitizePreferencesPatch(req.body)` runs (`server.ts:148–179`) | Rejects unknown keys (`uid`), invalid `voicePreset` string, and clamps `speechRate` |
| 3 | Empty valid patch returns HTTP `400`; valid patch updates `eq(users.uid, uid)` (`src/db/repository.ts:77`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Arbitrary fields, out-of-range numbers, and invalid presets cannot be persisted to user preference records.

---

### 2. Unsafe External Link Scheme in Search Results
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Link URI Handling |
| Impact | High |
| Affected File | `server.ts:84`, `server.ts:626`, `src/App.tsx:933`, `src/components/SearchDrawer.tsx:18` |
| Test Scenario | Grounding source containing `javascript:alert(1)` or `data:text/html,...` |

#### How It Was Fixed
Both the backend search source extractor and both React link renderers validate every external URL through `isSafeHttpUrl()`, restricting links strictly to `http:` or `https:` protocols.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Search chunk URI arrives at `server.ts:624` | Evaluated by `isSafeHttpUrl(uri)` (`server.ts:84–91`) |
| 2 | `new URL(rawUrl)` checks `parsed.protocol === 'https:' \|\| parsed.protocol === 'http:'` | Non-HTTP(S) schemes return `false` and are omitted |
| 3 | Frontend `src/App.tsx:933` and `src/components/SearchDrawer.tsx:137` re-filter `m.sources` / `lastResult.sources` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Script-executing URI schemes (`javascript:`, `data:`) are stripped on the server and blocked from rendering in the UI.

---

### 3. Cross-Origin WebSocket Upgrade & Oversized Frames on `/ws/live`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Site WebSocket Hijacking / Unbounded Payload |
| Impact | Medium |
| Affected File | `server.ts:835`, `server.ts:843` |
| Test Scenario | WebSocket upgrade request to `ws://127.0.0.1:3000/ws/live` with `Origin: https://evil.example` |

#### How It Was Fixed
Configured a 256 KiB `maxPayload` limit on the WebSocket server and enforced `Origin` host matching against `req.headers.host` and `APP_URL` before upgrading the socket.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | HTTP `upgrade` request hits `server.on('upgrade')` (`server.ts:837`) | Path `/ws/live` matched |
| 2 | `originHost` is parsed and compared against `reqHost` and `appHost` (`server.ts:846–849`) | Mismatch detected (`evil.example !== 127.0.0.1:3000`) |
| 3 | Server writes `HTTP/1.1 403 Forbidden` and destroys socket (`server.ts:850–852`; verified live with status `403`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Cross-origin browser pages cannot open unauthorized live voice WebSocket sessions against the server.

---

### 4. Unauthenticated Access & Invalid Token Handling on Protected Routes
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing / Bypassable Authentication Check |
| Impact | High |
| Affected File | `src/middleware/auth.ts:9`, `server.ts:384` |
| Test Scenario | Requests to `GET /api/me`, `PATCH /api/preferences`, and `POST /api/memories` without a token or with `Bearer invalid.jwt.token` |

#### How It Was Fixed
Every protected user route uses `requireAuth`, which validates the `Bearer` header and verifies signatures cryptographically via Firebase Admin `verifyIdToken()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `requireAuth` (`src/middleware/auth.ts:9`) | Missing or malformed header returns HTTP `401` (`lines 15–24`) |
| 2 | Present token is passed to `adminAuth.verifyIdToken(token)` (`line 27`) | Invalid token throws and enters `catch` (`lines 29–31`) |
| 3 | Server responds with HTTP `401 Unauthorized: Invalid token` (verified live on `/api/me`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - User profile, preference, history, and memory endpoints cannot be accessed without a valid cryptographically verified ID token or active database session.

---

### 5. Internal Error Suppression, CORS Allowlisting & Malformed JSON Guard
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Error Exposure / Cross-Origin Control |
| Impact | Medium |
| Affected File | `server.ts:459`, `server.ts:1300`, `server.ts:1485` |
| Test Scenario | `POST /api/health` or `/api/me` with malformed JSON (`{bad`) and `OPTIONS /api/me` from `Origin: https://evil.example` |

#### How It Was Fixed
Added an origin-allowlist middleware reflecting `Access-Control-Allow-Origin` solely for verified same-host or `APP_URL` origins, sanitized internal `500` catch responses in AI routes, and added an Express error handler that returns a clean `400` JSON response on invalid JSON syntax without stack traces.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Cross-origin preflight hits CORS middleware (`server.ts:459`) | `isAllowedBrowserOrigin` returns `false`; no `Access-Control-Allow-Origin` header is emitted |
| 2 | Malformed JSON enters `express.json()` and routes to error middleware (`server.ts:1485`) | `SyntaxError` with status `400` returns clean Arabic JSON without internal stack trace |
| 3 | Protected API responses pass `/api/` middleware (`server.ts:480`) | `Cache-Control: no-store` ensures private responses are never cached |

#### Conclusion
**Fix Verified** - Disallowed third-party origins receive no CORS credentials access, malformed payloads never trigger stack traces, and private API responses are never cached.
