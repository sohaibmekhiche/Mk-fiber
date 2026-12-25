# Security Specification: MKFIBER Firestore Rules

## 1. Data Invariants
- Global default deny: `match /{document=**} { allow read, write: if false; }`.
- Only authenticated users can access their own isolated application data (`/users/{userId}` tree: profile, `state`, `fileBlobs`, `journalEntries`).
- Cross-user snooping or overwriting of `/users/{userId}` or `/subscribers/{uid}` or `/activeSessions/{sessionId}` is strictly denied.
- Admin authorization (`isAdmin()`) requires EITHER verified bootstrap email (`sohaib.mekhiche@gmail.com` with `request.auth.token.email_verified == true`) OR existence in `/admins/{request.auth.uid}`.
- Non-admin subscribers cannot self-escalate `role`, `accountStatus`, `subscriptionPlan`, `subscriptionStatus`, `subscriptionExpiresAt`, or `maxWorksites` on `/subscribers/{uid}`.
- Subscribers cannot clear `revokedByAdmin` once set to `true` on `/activeSessions/{sessionId}`, nor spoof another user's `uid`.
- `/appConfig/settings` is readable (`get`) by authenticated signed-in users and writable strictly by `isAdmin()`.
- `/adminAuditLogs/{logId}` is append-only by `isAdmin()` and strictly immutable (`update` and `delete` denied even for admins).
- Legacy `/workspaces/mkfiber_shared` remains read-only strictly for verified `etp.mekhiche@gmail.com`.

## 2. Dirty Dozen Attack Payloads (Red Team Checklist)
1. Unauthenticated read/list on `/subscribers`, `/activeSessions`, `/admins`, `/appConfig/settings`, or `/adminAuditLogs` -> DENIED.
2. Unauthenticated write to any collection (`/users`, `/subscribers`, `/activeSessions`, `/admins`, `/appConfig`, `/adminAuditLogs`, `/test`) -> DENIED.
3. Normal subscriber creating `/subscribers/{selfUid}` with `role: 'admin'`, `subscriptionPlan: 'lifetime'`, or `accountStatus: 'active'` while spoofing `maxWorksites: 999` -> DENIED.
4. Normal subscriber updating `/subscribers/{selfUid}` to change `role`, `subscriptionPlan`, `subscriptionStatus`, `subscriptionExpiresAt`, `accountStatus`, or `maxWorksites` -> DENIED.
5. Normal subscriber reading or listing `/subscribers/{otherUid}` or `/subscribers` collection -> DENIED.
6. Normal subscriber creating or deleting `/admins/{selfUid}` to grant themselves admin privileges -> DENIED.
7. Unverified email account claiming bootstrap admin email without `email_verified == true` -> DENIED.
8. Normal subscriber creating `/activeSessions/{sessionId}` with `uid != request.auth.uid` or `revokedByAdmin: true` -> DENIED.
9. Kicked subscriber attempting to update `/activeSessions/{sessionId}` to reset `revokedByAdmin: false` or `status: 'online'` -> DENIED.
10. Normal subscriber attempting to modify `/appConfig/settings` (e.g. turning off maintenanceMode) -> DENIED.
11. Admin or user attempting to `update` or `delete` `/adminAuditLogs/{logId}` to tamper with audit history -> DENIED.
12. Malicious path IDs with `/`, spaces, or oversized strings (> 128 chars) or oversized fields -> DENIED.
