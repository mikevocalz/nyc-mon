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
  const { sql } = await import('@payloadcms/db-postgres');
  const schema = migrations.filter(({ name }) => !name.endsWith('_seed'));
  const conversion = schema.findIndex(({ name }) => name === '20261212_165640_public_row_ids');
  assert.ok(conversion > 0);
  // Exercise both nested links with legacy string keys, including a numeric-looking ID.
  schema.splice(conversion, 0, {
    name: 'test_legacy_nested_rows',
    async up({ db }) {
      await db.execute(sql`
        INSERT INTO payload.site_pages (id, title, route, _status)
          VALUES (-1, 'Legacy fixture', '/legacy-fixture', 'published');
        INSERT INTO payload.site_pages_sections (id, _parent_id, _order, section_key, label)
          VALUES ('hero-key', -1, 1, 'hero', 'Title');
        INSERT INTO payload.site_pages_sections_copy (id, _parent_id, _order, key, value)
          VALUES ('copy-key', 'hero-key', 1, 'title', 'Preserved');
        INSERT INTO payload.site_pages_blocks_gallery (id, _parent_id, _order, _path)
          VALUES ('00042', -1, 1, 'sections.0.content');
        INSERT INTO payload.site_pages_blocks_gallery_images (id, _parent_id, _order, alt)
          VALUES ('img-key', '00042', 1, 'Original');
      `);
    },
  });
  await payload.db.migrate({ migrations: schema, shouldPrompt: false });
  const fixture = await payload.findByID({ collection: 'site-pages', id: -1, overrideAccess: false });
  const [section] = fixture.sections;
  assert.equal(section.id, 'hero-key');
  assert.equal(section.copy[0].id, 'copy-key');
  assert.equal(section.copy[0].value, 'Preserved');
  assert.equal(section.content[0].id, '00042');
  assert.equal(section.content[0].images[0].id, 'img-key');
  assert.equal(section.content[0].images[0].alt, 'Original');
  for (const collection of ['media', 'mon-art', 'mon-models']) {
    await payload.find({ collection, depth: 1, limit: 1 });
    await payload.findVersions({ collection, limit: 1 });
  }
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
