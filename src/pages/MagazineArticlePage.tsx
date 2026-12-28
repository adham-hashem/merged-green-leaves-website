import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Calendar } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { MagazineLink, magazineImg } from '../components/MagazineSection';
import { api, MagazineArticleResponse } from '../lib/api';
import { SITE_URL, SITE_NAME, setPageSeo } from '../lib/seo';
import { servicePath } from '../lib/serviceUrls';

const SCHEMA_ID = 'magazine-article-schema';

export default function MagazineArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<MagazineArticleResponse | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    if (!slug) return;
    setState('loading');
    window.scrollTo(0, 0);
    api.magazine.getArticle(slug).then(({ data: res, error }) => {
      if (error || !res) {
        setState('missing');
        setPageSeo({ title: 'Article not found | Cambridge Green Leaves', description: 'This article could not be found.', path: `/magazine/${slug}`, noindex: true });
      } else {
        setData(res);
        setState('ready');
      }
    });
  }, [slug]);

  useEffect(() => {
    if (state !== 'ready' || !data) return;
    const a = data.article;
    const url = `${SITE_URL}/magazine/${a.slug}`;
    const title = a.seo_title || `${a.title} | ${SITE_NAME}`;
    const description = a.meta_description || a.intro || a.title;
    const image = a.social_image_url || a.featured_image_url || undefined;
    setPageSeo({
      title, description, path: `/magazine/${a.slug}`, image, type: 'article',
      socialTitle: a.social_title || undefined, socialDescription: a.social_description || undefined,
    });

    const absImage = image ? (/^https?:\/\//i.test(image) ? image : `${SITE_URL}${image}`) : undefined;
    let el = document.getElementById(SCHEMA_ID) as HTMLScriptElement | null;
    if (!el) {
      el = document.createElement('script');
      el.id = SCHEMA_ID;
      el.type = 'application/ld+json';
      document.head.appendChild(el);
    }
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
            { '@type': 'ListItem', position: 2, name: 'Garden Magazine', item: `${SITE_URL}/#magazine` },
            { '@type': 'ListItem', position: 3, name: a.title, item: url },
          ],
        },
        {
          '@type': 'Article',
          headline: a.title,
          description,
          mainEntityOfPage: url,
          ...(absImage ? { image: [absImage] } : {}),
          datePublished: a.publish_at || a.updated_at,
          dateModified: a.updated_at,
          ...(a.keywords ? { keywords: a.keywords } : {}),
          author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
          publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: `${SITE_URL}/reducedSizeImages/logo_green_leaves.webp` } },
        },
      ],
    });
    return () => { document.getElementById(SCHEMA_ID)?.remove(); };
  }, [state, data]);

  if (state === 'loading') {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Header activeSection="magazine" />
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-16 space-y-4" aria-busy="true">
          <div className="h-8 w-3/4 bg-gray-100 animate-pulse rounded" />
          <div className="aspect-[16/9] bg-gray-100 animate-pulse rounded-2xl" />
          <div className="h-4 w-full bg-gray-100 animate-pulse rounded" />
          <div className="h-4 w-5/6 bg-gray-100 animate-pulse rounded" />
        </main>
        <Footer />
      </div>
    );
  }

  if (state === 'missing' || !data) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Header activeSection="magazine" />
        <main className="flex-1 max-w-xl mx-auto px-4 py-24 text-center">
          <h1 className="text-3xl font-bold text-gray-800 mb-3">Article not found</h1>
          <p className="text-gray-600 mb-6">This article may have been moved or is not published yet.</p>
          <Link to="/#magazine" className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-8 rounded-xl"><ArrowLeft size={18} /> Back to the magazine</Link>
        </main>
        <Footer />
      </div>
    );
  }

  const { article: a, services, more, settings } = data;
  const ctaHeading = a.cta_heading || settings.cta_heading;
  const ctaText = a.cta_heading ? a.cta_text : a.cta_text || settings.cta_text;
  const ctaButton = a.cta_button_text || settings.cta_primary_text;
  const ctaLink = a.cta_button_link || settings.cta_primary_link || '/#booking';
  const showCta = !!(ctaHeading && ctaButton) && (a.cta_heading || a.cta_button_text || settings.cta_visible !== false);
  const date = new Date(a.publish_at || a.updated_at || Date.now());

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Header activeSection="magazine" />
      <main className="flex-1">
        <article className="bg-gradient-to-b from-green-50 to-white pb-14">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-8">
            <nav aria-label="Breadcrumb" className="text-sm text-gray-500 mb-5 flex flex-wrap items-center gap-1.5">
              <Link to="/" className="hover:text-green-700">Home</Link><span>/</span>
              <Link to="/#magazine" className="hover:text-green-700">Garden Magazine</Link><span>/</span>
              <span className="text-gray-700 truncate max-w-[60vw]">{a.title}</span>
            </nav>

            {(a.categories || []).length > 0 && <p className="text-xs font-bold uppercase tracking-wider text-green-700 mb-2">{a.categories!.map((c) => c.name).join(' · ')}</p>}
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-gray-900 leading-tight mb-4">{a.title}</h1>
            {a.intro && <p className="text-lg sm:text-xl text-gray-600 leading-relaxed mb-4">{a.intro}</p>}
            <p className="flex items-center gap-2 text-sm text-gray-500 mb-6"><Calendar size={15} /> <time dateTime={date.toISOString()}>{date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</time> · {SITE_NAME}</p>

            {a.featured_image_url && (
              <figure className="mb-8">
                <div className="aspect-[16/9] overflow-hidden rounded-2xl bg-green-100">
                  <img src={magazineImg(a.featured_image_url, 1400)} alt={a.featured_image_alt || a.title} width={1400} height={788} loading="eager" {...({ fetchpriority: "high" } as Record<string, string>)} className="w-full h-full object-cover" />
                </div>
                {a.featured_image_caption && <figcaption className="text-sm text-gray-500 text-center mt-2">{a.featured_image_caption}</figcaption>}
              </figure>
            )}

            <div className="article-body" dangerouslySetInnerHTML={{ __html: a.content }} />

            {services.length > 0 && (
              <div className="mt-10 pt-6 border-t border-green-100">
                <h2 className="text-lg font-bold text-gray-800 mb-3">Related services</h2>
                <ul className="flex flex-wrap gap-2">
                  {services.map((s) => (
                    <li key={s.id}><Link to={servicePath(s.id)} className="inline-block bg-green-100 hover:bg-green-200 text-green-800 font-semibold text-sm px-4 py-2 rounded-full transition-colors">{s.title} in Cambridge</Link></li>
                  ))}
                </ul>
              </div>
            )}

            {showCta && (
              <div className="mt-10 rounded-2xl bg-gradient-to-br from-green-800 to-green-700 text-white p-6 sm:p-8 text-center">
                <h2 className="text-2xl font-bold mb-2">{ctaHeading}</h2>
                {ctaText && <p className="text-green-100 mb-5 leading-relaxed">{ctaText}</p>}
                <MagazineLink to={ctaLink} className="inline-block bg-yellow-400 hover:bg-yellow-500 text-gray-900 font-bold py-3 px-8 rounded-full transition-colors">{ctaButton}</MagazineLink>
              </div>
            )}
          </div>
        </article>

        {more.length > 0 && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-16" aria-labelledby="more-articles">
            <h2 id="more-articles" className="text-2xl font-bold text-gray-900 mb-5">More from the magazine</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              {more.map((m) => (
                <Link key={m.slug} to={`/magazine/${m.slug}`} className="group block">
                  <div className="aspect-[4/3] rounded-xl overflow-hidden bg-green-100 mb-3">
                    {m.featured_image_url && <img src={magazineImg(m.featured_image_url, 500)} alt={m.featured_image_alt || m.title} width={500} height={375} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />}
                  </div>
                  <h3 className="font-bold text-gray-900 group-hover:text-green-700 leading-snug">{m.title}</h3>
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-green-700 mt-1">{settings.read_more_text || 'Read More'} <ArrowRight size={14} /></span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
