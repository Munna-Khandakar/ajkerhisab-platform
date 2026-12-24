import { reviewerProvisionGuard } from './reviewer-guard.js';

const local = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/local',
  REVIEWER_LOGIN_ENABLED: 'true',
  REVIEWER_PROVISION_ALLOWED: 'true',
};
describe('reviewer provisioning guard', () => {
  it('requires explicit opt-ins and refuses remote local/CI databases', () => {
    expect(reviewerProvisionGuard(local, [], false)).toBeNull();
    expect(
      reviewerProvisionGuard({ ...local, REVIEWER_PROVISION_ALLOWED: '' }, [], false),
    ).not.toBeNull();
    expect(
      reviewerProvisionGuard(
        { ...local, DATABASE_URL: 'postgres://u:secret@prod.example/db' },
        [],
        false,
      ),
    ).not.toBeNull();
    expect(reviewerProvisionGuard(local, ['--production'], false)).not.toBeNull();
    expect(reviewerProvisionGuard(local, ['--reset'], false)).not.toBeNull();
  });
  it('requires a manual production container invocation and never permits CI production', () => {
    const prod = { ...local, NODE_ENV: 'production' };
    expect(reviewerProvisionGuard(prod, ['--production'], true)).toBeNull();
    expect(reviewerProvisionGuard(prod, [], true)).not.toBeNull();
    expect(reviewerProvisionGuard(prod, ['--production'], false)).not.toBeNull();
    expect(reviewerProvisionGuard({ ...prod, CI: 'true' }, ['--production'], true)).not.toBeNull();
  });
});
