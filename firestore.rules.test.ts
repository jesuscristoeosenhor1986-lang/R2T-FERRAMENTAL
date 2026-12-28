/**
 * Security Rules Verification Suite (Dirty Dozen)
 * Verifies that all 12 adversarial payloads defined in security_spec.md are rejected.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const dirtyDozenCases: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read/List',
    path: '/workspaces/userA/items',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    path: '/workspaces/userA/items/EPC006',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', idCodigo: 'EPC006', saldo: 10 },
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create',
    path: '/workspaces/userA/items/EPC006',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userB', idCodigo: 'EPC006', saldo: 10 },
  },
  {
    id: 4,
    name: 'Shadow Field Injection',
    path: '/workspaces/userA/items/EPC006',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', idCodigo: 'EPC006', isVerified: true },
  },
  {
    id: 5,
    name: 'Path ID Poisoning',
    path: '/workspaces/userA/items/invalid$id..spaces',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Negative Stock Manipulation',
    path: '/workspaces/userA/items/EPC006',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { saldo: -5 },
  },
  {
    id: 7,
    name: 'Timestamp Forgery',
    path: '/workspaces/userA/items/EPC006',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 8,
    name: 'Immutable Field Tampering',
    path: '/workspaces/userA/items/EPC006',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userB' },
  },
  {
    id: 9,
    name: 'Oversized String Exhaustion',
    path: '/workspaces/userA/items/EPC006',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { descricao: 'X'.repeat(300) },
  },
  {
    id: 10,
    name: 'Cross-Tenant List Scraping',
    path: '/workspaces/userA/items',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Audit Log Tampering',
    path: '/workspaces/userA/movements/mov1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { quantidade: 999 },
  },
  {
    id: 12,
    name: 'Orphaned Movement Creation',
    path: '/workspaces/userA/movements/mov1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { itemId: 'NON_EXISTENT_ITEM' },
  },
];
