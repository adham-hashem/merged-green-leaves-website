import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, ArrowDown, ArrowUp, CheckCircle, Copy, Eye, EyeOff, ImagePlus, Loader2, Pencil, Plus, Save,
  Star, Trash2, X,
} from 'lucide-react';
import {
  api, getMediaUrl, MagazineArticle, MagazineCategory, MagazineListItem, MagazineSettings, Service,
} from '../../lib/api';
import { compressImage } from '../../lib/imageCompression';
import { SITE_URL } from '../../lib/seo';
import RichTextEditor from './RichTextEditor';

type Tab = 'articles' | 'categories' | 'settings';
const inputClass = 'w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-600 focus:outline-none';
const labelClass = 'block text-sm font-semibold text-gray-700 mb-1.5';
const imgSrc = (url: string | null | undefined, w = 600) => (!url ? '' : url.startsWith('/') ? url : getMediaUrl(url, w));

const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);

/** Local datetime-local value <-> ISO */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/* ------------------------------------------------------------------ */
/* Image upload field (featured / social / category / section images) */
/* ------------------------------------------------------------------ */
function ImageField({ label, value, onChange, onError }: { label: string; value: string | null; onChange: (url: string | null) => void; onError: (m: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const pick = async (files: FileList | null) => {
    const file = files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return onError(`"${file.name}" is not a JPG, PNG or WebP image.`);
    if (file.size > 20 * 1024 * 1024) return onError(`"${file.name}" is larger than 20MB.`);
    setProgress(0);
    try {
      const optimised = await compressImage(file, 1800, 0.82);
      if (optimised.size > 4 * 1024 * 1024) throw new Error('Image is still larger than 4MB after optimisation.');
      const { data, error } = await api.magazine.uploadImage(optimised, setProgress);
      if (error || !data) throw new Error(error?.message || 'Upload failed.');
      onChange(data.image_url);
    } catch (err: any) {
      onError(err.message);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div>
      <label className={labelClass}>{label}</label>
      <div className="flex items-center gap-3">
        <div className="w-28 h-20 rounded-lg bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center flex-shrink-0">
          {value ? <img src={imgSrc(value, 300)} alt="" className="w-full h-full object-cover" /> : <ImagePlus className="text-gray-400" size={24} />}
        </div>
        <div className="flex flex-col gap-1.5 min-w-0">
          <button type="button" onClick={() => fileRef.current?.click()} disabled={progress !== null} className="text-sm font-bold text-green-700 hover:text-green-800 text-left disabled:opacity-50">
            {progress !== null ? `Uploading… ${progress}%` : value ? 'Replace image' : 'Upload image'}
          </button>
          {value && progress === null && <button type="button" onClick={() => onChange(null)} className="text-sm font-semibold text-red-600 hover:text-red-700 text-left">Remove</button>}
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pick(e.target.files)} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Article editor                                                       */
/* ------------------------------------------------------------------ */
interface ArticleForm extends Omit<MagazineArticle, 'id' | 'display_order'> { id: string | null; slugTouched: boolean }

const blankArticle = (): ArticleForm => ({
  id: null, slugTouched: false, slug: '', title: '', intro: '', content: '', featured_image_url: null, featured_image_alt: '', featured_image_caption: '',
  status: 'draft', publish_at: null, is_featured: false, show_on_home: true, seo_title: '', meta_description: '', focus_keyword: '', keywords: '',
  social_title: '', social_description: '', social_image_url: null, related_service_ids: [], cta_heading: '', cta_text: '', cta_button_text: '', cta_button_link: '',
  category_ids: [],
});

function ArticleEditor({
  initial, categories, services, onClose, onSaved,
}: {
  initial: ArticleForm; categories: MagazineCategory[]; services: Service[]; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const [f, setF] = useState<ArticleForm>(initial);
  const [section, setSection] = useState<'content' | 'publish' | 'seo' | 'links'>('content');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const set = (patch: Partial<ArticleForm>) => setF((p) => ({ ...p, ...patch }));

  const save = async (statusOverride?: 'draft' | 'published') => {
    setError('');
    if (!f.title.trim()) return setError('Article title is required.');
    const status = statusOverride || f.status;
    if (status === 'published' && !f.content.replace(/<[^>]*>/g, '').trim() && !/<img/i.test(f.content)) return setError('Add some content before publishing.');
    setSaving(true);
    const { id: _id, slugTouched: _touched, ...rest } = f;
    const payload: Partial<MagazineArticle> = { ...rest, status, slug: f.slug || slugify(f.title), publish_at: f.publish_at ? new Date(f.publish_at).toISOString() : null };
    const { data, error: err } = f.id ? await api.magazine.updateArticle(f.id, payload) : await api.magazine.createArticle(payload);
    setSaving(false);
    if (err || !data) return setError(err?.message || 'Saving failed.');
    onSaved(`Article "${data.title}" saved${data.status === 'published' ? ' and published' : ' as a draft'}.`);
  };

  const title = f.seo_title || f.title;
  const desc = f.meta_description || f.intro || '';
  const url = `${SITE_URL}/magazine/${f.slug || slugify(f.title) || 'article-url'}`;
  const sections = [['content', 'Content'], ['publish', 'Publishing'], ['seo', 'SEO & Social'], ['links', 'Services & CTA']] as const;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center p-2 sm:p-4 z-50 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl my-4">
        <div className="flex items-center justify-between p-5 border-b border-gray-200">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-800">{f.id ? 'Edit Article' : 'New Article'}</h2>
          <button type="button" onClick={onClose} disabled={saving} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Close"><X size={24} /></button>
        </div>

        <div className="flex gap-1 px-5 pt-3 border-b border-gray-200 overflow-x-auto">
          {sections.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setSection(id)} className={`px-4 py-2 text-sm font-bold rounded-t-lg whitespace-nowrap ${section === id ? 'bg-green-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>{label}</button>
          ))}
        </div>

        <div className="p-5 space-y-5">
          {error && <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700 font-medium flex gap-2"><AlertCircle size={18} className="flex-shrink-0 mt-0.5" /><span>{error}</span></div>}

          {section === 'content' && (
            <>
              <div>
                <label className={labelClass}>Title *</label>
                <input className={inputClass} value={f.title} maxLength={200} onChange={(e) => set({ title: e.target.value, ...(f.slugTouched || f.id ? {} : { slug: slugify(e.target.value) }) })} />
              </div>
              <div>
                <label className={labelClass}>Short introduction</label>
                <textarea className={inputClass} rows={2} maxLength={1500} value={f.intro || ''} onChange={(e) => set({ intro: e.target.value })} />
              </div>
              <div>
                <label className={labelClass}>Categories</label>
                <div className="flex flex-wrap gap-2">
                  {categories.map((c) => {
                    const on = (f.category_ids || []).includes(c.id);
                    return (
                      <button key={c.id} type="button" aria-pressed={on} onClick={() => set({ category_ids: on ? (f.category_ids || []).filter((x) => x !== c.id) : [...(f.category_ids || []), c.id] })}
                        className={`px-3 py-1.5 rounded-lg text-sm font-semibold border ${on ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'}`}>{c.name}{!c.is_visible && ' (hidden)'}</button>
                    );
                  })}
                  {categories.length === 0 && <p className="text-sm text-gray-500">No categories yet — create them in the Categories tab.</p>}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ImageField label="Featured image" value={f.featured_image_url} onChange={(u) => set({ featured_image_url: u })} onError={setError} />
                <div className="space-y-3">
                  <div><label className={labelClass}>Image alt text</label><input className={inputClass} maxLength={255} value={f.featured_image_alt || ''} onChange={(e) => set({ featured_image_alt: e.target.value })} placeholder="Describe the image" /></div>
                  <div><label className={labelClass}>Image caption</label><input className={inputClass} maxLength={255} value={f.featured_image_caption || ''} onChange={(e) => set({ featured_image_caption: e.target.value })} /></div>
                </div>
              </div>
              <div>
                <label className={labelClass}>Article content</label>
                <RichTextEditor key={f.id || 'new'} value={f.content} onChange={(html) => set({ content: html })} onError={setError} />
              </div>
            </>
          )}

          {section === 'publish' && (
            <>
              <div>
                <label className={labelClass}>Status</label>
                <div className="flex gap-3">
                  {(['published', 'draft'] as const).map((s) => (
                    <label key={s} className={`flex-1 text-center cursor-pointer px-4 py-2.5 rounded-lg border-2 font-semibold text-sm ${f.status === s ? (s === 'published' ? 'border-green-600 bg-green-50 text-green-700' : 'border-yellow-400 bg-yellow-50 text-yellow-800') : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                      <input type="radio" name="art-status" className="sr-only" checked={f.status === s} onChange={() => set({ status: s })} />
                      {s === 'published' ? 'Published' : 'Draft (hidden)'}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClass}>Schedule publication (optional)</label>
                <input type="datetime-local" className={inputClass} value={toLocalInput(f.publish_at)} onChange={(e) => set({ publish_at: e.target.value || null })} />
                <p className="text-xs text-gray-500 mt-1">With status “Published”, the article goes live at this date and time. Leave empty to publish immediately.</p>
              </div>
              <label className="flex items-center gap-3 cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-green-600" checked={f.is_featured} onChange={(e) => set({ is_featured: e.target.checked })} /><span className="text-sm font-semibold text-gray-700">Featured article (shown large on the homepage — only one at a time)</span></label>
              <label className="flex items-center gap-3 cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-green-600" checked={f.show_on_home} onChange={(e) => set({ show_on_home: e.target.checked })} /><span className="text-sm font-semibold text-gray-700">Show on the homepage</span></label>
              <div>
                <label className={labelClass}>URL slug</label>
                <div className="flex items-center gap-2"><span className="text-sm text-gray-500 hidden sm:inline">/magazine/</span><input className={inputClass} value={f.slug} onChange={(e) => set({ slug: slugify(e.target.value), slugTouched: true })} /></div>
              </div>
            </>
          )}

          {section === 'seo' && (
            <>
              <div className="rounded-xl border border-gray-200 p-4 bg-gray-50">
                <p className="text-xs font-bold text-gray-500 uppercase mb-2">Google preview</p>
                <p className="text-xs text-green-800 truncate">{url}</p>
                <p className="text-lg text-blue-700 leading-snug truncate">{title || 'Article title'}</p>
                <p className="text-sm text-gray-600 line-clamp-2">{desc || 'The meta description will appear here.'}</p>
                <p className={`text-xs mt-2 ${title.length > 60 ? 'text-orange-600' : 'text-gray-400'}`}>Title: {title.length}/60 · <span className={desc.length > 160 ? 'text-orange-600' : ''}>Description: {desc.length}/160</span></p>
              </div>
              <div><label className={labelClass}>SEO page title</label><input className={inputClass} maxLength={200} value={f.seo_title || ''} onChange={(e) => set({ seo_title: e.target.value })} placeholder={f.title} /></div>
              <div><label className={labelClass}>Meta description</label><textarea className={inputClass} rows={2} maxLength={400} value={f.meta_description || ''} onChange={(e) => set({ meta_description: e.target.value })} /></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label className={labelClass}>Focus keyword</label><input className={inputClass} maxLength={120} value={f.focus_keyword || ''} onChange={(e) => set({ focus_keyword: e.target.value })} /></div>
                <div><label className={labelClass}>Additional keywords (comma separated)</label><input className={inputClass} maxLength={1000} value={f.keywords || ''} onChange={(e) => set({ keywords: e.target.value })} /></div>
              </div>
              <hr />
              <p className="text-sm font-bold text-gray-700">Social sharing</p>
              <div><label className={labelClass}>Social title</label><input className={inputClass} maxLength={200} value={f.social_title || ''} onChange={(e) => set({ social_title: e.target.value })} /></div>
              <div><label className={labelClass}>Social description</label><textarea className={inputClass} rows={2} maxLength={400} value={f.social_description || ''} onChange={(e) => set({ social_description: e.target.value })} /></div>
              <ImageField label="Social sharing image" value={f.social_image_url} onChange={(u) => set({ social_image_url: u })} onError={setError} />
            </>
          )}

          {section === 'links' && (
            <>
              <div>
                <label className={labelClass}>Related services (internal links shown under the article)</label>
                <div className="flex flex-wrap gap-2">
                  {services.map((s) => {
                    const on = f.related_service_ids.includes(s.id);
                    return <button key={s.id} type="button" aria-pressed={on} onClick={() => set({ related_service_ids: on ? f.related_service_ids.filter((x) => x !== s.id) : [...f.related_service_ids, s.id] })} className={`px-3 py-1.5 rounded-lg text-sm font-semibold border ${on ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'}`}>{s.title}</button>;
                  })}
                </div>
              </div>
              <p className="text-sm font-bold text-gray-700">Article call to action (optional — leave empty to use the magazine default)</p>
              <div><label className={labelClass}>CTA heading</label><input className={inputClass} maxLength={200} value={f.cta_heading || ''} onChange={(e) => set({ cta_heading: e.target.value })} /></div>
              <div><label className={labelClass}>CTA text</label><textarea className={inputClass} rows={2} maxLength={1500} value={f.cta_text || ''} onChange={(e) => set({ cta_text: e.target.value })} /></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label className={labelClass}>Button text</label><input className={inputClass} maxLength={80} value={f.cta_button_text || ''} onChange={(e) => set({ cta_button_text: e.target.value })} /></div>
                <div><label className={labelClass}>Button link</label><input className={inputClass} maxLength={500} value={f.cta_button_link || ''} onChange={(e) => set({ cta_button_link: e.target.value })} placeholder="/#booking" /></div>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-3 p-5 border-t border-gray-200">
          <button type="button" onClick={() => save()} disabled={saving} className="flex-1 min-w-[140px] bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2">
            {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} {saving ? 'Saving…' : 'Save'}
          </button>
          {f.status !== 'published' && <button type="button" onClick={() => save('published')} disabled={saving} className="flex-1 min-w-[140px] bg-yellow-400 hover:bg-yellow-500 disabled:opacity-50 text-gray-900 font-bold py-3 rounded-lg">Save & Publish</button>}
          <button type="button" onClick={() => setPreview(true)} className="flex-1 min-w-[120px] bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-3 rounded-lg flex items-center justify-center gap-2"><Eye size={18} /> Preview</button>
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 bg-black/70 z-[60] overflow-y-auto p-4" onClick={() => setPreview(false)}>
          <div className="bg-white rounded-2xl max-w-3xl mx-auto my-6 p-6 sm:p-10" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-4">
              <span className="text-xs font-bold uppercase bg-yellow-100 text-yellow-800 px-2 py-1 rounded">Preview — not saved</span>
              <button onClick={() => setPreview(false)} aria-label="Close preview" className="p-1 hover:bg-gray-100 rounded"><X size={22} /></button>
            </div>
            <h1 className="text-3xl font-bold text-gray-900 mb-3">{f.title || 'Untitled'}</h1>
            {f.intro && <p className="text-lg text-gray-600 mb-4">{f.intro}</p>}
            {f.featured_image_url && <img src={imgSrc(f.featured_image_url, 1200)} alt={f.featured_image_alt || ''} className="w-full rounded-xl mb-6" />}
            <div className="article-body" dangerouslySetInnerHTML={{ __html: f.content }} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                       */
/* ------------------------------------------------------------------ */
export default function AdminMagazine() {
  const [tab, setTab] = useState<Tab>('articles');
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<MagazineSettings | null>(null);
  const [categories, setCategories] = useState<MagazineCategory[]>([]);
  const [articles, setArticles] = useState<MagazineListItem[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editing, setEditing] = useState<ArticleForm | null>(null);
  const [catForm, setCatForm] = useState<(Partial<MagazineCategory> & { id?: string }) | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const notify = (type: 'success' | 'error', text: string) => setMessage({ type, text });

  useEffect(() => {
    load();
    api.services.getAll(false).then(({ data }) => data && setServices(data));
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(t);
  }, [message]);

  const load = async () => {
    const { data, error } = await api.magazine.adminOverview();
    if (error) notify('error', error.message);
    if (data) {
      setSettings(data.settings);
      setCategories(data.categories);
      setArticles(data.articles);
    }
    setLoading(false);
  };

  const openArticle = async (id: string) => {
    const { data, error } = await api.magazine.getArticleAdmin(id);
    if (error || !data) return notify('error', error?.message || 'Could not load the article.');
    setEditing({ ...data, slugTouched: true, category_ids: data.category_ids || [], publish_at: data.publish_at });
  };

  const patch = async (a: MagazineListItem, p: { status?: 'draft' | 'published'; is_featured?: boolean; show_on_home?: boolean }, okText: string) => {
    const { error } = await api.magazine.patchArticle(a.id, p);
    if (error) notify('error', error.message);
    else { notify('success', okText); load(); }
  };

  const move = async (index: number, to: number) => {
    if (to < 0 || to >= articles.length) return;
    const list = [...articles];
    const [m] = list.splice(index, 1);
    list.splice(to, 0, m);
    setArticles(list);
    const { error } = await api.magazine.reorderArticles(list.map((a) => a.id));
    if (error) { notify('error', error.message); load(); } else notify('success', 'Article order saved.');
  };

  const duplicate = async (a: MagazineListItem) => {
    const { data, error } = await api.magazine.duplicateArticle(a.id);
    if (error || !data) return notify('error', error?.message || 'Could not duplicate.');
    notify('success', `Created a draft copy of "${a.title}".`);
    load();
  };

  const remove = async (a: MagazineListItem) => {
    if (!confirm(`Delete the article "${a.title}"? This cannot be undone.`)) return;
    const { error } = await api.magazine.deleteArticle(a.id);
    if (error) notify('error', error.message);
    else { notify('success', 'Article deleted.'); load(); }
  };

  const saveCategory = async () => {
    if (!catForm?.name?.trim()) return notify('error', 'Category name is required.');
    const { error } = await api.magazine.saveCategory(catForm, catForm.id);
    if (error) return notify('error', error.message);
    notify('success', 'Category saved.');
    setCatForm(null);
    load();
  };

  const deleteCategory = async (c: MagazineCategory) => {
    if (!confirm(`Delete the category "${c.name}"?`)) return;
    const { error } = await api.magazine.deleteCategory(c.id);
    if (error) notify('error', error.message);
    else { notify('success', 'Category deleted.'); load(); }
  };

  const moveCategory = async (index: number, to: number) => {
    if (to < 0 || to >= categories.length) return;
    const list = [...categories];
    const [m] = list.splice(index, 1);
    list.splice(to, 0, m);
    setCategories(list);
    const { error } = await api.magazine.reorderCategories(list.map((c) => c.id));
    if (error) { notify('error', error.message); load(); }
  };

  const saveSettings = async () => {
    if (!settings) return;
    setSavingSettings(true);
    const { data, error } = await api.magazine.saveSettings(settings);
    setSavingSettings(false);
    if (error) notify('error', error.message);
    else { if (data) setSettings(data); notify('success', 'Magazine settings saved. Changes are live on the website.'); }
  };

  const statusBadge = (a: MagazineListItem) => {
    if (a.status === 'draft') return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800">Draft</span>;
    if (a.publish_at && new Date(a.publish_at) > new Date()) return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">Scheduled {new Date(a.publish_at).toLocaleDateString()}</span>;
    return <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-800">Published</span>;
  };

  const setS = (patchObj: Partial<MagazineSettings>) => setSettings((s) => (s ? { ...s, ...patchObj } : s));

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-800 mb-2">Magazine Management</h1>
          <p className="text-gray-600">Climate-Smart Gardening magazine: articles, categories and homepage section</p>
        </div>
        {tab === 'articles' && <button onClick={() => setEditing(blankArticle())} className="inline-flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold px-5 py-3 rounded-xl shadow"><Plus size={20} /> New Article</button>}
        {tab === 'categories' && <button onClick={() => setCatForm({ name: '', description: '', image_url: null, is_visible: true })} className="inline-flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold px-5 py-3 rounded-xl shadow"><Plus size={20} /> New Category</button>}
      </div>

      {message && (
        <div className={`mb-6 p-4 rounded-xl flex items-center gap-3 border ${message.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-700'}`} role="status">
          {message.type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />}<span className="text-sm font-medium">{message.text}</span>
        </div>
      )}

      <div className="flex gap-1 mb-4 border-b border-gray-200">
        {([['articles', 'Articles'], ['categories', 'Categories'], ['settings', 'Section & CTA']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`px-5 py-2.5 font-bold text-sm rounded-t-lg ${tab === id ? 'bg-white text-green-700 border border-b-white border-gray-200 -mb-px' : 'text-gray-500 hover:text-gray-800'}`}>{label}</button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center"><div className="w-8 h-8 border-4 border-green-200 border-t-green-600 rounded-full animate-spin mx-auto mb-2"></div><p className="text-gray-600">Loading…</p></div>
      ) : (
        <>
          {tab === 'articles' && (
            <div className="bg-white rounded-2xl shadow-lg divide-y divide-gray-100">
              {articles.length === 0 && <p className="p-10 text-center text-gray-600">No articles yet.</p>}
              {articles.map((a, i) => (
                <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="w-20 h-14 rounded-lg bg-gray-100 overflow-hidden flex-shrink-0">{a.featured_image_url && <img src={imgSrc(a.featured_image_url, 200)} alt="" className="w-full h-full object-cover" loading="lazy" />}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-gray-800 truncate">{a.title}</h3>{statusBadge(a)}{a.is_featured && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-yellow-400 text-gray-900 flex items-center gap-1"><Star size={11} fill="currentColor" /> Featured</span>}{!a.show_on_home && <span className="text-xs text-gray-500">Not on homepage</span>}</div>
                    <p className="text-xs text-gray-500 mt-0.5">/magazine/{a.slug} · {(a.category_ids || []).map((id) => categories.find((c) => c.id === id)?.name).filter(Boolean).join(', ') || 'No category'}</p>
                  </div>
                  <div className="flex items-center gap-0.5 flex-wrap">
                    <button onClick={() => move(i, i - 1)} disabled={i === 0} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 disabled:opacity-30" aria-label="Move up"><ArrowUp size={17} /></button>
                    <button onClick={() => move(i, i + 1)} disabled={i === articles.length - 1} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 disabled:opacity-30" aria-label="Move down"><ArrowDown size={17} /></button>
                    <button onClick={() => patch(a, { is_featured: !a.is_featured }, a.is_featured ? 'Article is no longer featured.' : 'Article is now the featured article.')} className={`p-2 rounded-lg hover:bg-yellow-100 ${a.is_featured ? 'text-yellow-500' : 'text-gray-400'}`} title="Feature / unfeature"><Star size={17} fill={a.is_featured ? 'currentColor' : 'none'} /></button>
                    <button onClick={() => patch(a, { status: a.status === 'published' ? 'draft' : 'published' }, a.status === 'published' ? 'Article unpublished.' : 'Article published.')} className="p-2 rounded-lg hover:bg-blue-100 text-blue-600" title={a.status === 'published' ? 'Unpublish' : 'Publish'}>{a.status === 'published' ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                    <button onClick={() => openArticle(a.id)} className="p-2 rounded-lg hover:bg-yellow-100 text-yellow-700" title="Edit"><Pencil size={17} /></button>
                    <button onClick={() => duplicate(a)} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600" title="Duplicate"><Copy size={17} /></button>
                    <button onClick={() => remove(a)} className="p-2 rounded-lg hover:bg-red-100 text-red-600" title="Delete"><Trash2 size={17} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'categories' && (
            <div className="bg-white rounded-2xl shadow-lg divide-y divide-gray-100">
              {categories.length === 0 && <p className="p-10 text-center text-gray-600">No categories yet.</p>}
              {categories.map((c, i) => (
                <div key={c.id} className="p-4 flex items-center gap-3">
                  <div className="w-14 h-14 rounded-lg bg-gray-100 overflow-hidden flex-shrink-0">{c.image_url && <img src={imgSrc(c.image_url, 150)} alt="" className="w-full h-full object-cover" />}</div>
                  <div className="flex-1 min-w-0"><h3 className="font-bold text-gray-800">{c.name} {!c.is_visible && <span className="text-xs font-bold bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full ml-1">Hidden</span>}</h3><p className="text-xs text-gray-500 truncate">{c.description} · {c.article_count ?? 0} article(s)</p></div>
                  <button onClick={() => moveCategory(i, i - 1)} disabled={i === 0} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30" aria-label="Move up"><ArrowUp size={17} /></button>
                  <button onClick={() => moveCategory(i, i + 1)} disabled={i === categories.length - 1} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30" aria-label="Move down"><ArrowDown size={17} /></button>
                  <button onClick={() => setCatForm(c)} className="p-2 rounded-lg hover:bg-yellow-100 text-yellow-700" title="Edit"><Pencil size={17} /></button>
                  <button onClick={() => deleteCategory(c)} className="p-2 rounded-lg hover:bg-red-100 text-red-600" title="Delete"><Trash2 size={17} /></button>
                </div>
              ))}
            </div>
          )}

          {tab === 'settings' && settings && (
            <div className="bg-white rounded-2xl shadow-lg p-6 space-y-5">
              <label className="flex items-center gap-3 cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-green-600" checked={settings.is_visible} onChange={(e) => setS({ is_visible: e.target.checked })} /><span className="font-bold text-gray-800">Show the magazine section on the homepage</span></label>
              <div><label className={labelClass}>Main heading</label><input className={inputClass} maxLength={200} value={settings.heading} onChange={(e) => setS({ heading: e.target.value })} /></div>
              <div><label className={labelClass}>Supporting headline</label><input className={inputClass} maxLength={250} value={settings.headline} onChange={(e) => setS({ headline: e.target.value })} /></div>
              <div><label className={labelClass}>Introduction</label><textarea className={inputClass} rows={3} maxLength={1500} value={settings.intro} onChange={(e) => setS({ intro: e.target.value })} /></div>
              <ImageField label="Section image (optional)" value={settings.section_image_url} onChange={(u) => setS({ section_image_url: u })} onError={(m) => notify('error', m)} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label className={labelClass}>Articles shown on the homepage (1–12)</label><input type="number" min={1} max={12} className={inputClass} value={settings.home_count} onChange={(e) => setS({ home_count: Number(e.target.value) })} /></div>
                <div><label className={labelClass}>“Read more” button text</label><input className={inputClass} maxLength={40} value={settings.read_more_text} onChange={(e) => setS({ read_more_text: e.target.value })} /></div>
              </div>
              <div>
                <p className={labelClass}>Show the section on</p>
                <div className="flex flex-wrap gap-5">
                  {([['show_on_desktop', 'Desktop'], ['show_on_tablet', 'Tablet'], ['show_on_mobile', 'Mobile']] as const).map(([k, l]) => (
                    <label key={k} className="flex items-center gap-2 cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-green-600" checked={settings[k]} onChange={(e) => setS({ [k]: e.target.checked } as any)} /><span className="text-sm font-semibold text-gray-700">{l}</span></label>
                  ))}
                </div>
              </div>
              <hr />
              <label className="flex items-center gap-3 cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-green-600" checked={settings.cta_visible} onChange={(e) => setS({ cta_visible: e.target.checked })} /><span className="font-bold text-gray-800">Show the call-to-action block</span></label>
              <div><label className={labelClass}>CTA heading</label><input className={inputClass} maxLength={200} value={settings.cta_heading} onChange={(e) => setS({ cta_heading: e.target.value })} /></div>
              <div><label className={labelClass}>CTA text</label><textarea className={inputClass} rows={3} maxLength={1500} value={settings.cta_text} onChange={(e) => setS({ cta_text: e.target.value })} /></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label className={labelClass}>Primary button text</label><input className={inputClass} maxLength={80} value={settings.cta_primary_text} onChange={(e) => setS({ cta_primary_text: e.target.value })} /></div>
                <div><label className={labelClass}>Primary button link</label><input className={inputClass} maxLength={500} value={settings.cta_primary_link} onChange={(e) => setS({ cta_primary_link: e.target.value })} /></div>
                <div><label className={labelClass}>Secondary button text</label><input className={inputClass} maxLength={80} value={settings.cta_secondary_text} onChange={(e) => setS({ cta_secondary_text: e.target.value })} /></div>
                <div><label className={labelClass}>Secondary button link</label><input className={inputClass} maxLength={500} value={settings.cta_secondary_link} onChange={(e) => setS({ cta_secondary_link: e.target.value })} /></div>
              </div>
              <button onClick={saveSettings} disabled={savingSettings} className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-bold px-6 py-3 rounded-lg">{savingSettings ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} Save settings</button>
            </div>
          )}
        </>
      )}

      {editing && (
        <ArticleEditor
          initial={editing}
          categories={categories}
          services={services}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); notify('success', msg); load(); }}
        />
      )}

      {catForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between"><h2 className="text-xl font-bold text-gray-800">{catForm.id ? 'Edit Category' : 'New Category'}</h2><button onClick={() => setCatForm(null)} aria-label="Close" className="p-2 hover:bg-gray-100 rounded-lg"><X size={22} /></button></div>
            <div><label className={labelClass}>Name *</label><input className={inputClass} maxLength={120} value={catForm.name || ''} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} /></div>
            <div><label className={labelClass}>Description</label><textarea className={inputClass} rows={3} maxLength={1000} value={catForm.description || ''} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} /></div>
            <ImageField label="Category image" value={catForm.image_url || null} onChange={(u) => setCatForm({ ...catForm, image_url: u })} onError={(m) => notify('error', m)} />
            <label className="flex items-center gap-3 cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-green-600" checked={catForm.is_visible !== false} onChange={(e) => setCatForm({ ...catForm, is_visible: e.target.checked })} /><span className="text-sm font-semibold text-gray-700">Visible on the website</span></label>
            <div className="flex gap-3 pt-2"><button onClick={saveCategory} className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-lg">Save</button><button onClick={() => setCatForm(null)} className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold py-3 rounded-lg">Cancel</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
