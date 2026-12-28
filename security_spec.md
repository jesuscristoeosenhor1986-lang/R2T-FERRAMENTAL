# Security Specification — R2T Ferramental Firestore Rules

## 1. Data Invariants
1. Every document ID in `admins`, `workspaces`, `items`, and `movements` must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
2. Every write requires an authenticated user with `request.auth.token.email_verified == true`.
3. Every `Workspace` document must have `ownerId == request.auth.uid` on creation and `ownerId` is immutable on update.
4. Every `EquipmentItem` and `StockMovement` belongs to a parent `Workspace` verified via `get(/databases/$(database)/documents/workspaces/$(workspaceId))`, and `ownerId` must match `request.auth.uid` and the parent workspace's `ownerId`.
5. `EquipmentItem.saldo` must be a non-negative integer/number (`>= 0`).
6. `StockMovement` records are immutable audit logs (no `update` allowed; `create` validates `exists(/databases/$(database)/documents/workspaces/$(workspaceId)/items/$(incoming().itemId))` and `tipo` in `['ENTRADA', 'SAIDA', 'DEVOLUCAO', 'AJUSTE']`).
7. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
8. Every `allow list` query enforces `resource.data.ownerId == request.auth.uid || isAdmin()`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/List**: Anonymous or unauthenticated client reading `/workspaces/uid1/items`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting to create an `EquipmentItem`.
3. **Identity Spoofing on Create**: User A creating a `Workspace` or `EquipmentItem` with `ownerId: "userB"`.
4. **Shadow Field Injection (Ghost Field)**: Sending an extra `isVerified: true` or `role: "admin"` field on `EquipmentItem` creation or update.
5. **Path ID Poisoning**: Attempting to write to `/workspaces/uid1/items/invalid$id..with spaces`.
6. **Negative Stock Manipulation**: Setting `saldo: -5` on `EquipmentItem`.
7. **Timestamp Forgery**: Sending a client-crafted `createdAt` or `updatedAt` instead of `serverTimestamp()`.
8. **Immutable Field Tampering**: Trying to change `createdAt` or `ownerId` during an `EquipmentItem` update.
9. **Oversized String Exhaustion**: Sending a `descricao` string > 240 chars or `observacao` > 500 chars.
10. **Cross-Tenant List Scraping**: User B executing a `list` query on `/workspaces/userA/items` without matching `ownerId`.
11. **Audit Log Tampering**: Attempting to `update` a `StockMovement` document after creation.
12. **Orphaned Movement Creation**: Creating a `StockMovement` referencing a non-existent `itemId`.
