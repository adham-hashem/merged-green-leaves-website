// Central SEO helper: keeps <title>, description, canonical, robots and
// Open Graph / Twitter tags in sync for every route of the SPA.
// Canonical URLs always use SITE_URL (not window.location.origin) so preview
// deployments, the apex domain, etc. never produce a conflicting canonical.

export const SITE_URL = 'https://www.cambridge-green-leaves.co.uk';
export const SITE_NAME = 'Cambridge Green Leaves';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/reducedSizeImages/background_homepage.webp`;

export interface PageSeo {
  title: string;
  description: string;
  /** Path starting with "/", e.g. "/about". Defaults to the current pathname. */
  path?: string;
  /** Absolute URL or site-relative path. */
  image?: string;
  noindex?: boolean;
  /** Open Graph type, defaults to "website" (use "article" for magazine posts). */
  type?: 'website' | 'article';
  /** Optional separate titles for social sharing. */
  socialTitle?: string;
  socialDescription?: string;
}

const truncate = (text: string, max = 160) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
};

const toAbsolute = (url: string) => {
  const abs = /^https?:\/\//i.test(url) ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
  return abs.replace(/ /g, '%20');
};

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function setPageSeo({ title, description, path, image, noindex, type, socialTitle, socialDescription }: PageSeo) {
  const cleanPath = (path ?? window.location.pathname).replace(/\/+$/, '') || '/';
  const url = `${SITE_URL}${cleanPath === '/' ? '/' : cleanPath}`;
  const desc = truncate(description);
  const shareTitle = socialTitle || title;
  const shareDesc = socialDescription ? truncate(socialDescription) : desc;
  const img = toAbsolute(image || DEFAULT_OG_IMAGE);

  document.title = title;
  upsertMeta('name', 'description', desc);
  upsertMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
  upsertCanonical(url);

  upsertMeta('property', 'og:type', type || 'website');
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:locale', 'en_GB');
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:title', shareTitle);
  upsertMeta('property', 'og:description', shareDesc);
  upsertMeta('property', 'og:image', img);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:url', url);
  upsertMeta('name', 'twitter:title', shareTitle);
  upsertMeta('name', 'twitter:description', shareDesc);
  upsertMeta('name', 'twitter:image', img);
}
