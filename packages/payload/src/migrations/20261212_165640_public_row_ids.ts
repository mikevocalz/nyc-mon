import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'

// Payload 4 beta.14 separates public array/block IDs from integer storage keys.
// Never cast an existing public ID to serial or regenerate it.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
DO $rows$
DECLARE
  tbl text;
BEGIN
  -- Keep concurrent writes from racing the parent-key translation.
  LOCK TABLE payload.site_pages_sections, payload.site_pages_sections_copy,
    payload.site_pages_blocks_gallery, payload.site_pages_blocks_gallery_images
    IN ACCESS EXCLUSIVE MODE;

  ALTER TABLE payload.site_pages_sections_copy DROP CONSTRAINT site_pages_sections_copy_parent_id_fk;
  ALTER TABLE payload.site_pages_blocks_gallery_images DROP CONSTRAINT site_pages_blocks_gallery_images_parent_id_fk;

  -- Public row IDs are opaque strings. Rename them in place and let Postgres
  -- allocate a fresh internal key per row, including for pre-existing data.
  FOREACH tbl IN ARRAY ARRAY[
    'mon_models_animations',
    'mon_models_animation_clips',
    'mon_models_morph_targets',
    'site_pages_sections_copy',
    'site_pages_blocks_text',
    'site_pages_blocks_image',
    'site_pages_blocks_gallery_images',
    'site_pages_blocks_gallery',
    'site_pages_blocks_youtube',
    'site_pages_blocks_iframe',
    'site_pages_sections',
    'payload_jobs_log',
    'mon_voices_lineages',
    'mon_voices_moods'
  ] LOOP
    EXECUTE format('ALTER TABLE payload.%I RENAME COLUMN id TO _uuid', tbl);
    EXECUTE format('ALTER TABLE payload.%I DROP CONSTRAINT %I', tbl, tbl || '_pkey');
    EXECUTE format('ALTER TABLE payload.%I ALTER COLUMN _uuid DROP NOT NULL, ADD COLUMN id serial PRIMARY KEY', tbl);
  END LOOP;

  -- Translate the two nested arrays using the parent's original public ID.
  UPDATE payload.site_pages_sections_copy c SET _parent_id = p.id::text
    FROM payload.site_pages_sections p WHERE p._uuid = c._parent_id;
  ALTER TABLE payload.site_pages_sections_copy ALTER COLUMN _parent_id TYPE integer USING _parent_id::integer;
  ALTER TABLE payload.site_pages_sections_copy ADD CONSTRAINT site_pages_sections_copy_parent_id_fk
    FOREIGN KEY (_parent_id) REFERENCES payload.site_pages_sections(id) ON DELETE CASCADE;

  UPDATE payload.site_pages_blocks_gallery_images c SET _parent_id = p.id::text
    FROM payload.site_pages_blocks_gallery p WHERE p._uuid = c._parent_id;
  ALTER TABLE payload.site_pages_blocks_gallery_images ALTER COLUMN _parent_id TYPE integer USING _parent_id::integer;
  ALTER TABLE payload.site_pages_blocks_gallery_images ADD CONSTRAINT site_pages_blocks_gallery_images_parent_id_fk
    FOREIGN KEY (_parent_id) REFERENCES payload.site_pages_blocks_gallery(id) ON DELETE CASCADE;

  CREATE UNIQUE INDEX "mon_models_animations_parent_uuid_idx" ON "payload"."mon_models_animations" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "mon_models_animation_clips_parent_uuid_idx" ON "payload"."mon_models_animation_clips" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "mon_models_morph_targets_parent_uuid_idx" ON "payload"."mon_models_morph_targets" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "site_pages_sections_copy_parent_uuid_idx" ON "payload"."site_pages_sections_copy" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "site_pages_blocks_gallery_images_parent_uuid_idx" ON "payload"."site_pages_blocks_gallery_images" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "site_pages_sections_parent_uuid_idx" ON "payload"."site_pages_sections" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "payload_jobs_log_parent_uuid_idx" ON "payload"."payload_jobs_log" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "mon_voices_lineages_parent_uuid_idx" ON "payload"."mon_voices_lineages" USING btree ("_parent_id","_uuid");
  CREATE UNIQUE INDEX "mon_voices_moods_parent_uuid_idx" ON "payload"."mon_voices_moods" USING btree ("_parent_id","_uuid");

  -- Beta 14 also selects storage and transformation metadata for uploads and versions.
  ALTER TABLE "payload"."media" ADD COLUMN "_stored" boolean;
  ALTER TABLE "payload"."media" ADD COLUMN "_transforms" jsonb;
  ALTER TABLE "payload"."media" ADD COLUMN "original__stored" boolean;
  ALTER TABLE "payload"."_media_v" ADD COLUMN "version__stored" boolean;
  ALTER TABLE "payload"."_media_v" ADD COLUMN "version__transforms" jsonb;
  ALTER TABLE "payload"."_media_v" ADD COLUMN "version_original__stored" boolean;
  ALTER TABLE "payload"."mon_models" ADD COLUMN "_stored" boolean;
  ALTER TABLE "payload"."mon_models" ADD COLUMN "_transforms" jsonb;
  ALTER TABLE "payload"."mon_models" ADD COLUMN "original__stored" boolean;
  ALTER TABLE "payload"."_mon_models_v" ADD COLUMN "version__stored" boolean;
  ALTER TABLE "payload"."_mon_models_v" ADD COLUMN "version__transforms" jsonb;
  ALTER TABLE "payload"."_mon_models_v" ADD COLUMN "version_original__stored" boolean;
  ALTER TABLE "payload"."mon_art" ADD COLUMN "_stored" boolean;
  ALTER TABLE "payload"."mon_art" ADD COLUMN "_transforms" jsonb;
  ALTER TABLE "payload"."mon_art" ADD COLUMN "original__stored" boolean;
  ALTER TABLE "payload"."_mon_art_v" ADD COLUMN "version__stored" boolean;
  ALTER TABLE "payload"."_mon_art_v" ADD COLUMN "version__transforms" jsonb;
  ALTER TABLE "payload"."_mon_art_v" ADD COLUMN "version_original__stored" boolean;
END
$rows$;
  `)
}

// Reject rollback atomically if beta.6 cannot represent new metadata or IDs.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
DO $rows$
DECLARE
  tbl text;
  prefix text;
  has_metadata boolean;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['media', '_media_v', 'mon_models', '_mon_models_v', 'mon_art', '_mon_art_v'] LOOP
    prefix := CASE WHEN left(tbl, 1) = '_' THEN 'version_' ELSE '' END;
    EXECUTE format('LOCK TABLE payload.%I IN ACCESS EXCLUSIVE MODE', tbl);
    EXECUTE format('SELECT EXISTS (SELECT FROM payload.%I WHERE %I IS NOT NULL OR %I IS NOT NULL OR %I IS NOT NULL)',
      tbl, prefix || '_stored', prefix || '_transforms', prefix || 'original__stored') INTO has_metadata;
    IF has_metadata THEN
      RAISE EXCEPTION 'Cannot roll back storage metadata in % without data loss', tbl;
    END IF;
    EXECUTE format('ALTER TABLE payload.%I DROP COLUMN %I, DROP COLUMN %I, DROP COLUMN %I',
      tbl, prefix || '_stored', prefix || '_transforms', prefix || 'original__stored');
  END LOOP;

  LOCK TABLE payload.site_pages_sections, payload.site_pages_sections_copy,
    payload.site_pages_blocks_gallery, payload.site_pages_blocks_gallery_images
    IN ACCESS EXCLUSIVE MODE;
  ALTER TABLE payload.site_pages_sections_copy DROP CONSTRAINT site_pages_sections_copy_parent_id_fk;
  ALTER TABLE payload.site_pages_blocks_gallery_images DROP CONSTRAINT site_pages_blocks_gallery_images_parent_id_fk;
  ALTER TABLE payload.site_pages_sections_copy ALTER COLUMN _parent_id TYPE varchar;
  ALTER TABLE payload.site_pages_blocks_gallery_images ALTER COLUMN _parent_id TYPE varchar;
  UPDATE payload.site_pages_sections_copy c SET _parent_id = p._uuid
    FROM payload.site_pages_sections p WHERE p.id::text = c._parent_id;
  UPDATE payload.site_pages_blocks_gallery_images c SET _parent_id = p._uuid
    FROM payload.site_pages_blocks_gallery p WHERE p.id::text = c._parent_id;

  FOREACH tbl IN ARRAY ARRAY[
    'mon_models_animations',
    'mon_models_animation_clips',
    'mon_models_morph_targets',
    'site_pages_sections_copy',
    'site_pages_blocks_text',
    'site_pages_blocks_image',
    'site_pages_blocks_gallery_images',
    'site_pages_blocks_gallery',
    'site_pages_blocks_youtube',
    'site_pages_blocks_iframe',
    'site_pages_sections',
    'payload_jobs_log',
    'mon_voices_lineages',
    'mon_voices_moods'
  ] LOOP
    EXECUTE format('DROP INDEX IF EXISTS payload.%I', tbl || '_parent_uuid_idx');
    -- Reinstating the old global primary key fails on duplicates or nulls.
    EXECUTE format('ALTER TABLE payload.%I DROP COLUMN id', tbl);
    EXECUTE format('ALTER TABLE payload.%I RENAME COLUMN _uuid TO id', tbl);
    EXECUTE format('ALTER TABLE payload.%I ADD PRIMARY KEY (id)', tbl);
  END LOOP;

  ALTER TABLE payload.site_pages_sections_copy ADD CONSTRAINT site_pages_sections_copy_parent_id_fk
    FOREIGN KEY (_parent_id) REFERENCES payload.site_pages_sections(id) ON DELETE CASCADE;
  ALTER TABLE payload.site_pages_blocks_gallery_images ADD CONSTRAINT site_pages_blocks_gallery_images_parent_id_fk
    FOREIGN KEY (_parent_id) REFERENCES payload.site_pages_blocks_gallery(id) ON DELETE CASCADE;
END
$rows$;
  `)
}
