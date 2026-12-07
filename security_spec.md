# Security Specification & Payload-First TDD (`TelurLog`)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}`, `/flocks/{flockId}`, `/productions/{productionId}`, `/prices/{priceId}`, and `/sales/{saleId}` belongs to a single verified user (`request.auth.uid`) and is unreadable and unwritable by any other user.
2. **Relational Consistency**: A `DailyProduction` record cannot exist without a valid `flockId` pointing to an existing document in `/flocks/{flockId}` owned by the exact same `request.auth.uid`.
3. **Temporal & Identity Immutability**: `ownerId` and `createdAt` are immutable after creation; `createdAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on both creation and update.
4. **No Shadow Fields or Value Poisoning**: All creates enforce `hasAll` + `hasOnly`, and all updates enforce action-scoped `affectedKeys().hasOnly(...)` combined with full `isValid[Entity](incoming())` checks, string length bounds, numeric non-negative bounds, and enum/regex checks.
5. **Verified Identity**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Read or write `/flocks/f1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Create `/flocks/f1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: Create `/flocks/f1` with `ownerId: "victim_uid"` while signed in as `"attacker_uid"` -> `PERMISSION_DENIED`.
4. **Cross-Tenant List Scraping**: Query `collection(db, 'productions')` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: Create `/prices/p1` with an extra field `isAdminApproved: true` -> `PERMISSION_DENIED`.
6. **Path ID Poisoning**: Create `/flocks/bad$id!with*invalid@chars` or >128 chars -> `PERMISSION_DENIED`.
7. **Orphaned Production Record**: Create `/productions/prod1` referencing `flockId: "non_existent_flock"` -> `PERMISSION_DENIED`.
8. **Cross-Owner Flock Reference**: Create `/productions/prod1` referencing another user's `flockId` -> `PERMISSION_DENIED`.
9. **Owner Transfer on Update**: Update `/sales/s1` changing `ownerId` from attacker to victim or vice versa -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Create `/sales/s1` with a backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Update `/sales/s1` setting `paymentStatus: "gratis"` (invalid enum) or `buyerName` > 100 chars -> `PERMISSION_DENIED`.
12. **Negative Quantity / Price Manipulation**: Create `/productions/prod1` with `totalEggs: -50` or `/prices/p1` with `normalPricePerKg: -1000` -> `PERMISSION_DENIED`.
