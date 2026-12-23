import type { WorkspaceRole } from '@ajkerhisab/contracts';

/**
 * Permission catalog. Roles are stored per membership; permissions are defined in code so
 * they are versioned, reviewed and tested together with the endpoints that enforce them.
 */
export const permissions = [
  'workspace.read',
  'workspace.update',
  'workspace.delete',
  'members.read',
  'members.manage',
  'features.read',
  'features.manage',
  'audit.read',
  // Phase 3+: enforced by Personal Finance endpoints.
  'finance.read',
  'finance.write',
  // Phase 6: connect AI applications to the workspace (owner and admin).
  'ai.connect',
] as const;

export type Permission = (typeof permissions)[number];

const read: Permission[] = ['workspace.read', 'members.read', 'features.read', 'finance.read'];

export const rolePermissions: Record<WorkspaceRole, ReadonlySet<Permission>> = {
  owner: new Set(permissions),
  admin: new Set(permissions.filter((p) => p !== 'workspace.delete')),
  member: new Set([...read, 'audit.read', 'finance.write']),
  viewer: new Set(read),
};

export function can(role: WorkspaceRole, permission: Permission): boolean {
  return rolePermissions[role].has(permission);
}
