import crypto from 'crypto';
import type { PoolClient } from 'pg';
import type { ExtraDeps } from './works.js';
import { MAGAZINE_ARTICLES, MAGAZINE_CATEGORIES, MAGAZINE_DEFAULTS } from './magazineSeed.js';

/* --------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);

// Article HTML comes from the admin's rich-text editor; it is still sanitised before it is stored or served.
// sanitize-html is loaded lazily so that a problem loading it can never stop the whole API from starting.
let sanitizeHtml: any = null;
export async function loadSanitizer() {
  if (sanitizeHtml) return;
  try {
    sanitizeHtml = (await import('sanitize-html')).default;
  } catch (e) {
    console.error('sanitize-html could not be loaded; falling back to plain text only:', e);
  }
}

export function cleanArticleHtml(html: string): string {
  if (!sanitizeHtml) {
    // Safe fallback: no markup at all (tags stripped), so nothing unsafe can be stored or served
    return (html || '').replace(/<[^>]*>/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  }
  return sanitizeHtml(html || '', {
    allowedTags: ['h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a', 'blockquote', 'hr', 'figure', 'figcaption', 'img'],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'loading'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName: string, attribs: Record<string, string>) => {
        const out: Record<string, string> = { href: attribs.href || '' };
        if (/^https?:/i.test(out.href)) {
          out.target = '_blank';
          out.rel = 'noopener noreferrer';
        }
        return { tagName, attribs: out };
      },
      img: (tagName: string, attribs: Record<string, string>) => ({ tagName, attribs: { ...attribs, loading: 'lazy' } }),
    },
  });
}

const str = (v: any, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const optUrl = (v: any): string | null => {
  const s = str(v, 1000);
  if (!s) return null;
  return /^(https?:\/\/|\/)/i.test(s) ? s : null;
};
// Links entered in the admin: site-relative paths, anchors or http(s) URLs only
const safeLink = (v: any, fallback: string): string => {
  const s = str(v, 500);
  return /^(https?:\/\/|\/|#)/i.test(s) ? s : fallback;
};

/* --------------------------------------------------------------------------
   Schema + one-time seed (additive only)
   -------------------------------------------------------------------------- */
export async function initMagazineSchema(client: PoolClient) {
  await loadSanitizer();
  await client.query(`
    CREATE TABLE IF NOT EXISTS magazine_settings (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      is_visible BOOLEAN NOT NULL DEFAULT TRUE,
      heading VARCHAR(200) NOT NULL,
      headline VARCHAR(250) NOT NULL,
      intro TEXT NOT NULL,
      section_image_url VARCHAR(1000),
      home_count INTEGER NOT NULL DEFAULT 4,
      read_more_text VARCHAR(40) NOT NULL DEFAULT 'Read More',
      show_on_mobile BOOLEAN NOT NULL DEFAULT TRUE,
      show_on_tablet BOOLEAN NOT NULL DEFAULT TRUE,
      show_on_desktop BOOLEAN NOT NULL DEFAULT TRUE,
      cta_visible BOOLEAN NOT NULL DEFAULT TRUE,
      cta_heading VARCHAR(200) NOT NULL,
      cta_text TEXT NOT NULL,
      cta_primary_text VARCHAR(80) NOT NULL,
      cta_primary_link VARCHAR(500) NOT NULL,
      cta_secondary_text VARCHAR(80) NOT NULL,
      cta_secondary_link VARCHAR(500) NOT NULL,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS magazine_categories (
      id UUID PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      slug VARCHAR(120) UNIQUE NOT NULL,
      description TEXT,
      image_url VARCHAR(1000),
      is_visible BOOLEAN NOT NULL DEFAULT TRUE,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS magazine_articles (
      id UUID PRIMARY KEY,
      slug VARCHAR(120) UNIQUE NOT NULL,
      title VARCHAR(200) NOT NULL,
      intro TEXT,
      content TEXT NOT NULL DEFAULT '',
      featured_image_url VARCHAR(1000),
      featured_image_alt VARCHAR(255),
      featured_image_caption VARCHAR(255),
      status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
      publish_at TIMESTAMP WITH TIME ZONE,
      is_featured BOOLEAN NOT NULL DEFAULT FALSE,
      show_on_home BOOLEAN NOT NULL DEFAULT TRUE,
      display_order INTEGER NOT NULL DEFAULT 0,
      seo_title VARCHAR(200),
      meta_description VARCHAR(400),
      focus_keyword VARCHAR(120),
      keywords TEXT,
      social_title VARCHAR(200),
      social_description VARCHAR(400),
      social_image_url VARCHAR(1000),
      related_service_ids UUID[] NOT NULL DEFAULT '{}',
      cta_heading VARCHAR(200),
      cta_text TEXT,
      cta_button_text VARCHAR(80),
      cta_button_link VARCHAR(500),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS magazine_article_categories (
      article_id UUID NOT NULL REFERENCES magazine_articles(id) ON DELETE CASCADE,
      category_id UUID NOT NULL REFERENCES magazine_categories(id) ON DELETE RESTRICT,
      PRIMARY KEY (article_id, category_id)
    );
    CREATE INDEX IF NOT EXISTS idx_magazine_articles_order ON magazine_articles(display_order);
  `);

  const D = MAGAZINE_DEFAULTS;
  await client.query(
    `INSERT INTO magazine_settings (id, heading, headline, intro, read_more_text, cta_heading, cta_text,
        cta_primary_text, cta_primary_link, cta_secondary_text, cta_secondary_link)
     VALUES (1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
    [D.heading, D.headline, D.intro, D.read_more_text, D.cta_heading, D.cta_text, D.cta_primary_text, D.cta_primary_link, D.cta_secondary_text, D.cta_secondary_link]
  );

  const count = await client.query('SELECT COUNT(*)::int AS n FROM magazine_categories');
  if (count.rows[0].n > 0) return;

  // Bulk + transactional seed (a handful of queries, all-or-nothing)
  try {
    await client.query('BEGIN');
    const cParams: any[] = [];
    const cRows = MAGAZINE_CATEGORIES.map((c, i) => {
      const o = cParams.length;
      cParams.push(crypto.randomUUID(), c.name, c.slug, c.description, i);
      return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5})`;
    });
    const cats = await client.query(
      `INSERT INTO magazine_categories (id, name, slug, description, display_order) VALUES ${cRows.join(',')}
       ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug RETURNING id, name`,
      cParams
    );
    const catIds = new Map<string, string>(cats.rows.map((r) => [r.name, r.id]));
    const services = await client.query('SELECT id, title FROM services');

    const aParams: any[] = [];
    const aRows = MAGAZINE_ARTICLES.map((a, i) => {
      const serviceIds = a.services
        .map((t) => services.rows.find((s) => s.title.toLowerCase() === t.toLowerCase())?.id)
        .filter(Boolean);
      const o = aParams.length;
      aParams.push(crypto.randomUUID(), a.slug, a.title, a.intro, cleanArticleHtml(a.content), a.image, a.imageAlt, !!a.featured, i, a.seoTitle, a.metaDescription, a.focus, a.keywords, serviceIds);
      return `($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 6},$${o + 7},'published',$${o + 8},TRUE,$${o + 9},$${o + 10},$${o + 11},$${o + 12},$${o + 13},$${o + 14})`;
    });
    const arts = await client.query(
      `INSERT INTO magazine_articles (id, slug, title, intro, content, featured_image_url, featured_image_alt, status,
         is_featured, show_on_home, display_order, seo_title, meta_description, focus_keyword, keywords, related_service_ids)
       VALUES ${aRows.join(',')} ON CONFLICT (slug) DO NOTHING RETURNING id, slug`,
      aParams
    );
    const linkParams: any[] = [];
    const linkRows: string[] = [];
    for (const a of MAGAZINE_ARTICLES) {
      const articleId = arts.rows.find((r) => r.slug === a.slug)?.id;
      const categoryId = catIds.get(a.category);
      if (!articleId || !categoryId) continue;
      const o = linkParams.length;
      linkParams.push(articleId, categoryId);
      linkRows.push(`($${o + 1}, $${o + 2})`);
    }
    if (linkRows.length) {
      await client.query(`INSERT INTO magazine_article_categories (article_id, category_id) VALUES ${linkRows.join(',')} ON CONFLICT DO NOTHING`, linkParams);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

/* --------------------------------------------------------------------------
   Routes
   -------------------------------------------------------------------------- */
const PUBLISHED = `a.status = 'published' AND (a.publish_at IS NULL OR a.publish_at <= NOW())`;

const ARTICLE_SELECT = (admin: boolean) => `
  SELECT a.*,
    COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'slug', c.slug) ORDER BY c.display_order)
              FROM magazine_article_categories ac JOIN magazine_categories c ON c.id = ac.category_id
              WHERE ac.article_id = a.id ${admin ? '' : 'AND c.is_visible'}), '[]'::json) AS categories
  FROM magazine_articles a`;

export function registerMagazineRoutes(d: ExtraDeps) {
  const { app, pool, authenticateToken: auth, isUuid, storeImage, singleImage } = d;

  const loadSettings = async () => (await pool.query('SELECT * FROM magazine_settings WHERE id = 1')).rows[0];

  // Slug that does not collide with another article
  const uniqueSlug = async (base: string, excludeId?: string) => {
    const root = slugify(base) || 'article';
    let candidate = root;
    for (let n = 2; n < 200; n++) {
      const r = await pool.query('SELECT 1 FROM magazine_articles WHERE slug = $1 AND ($2::uuid IS NULL OR id <> $2)', [candidate, excludeId || null]);
      if (r.rowCount === 0) return candidate;
      candidate = `${root}-${n}`;
    }
    return `${root}-${crypto.randomBytes(3).toString('hex')}`;
  };

  /* ---- Public ---------------------------------------------------------- */
  app.get('/api/magazine/home', async (_req, res) => {
    try {
      const s = await loadSettings();
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
      if (!s || !s.is_visible) return res.json({ settings: { is_visible: false }, articles: [] });
      const rows = await pool.query(
        `${ARTICLE_SELECT(false)}
         WHERE ${PUBLISHED} AND a.show_on_home
           AND (NOT EXISTS (SELECT 1 FROM magazine_article_categories x WHERE x.article_id = a.id)
                OR EXISTS (SELECT 1 FROM magazine_article_categories x JOIN magazine_categories c ON c.id = x.category_id
                           WHERE x.article_id = a.id AND c.is_visible))
         ORDER BY a.is_featured DESC, a.display_order, a.created_at DESC
         LIMIT $1`,
        [s.home_count]
      );
      const { id, updated_at, ...settings } = s;
      const articles = rows.rows.map(({ content, ...a }) => a);
      return res.json({ settings, articles });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get('/api/magazine/articles/:slug', async (req, res) => {
    try {
      const r = await pool.query(`${ARTICLE_SELECT(false)} WHERE a.slug = $1 AND ${PUBLISHED}`, [req.params.slug]);
      if (r.rowCount === 0) return res.status(404).json({ message: 'Article not found.' });
      const article = r.rows[0];
      const ids = (article.related_service_ids || []).filter(isUuid);
      const services = ids.length ? (await pool.query('SELECT id, title FROM services WHERE id = ANY($1::uuid[]) AND is_active = TRUE', [ids])).rows : [];
      const catIds = (article.categories || []).map((c: any) => c.id);
      const more = await pool.query(
        `SELECT a.slug, a.title, a.intro, a.featured_image_url, a.featured_image_alt
         FROM magazine_articles a
         WHERE ${PUBLISHED} AND a.id <> $1
         ORDER BY (EXISTS (SELECT 1 FROM magazine_article_categories x WHERE x.article_id = a.id AND x.category_id = ANY($2::uuid[]))) DESC,
                  a.display_order, a.created_at DESC
         LIMIT 3`,
        [article.id, catIds]
      );
      const s = await loadSettings();
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
      return res.json({
        article,
        services,
        more: more.rows,
        settings: { read_more_text: s?.read_more_text, cta_heading: s?.cta_heading, cta_text: s?.cta_text, cta_primary_text: s?.cta_primary_text, cta_primary_link: s?.cta_primary_link, cta_secondary_text: s?.cta_secondary_text, cta_secondary_link: s?.cta_secondary_link, cta_visible: s?.cta_visible },
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  /* ---- Admin: overview -------------------------------------------------- */
  app.get('/api/admin/magazine', auth, async (_req, res) => {
    try {
      const settings = await loadSettings();
      const categories = await pool.query(
        `SELECT c.*, (SELECT COUNT(*)::int FROM magazine_article_categories x WHERE x.category_id = c.id) AS article_count
         FROM magazine_categories c ORDER BY c.display_order, c.created_at`
      );
      const articles = await pool.query(
        `SELECT a.id, a.slug, a.title, a.intro, a.status, a.publish_at, a.is_featured, a.show_on_home, a.display_order,
                a.featured_image_url, a.updated_at,
                COALESCE((SELECT json_agg(x.category_id) FROM magazine_article_categories x WHERE x.article_id = a.id), '[]'::json) AS category_ids
         FROM magazine_articles a ORDER BY a.display_order, a.created_at DESC`
      );
      return res.json({ settings, categories: categories.rows, articles: articles.rows });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  /* ---- Admin: section settings ------------------------------------------ */
  app.put('/api/admin/magazine/settings', auth, async (req, res) => {
    const b = req.body || {};
    const heading = str(b.heading, 200), headline = str(b.headline, 250), intro = str(b.intro, 1500);
    if (!heading || !headline || !intro) return res.status(400).json({ message: 'Heading, headline and introduction are required.' });
    const count = Math.min(12, Math.max(1, parseInt(b.home_count, 10) || 4));
    try {
      await pool.query(
        `UPDATE magazine_settings SET is_visible=$1, heading=$2, headline=$3, intro=$4, section_image_url=$5, home_count=$6,
           read_more_text=$7, show_on_mobile=$8, show_on_tablet=$9, show_on_desktop=$10, cta_visible=$11, cta_heading=$12,
           cta_text=$13, cta_primary_text=$14, cta_primary_link=$15, cta_secondary_text=$16, cta_secondary_link=$17, updated_at=NOW()
         WHERE id = 1`,
        [
          b.is_visible !== false, heading, headline, intro, optUrl(b.section_image_url), count,
          str(b.read_more_text, 40) || 'Read More', b.show_on_mobile !== false, b.show_on_tablet !== false, b.show_on_desktop !== false,
          b.cta_visible !== false, str(b.cta_heading, 200), str(b.cta_text, 1500),
          str(b.cta_primary_text, 80), safeLink(b.cta_primary_link, '/#booking'),
          str(b.cta_secondary_text, 80), safeLink(b.cta_secondary_link, '/#services'),
        ]
      );
      return res.json(await loadSettings());
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  /* ---- Admin: image upload (featured / category / social / in-article) -- */
  app.post('/api/admin/magazine/upload', auth, singleImage, async (req: any, res: any) => {
    if (!req.file) return res.status(400).json({ message: 'No image uploaded.' });
    try {
      const stored = await storeImage('magazine', crypto.randomUUID(), req.file);
      return res.status(201).json({ image_url: stored.imageUrl });
    } catch (error: any) {
      return res.status(error.status || 500).json({ message: error.message });
    }
  });

  /* ---- Admin: categories ------------------------------------------------- */
  const readCategory = (b: any) => ({
    name: str(b?.name, 120),
    description: str(b?.description, 1000) || null,
    image_url: optUrl(b?.image_url),
    is_visible: b?.is_visible !== false,
  });

  app.post('/api/admin/magazine/categories', auth, async (req, res) => {
    const c = readCategory(req.body);
    if (!c.name) return res.status(400).json({ message: 'Category name is required.' });
    try {
      let slug = slugify(c.name) || 'category';
      for (let n = 2; (await pool.query('SELECT 1 FROM magazine_categories WHERE slug = $1', [slug])).rowCount; n++) slug = `${slugify(c.name)}-${n}`;
      const r = await pool.query(
        `INSERT INTO magazine_categories (id, name, slug, description, image_url, is_visible, display_order)
         VALUES ($1,$2,$3,$4,$5,$6,(SELECT COALESCE(MAX(display_order), -1) + 1 FROM magazine_categories)) RETURNING *`,
        [crypto.randomUUID(), c.name, slug, c.description, c.image_url, c.is_visible]
      );
      return res.status(201).json(r.rows[0]);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.put('/api/admin/magazine/categories/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Category not found.' });
    const c = readCategory(req.body);
    if (!c.name) return res.status(400).json({ message: 'Category name is required.' });
    try {
      const r = await pool.query(
        'UPDATE magazine_categories SET name=$1, description=$2, image_url=$3, is_visible=$4 WHERE id=$5 RETURNING *',
        [c.name, c.description, c.image_url, c.is_visible, req.params.id]
      );
      if (r.rowCount === 0) return res.status(404).json({ message: 'Category not found.' });
      return res.json(r.rows[0]);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.delete('/api/admin/magazine/categories/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Category not found.' });
    try {
      const used = await pool.query('SELECT COUNT(*)::int AS n FROM magazine_article_categories WHERE category_id = $1', [req.params.id]);
      if (used.rows[0].n > 0) return res.status(409).json({ message: `This category is used by ${used.rows[0].n} article(s). Remove it from them first, or hide it instead.` });
      const r = await pool.query('DELETE FROM magazine_categories WHERE id = $1', [req.params.id]);
      if (r.rowCount === 0) return res.status(404).json({ message: 'Category not found.' });
      return res.sendStatus(204);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  const saveOrder = async (table: 'magazine_categories' | 'magazine_articles', order: any, res: any) => {
    if (!Array.isArray(order) || !order.every(isUuid) || new Set(order).size !== order.length) {
      return res.status(400).json({ message: 'order must be a list of unique ids.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (let i = 0; i < order.length; i++) await client.query(`UPDATE ${table} SET display_order = $1 WHERE id = $2`, [i, order[i]]);
      await client.query('COMMIT');
      return res.sendStatus(204);
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  };
  app.put('/api/admin/magazine/categories-order', auth, (req, res) => saveOrder('magazine_categories', req.body?.order, res));
  app.put('/api/admin/magazine/articles-order', auth, (req, res) => saveOrder('magazine_articles', req.body?.order, res));

  /* ---- Admin: articles --------------------------------------------------- */
  const readArticle = (b: any) => {
    const status = b?.status === 'published' ? 'published' : 'draft';
    let publishAt: string | null = null;
    if (b?.publish_at) {
      const dt = new Date(b.publish_at);
      if (!isNaN(dt.getTime())) publishAt = dt.toISOString();
    }
    return {
      title: str(b?.title, 200),
      slug: str(b?.slug, 120),
      intro: str(b?.intro, 1500) || null,
      content: cleanArticleHtml(typeof b?.content === 'string' ? b.content.slice(0, 200000) : ''),
      featured_image_url: optUrl(b?.featured_image_url),
      featured_image_alt: str(b?.featured_image_alt, 255) || null,
      featured_image_caption: str(b?.featured_image_caption, 255) || null,
      status,
      publish_at: publishAt,
      is_featured: b?.is_featured === true,
      show_on_home: b?.show_on_home !== false,
      seo_title: str(b?.seo_title, 200) || null,
      meta_description: str(b?.meta_description, 400) || null,
      focus_keyword: str(b?.focus_keyword, 120) || null,
      keywords: str(b?.keywords, 1000) || null,
      social_title: str(b?.social_title, 200) || null,
      social_description: str(b?.social_description, 400) || null,
      social_image_url: optUrl(b?.social_image_url),
      related_service_ids: (Array.isArray(b?.related_service_ids) ? b.related_service_ids : []).filter(isUuid).slice(0, 8),
      cta_heading: str(b?.cta_heading, 200) || null,
      cta_text: str(b?.cta_text, 1500) || null,
      cta_button_text: str(b?.cta_button_text, 80) || null,
      cta_button_link: b?.cta_button_link ? safeLink(b.cta_button_link, '/#booking') : null,
      category_ids: (Array.isArray(b?.category_ids) ? b.category_ids : []).filter(isUuid).slice(0, 12),
    };
  };

  const fetchArticleAdmin = async (id: string) => {
    const r = await pool.query(
      `${ARTICLE_SELECT(true)} WHERE a.id = $1`, [id]
    );
    if (r.rowCount === 0) return null;
    const row = r.rows[0];
    row.category_ids = (row.categories || []).map((c: any) => c.id);
    return row;
  };

  const writeCategories = async (client: PoolClient, articleId: string, ids: string[]) => {
    await client.query('DELETE FROM magazine_article_categories WHERE article_id = $1', [articleId]);
    for (const cid of ids) {
      await client.query(
        `INSERT INTO magazine_article_categories (article_id, category_id)
         SELECT $1, id FROM magazine_categories WHERE id = $2 ON CONFLICT DO NOTHING`,
        [articleId, cid]
      );
    }
  };

  app.get('/api/admin/magazine/articles/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Article not found.' });
    try {
      const a = await fetchArticleAdmin(req.params.id);
      if (!a) return res.status(404).json({ message: 'Article not found.' });
      return res.json(a);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/admin/magazine/articles', auth, async (req, res) => {
    const a = readArticle(req.body);
    if (!a.title) return res.status(400).json({ message: 'Article title is required.' });
    if (a.status === 'published' && !a.content.trim()) return res.status(400).json({ message: 'Add some content before publishing.' });
    const client = await pool.connect();
    try {
      const id = crypto.randomUUID();
      const slug = await uniqueSlug(a.slug || a.title);
      await client.query('BEGIN');
      if (a.is_featured) await client.query('UPDATE magazine_articles SET is_featured = FALSE');
      await client.query(
        `INSERT INTO magazine_articles (id, slug, title, intro, content, featured_image_url, featured_image_alt, featured_image_caption,
           status, publish_at, is_featured, show_on_home, display_order, seo_title, meta_description, focus_keyword, keywords,
           social_title, social_description, social_image_url, related_service_ids, cta_heading, cta_text, cta_button_text, cta_button_link)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,(SELECT COALESCE(MAX(display_order), -1) + 1 FROM magazine_articles),
                 $13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
        [id, slug, a.title, a.intro, a.content, a.featured_image_url, a.featured_image_alt, a.featured_image_caption, a.status, a.publish_at,
         a.is_featured, a.show_on_home, a.seo_title, a.meta_description, a.focus_keyword, a.keywords, a.social_title, a.social_description,
         a.social_image_url, a.related_service_ids, a.cta_heading, a.cta_text, a.cta_button_text, a.cta_button_link]
      );
      await writeCategories(client, id, a.category_ids);
      await client.query('COMMIT');
      return res.status(201).json(await fetchArticleAdmin(id));
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  });

  app.put('/api/admin/magazine/articles/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Article not found.' });
    const a = readArticle(req.body);
    if (!a.title) return res.status(400).json({ message: 'Article title is required.' });
    if (a.status === 'published' && !a.content.trim()) return res.status(400).json({ message: 'Add some content before publishing.' });
    const client = await pool.connect();
    try {
      const slug = await uniqueSlug(a.slug || a.title, req.params.id);
      await client.query('BEGIN');
      if (a.is_featured) await client.query('UPDATE magazine_articles SET is_featured = FALSE WHERE id <> $1', [req.params.id]);
      const r = await client.query(
        `UPDATE magazine_articles SET slug=$1, title=$2, intro=$3, content=$4, featured_image_url=$5, featured_image_alt=$6,
           featured_image_caption=$7, status=$8, publish_at=$9, is_featured=$10, show_on_home=$11, seo_title=$12, meta_description=$13,
           focus_keyword=$14, keywords=$15, social_title=$16, social_description=$17, social_image_url=$18, related_service_ids=$19,
           cta_heading=$20, cta_text=$21, cta_button_text=$22, cta_button_link=$23, updated_at=NOW()
         WHERE id = $24`,
        [slug, a.title, a.intro, a.content, a.featured_image_url, a.featured_image_alt, a.featured_image_caption, a.status, a.publish_at,
         a.is_featured, a.show_on_home, a.seo_title, a.meta_description, a.focus_keyword, a.keywords, a.social_title, a.social_description,
         a.social_image_url, a.related_service_ids, a.cta_heading, a.cta_text, a.cta_button_text, a.cta_button_link, req.params.id]
      );
      if (r.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'Article not found.' });
      }
      await writeCategories(client, req.params.id, a.category_ids);
      await client.query('COMMIT');
      return res.json(await fetchArticleAdmin(req.params.id));
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  });

  // Quick toggles from the list view: { status } or { is_featured } or { show_on_home }
  app.patch('/api/admin/magazine/articles/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Article not found.' });
    const b = req.body || {};
    try {
      if (b.status === 'published' || b.status === 'draft') {
        if (b.status === 'published') {
          const c = await pool.query('SELECT content FROM magazine_articles WHERE id = $1', [req.params.id]);
          if (c.rowCount && !String(c.rows[0].content || '').trim()) return res.status(400).json({ message: 'Add some content before publishing.' });
        }
        await pool.query('UPDATE magazine_articles SET status = $1, updated_at = NOW() WHERE id = $2', [b.status, req.params.id]);
      }
      if (typeof b.show_on_home === 'boolean') {
        await pool.query('UPDATE magazine_articles SET show_on_home = $1, updated_at = NOW() WHERE id = $2', [b.show_on_home, req.params.id]);
      }
      if (typeof b.is_featured === 'boolean') {
        if (b.is_featured) await pool.query('UPDATE magazine_articles SET is_featured = FALSE WHERE id <> $1', [req.params.id]);
        await pool.query('UPDATE magazine_articles SET is_featured = $1, updated_at = NOW() WHERE id = $2', [b.is_featured, req.params.id]);
      }
      const a = await fetchArticleAdmin(req.params.id);
      if (!a) return res.status(404).json({ message: 'Article not found.' });
      return res.json(a);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.post('/api/admin/magazine/articles/:id/duplicate', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Article not found.' });
    const client = await pool.connect();
    try {
      const src = await client.query('SELECT * FROM magazine_articles WHERE id = $1', [req.params.id]);
      if (src.rowCount === 0) return res.status(404).json({ message: 'Article not found.' });
      const s = src.rows[0];
      const id = crypto.randomUUID();
      const title = `${s.title} (Copy)`.slice(0, 200);
      const slug = await uniqueSlug(`${s.slug}-copy`);
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO magazine_articles (id, slug, title, intro, content, featured_image_url, featured_image_alt, featured_image_caption,
           status, is_featured, show_on_home, display_order, seo_title, meta_description, focus_keyword, keywords, social_title,
           social_description, social_image_url, related_service_ids, cta_heading, cta_text, cta_button_text, cta_button_link)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'draft',FALSE,$9,(SELECT COALESCE(MAX(display_order), -1) + 1 FROM magazine_articles),
                 $10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [id, slug, title, s.intro, s.content, s.featured_image_url, s.featured_image_alt, s.featured_image_caption, s.show_on_home,
         s.seo_title, s.meta_description, s.focus_keyword, s.keywords, s.social_title, s.social_description, s.social_image_url,
         s.related_service_ids, s.cta_heading, s.cta_text, s.cta_button_text, s.cta_button_link]
      );
      await client.query(
        'INSERT INTO magazine_article_categories (article_id, category_id) SELECT $1, category_id FROM magazine_article_categories WHERE article_id = $2',
        [id, req.params.id]
      );
      await client.query('COMMIT');
      return res.status(201).json(await fetchArticleAdmin(id));
    } catch (error: any) {
      await client.query('ROLLBACK');
      return res.status(500).json({ message: error.message });
    } finally {
      client.release();
    }
  });

  app.delete('/api/admin/magazine/articles/:id', auth, async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Article not found.' });
    try {
      const r = await pool.query('DELETE FROM magazine_articles WHERE id = $1', [req.params.id]);
      if (r.rowCount === 0) return res.status(404).json({ message: 'Article not found.' });
      return res.sendStatus(204);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  // Published article slugs for the sitemap
  return {
    publishedSlugs: async (): Promise<Array<{ slug: string; updated_at: string }>> =>
      (await pool.query(`SELECT a.slug, a.updated_at FROM magazine_articles a WHERE ${PUBLISHED} ORDER BY a.display_order`)).rows,
  };
}
