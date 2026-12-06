# KurCheck Rust Clans Security Specification

## 1. Data Invariants
1. Public visitors can only read `clanSubmissions` documents whose `status == 'approved'` (never `pending` or `rejected` submissions from other users).
2. Clan creation and clan edit proposals require an authenticated, email-verified Firebase user (`request.auth.token.email_verified == true`), force `authorUid == request.auth.uid`, force `status == 'pending'` (unless `isAdmin()`), and enforce server timestamps (`request.time`).
3. Only verified administrators (`wertychill@gmail.com` with `email_verified == true` or verified UID documents in `/admins/{uid}`) may approve, reject, or feature clan submissions or approve/reject clan edit proposals.
4. No user email addresses or private PII are written to `/clanSubmissions` or `/clanEdits`.
5. All string fields enforce explicit `.size()` boundaries and all media/tag arrays are strictly capped (`primaryServers.size() <= 6`, `notableMembers.size() <= 12`, `screenshots.size() <= 8`, `videos.size() <= 8`).

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Approval Spoof**: Non-admin submits `/clanSubmissions/{id}` with `status: 'approved'` and `featured: true`.
2. **Email Verification Spoof**: Unverified account (`email: 'wertychill@gmail.com'`, `email_verified: false`) attempts to approve a pending clan.
3. **Author UID Impersonation**: User A creates a submission with `authorUid: 'user-b-uid'`.
4. **Shadow Ghost Field Injection**: User submits valid clan payload plus extra shadow field `isOfficialVerified: true`.
5. **Client Timestamp Forgery**: User submits `createdAt` in the past instead of `request.time`.
6. **Privilege Escalation on /admins**: Non-admin user attempts to write `/admins/{myUid}` to grant themselves admin rights.
7. **Unauthorized Status Flip Update**: Non-admin author updates their own pending clan to `status: 'approved'` or modifies `featured: true`.
8. **Immutable Author Tampering**: User attempts to change `authorUid` or `createdAt` during an edit update.
9. **Array Bomb / DoW Attack**: User attempts to submit 500 screenshot URLs or a 50KB `summary` string.
10. **ID Poisoning Attack**: User attempts to write document ID `../../admins/hacked` or 300-character junk document ID.
11. **Pending Data Scraping**: Anonymous or non-owner user queries `/clanSubmissions` without `status == 'approved'` to read unapproved pending dossiers.
12. **Terminal Edit Tampering**: Non-admin author attempts to alter an already approved clan submission directly without creating a `pending` `/clanEdits` proposal or without admin review.
