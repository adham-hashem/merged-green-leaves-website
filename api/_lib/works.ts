import crypto from 'crypto';
import type { Express } from 'express';
import type { Pool, PoolClient } from 'pg';
import { WORKS_SEED } from './worksSeed.js';

export interface ExtraDeps {
  app: Express;
  pool: Pool;
  authenticateToken: any;
  isUuid: (v: any) => boolean;
  storeImage: (folder: string, ownerId: string, file: Express.Multer.File) => Promise<{ storagePath: string; imageUrl: string }>;
  removeStoredImages: (paths: Array<string | null | undefined>) => Promise<void>;
  singleImage: any;
}

const DEFAULT_TITLE = 'Our Completed Projects';
const DEFAULT_INTRO =
  'Explore the quality and depth of our craftsmanship. From turfing and paving to entire garden renovations, these projects show our work throughout Cambridge.';

/* --------------------------------------------------------------------------
   Schema + one-time seed (additive only, never touches existing data)
   -------------------------------------------------------------------------- */
export async function initWorksSchema(client: PoolClient) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS works_settings (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      page_title VARCHAR(200) NOT NULL,
      page_intro TEXT NOT NULL,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS works_projects (
      id UUID PRIMARY KEY,
      legacy_key VARCHAR(50) UNIQUE,
      title VARCHAR(150) NOT NULL,
      description TEXT,
      categories TEXT[] NOT NULL DEFAULT '{}',
      is_published BOOLEAN NOT NULL DEFAULT FALSE,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS works_images (
      id UUID PRIMARY KEY,
      work_id UUID NOT NULL REFERENCES works_projects(id) ON DELETE CASCADE,
      image_url VARCHAR(1000) NOT NULL,
      storage_path VARCHAR(500),
      alt_text VARCHAR(255),
      caption VARCHAR(255),
      is_main_image BOOLEAN NOT NULL DEFAULT FALSE,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_works_projects_order ON works_projects(display_order);
    CREATE INDEX IF NOT EXISTS idx_works_images_work_order ON works_images(work_id, display_order);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_works_images_one_main ON works_images(work_id) WHERE is_main_image;
  `);

  await client.query(
    'INSERT INTO works_settings (id, page_title, page_intro) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING',
    [DEFAULT_TITLE, DEFAULT_INTRO]
  );

  // Import the projects that used to be hard-coded in the frontend (only when the table is empty).
  // Bulk + transactional: two queries, and a timeout can never leave a half-imported list behind.
  const count = await client.query('SELECT COUNT(*)::int AS n FROM works_projects');
  if (count.rows[0].n === 0) {
    try {
      await client.query('BEGIN');
      const params: any[] = [];
      const rows = WORKS_SEED.map((p, i) => {
        const o = params.length;
        params.push(crypto.randomUUID(), p.key, p.title, p.description, p.categories, i);
        return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, TRUE, $${o + 6})`;
      });
      const ins = await client.query(
        `INSERT INTO works_projects (id, legacy_key, title, description, categories, is_published, display_order)
         VALUES ${rows.join(',')} ON CONFLICT (legacy_key) DO NOTHING RETURNING id, legacy_key`,
        params
      );
      const idByKey = new Map<string, string>(ins.rows.map((r) => [r.legacy_key, r.id]));
      const imgParams: any[] = [];
      const imgRows: string[] = [];
      for (const p of WORKS_SEED) {
        const workId = idByKey.get(p.key);
        if (!workId) continue;
        p.images.forEach((url, j) => {
          const o = imgParams.length;
          imgParams.push(crypto.randomUUID(), workId, url, url === p.main, j, `${p.title} - Cambridge landscaping`);
          imgRows.push(`($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6})`);
        });
      }
      if (imgRows.length) {
        await client.query(
          `INSERT INTO works_images (id, work_id, image_url, is_main_image, display_order, alt_text) VALUES ${imgRows.join(',')}`,
          imgParams
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  }
}

const WORK_SELECT = (adminView: boolean) => `
  SELECT w.id, w.title, w.description, w.categories, w.is_published, w.display_order, w.created_at, w.updated_at,
         COALESCE(
           json_agg(
             json_build_object(
               'id', i.id, 'image_url', i.image_url, 'alt_text', i.alt_text, 'caption', i.caption,
               'is_main_image', i.is_main_image, 'display_order', i.display_order
             )
             ORDER BY ${adminView ? 'i.display_order, i.created_at' : 'i.is_main_image DESC, i.display_order, i.created_at'}
           ) FILTER (WHERE i.id IS NOT NULL),
           '[]'::json
         ) AS images
  FROM works_projects w
  LEFT JOIN works_images i ON i.work_id = w.id`;

function cleanCategories(input: any): string[] | null {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 12) return null;
  const out: string[] = [];
  for (const c of input) {
    if (typeof c !== 'string') return null;
    const t = c.trim();
    if (!t || t.length > 60) return null;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

export function registerWorksRoutes(d: ExtraDeps) {
  const { app, pool, authenticateToken: auth, isUuid, storeImage, removeStoredImages, singleImage } = d;
  const fetchOne = async (id: string) => {
    const r = await pool.query(`${WORK_SELECT(true)} WHERE w.id = $1 GROUP BY w.id`, [id]);
    return r.rows[0] || null;
  };
  const touch = (id: string) => pool.query('UPDATE works_projects SET updated_at = NOW() WHERE id = $1', [id]);

  // ---- Public ------------------------------------------------------------
  app.get('/api/works', async (_req, res) => {
    try {
      const settings = await pool.query('SELECT page_title, page_intro FROM works_settings WHERE id = 1');
      const projects = await pool.query(
        `${WORK_SELECT(false)} WHERE w.is_published GROUP BY w.id HAVING COUNT(i.id) > 0 ORDER BY w.display_order, w.created_at`
      );
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
      return res.json({
        settings: settings.rows[0] || { page_title: DEFAULT_TITLE, page_intro: DEFAULT_INTRO },
        projects: projects.rows,
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  // ---- Admin: page settings + list ---------------------------------------
  app.get('/api/admin/works', auth, async (_req, res) => {
    try {
      const settings = await pool.query('SELECT page_title, page_intro FROM works_settings WHERE id = 1');
      const projects = await pool.query(`${WORK_SELECT(true)} GROUP BY w.id ORDER BY w.display_order, w.created_at`);
      return res.json({
        settings: settings.rows[0] || { page_title: DEFAULT_TITLE, page_intro: DEFAULT_INTRO },
        projects: projects.rows,
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.put('/api/admin/works/settings', auth, async (req, res) => {
    const title = typeof req.body?.page_title === 'string' ? req.body.page_title.trim() : '';
    const intro = typeof req.body?.page_intro === 'string' ? req.body.page_intro.trim() : '';
    if (!title || title.length > 200) return res.status(400).json({ message: 'Page title is required (max 200 characters).' });
    if (!intro || intro.length > 1500) return res.status(400).json({ message: 'Introduction is required (max 1500 characters).' });
    try {
      await pool.query(
        `INSERT INTO works_settings (id, page_title, page_intro) VALUES (1, $1, $2)
         ON CONFLICT (id) DO UPDATE SET page_title = EXCLUDED.page_title, page_intro = EXCLUDED.page_intro, updated_at = NOW()`,
        [title, intro]
      );
      return res.json({ page_title: title, page_intro: intro });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  // Persist project order: body { order: [workId, ...] } (all projects)
  app.put('/api/admin/works-order', auth, async (req, res) => {
    const order = req.body?.order;
    if (!Array.isArray(order) || !order.every(isUuid) || new Set(order).size !== order.length) {
      return res.status(400).json({ message: 'order must be a list of unique project ids.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (let i = 0; i < order.length; i++) {
        await client.query('UPDATE works_projects SET display_order = $1 WHERE id = $2', [i, order[i]]);
      }
      await client.query('COMMIT');
      return res.sendStatus(204);
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  });

  // ---- Admin: projects CRUD ----------------------------------------------
  app.post('/api/admin/works', auth, async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const categories = cleanCategories(req.body?.categories);
    if (!title || title.length > 150) return res.status(400).json({ message: 'Project title is required (max 150 characters).' });
    if (description.length > 2000) return res.status(400).json({ message: 'Description is too long (max 2000 characters).' });
    if (!categories) return res.status(400).json({ message: 'Invalid categories.' });
    try {
      const id = crypto.randomUUID();
      // New projects start hidden and go to the end of the list; publishing needs at least one image.
      await pool.query(
        `INSERT INTO works_projects (id, title, description, categories, is_published, display_order)
         VALUES ($1, $2, $3, $4, FALSE, (SELECT COALESCE(MAX(display_order), -1) + 1 FROM works_projects))`,
        [id, title, description || null, categories]
      );
      return res.status(201).json(await fetchOne(id));
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.put('/api/admin/works/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const categories = cleanCategories(req.body?.categories);
    const isPublished = req.body?.is_published === true;
    if (!title || title.length > 150) return res.status(400).json({ message: 'Project title is required (max 150 characters).' });
    if (description.length > 2000) return res.status(400).json({ message: 'Description is too long (max 2000 characters).' });
    if (!categories) return res.status(400).json({ message: 'Invalid categories.' });
    try {
      if (isPublished) {
        const n = await pool.query('SELECT COUNT(*)::int AS n FROM works_images WHERE work_id = $1', [req.params.id]);
        if (n.rows[0].n === 0) return res.status(400).json({ message: 'Add at least one image before publishing this project.' });
      }
      const r = await pool.query(
        `UPDATE works_projects SET title = $1, description = $2, categories = $3, is_published = $4, updated_at = NOW() WHERE id = $5`,
        [title, description || null, categories, isPublished, req.params.id]
      );
      if (r.rowCount === 0) return res.status(404).json({ message: 'Project not found.' });
      return res.json(await fetchOne(req.params.id));
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.delete('/api/admin/works/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
    try {
      const imgs = await pool.query('SELECT storage_path FROM works_images WHERE work_id = $1', [req.params.id]);
      const r = await pool.query('DELETE FROM works_projects WHERE id = $1', [req.params.id]);
      if (r.rowCount === 0) return res.status(404).json({ message: 'Project not found.' });
      await removeStoredImages(imgs.rows.map((x) => x.storage_path));
      return res.sendStatus(204);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  // ---- Admin: images -----------------------------------------------------
  app.post('/api/admin/works/:id/images', auth, singleImage, async (req: any, res: any) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
    if (!req.file) return res.status(400).json({ message: 'No image uploaded.' });
    try {
      const exists = await pool.query('SELECT title FROM works_projects WHERE id = $1', [req.params.id]);
      if (exists.rowCount === 0) return res.status(404).json({ message: 'Project not found.' });
      const stored = await storeImage('works', req.params.id, req.file);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT 1 FROM works_projects WHERE id = $1 FOR UPDATE', [req.params.id]);
        const stats = await client.query(
          'SELECT COUNT(*)::int AS n, COALESCE(MAX(display_order), -1) AS max_order FROM works_images WHERE work_id = $1',
          [req.params.id]
        );
        const isFirst = stats.rows[0].n === 0;
        const imageId = crypto.randomUUID();
        await client.query(
          `INSERT INTO works_images (id, work_id, image_url, storage_path, alt_text, is_main_image, display_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [imageId, req.params.id, stored.imageUrl, stored.storagePath, `${exists.rows[0].title} - Cambridge landscaping`, isFirst, stats.rows[0].max_order + 1]
        );
        await client.query('UPDATE works_projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
        await client.query('COMMIT');
        return res.status(201).json({ id: imageId, image_url: stored.imageUrl, is_main_image: isFirst });
      } catch (dbErr) {
        await client.query('ROLLBACK');
        await removeStoredImages([stored.storagePath]);
        throw dbErr;
      } finally {
        client.release();
      }
    } catch (error: any) {
      return res.status(error.status || 500).json({ message: error.message });
    }
  });

  app.put('/api/admin/works/:id/images/:imageId/file', auth, singleImage, async (req: any, res: any) => {
    if (!isUuid(req.params.id) || !isUuid(req.params.imageId)) return res.status(404).json({ message: 'Image not found.' });
    if (!req.file) return res.status(400).json({ message: 'No image uploaded.' });
    try {
      const existing = await pool.query('SELECT storage_path FROM works_images WHERE id = $1 AND work_id = $2', [req.params.imageId, req.params.id]);
      if (existing.rowCount === 0) return res.status(404).json({ message: 'Image not found.' });
      const stored = await storeImage('works', req.params.id, req.file);
      await pool.query('UPDATE works_images SET image_url = $1, storage_path = $2 WHERE id = $3', [stored.imageUrl, stored.storagePath, req.params.imageId]);
      await touch(req.params.id);
      await removeStoredImages([existing.rows[0].storage_path]);
      return res.json({ id: req.params.imageId, image_url: stored.imageUrl });
    } catch (error: any) {
      return res.status(error.status || 500).json({ message: error.message });
    }
  });

  // Alt text + caption
  app.put('/api/admin/works/:id/images/:imageId', auth, async (req, res) => {
    if (!isUuid(req.params.id) || !isUuid(req.params.imageId)) return res.status(404).json({ message: 'Image not found.' });
    const alt = typeof req.body?.alt_text === 'string' ? req.body.alt_text.trim() : '';
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
    if (alt.length > 255 || caption.length > 255) return res.status(400).json({ message: 'Alt text and caption are limited to 255 characters.' });
    try {
      const r = await pool.query('UPDATE works_images SET alt_text = $1, caption = $2 WHERE id = $3 AND work_id = $4', [alt || null, caption || null, req.params.imageId, req.params.id]);
      if (r.rowCount === 0) return res.status(404).json({ message: 'Image not found.' });
      await touch(req.params.id);
      return res.sendStatus(204);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.put('/api/admin/works/:id/images/:imageId/main', auth, async (req, res) => {
    if (!isUuid(req.params.id) || !isUuid(req.params.imageId)) return res.status(404).json({ message: 'Image not found.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ex = await client.query('SELECT 1 FROM works_images WHERE id = $1 AND work_id = $2', [req.params.imageId, req.params.id]);
      if (ex.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'Image not found.' });
      }
      await client.query('UPDATE works_images SET is_main_image = FALSE WHERE work_id = $1 AND is_main_image', [req.params.id]);
      await client.query('UPDATE works_images SET is_main_image = TRUE WHERE id = $1', [req.params.imageId]);
      await client.query('UPDATE works_projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
      await client.query('COMMIT');
      return res.sendStatus(204);
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  });

  app.put('/api/admin/works/:id/images-order', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
    const order = req.body?.order;
    if (!Array.isArray(order) || !order.every(isUuid) || new Set(order).size !== order.length) {
      return res.status(400).json({ message: 'order must be a list of unique image ids.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const cur = await client.query('SELECT id FROM works_images WHERE work_id = $1', [req.params.id]);
      const ids = new Set(cur.rows.map((r) => r.id));
      if (ids.size !== order.length || !order.every((id: string) => ids.has(id))) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'order must contain exactly the images of this project.' });
      }
      for (let i = 0; i < order.length; i++) {
        await client.query('UPDATE works_images SET display_order = $1 WHERE id = $2 AND work_id = $3', [i, order[i], req.params.id]);
      }
      await client.query('UPDATE works_projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
      await client.query('COMMIT');
      return res.sendStatus(204);
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  });

  app.delete('/api/admin/works/:id/images/:imageId', auth, async (req, res) => {
    if (!isUuid(req.params.id) || !isUuid(req.params.imageId)) return res.status(404).json({ message: 'Image not found.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const del = await client.query(
        'DELETE FROM works_images WHERE id = $1 AND work_id = $2 RETURNING storage_path, is_main_image',
        [req.params.imageId, req.params.id]
      );
      if (del.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'Image not found.' });
      }
      const remaining = await client.query('SELECT id FROM works_images WHERE work_id = $1 ORDER BY display_order, created_at', [req.params.id]);
      if (del.rows[0].is_main_image && remaining.rowCount) {
        await client.query('UPDATE works_images SET is_main_image = TRUE WHERE id = $1', [remaining.rows[0].id]);
      }
      if (remaining.rowCount === 0) {
        await client.query('UPDATE works_projects SET is_published = FALSE WHERE id = $1', [req.params.id]);
      }
      await client.query('UPDATE works_projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
      await client.query('COMMIT');
      await removeStoredImages([del.rows[0].storage_path]);
      return res.sendStatus(204);
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  });
}
