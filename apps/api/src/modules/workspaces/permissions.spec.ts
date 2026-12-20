import { can, permissions, rolePermissions } from './permissions.js';

describe('role permissions', () => {
  it('gives owners every permission', () => {
    for (const p of permissions) expect(can('owner', p)).toBe(true);
  });

  it('never lets admins delete the workspace', () => {
    expect(can('admin', 'workspace.delete')).toBe(false);
    expect(can('admin', 'members.manage')).toBe(true);
  });

  it('keeps viewers read-only', () => {
    for (const p of rolePermissions.viewer) expect(p.endsWith('.read')).toBe(true);
    expect(can('viewer', 'finance.write')).toBe(false);
    expect(can('viewer', 'features.manage')).toBe(false);
  });

  it('lets members record finances but not manage the workspace', () => {
    expect(can('member', 'finance.write')).toBe(true);
    expect(can('member', 'features.manage')).toBe(false);
    expect(can('member', 'members.manage')).toBe(false);
  });
});
