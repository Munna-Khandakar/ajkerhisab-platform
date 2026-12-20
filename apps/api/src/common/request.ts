import type { Request } from 'express';
import type { WorkspaceRole } from '@ajkerhisab/contracts';
import type { Permission } from '../modules/workspaces/permissions.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthSession {
  id: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface WorkspaceContext {
  id: string;
  role: WorkspaceRole;
  permissions: ReadonlySet<Permission>;
}

/** Express request after the global guards ran. */
export interface AppRequest extends Request {
  requestId: string;
  auth?: { user: AuthUser; session: AuthSession };
  workspace?: WorkspaceContext;
}
