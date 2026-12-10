import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Leaf } from 'lucide-react';
import { api, getMediaUrl, MagazineArticle, MagazineSettings } from '../lib/api';

export const magazineImg = (url: string | null | undefined, width: number) =>
  !url ? '' : url.startsWith('/') ? url : getMediaUrl(url, width);

// Internal links from the admin: /path, /#anchor or full URLs
export function MagazineLink({ to, className, children }: { to: string; className?: string; children: React.ReactNode }) {
  if (/^https?:\/\//i.test(to)) return <a href={to} className={className} target="_blank" rel="noopener noreferrer">{children}</a>;
  return <Link to={to} className={className}>{children}</Link>;
}

const categoryNames = (a: MagazineArticle) => (a.categories || []).map((c) => c.name).join(' · ');

export default function MagazineSection() {
  const [settings, setSettings] = useState<Partial<MagazineSettings> | null>(null);
  const [articles, setArticles] = useState<MagazineArticle[]>([]);

  useEffect(() => {
    let cancelled = false;
    api.magazine.getHome().then(({ data }) => {
      if (cancelled || !data) return;
      setSettings(data.settings);
      setArticles(data.articles);
    });
    return () => { cancelled = true; };
  }, []);

  // Hidden by the admin, still loading, or nothing published: render nothing (no empty gap)
  if (!settings || settings.is_visible === false || articles.length === 0) return null;

  const m = settings.show_on_mobile !== false;
  const t = settings.show_on_tablet !== false;
  const d = settings.show_on_desktop !== false;
  const visibility = `${m ? 'block' : 'hidden'} ${t ? 'md:block' : 'md:hidden'} ${d ? 'lg:block' : 'lg:hidden'}`;
  const readMore = settings.read_more_text || 'Read More';

  const featured = articles.find((a) => a.is_featured) || articles[0];
  const others = articles.filter((a) => a.id !== featured.id);

  return (
    <section id="magazine" aria-labelledby="magazine-heading" className={`${visibility} py-12 sm:py-16 bg-gradient-to-b from-green-50 to-white`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <header className="text-center max-w-3xl mx-auto mb-10">
          <p className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-green-700 mb-3">
            <Leaf size={16} /> Garden Magazine
          </p>
          <h2 id="magazine-heading" className="text-3xl sm:text-4xl lg:text-5xl font-bold text-gray-900 mb-3 leading-tight">{settings.heading}</h2>
          <p className="text-lg sm:text-xl font-semibold text-green-800 mb-3">{settings.headline}</p>
          <p className="text-gray-600 leading-relaxed">{settings.intro}</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          {/* Main article */}
          <article className="lg:col-span-3 group">
            <Link to={`/magazine/${featured.slug}`} className="block overflow-hidden rounded-2xl bg-green-100 aspect-[16/9]">
              {featured.featured_image_url && (
                <img
                  src={magazineImg(featured.featured_image_url, 1000)}
                  alt={featured.featured_image_alt || featured.title}
                  width={1000}
                  height={563}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              )}
            </Link>
            <div className="pt-5">
              {categoryNames(featured) && <p className="text-xs font-bold uppercase tracking-wider text-green-700 mb-2">{categoryNames(featured)}</p>}
              <h3 className="text-2xl sm:text-3xl font-bold text-gray-900 leading-snug mb-3">
                <Link to={`/magazine/${featured.slug}`} className="hover:text-green-700 transition-colors">{featured.title}</Link>
              </h3>
              {featured.intro && <p className="text-gray-600 leading-relaxed mb-4">{featured.intro}</p>}
              <MagazineLink to={`/magazine/${featured.slug}`} className="inline-flex items-center gap-2 font-bold text-green-700 hover:text-green-800">
                {readMore} <ArrowRight size={16} />
              </MagazineLink>
            </div>
          </article>

          {/* Smaller previews */}
          {others.length > 0 && (
            <div className="lg:col-span-2 divide-y divide-green-200/70 border-t border-green-200/70 lg:border-t-0">
              {others.map((a) => (
                <article key={a.id} className="group flex gap-4 py-5 first:pt-0 lg:first:pt-0">
                  <Link to={`/magazine/${a.slug}`} className="flex-shrink-0 w-28 sm:w-36 aspect-[4/3] rounded-xl overflow-hidden bg-green-100" tabIndex={-1} aria-hidden="true">
                    {a.featured_image_url && (
                      <img src={magazineImg(a.featured_image_url, 300)} alt="" width={300} height={225} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                    )}
                  </Link>
                  <div className="min-w-0">
                    {categoryNames(a) && <p className="text-[11px] font-bold uppercase tracking-wider text-green-700 mb-1">{categoryNames(a)}</p>}
                    <h3 className="font-bold text-gray-900 leading-snug mb-1.5">
                      <Link to={`/magazine/${a.slug}`} className="hover:text-green-700 transition-colors">{a.title}</Link>
                    </h3>
                    {a.intro && <p className="text-sm text-gray-600 line-clamp-2 mb-2">{a.intro}</p>}
                    <MagazineLink to={`/magazine/${a.slug}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-green-700 hover:text-green-800">
                      {readMore} <ArrowRight size={14} />
                    </MagazineLink>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {settings.cta_visible !== false && settings.cta_heading && (
          <div className="mt-12 rounded-2xl bg-gradient-to-br from-green-800 to-green-700 text-white p-6 sm:p-10 text-center">
            <h3 className="text-2xl sm:text-3xl font-bold mb-3">{settings.cta_heading}</h3>
            <p className="text-green-100 max-w-2xl mx-auto mb-6 leading-relaxed">{settings.cta_text}</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              {settings.cta_primary_text && (
                <MagazineLink to={settings.cta_primary_link || '/#booking'} className="bg-yellow-400 hover:bg-yellow-500 text-gray-900 font-bold py-3 px-8 rounded-full transition-colors">{settings.cta_primary_text}</MagazineLink>
              )}
              {settings.cta_secondary_text && (
                <MagazineLink to={settings.cta_secondary_link || '/#services'} className="bg-white/10 hover:bg-white/20 border border-white/30 text-white font-bold py-3 px-8 rounded-full transition-colors">{settings.cta_secondary_text}</MagazineLink>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
