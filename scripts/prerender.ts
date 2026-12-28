/**
 * Post-build prerender step (runs after `vite build`).
 *
 * The site is a client-side rendered React SPA, so crawlers that do not execute JavaScript
 * (e.g. Seobility) only ever saw an empty <div id="root"></div>: no headings, no text, no links.
 * This script injects real, crawlable HTML into the built pages:
 *   - dist/index.html            -> homepage content (H1, H2/H3s, intro text, links to all services)
 *   - dist/services/<slug>/index.html -> one file per service with its own title, description,
 *                                     canonical, H1, content and related links
 *
 * The injected block mirrors the content React renders. It sits inside #root, so React replaces
 * it as soon as the app mounts (no visual change, no duplicate content for users). It is visually
 * clipped (not display:none) so it never flashes on screen while the bundle loads.
 *
 * Service data comes from the live API at build time, falling back to scripts/services-snapshot.json.
 * Any failure leaves the normal SPA build untouched.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME_SEO, getServiceSeo } from '../src/lib/serviceSeo';
import { servicePath, serviceSlug } from '../src/lib/serviceUrls';

const SITE_URL = 'https://www.cambridge-green-leaves.co.uk';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const snapshotPath = path.join(root, 'scripts', 'services-snapshot.json');

interface ServiceRow {
  id: string;
  title: string;
  description?: string | null;
  content?: string | null;
  image_url?: string | null;
  display_order?: number;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const HIDDEN_STYLE =
  'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';

async function loadServices(): Promise<ServiceRow[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`${SITE_URL}/api/services?activeOnly=true`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ServiceRow[];
    if (!Array.isArray(data) || data.length === 0) throw new Error('empty response');
    console.log(`[prerender] Loaded ${data.length} services from the live API.`);
    return data;
  } catch (err: any) {
    console.warn(`[prerender] Live API unavailable (${err.message}); using scripts/services-snapshot.json.`);
    return JSON.parse(fs.readFileSync(snapshotPath, 'utf-8')) as ServiceRow[];
  }
}

function setHead(html: string, opts: { title: string; description: string; canonical: string; image?: string | null }) {
  const t = esc(opts.title);
  const d = esc(opts.description);
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${t}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${opts.canonical}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${opts.canonical}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta name="twitter:url" content=")[^"]*(")/, `$1${opts.canonical}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${d}$2`);
  if (opts.image) {
    const img = esc(opts.image.replace(/ /g, '%20'));
    out = out
      .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${img}$2`)
      .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${img}$2`);
  }
  return out;
}

const NAV = `<nav aria-label="Main"><ul>
<li><a href="/">Home</a></li><li><a href="/#services">Services</a></li><li><a href="/works">Our Works</a></li>
<li><a href="/before-after">Before &amp; After</a></li><li><a href="/about">About Us</a></li><li><a href="/#booking">Book a Service</a></li><li><a href="/#contact">Contact</a></li>
</ul></nav>`;

const CONTACT = `<h2>Get in Touch</h2>
<p>Contact us today for a free consultation. Call <a href="tel:07961228431">07961228431</a> or email <a href="mailto:greenleaves132@hotmail.co.uk">greenleaves132@hotmail.co.uk</a>.</p>
<p>Cambridge Green Leaves, 132 Flamsteed Close, Cambridge, CB1 3FE. Serving Cambridge and surrounding areas, for commercial and residential projects.</p>`;

function homeBlock(services: ServiceRow[]) {
  const items = services
    .map((s) => {
      const seo = getServiceSeo(s.title, s.description);
      return `<li><h3><a href="${servicePath(s.id)}">${esc(s.title)}</a></h3><p>${esc(s.description || seo.description)}</p></li>`;
    })
    .join('\n');
  return `<div id="seo-prerender" style="${HIDDEN_STYLE}">
${NAV}
<main>
<h1>${esc(HOME_SEO.h1)}</h1>
<p>Transforming Gardens, Creating Beautiful Spaces</p>
<p>${esc(HOME_SEO.intro)}</p>
<h2>Our Services</h2>
<p>Professional gardening solutions tailored to your needs, from landscaping, fencing and turfing to tree surgery, hedge trimming and garden clearance across Cambridge.</p>
<ul>
${items}
</ul>
<h2>Book a Service</h2>
<p>Fill out the booking form and we will get back to you soon. <a href="/#booking">Book a service</a>.</p>
${CONTACT}
<p><a href="/about">About Cambridge Green Leaves</a> · <a href="/works">See our works</a> · <a href="/before-after">Before &amp; after projects</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a></p>
</main>
</div>`;
}

function contentToHtml(content: string): string {
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(`<ul>${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`);
      list = [];
    }
  };
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^[-*✔✓•]/.test(line)) list.push(line.replace(/^[-*✔✓•]\s*/, ''));
    else { flush(); out.push(`<p>${esc(line)}</p>`); }
  }
  flush();
  return out.join('\n');
}

function serviceBlock(service: ServiceRow, all: ServiceRow[]) {
  const seo = getServiceSeo(service.title, service.description);
  const related = seo.related
    .map((t) => all.find((s) => s.title.toLowerCase().trim() === t.toLowerCase() && s.id !== service.id))
    .filter((s): s is ServiceRow => !!s)
    .map((s) => `<li><a href="${servicePath(s.id)}">${esc(s.title)}</a></li>`)
    .join('');
  return `<div id="seo-prerender" style="${HIDDEN_STYLE}">
${NAV}
<main>
<h1>${esc(seo.h1)}</h1>
<p>${esc(service.description || seo.description)}</p>
<h2>Service Overview &amp; Details</h2>
${service.content ? contentToHtml(service.content) : `<p>${esc(seo.description)}</p>`}
<h2>Need a Professional Quote?</h2>
<p>We offer free consultations and transparent pricing for all our ${esc(service.title.toLowerCase())} services in Cambridge. <a href="/?service=${encodeURIComponent(service.title)}#booking">Book ${esc(service.title)} now</a>, call <a href="tel:07961228431">07961228431</a> or email <a href="mailto:greenleaves132@hotmail.co.uk">greenleaves132@hotmail.co.uk</a>.</p>
${related ? `<h2>Related Services</h2><ul>${related}</ul>` : ''}
<p><a href="/#services">Back to all services</a> · <a href="/">Cambridge Green Leaves home</a></p>
</main>
</div>`;
}

async function main() {
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    console.warn('[prerender] dist/index.html not found; skipping.');
    return;
  }
  const template = fs.readFileSync(indexPath, 'utf-8');
  if (!template.includes('<div id="root"></div>')) {
    console.warn('[prerender] Unexpected index.html (root not empty); skipping to stay safe.');
    return;
  }

  const services = (await loadServices()).sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
  const inject = (html: string, block: string) => html.replace('<div id="root"></div>', `<div id="root">${block}</div>`);

  // Homepage (head already carries the correct title/description from index.html)
  fs.writeFileSync(indexPath, inject(template, homeBlock(services)));

  // One static file per service
  for (const service of services) {
    const seo = getServiceSeo(service.title, service.description);
    const canonical = `${SITE_URL}${servicePath(service.id)}`;
    const head = setHead(template, { title: seo.title, description: seo.description, canonical, image: service.image_url });
    const dir = path.join(distDir, 'services', serviceSlug(service.id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), inject(head, serviceBlock(service, services)));
  }
  console.log(`[prerender] Homepage + ${services.length} service pages written.`);
}

main().catch((err) => {
  // Never fail the deployment because of SEO prerendering
  console.error('[prerender] Failed, leaving the plain SPA build in place:', err);
});
