import express from 'express';
import cors from 'cors';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { buildBookingPdf } from './bookingPdf.js';
import { initWorksSchema, registerWorksRoutes } from './_lib/works.js';
import { initMagazineSchema, registerMagazineRoutes } from './_lib/magazine.js';
import { servicePath } from '../src/lib/serviceUrls.js';

dotenv.config();

const app = express();

// Helper to parse connection string format: Host=...;Database=...;Username=...;Password=...;Port=...
function parseConnectionString(str: string) {
  if (str.startsWith('postgresql://') || str.startsWith('postgres://')) {
    return { connectionString: str };
  }
  const config: any = {};
  str.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx !== -1) {
      const key = pair.substring(0, idx).trim().toLowerCase();
      const value = pair.substring(idx + 1).trim();
      if (key === 'host') config.host = value;
      else if (key === 'database') config.database = value;
      else if (key === 'username' || key === 'user') config.user = value;
      else if (key === 'password') config.password = value;
      else if (key === 'port') config.port = parseInt(value, 10);
    }
  });
  return config;
}

const dbConnectionString = process.env.DB_CONNECTION_STRING || "Host=localhost;Database=leaves_db;Username=postgres;Password=postgres;Port=5432";
const poolConfig = parseConnectionString(dbConnectionString);

if (
  (poolConfig.host && poolConfig.host !== 'localhost' && poolConfig.host !== '127.0.0.1') ||
  (poolConfig.connectionString && !poolConfig.connectionString.includes('localhost') && !poolConfig.connectionString.includes('127.0.0.1'))
) {
  poolConfig.ssl = { rejectUnauthorized: false };
}

const pool = new Pool(poolConfig);

// Initialize Supabase Client for file uploads
const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = (supabaseUrl && supabaseAnonKey) ? createClient(supabaseUrl, supabaseAnonKey) : null;

// Multer in-memory storage configuration
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Configure CORS to allow frontend requests
app.use(cors({
  origin: (origin, callback) => {
    // Allow local dev and Vercel domains
    if (!origin || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1') || origin.endsWith('.vercel.app')) {
      callback(null, true);
    } else {
      callback(null, true); // Fallback to allow client origin
    }
  },
  credentials: true
}));

app.use(express.json());

// Database Initialization & Seeding
let isDbInitialized = false;
async function initDb() {
  if (isDbInitialized) return;
  const client = await pool.connect();
  try {
    // Create tables
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY,
        email VARCHAR(150) UNIQUE NOT NULL,
        password_hash VARCHAR(500) NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS services (
        id UUID PRIMARY KEY,
        title VARCHAR(150) NOT NULL,
        description VARCHAR(1000),
        icon_name VARCHAR(50) NOT NULL,
        display_order INTEGER NOT NULL,
        is_active BOOLEAN NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_services_is_active_display_order ON services(is_active, display_order);
    `);
    await client.query(`
      ALTER TABLE services ADD COLUMN IF NOT EXISTS image_url VARCHAR(1000);
      ALTER TABLE services ADD COLUMN IF NOT EXISTS content TEXT;
    `);
    
    // Copy the generated transparent borderless logo from brain
    try {
      const brainLogo = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\b3d2205b-a102-47ce-920d-1cd5a90a93c5\\logo_green_leaves_1780133109725.png';
      const publicDir = path.join(process.cwd(), 'public');
      const targetLogoPng = path.join(publicDir, 'logo_green_leaves.png');
      
      if (fs.existsSync(brainLogo)) {
        if (!fs.existsSync(publicDir)) {
          fs.mkdirSync(publicDir, { recursive: true });
        }
        fs.copyFileSync(brainLogo, targetLogoPng);
        console.log('[Logo Copy] Successfully copied logo to public/logo_green_leaves.png');
      }
    } catch (logoErr: any) {
      console.error('[Logo Copy Error]:', logoErr.message);
    }
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS budgets (
        id UUID PRIMARY KEY,
        value VARCHAR(100) NOT NULL UNIQUE,
        display_order INTEGER NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_budgets_is_active_display_order ON budgets(is_active, display_order);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id UUID PRIMARY KEY,
        full_name VARCHAR(100) NOT NULL,
        phone_number VARCHAR(20) NOT NULL,
        email VARCHAR(150) NOT NULL,
        address VARCHAR(500) NOT NULL,
        service VARCHAR(150) NOT NULL,
        budget VARCHAR(50) NOT NULL,
        notes VARCHAR(2000),
        image_url VARCHAR(1000),
        status VARCHAR(50) DEFAULT 'pending' NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
      CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);
      CREATE INDEX IF NOT EXISTS idx_bookings_status_created_at ON bookings(status, created_at DESC);
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS before_after_projects (
        id UUID PRIMARY KEY,
        title VARCHAR(150) NOT NULL,
        description VARCHAR(2000),
        before_image_url VARCHAR(1000),
        after_image_url VARCHAR(1000),
        before_video_url VARCHAR(1000),
        after_video_url VARCHAR(1000),
        media_type VARCHAR(20) DEFAULT 'image' NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_projects_created_at ON before_after_projects(created_at);
      CREATE INDEX IF NOT EXISTS idx_projects_media_type_created_at ON before_after_projects(media_type, created_at DESC);
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY,
        type VARCHAR(50) DEFAULT 'booking' NOT NULL,
        title VARCHAR(150) NOT NULL,
        message VARCHAR(1000) NOT NULL,
        is_read BOOLEAN DEFAULT FALSE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
      CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at);
    `);

    // ---- Referral tracking columns on the existing bookings table (additive, nullable) ----
    await client.query(`
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_source VARCHAR(50);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_friend_name VARCHAR(150);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_friend_email VARCHAR(150);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_other_details VARCHAR(500);
    `);

    // ---- Service project galleries ----
    await client.query(`
      CREATE TABLE IF NOT EXISTS projects (
        id UUID PRIMARY KEY,
        service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
        title VARCHAR(150) NOT NULL,
        description VARCHAR(2000),
        status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_projects_service_status ON projects(service_id, status, created_at DESC);
      CREATE TABLE IF NOT EXISTS project_images (
        id UUID PRIMARY KEY,
        project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        image_url VARCHAR(1000) NOT NULL,
        storage_path VARCHAR(500),
        is_main_image BOOLEAN NOT NULL DEFAULT FALSE,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_project_images_project_order ON project_images(project_id, display_order);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_project_images_one_main ON project_images(project_id) WHERE is_main_image;
    `);

    // Seed Admin User
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@cambridge-green-leaves.co.uk';
    const adminPassword = process.env.ADMIN_PASSWORD || 'AdminPassword123';
    // The users table only holds admin accounts. ADMIN_EMAIL / ADMIN_PASSWORD are the source of truth:
    // the account is created/updated to match, and (when ADMIN_EMAIL is set explicitly) any other
    // admin account is removed so an old email can no longer log in.
    const adminHash = await bcrypt.hash(adminPassword, 10);
    await client.query(
      `INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [crypto.randomUUID(), adminEmail, adminHash]
    );
    if (process.env.ADMIN_EMAIL) {
      await client.query('DELETE FROM users WHERE email <> $1', [adminEmail]);
    }

    // Seed default services
    const servicesRes = await client.query('SELECT * FROM services');
    if (servicesRes.rowCount === 0) {
      const defaultServices = [
        { title: "Landscaping", description: "Professional landscape design and installation.", icon_name: "Leaf", display_order: 1, is_active: true },
        { title: "Fencing", description: "High-quality perimeter and decorative fencing solutions.", icon_name: "Scissors", display_order: 2, is_active: true },
        { title: "Turfing", description: "Premium turf laying for beautiful, instant lawns.", icon_name: "TreeDeciduous", display_order: 3, is_active: true },
        { title: "Patios", description: "Custom patio design and paving installation.", icon_name: "Layer", display_order: 4, is_active: true },
        { title: "Tree Surgery", description: "Expert tree felling, pruning, and maintenance.", icon_name: "TreeDeciduous", display_order: 5, is_active: true },
        { title: "Hedges & Shrubs", description: "Precise hedge trimming and shrub maintenance.", icon_name: "Scissors", display_order: 6, is_active: true },
        { title: "Grass Cutting", description: "Regular or one-off professional lawn mowing.", icon_name: "Leaf", display_order: 7, is_active: true },
        { title: "Garden Clearance", description: "Thorough overgrown garden clearing and waste disposal.", icon_name: "Shovel", display_order: 8, is_active: true },
        { title: "Commercial Sites", description: "Grounds maintenance and landscaping for businesses.", icon_name: "Mountain", display_order: 9, is_active: true }
      ];

      for (const s of defaultServices) {
        await client.query(
          'INSERT INTO services (id, title, description, icon_name, display_order, is_active) VALUES ($1, $2, $3, $4, $5, $6)',
          [crypto.randomUUID(), s.title, s.description, s.icon_name, s.display_order, s.is_active]
        );
      }
      console.log('Default services seeded successfully.');
    }

    // Seed default budgets
    const budgetsRes = await client.query('SELECT * FROM budgets');
    if (budgetsRes.rowCount === 0) {
      const defaultBudgets = [
        { value: 'Under £500', display_order: 1 },
        { value: '£500 - £1,000', display_order: 2 },
        { value: '£1,000 - £2,500', display_order: 3 },
        { value: '£2,500 - £5,000', display_order: 4 },
        { value: 'Over £5,000', display_order: 5 },
      ];
      for (const b of defaultBudgets) {
        await client.query(
          'INSERT INTO budgets (id, value, display_order, is_active) VALUES ($1, $2, $3, $4)',
          [crypto.randomUUID(), b.value, b.display_order, true]
        );
      }
      console.log('Default budgets seeded successfully.');
    }

    // Seed default content for existing services if it is NULL
    await client.query(`
      UPDATE services SET content = 'Professional landscaping services in Cambridge. We offer bespoke garden design, installation, paving, and flowerbed creation. Our expert landscapers work closely with you to design and construct outdoor spaces that reflect your personality and style, ensuring a clean, modern, and beautiful landscape.' WHERE title = 'Landscaping' AND content IS NULL;
      UPDATE services SET content = 'High-quality perimeter and decorative fencing installation. We install closeboard, panel, trellis, picket, and custom timber fencing. Our fencing solutions are built with high-grade, pressure-treated timber for long-lasting durability, providing privacy and security for your property.' WHERE title = 'Fencing' AND content IS NULL;
      UPDATE services SET content = 'Premium turf laying for beautiful, instant green lawns. We source the highest grade local turf, prepare the soil thoroughly, and lay turf with precision to ensure healthy root development. We also advise on lawn care and maintenance.' WHERE title = 'Turfing' AND content IS NULL;
      UPDATE services SET content = 'Custom patio design and paving installations. We work with natural sandstone, slate, premium porcelain, and concrete flagstones to create stylish patios, pathways, and seating areas. Our sub-base preparations guarantee a level and durable surface.' WHERE title = 'Patios' AND content IS NULL;
      UPDATE services SET content = 'Expert tree surgery services. We handle tree removal, felling, stump grinding, pruning, crown reduction, and safety assessments. Our qualified team operates with strict safety standards to handle trees of all sizes safely and efficiently.' WHERE title = 'Tree Surgery' AND content IS NULL;
      UPDATE services SET content = 'Precise hedge trimming and shrub maintenance. We shape, prune, and reduce hedges of any size to keep them neat, dense, and healthy. Regular hedge maintenance keeps your boundaries clean and improves the overall presentation of your garden.' WHERE title = 'Hedges & Shrubs' AND content IS NULL;
      UPDATE services SET content = 'Regular or one-off lawn mowing and grass cutting. We keep your lawns healthy, striping them professionally. Our services include edging, clipping removal, and lawn health evaluations to ensure green and lush grass throughout the seasons.' WHERE title = 'Grass Cutting' AND content IS NULL;
      UPDATE services SET content = 'Complete overgrown garden clearing and waste disposal. We remove brambles, ivy, weeds, overgrown trees, and clean up messy gardens. We dispose of all green waste responsibly, leaving your garden clean, tidy, and ready for use.' WHERE title = 'Garden Clearance' AND content IS NULL;
      UPDATE services SET content = 'Grounds maintenance and commercial landscaping. We maintain business parks, schools, retail yards, residential estates, and shared spaces. Our team delivers professional, reliable garden maintenance to keep commercial sites clean and inviting.' WHERE title = 'Commercial Sites' AND content IS NULL;
    `);

    // Our Works + Magazine: isolated so a problem here can never take the rest of the API down
    try { await initWorksSchema(client); } catch (e) { console.error('Works schema init failed:', e); }
    try { await initMagazineSchema(client); } catch (e) { console.error('Magazine schema init failed:', e); }

    isDbInitialized = true;
  } catch (err) {
    console.error('Error during DB init/seeding:', err);
  } finally {
    client.release();
  }
}

// Middleware to initialize database connection dynamically (especially on Vercel cold starts)
app.use(async (req, res, next) => {
  try {
    await initDb();
    next();
  } catch (error) {
    next(error);
  }
});

// Middleware to verify JWT token
const authenticateToken = (req: any, res: any, next: any) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: 'Authorization token required.' });
  }

  const jwtSecret = process.env.JWT_SECRET || 'super_secret_key_for_cambridge_green_leaves_web_api_2026_dev_env';
  jwt.verify(token, jwtSecret, (err: any, user: any) => {
    if (err) {
      return res.status(403).json({ message: 'Invalid or expired authorization token.' });
    }
    req.user = user;
    next();
  });
};

/* ==========================================================================
   AUTHENTICATION ENDPOINTS
   ========================================================================== */

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required.' });
  }

  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rowCount === 0) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const jwtSecret = process.env.JWT_SECRET || 'super_secret_key_for_cambridge_green_leaves_web_api_2026_dev_env';
    const token = jwt.sign(
      { id: user.id, email: user.email, role: 'Admin' },
      jwtSecret,
      {
        expiresIn: '7d',
        issuer: process.env.JWT_ISSUER || 'CamApi',
        audience: process.env.JWT_AUDIENCE || 'CamFrontend'
      }
    );

    return res.json({
      isAuthenticated: true,
      token,
      email: user.email
    });
  } catch (error: any) {
    console.error('Authentication Error in /api/auth/login:', error);
    return res.status(500).json({ message: error.message });
  }
});

/* ==========================================================================
   DYNAMIC SITEMAP ENDPOINT (SEO)
   ========================================================================== */

app.get(['/sitemap.xml', '/api/sitemap.xml'], async (req, res) => {
  try {
    const result = await pool.query('SELECT id FROM services WHERE is_active = TRUE ORDER BY display_order');
    const services = result.rows;

    const baseUrl = 'https://www.cambridge-green-leaves.co.uk';

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

    // Core static pages
    const staticPages = [
      { path: '/', priority: '1.0', freq: 'weekly' },
      { path: '/about', priority: '0.7', freq: 'monthly' },
      { path: '/works', priority: '0.8', freq: 'weekly' },
      { path: '/before-after', priority: '0.8', freq: 'weekly' },
      { path: '/privacy', priority: '0.3', freq: 'monthly' },
      { path: '/terms', priority: '0.3', freq: 'monthly' }
    ];

    staticPages.forEach(p => {
      xml += `  <url>\n`;
      xml += `    <loc>${baseUrl}${p.path}</loc>\n`;
      xml += `    <changefreq>${p.freq}</changefreq>\n`;
      xml += `    <priority>${p.priority}</priority>\n`;
      xml += `  </url>\n`;
    });

    // Dynamic active service detail pages
    services.forEach(s => {
      xml += `  <url>\n`;
      xml += `    <loc>${baseUrl}${servicePath(s.id)}</loc>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      xml += `  </url>\n`;
    });

    // Published magazine articles
    try {
      for (const a of await magazineApi.publishedSlugs()) {
        xml += `  <url>
`;
        xml += `    <loc>${baseUrl}/magazine/${a.slug}</loc>
`;
        xml += `    <lastmod>${new Date(a.updated_at).toISOString().slice(0, 10)}</lastmod>
`;
        xml += `    <changefreq>monthly</changefreq>
`;
        xml += `    <priority>0.6</priority>
`;
        xml += `  </url>
`;
      }
    } catch (e) {
      console.error('Sitemap: magazine articles skipped:', e);
    }

    xml += `</urlset>`;

    res.header('Content-Type', 'application/xml');
    return res.status(200).send(xml);
  } catch (error: any) {
    console.error('Error generating dynamic sitemap:', error);
    return res.status(500).send('Error generating sitemap');
  }
});

/* ==========================================================================
   SERVICES ENDPOINTS
   ========================================================================== */

app.get('/api/services', async (req, res) => {
  const activeOnly = req.query.activeOnly === 'true';
  try {
    const query = activeOnly
      ? 'SELECT * FROM services WHERE is_active = TRUE ORDER BY display_order'
      : 'SELECT * FROM services ORDER BY display_order';
    const result = await pool.query(query);
    // Public list: let the Vercel edge serve it without waking a cold function every time.
    if (activeOnly) res.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    return res.json(result.rows);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.get('/api/services/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM services WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Service not found.' });
    }
    return res.json(result.rows[0]);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.post('/api/services', authenticateToken, async (req, res) => {
  const { title, description, icon_name, display_order, is_active, image_url, content } = req.body;
  if (!title || !icon_name || display_order === undefined || is_active === undefined) {
    return res.status(400).json({ message: 'Title, icon_name, display_order, and is_active are required.' });
  }

  try {
    const id = crypto.randomUUID();
    const result = await pool.query(
      'INSERT INTO services (id, title, description, icon_name, display_order, is_active, image_url, content) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *',
      [id, title, description || '', icon_name, display_order, is_active, image_url || null, content || '']
    );
    return res.status(201).json(result.rows[0]);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.put('/api/services/:id', authenticateToken, async (req, res) => {
  const { title, description, icon_name, display_order, is_active, image_url, content } = req.body;
  if (!title || !icon_name || display_order === undefined || is_active === undefined) {
    return res.status(400).json({ message: 'Title, icon_name, display_order, and is_active are required.' });
  }

  try {
    const result = await pool.query(
      'UPDATE services SET title = $1, description = $2, icon_name = $3, display_order = $4, is_active = $5, image_url = $6, content = $7 WHERE id = $8 RETURNING *',
      [title, description || '', icon_name, display_order, is_active, image_url || null, content || '', req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Service not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

/* ==========================================================================
   BUDGETS ENDPOINTS (ADMIN-MANAGED)
   ========================================================================== */

app.get('/api/budgets', async (req, res) => {
  const activeOnly = req.query.activeOnly === 'true';
  try {
    const query = activeOnly
      ? 'SELECT * FROM budgets WHERE is_active = TRUE ORDER BY display_order'
      : 'SELECT * FROM budgets ORDER BY display_order';
    const result = await pool.query(query);
    return res.json(result.rows);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.post('/api/budgets', authenticateToken, async (req, res) => {
  const { value, display_order, is_active } = req.body;
  if (!value || display_order === undefined || is_active === undefined) {
    return res.status(400).json({ message: 'Value, display_order, and is_active are required.' });
  }

  try {
    const id = crypto.randomUUID();
    const result = await pool.query(
      'INSERT INTO budgets (id, value, display_order, is_active) VALUES ($1, $2, $3, $4) RETURNING *',
      [id, value, display_order, is_active]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.put('/api/budgets/:id', authenticateToken, async (req, res) => {
  const { value, display_order, is_active } = req.body;
  if (!value || display_order === undefined || is_active === undefined) {
    return res.status(400).json({ message: 'Value, display_order, and is_active are required.' });
  }

  try {
    const result = await pool.query(
      'UPDATE budgets SET value = $1, display_order = $2, is_active = $3 WHERE id = $4 RETURNING *',
      [value, display_order, is_active, req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Budget option not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.delete('/api/budgets/:id', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM budgets WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Budget option not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.delete('/api/services/:id', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM services WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Service not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

/* ==========================================================================
   BOOKINGS ENDPOINTS
   ========================================================================== */

app.get('/api/bookings', authenticateToken, async (req, res) => {
  const page = req.query.page ? parseInt(req.query.page as string, 10) : null;
  const pageSize = req.query.pageSize ? parseInt(req.query.pageSize as string, 10) : null;
  const status = req.query.status as string;

  try {
    let queryText = 'SELECT * FROM bookings';
    let countQueryText = 'SELECT COUNT(*) FROM bookings';
    const queryParams: any[] = [];
    const countParams: any[] = [];

    if (status && status !== 'all') {
      queryText += ' WHERE status = $1';
      countQueryText += ' WHERE status = $1';
      queryParams.push(status);
      countParams.push(status);
    }

    queryText += ' ORDER BY created_at DESC';

    if (page && pageSize) {
      const offset = (page - 1) * pageSize;
      const countRes = await pool.query(countQueryText, countParams);
      const totalCount = parseInt(countRes.rows[0].count, 10);

      queryText += ` LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`;
      queryParams.push(pageSize, offset);

      const itemsRes = await pool.query(queryText, queryParams);
      res.setHeader('X-Pagination-Total-Count', totalCount.toString());
      res.setHeader('Access-Control-Expose-Headers', 'X-Pagination-Total-Count');
      return res.json({ items: itemsRes.rows, totalCount });
    } else {
      const result = await pool.query(queryText, queryParams);
      return res.json(result.rows);
    }
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.get('/api/bookings/stats', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE status = 'pending') as pending,
        COUNT(*) FILTER (WHERE status = 'contacted') as contacted,
        COUNT(*) FILTER (WHERE status = 'completed') as completed
      FROM bookings
    `);
    const stats = result.rows[0];
    return res.json({
      totalBookings: parseInt(stats.total || 0, 10),
      pendingJobs: parseInt(stats.pending || 0, 10),
      completedJobs: parseInt(stats.completed || 0, 10),
      contactedCustomers: parseInt(stats.contacted || 0, 10)
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.get('/api/bookings/:id', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Booking not found.' });
    }
    return res.json(result.rows[0]);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

const REFERRAL_SOURCES = [
  'Google Search',
  'Facebook',
  'Instagram',
  'TikTok',
  'Website',
  'Friend / Referral',
  'Recommendation',
  'Other',
];

// Human-readable one-line summary of the referral fields of a booking row
function describeReferral(booking: any): string {
  const source = booking.referral_source;
  if (!source) return 'Not provided';
  const extras: string[] = [];
  if (booking.referral_friend_name) extras.push(booking.referral_friend_name);
  if (booking.referral_friend_email) extras.push(booking.referral_friend_email);
  if (booking.referral_other_details) extras.push(booking.referral_other_details);
  return extras.length ? `${source} (${extras.join(', ')})` : source;
}

// Helper to escape HTML tags for Telegram parse_mode: 'HTML'
function escapeHtml(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Helper to send message to Telegram admin chat with automatic retries
async function sendTelegramNotification(booking: any, attempt = 1, maxAttempts = 3) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;

  if (!token || !chatId) {
    console.log('[Telegram Notifier] Bot Token or Chat ID not configured. Skipping notification.');
    return;
  }

  const clientName = escapeHtml(booking.full_name);
  const clientPhone = escapeHtml(booking.phone_number);
  const clientEmail = escapeHtml(booking.email);
  const clientAddress = escapeHtml(booking.address);
  const clientService = escapeHtml(booking.service);
  const clientBudget = escapeHtml(booking.budget);
  const notesText = booking.notes ? escapeHtml(booking.notes.trim()) : 'None';
  const imageUrlText = booking.image_url ? `📎 <a href="${booking.image_url}">View Attachment</a>` : 'None';

  const message = `🌳 <b>New Booking Received!</b> 🌳\n\n` +
                  `👤 <b>Client:</b> ${clientName}\n` +
                  `📞 <b>Phone:</b> ${clientPhone}\n` +
                  `✉️ <b>Email:</b> ${clientEmail}\n` +
                  `📍 <b>Address:</b> ${clientAddress}\n` +
                  `🛠 <b>Service:</b> ${clientService}\n` +
                  `💰 <b>Budget:</b> ${clientBudget}\n` +
                  `📝 <b>Notes:</b> ${notesText}\n` +
                  `🖼️ <b>Image:</b> ${imageUrlText}\n` +
                  `📣 <b>Heard about us via:</b> ${escapeHtml(describeReferral(booking))}\n\n` +
                  `📅 <i>Submitted at: ${new Date(booking.created_at).toLocaleString('en-GB')}</i>`;

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`HTTP ${response.status} - ${errText}`);
    }

    const resData: any = await response.json();
    if (!resData.ok) {
      throw new Error(`API responded with ok=false: ${JSON.stringify(resData)}`);
    }

    console.log('[Telegram Notifier] Notification sent successfully to admin.');
  } catch (error: any) {
    console.error(`[Telegram Notifier] Error (Attempt ${attempt}/${maxAttempts}):`, error.message || error);

    if (attempt < maxAttempts) {
      const delay = attempt * 2000; // 2 seconds, then 4 seconds delay
      console.log(`[Telegram Notifier] Retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return sendTelegramNotification(booking, attempt + 1, maxAttempts);
    } else {
      console.error('[Telegram Notifier] Max attempts reached. Notification failed.');
    }
  }
}

app.post('/api/bookings', async (req, res) => {
  const { full_name, phone_number, email, address, service, budget, notes, image_url } = req.body;
  if (!full_name || !phone_number || !email || !address || !service) {
    return res.status(400).json({ message: 'Full name, phone, email, address, and service are required.' });
  }

  // Optional referral information ("How did you hear about us?")
  const referralSource = typeof req.body.referral_source === 'string' ? req.body.referral_source.trim() : '';
  if (referralSource && !REFERRAL_SOURCES.includes(referralSource)) {
    return res.status(400).json({ message: 'Invalid referral source.' });
  }
  const isFriendReferral = referralSource === 'Friend / Referral';
  const isOtherReferral = referralSource === 'Other';
  const cleanText = (v: any, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const referralFriendName = isFriendReferral ? cleanText(req.body.referral_friend_name, 150) : null;
  const referralFriendEmail = isFriendReferral ? cleanText(req.body.referral_friend_email, 150) : null;
  if (referralFriendEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(referralFriendEmail)) {
    return res.status(400).json({ message: "Friend's email address is not valid." });
  }
  const referralOtherDetails = isOtherReferral ? cleanText(req.body.referral_other_details, 500) : null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const finalBudget = budget || 'Not Specified';

    // Security validation: verify the budget choice exists in the database OR is a custom budget
    const isCustom = finalBudget === 'Custom' || finalBudget.startsWith('Custom: ') || finalBudget === 'Other' || finalBudget.startsWith('Other: ') || finalBudget === 'Not Specified';
    if (!isCustom) {
      const budgetCheck = await client.query('SELECT 1 FROM budgets WHERE value = $1 AND is_active = TRUE', [finalBudget]);
      if (budgetCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'Security validation failed: invalid budget option.' });
      }
    }

    const id = crypto.randomUUID();
    const bookingRes = await client.query(
      `INSERT INTO bookings (id, full_name, phone_number, email, address, service, budget, notes, image_url, status, created_at,
         referral_source, referral_friend_name, referral_friend_email, referral_other_details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING *`,
      [id, full_name, phone_number, email, address, service, finalBudget, notes || '', image_url || null, 'pending', new Date(),
       referralSource || null, referralFriendName, referralFriendEmail, referralOtherDetails]
    );

    // Auto-create notification
    const notificationId = crypto.randomUUID();
    await client.query(
      `INSERT INTO notifications (id, type, title, message, is_read, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [notificationId, 'booking', 'New Booking Received', `${full_name} booked ${service}`, false, new Date()]
    );

    await client.query('COMMIT');

    // Trigger Telegram notification and wait to ensure the serverless function environment doesn't terminate before it's sent
    const newBooking = bookingRes.rows[0];
    try {
      await sendTelegramNotification(newBooking);
    } catch (err) {
      console.error('[Telegram Notifier] Exception in notification queue:', err);
    }

    return res.status(201).json(newBooking);
  } catch (error: any) {
    await client.query('ROLLBACK');
    return res.status(500).json({ message: error.message });
  } finally {
    client.release();
  }
});

app.put('/api/bookings/:id', authenticateToken, async (req, res) => {
  const { full_name, phone_number, email, address, service, budget, notes, status } = req.body;
  if (!full_name || !phone_number || !email || !address || !service || !status) {
    return res.status(400).json({ message: 'Required fields missing for update.' });
  }

  const finalBudget = budget || 'Not Specified';

  try {
    const result = await pool.query(
      `UPDATE bookings SET full_name = $1, phone_number = $2, email = $3, address = $4, service = $5,
       budget = $6, notes = $7, status = $8 WHERE id = $9 RETURNING *`,
      [full_name, phone_number, email, address, service, finalBudget, notes || '', status, req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Booking not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.patch('/api/bookings/:id/status', authenticateToken, async (req, res) => {
  const status = req.body;
  if (status !== 'pending' && status !== 'contacted' && status !== 'completed') {
    return res.status(400).json({ message: "Status must be 'pending', 'contacted', or 'completed'." });
  }

  try {
    const result = await pool.query(
      'UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Booking not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.delete('/api/bookings/:id', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM bookings WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Booking not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

/* ==========================================================================
   BEFORE & AFTER PROJECTS ENDPOINTS
   ========================================================================== */

app.get('/api/beforeafterprojects', async (req, res) => {
  const page = req.query.page ? parseInt(req.query.page as string, 10) : null;
  const pageSize = req.query.pageSize ? parseInt(req.query.pageSize as string, 10) : null;
  const mediaType = req.query.mediaType as string;

  try {
    let queryText = 'SELECT * FROM before_after_projects';
    let countQueryText = 'SELECT COUNT(*) FROM before_after_projects';
    const queryParams: any[] = [];
    const countParams: any[] = [];

    if (mediaType === 'images') {
      queryText += " WHERE media_type = 'image' OR media_type = 'both'";
      countQueryText += " WHERE media_type = 'image' OR media_type = 'both'";
    } else if (mediaType === 'videos') {
      queryText += " WHERE media_type = 'video' OR media_type = 'both'";
      countQueryText += " WHERE media_type = 'video' OR media_type = 'both'";
    }

    queryText += ' ORDER BY created_at DESC';

    if (page && pageSize) {
      const offset = (page - 1) * pageSize;
      const countRes = await pool.query(countQueryText, countParams);
      const totalCount = parseInt(countRes.rows[0].count, 10);

      queryText += ` LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`;
      queryParams.push(pageSize, offset);

      const itemsRes = await pool.query(queryText, queryParams);
      res.setHeader('X-Pagination-Total-Count', totalCount.toString());
      res.setHeader('Access-Control-Expose-Headers', 'X-Pagination-Total-Count');
      return res.json({ items: itemsRes.rows, totalCount });
    } else {
      const result = await pool.query(queryText, queryParams);
      return res.json(result.rows);
    }
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.get('/api/beforeafterprojects/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM before_after_projects WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    return res.json(result.rows[0]);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.post('/api/beforeafterprojects', authenticateToken, async (req, res) => {
  const { title, description, before_image_url, after_image_url, before_video_url, after_video_url, media_type } = req.body;
  if (!title || !before_image_url || !after_image_url) {
    return res.status(400).json({ message: 'Title, before image, and after image are required.' });
  }

  try {
    const id = crypto.randomUUID();
    const result = await pool.query(
      `INSERT INTO before_after_projects (id, title, description, before_image_url, after_image_url,
       before_video_url, after_video_url, media_type, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [id, title, description || '', before_image_url, after_image_url, before_video_url || '', after_video_url || '', media_type || 'image', new Date()]
    );
    return res.status(201).json(result.rows[0]);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.put('/api/beforeafterprojects/:id', authenticateToken, async (req, res) => {
  const { title, description, before_image_url, after_image_url, before_video_url, after_video_url, media_type } = req.body;
  if (!title || !before_image_url || !after_image_url) {
    return res.status(400).json({ message: 'Title, before image, and after image are required.' });
  }

  try {
    const result = await pool.query(
      `UPDATE before_after_projects SET title = $1, description = $2, before_image_url = $3,
       after_image_url = $4, before_video_url = $5, after_video_url = $6, media_type = $7
       WHERE id = $8 RETURNING *`,
      [title, description || '', before_image_url, after_image_url, before_video_url || '', after_video_url || '', media_type || 'image', req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.delete('/api/beforeafterprojects/:id', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM before_after_projects WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

/* ==========================================================================
   NOTIFICATIONS ENDPOINTS
   ========================================================================== */

app.get('/api/notifications', authenticateToken, async (req, res) => {
  const page = req.query.page ? parseInt(req.query.page as string, 10) : null;
  const pageSize = req.query.pageSize ? parseInt(req.query.pageSize as string, 10) : null;
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

  try {
    if (page && pageSize) {
      const offset = (page - 1) * pageSize;
      const countRes = await pool.query('SELECT COUNT(*) FROM notifications');
      const totalCount = parseInt(countRes.rows[0].count, 10);

      const itemsRes = await pool.query(
        'SELECT * FROM notifications ORDER BY created_at DESC LIMIT $1 OFFSET $2',
        [pageSize, offset]
      );

      res.setHeader('X-Pagination-Total-Count', totalCount.toString());
      res.setHeader('Access-Control-Expose-Headers', 'X-Pagination-Total-Count');
      return res.json({ items: itemsRes.rows, totalCount });
    } else {
      const result = await pool.query(
        'SELECT * FROM notifications ORDER BY created_at DESC LIMIT $1',
        [limit]
      );
      return res.json(result.rows);
    }
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.patch('/api/notifications/:id/read', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Notification not found.' });
    }
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.post('/api/notifications/read-all', authenticateToken, async (req, res) => {
  try {
    await pool.query('UPDATE notifications SET is_read = TRUE WHERE is_read = FALSE');
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.post('/api/notifications/push', (req, res) => {
  return res.json({ message: 'Push notification mock triggered.' });
});

/* ==========================================================================
   SERVICE PROJECT GALLERIES (public read + admin management)
   ========================================================================== */

const PROJECT_BUCKET = 'project-images';
const PROJECT_IMAGE_MAX_BYTES = 4 * 1024 * 1024; // Vercel functions accept ~4.5MB bodies
const PROJECT_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const projectUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PROJECT_IMAGE_MAX_BYTES, files: 1 },
});

const isUuid = (value: any): boolean =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// Check the real file signature instead of trusting the client-provided mime type
function detectImageType(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

let projectBucketReady = false;
async function ensureProjectBucket() {
  if (!supabase) throw new Error('Supabase Storage is not configured on the backend.');
  if (projectBucketReady) return;
  const { data } = await supabase.storage.getBucket(PROJECT_BUCKET);
  if (!data) {
    const { error } = await supabase.storage.createBucket(PROJECT_BUCKET, {
      public: true,
      fileSizeLimit: PROJECT_IMAGE_MAX_BYTES,
      allowedMimeTypes: Object.keys(PROJECT_IMAGE_TYPES),
    });
    if (error && !/already exists/i.test(error.message)) throw new Error(error.message);
  }
  projectBucketReady = true;
}

async function storeProjectImage(projectId: string, file: Express.Multer.File, folder = 'projects') {
  const detected = detectImageType(file.buffer);
  if (!detected) {
    const err: any = new Error('Only JPG, PNG and WebP images are allowed.');
    err.status = 400;
    throw err;
  }
  await ensureProjectBucket();
  const storagePath = `${folder}/${projectId}/${crypto.randomUUID()}.${PROJECT_IMAGE_TYPES[detected]}`;
  const { error } = await supabase!.storage.from(PROJECT_BUCKET).upload(storagePath, file.buffer, {
    contentType: detected,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  const { data } = supabase!.storage.from(PROJECT_BUCKET).getPublicUrl(storagePath);
  return { storagePath, imageUrl: data.publicUrl };
}

async function removeStoredImages(paths: Array<string | null | undefined>) {
  const valid = paths.filter((p): p is string => !!p);
  if (!supabase || valid.length === 0) return;
  try {
    await supabase.storage.from(PROJECT_BUCKET).remove(valid);
  } catch (err: any) {
    console.error('[Projects] Failed to remove stored files:', err.message);
  }
}

// Runs the multer middleware and turns upload errors into clean 4xx responses
const singleProjectImage = (req: any, res: any, next: any) => {
  projectUpload.single('file')(req, res, (err: any) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Image is too large (max 4MB after optimisation).' });
    }
    return res.status(400).json({ message: err.message || 'Invalid upload.' });
  });
};

const PROJECT_SELECT = (adminView: boolean) => `
  SELECT p.id, p.service_id, p.title, p.description, p.status, p.created_at, p.updated_at,
         s.title AS service_title,
         COALESCE(
           json_agg(
             json_build_object(
               'id', i.id, 'project_id', i.project_id, 'image_url', i.image_url,
               'is_main_image', i.is_main_image, 'display_order', i.display_order, 'created_at', i.created_at
             )
             ORDER BY ${adminView ? 'i.display_order, i.created_at' : 'i.is_main_image DESC, i.display_order, i.created_at'}
           ) FILTER (WHERE i.id IS NOT NULL),
           '[]'::json
         ) AS images
  FROM projects p
  JOIN services s ON s.id = p.service_id
  LEFT JOIN project_images i ON i.project_id = p.id`;

// Public: published projects of ONE service (never returns drafts or other services' projects)
app.get('/api/services/:id/projects', async (req, res) => {
  if (!isUuid(req.params.id)) return res.json([]);
  try {
    const result = await pool.query(
      `${PROJECT_SELECT(false)}
       WHERE p.service_id = $1 AND p.status = 'published'
       GROUP BY p.id, s.title
       HAVING COUNT(i.id) > 0
       ORDER BY p.created_at DESC`,
      [req.params.id]
    );
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.json(result.rows);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

// Admin: list (optionally filtered by service)
app.get('/api/admin/projects', authenticateToken, async (req, res) => {
  const serviceId = req.query.serviceId as string | undefined;
  if (serviceId && !isUuid(serviceId)) return res.status(400).json({ message: 'Invalid service id.' });
  try {
    const result = await pool.query(
      `${PROJECT_SELECT(true)}
       ${serviceId ? 'WHERE p.service_id = $1' : ''}
       GROUP BY p.id, s.title
       ORDER BY p.created_at DESC`,
      serviceId ? [serviceId] : []
    );
    return res.json(result.rows);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

async function fetchProjectForAdmin(id: string) {
  const result = await pool.query(`${PROJECT_SELECT(true)} WHERE p.id = $1 GROUP BY p.id, s.title`, [id]);
  return result.rows[0] || null;
}

app.get('/api/admin/projects/:id', authenticateToken, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
  try {
    const project = await fetchProjectForAdmin(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found.' });
    return res.json(project);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.post('/api/admin/projects', authenticateToken, async (req, res) => {
  const { service_id, title, description } = req.body;
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle || cleanTitle.length > 150) {
    return res.status(400).json({ message: 'Project title is required (max 150 characters).' });
  }
  if (!isUuid(service_id)) return res.status(400).json({ message: 'A related service is required.' });
  if (typeof description === 'string' && description.length > 2000) {
    return res.status(400).json({ message: 'Description is too long (max 2000 characters).' });
  }
  try {
    const svc = await pool.query('SELECT 1 FROM services WHERE id = $1', [service_id]);
    if (svc.rowCount === 0) return res.status(400).json({ message: 'Selected service does not exist.' });
    // New projects always start as drafts; they are published once images are attached.
    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO projects (id, service_id, title, description, status) VALUES ($1, $2, $3, $4, 'draft')`,
      [id, service_id, cleanTitle, (description || '').trim() || null]
    );
    return res.status(201).json(await fetchProjectForAdmin(id));
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.put('/api/admin/projects/:id', authenticateToken, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
  const { service_id, title, description, status } = req.body;
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle || cleanTitle.length > 150) {
    return res.status(400).json({ message: 'Project title is required (max 150 characters).' });
  }
  if (!isUuid(service_id)) return res.status(400).json({ message: 'A related service is required.' });
  if (status !== 'draft' && status !== 'published') {
    return res.status(400).json({ message: "Status must be 'draft' or 'published'." });
  }
  if (typeof description === 'string' && description.length > 2000) {
    return res.status(400).json({ message: 'Description is too long (max 2000 characters).' });
  }
  try {
    const svc = await pool.query('SELECT 1 FROM services WHERE id = $1', [service_id]);
    if (svc.rowCount === 0) return res.status(400).json({ message: 'Selected service does not exist.' });
    if (status === 'published') {
      const imgCount = await pool.query('SELECT COUNT(*)::int AS n FROM project_images WHERE project_id = $1', [req.params.id]);
      if (imgCount.rows[0].n === 0) {
        return res.status(400).json({ message: 'Add at least one image before publishing this project.' });
      }
    }
    const result = await pool.query(
      `UPDATE projects SET service_id = $1, title = $2, description = $3, status = $4, updated_at = NOW() WHERE id = $5`,
      [service_id, cleanTitle, (description || '').trim() || null, status, req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ message: 'Project not found.' });
    return res.json(await fetchProjectForAdmin(req.params.id));
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

app.delete('/api/admin/projects/:id', authenticateToken, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
  try {
    const images = await pool.query('SELECT storage_path FROM project_images WHERE project_id = $1', [req.params.id]);
    const result = await pool.query('DELETE FROM projects WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ message: 'Project not found.' });
    await removeStoredImages(images.rows.map(r => r.storage_path));
    return res.sendStatus(204);
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

// Upload ONE image to a project (the admin UI uploads files one by one to show per-file progress)
app.post('/api/admin/projects/:id/images', authenticateToken, singleProjectImage, async (req: any, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
  if (!req.file) return res.status(400).json({ message: 'No image uploaded.' });
  try {
    const exists = await pool.query('SELECT 1 FROM projects WHERE id = $1', [req.params.id]);
    if (exists.rowCount === 0) return res.status(404).json({ message: 'Project not found.' });

    const stored = await storeProjectImage(req.params.id, req.file);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT 1 FROM projects WHERE id = $1 FOR UPDATE', [req.params.id]);
      const stats = await client.query(
        'SELECT COUNT(*)::int AS n, COALESCE(MAX(display_order), -1) AS max_order FROM project_images WHERE project_id = $1',
        [req.params.id]
      );
      const isFirst = stats.rows[0].n === 0;
      const imageId = crypto.randomUUID();
      await client.query(
        `INSERT INTO project_images (id, project_id, image_url, storage_path, is_main_image, display_order)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [imageId, req.params.id, stored.imageUrl, stored.storagePath, isFirst, stats.rows[0].max_order + 1]
      );
      await client.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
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

// Replace the file of an existing image (keeps its position and main flag)
app.put('/api/admin/projects/:id/images/:imageId/file', authenticateToken, singleProjectImage, async (req: any, res) => {
  if (!isUuid(req.params.id) || !isUuid(req.params.imageId)) return res.status(404).json({ message: 'Image not found.' });
  if (!req.file) return res.status(400).json({ message: 'No image uploaded.' });
  try {
    const existing = await pool.query('SELECT storage_path FROM project_images WHERE id = $1 AND project_id = $2', [req.params.imageId, req.params.id]);
    if (existing.rowCount === 0) return res.status(404).json({ message: 'Image not found.' });

    const stored = await storeProjectImage(req.params.id, req.file);
    await pool.query('UPDATE project_images SET image_url = $1, storage_path = $2 WHERE id = $3', [stored.imageUrl, stored.storagePath, req.params.imageId]);
    await pool.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
    await removeStoredImages([existing.rows[0].storage_path]);
    return res.json({ id: req.params.imageId, image_url: stored.imageUrl });
  } catch (error: any) {
    return res.status(error.status || 500).json({ message: error.message });
  }
});

// Choose the main / cover image
app.put('/api/admin/projects/:id/images/:imageId/main', authenticateToken, async (req, res) => {
  if (!isUuid(req.params.id) || !isUuid(req.params.imageId)) return res.status(404).json({ message: 'Image not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query('SELECT 1 FROM project_images WHERE id = $1 AND project_id = $2', [req.params.imageId, req.params.id]);
    if (exists.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Image not found.' });
    }
    await client.query('UPDATE project_images SET is_main_image = FALSE WHERE project_id = $1 AND is_main_image', [req.params.id]);
    await client.query('UPDATE project_images SET is_main_image = TRUE WHERE id = $1', [req.params.imageId]);
    await client.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
    await client.query('COMMIT');
    return res.sendStatus(204);
  } catch (error: any) {
    await client.query('ROLLBACK');
    return res.status(500).json({ message: error.message });
  } finally {
    client.release();
  }
});

// Persist drag-and-drop order: body { order: [imageId, ...] } must list every image of the project
app.put('/api/admin/projects/:id/images-order', authenticateToken, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Project not found.' });
  const order = req.body?.order;
  if (!Array.isArray(order) || !order.every(isUuid) || new Set(order).size !== order.length) {
    return res.status(400).json({ message: 'order must be a list of unique image ids.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT id FROM project_images WHERE project_id = $1', [req.params.id]);
    const currentIds = new Set(current.rows.map(r => r.id));
    if (currentIds.size !== order.length || !order.every(id => currentIds.has(id))) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'order must contain exactly the images of this project.' });
    }
    for (let i = 0; i < order.length; i++) {
      await client.query('UPDATE project_images SET display_order = $1 WHERE id = $2 AND project_id = $3', [i, order[i], req.params.id]);
    }
    await client.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
    await client.query('COMMIT');
    return res.sendStatus(204);
  } catch (error: any) {
    await client.query('ROLLBACK');
    return res.status(500).json({ message: error.message });
  } finally {
    client.release();
  }
});

app.delete('/api/admin/projects/:id/images/:imageId', authenticateToken, async (req, res) => {
  if (!isUuid(req.params.id) || !isUuid(req.params.imageId)) return res.status(404).json({ message: 'Image not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const del = await client.query(
      'DELETE FROM project_images WHERE id = $1 AND project_id = $2 RETURNING storage_path, is_main_image',
      [req.params.imageId, req.params.id]
    );
    if (del.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Image not found.' });
    }
    // Keep a cover image: promote the first remaining image if the main one was removed
    const remaining = await client.query('SELECT id FROM project_images WHERE project_id = $1 ORDER BY display_order, created_at', [req.params.id]);
    if (del.rows[0].is_main_image && remaining.rowCount) {
      await client.query('UPDATE project_images SET is_main_image = TRUE WHERE id = $1', [remaining.rows[0].id]);
    }
    // A project with no images cannot stay published
    if (remaining.rowCount === 0) {
      await client.query(`UPDATE projects SET status = 'draft' WHERE id = $1`, [req.params.id]);
    }
    await client.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [req.params.id]);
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

/* ==========================================================================
   OUR WORKS + MAGAZINE (own modules)
   ========================================================================== */
const extraDeps = {
  app,
  pool,
  authenticateToken,
  isUuid,
  storeImage: (folder: string, ownerId: string, file: Express.Multer.File) => storeProjectImage(ownerId, file, folder),
  removeStoredImages,
  singleImage: singleProjectImage,
};
let magazineApi: { publishedSlugs: () => Promise<any[]> } = { publishedSlugs: async () => [] };
try {
  registerWorksRoutes(extraDeps);
  magazineApi = registerMagazineRoutes(extraDeps);
} catch (e) {
  console.error('Works/magazine routes failed to register:', e);
}

/* ==========================================================================
   BOOKING PDF EXPORT (admin only)
   ========================================================================== */

app.get('/api/bookings/:id/pdf', authenticateToken, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ message: 'Booking not found.' });
  try {
    const result = await pool.query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ message: 'Booking not found.' });
    const b = result.rows[0];

    const pdf = await buildBookingPdf(b);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="booking-CGL-${String(b.id).split('-')[0].toUpperCase()}.pdf"`);
    res.setHeader('Content-Length', pdf.length.toString());
    res.setHeader('Cache-Control', 'private, no-store');
    return res.end(pdf);
  } catch (error: any) {
    console.error('PDF generation error:', error);
    return res.status(500).json({ message: error.message });
  }
});

/* ==========================================================================
   FILE UPLOAD ENDPOINT (INTEGRATING WITH SUPABASE STORAGE)
   ========================================================================== */

app.post('/api/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No file uploaded.' });
  }

  const bucket = req.body.bucket || 'uploads';
  const customPath = req.body.path || '';

  try {
    if (!supabase) {
      return res.status(500).json({ message: 'Supabase Storage is not configured on the backend.' });
    }

    // Determine target path
    const fileExt = req.file.originalname.split('.').pop() || '';
    const cleanFileName = `${crypto.randomUUID()}.${fileExt}`;
    const filePath = customPath
      ? (customPath.endsWith('/') ? `${customPath}${cleanFileName}` : customPath)
      : cleanFileName;

    // Upload to Supabase Storage bucket with 1-year cache control
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(filePath, req.file.buffer, {
        contentType: req.file.mimetype,
        cacheControl: '31536000',
        upsert: true
      });

    if (error) {
      return res.status(500).json({ message: `Supabase Storage upload error: ${error.message}` });
    }

    // Retrieve public URL
    const { data: publicUrlData } = supabase.storage
      .from(bucket)
      .getPublicUrl(filePath);

    return res.json({ publicUrl: publicUrlData.publicUrl });
  } catch (error: any) {
    return res.status(500).json({ message: error.message });
  }
});

// Export express app for Vercel Serverless Functions
export default app;

// Local development listening
if (!process.env.VERCEL) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`\n==================================================`);
    console.log(`Cambridge Green Leaves Node Backend Dev Server`);
    console.log(`Running on: http://localhost:${port}`);
    console.log(`==================================================\n`);
  });
}
