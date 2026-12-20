import type { FeatureState } from '@ajkerhisab/contracts';

/**
 * The single rule for what a workspace can use (FR-FEAT). Pure, so it is unit-tested
 * exhaustively and shared by the REST guard and, later, MCP tools.
 *
 * | catalog      | workspace opt-in | status      |
 * |--------------|------------------|-------------|
 * | enabled      | (ignored)        | enabled     |
 * | available    | true             | enabled     |
 * | available    | false / none     | available   |
 * | coming_soon  | (ignored)        | coming_soon |
 * | disabled     | (ignored)        | disabled    |
 */
export function effectiveStatus(
  catalogState: FeatureState,
  workspaceEnabled: boolean | null | undefined,
): FeatureState {
  switch (catalogState) {
    case 'enabled':
      return 'enabled';
    case 'available':
      return workspaceEnabled ? 'enabled' : 'available';
    case 'coming_soon':
      return 'coming_soon';
    case 'disabled':
      return 'disabled';
  }
}

export const isUsable = (status: FeatureState) => status === 'enabled';
