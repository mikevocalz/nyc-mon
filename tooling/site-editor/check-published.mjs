/** Query the committed schema with the installed adapter, without automatic schema sync. */
import assert from 'node:assert/strict';

const url = new URL(process.env.DATABASE_URL ?? '');
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.pathname, '/site_editor_test');
assert.equal(process.env.PAYLOAD_PUSH, 'false');
assert.equal(process.env.NYCMON_SITE_EDITOR, '1');
assert.equal(process.env.SITE_EDITOR_TEST_CONFIRM, 'disposable');

const { getPayload } = await import('payload');
const { default: config } = await import('../../packages/payload/src/payload.config.ts');
const { migrations } = await import('../../packages/payload/src/migrations/index.ts');
const payload = await getPayload({ config });
try {
  // Historical lingo seeds call the current API before its relationship tables
  // exist. Only apply schema migrations in this disposable database.
  await payload.db.migrate({
    migrations: migrations.filter(({ name }) => !name.endsWith('_seed')),
    shouldPrompt: false,
  });
  for (const route of ['/', '/website-shell']) {
    // Postgres validates every nested column even when no page is published.
    const { docs } = await payload.find({
      collection: 'site-pages',
      where: { route: { equals: route }, _status: { equals: 'published' } },
      overrideAccess: false,
      draft: false,
      depth: 1,
      limit: 1,
    });
    assert.ok(Array.isArray(docs));
    console.log('Published read passed for', route);
  }
} finally {
  await payload.destroy();
}
