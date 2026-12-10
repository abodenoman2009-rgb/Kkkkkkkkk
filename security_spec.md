# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`profile`, `conversations`, `messages`, `memories`, `contacts`, `notifications`, `activities`) belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Every document includes an immutable `uid` field equal to `request.auth.uid` on creation and unchanged on update.
3. Every `Message` document under `/users/{userId}/conversations/{conversationId}/messages/{messageId}` requires the parent conversation document to exist and belong to `request.auth.uid`.
4. All `createdAt` and `updatedAt` timestamps must match `request.time`; `createdAt` is immutable after creation.
5. All string fields enforce explicit `.size()` caps and document IDs match `^[a-zA-Z0-9_\-]+$`.
6. Users cannot read, list, create, update, or delete another user's documents or inject shadow/unexpected keys.

## 2. Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA`.
2. Authenticated `userB` reading `/users/userA`.
3. Authenticated `userA` with `email_verified: false` creating `/users/userA`.
4. `userA` creating `/users/userA` with `uid: "userB"` (identity spoofing).
5. `userA` creating `/users/userA` with a shadow field `isAdmin: true`.
6. `userA` creating `/users/userA/memories/mem1` with a 5,000-char `fact` (> 300 max).
7. `userA` creating `/users/userA/memories/bad..id` (invalid path variable).
8. `userA` creating a message under a non-existent `conversationId`.
9. `userA` updating `/users/userA` to mutate `createdAt` or `uid`.
10. `userA` updating `/users/userA` with `speechRate: 99` (out of range).
11. `userA` updating `/users/userA/notifications/n1` to alter `title` instead of `isRead`.
12. `userB` listing `/users/userA/contacts` or `/users/userA/conversations`.
