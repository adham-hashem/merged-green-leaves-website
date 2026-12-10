import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, ArrowDown, ArrowUp, CheckCircle, Eye, EyeOff, GripVertical, ImagePlus, Loader2,
  Pencil, Plus, RefreshCw, Save, Star, Trash2, X,
} from 'lucide-react';
import { api, getMediaUrl, Service, WorkItem, WorksSettings } from '../../lib/api';
import { compressImage } from '../../lib/imageCompression';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

interface DraftImage {
  key: string;
  id?: string;
  preview: string;
  file?: File;
  isMain: boolean;
  alt: string;
  caption: string;
  progress?: number;
  error?: string;
}

interface FormState {
  workId: string | null;
  title: string;
  description: string;
  categories: string[];
  isPublished: boolean;
  images: DraftImage[];
  removedIds: string[];
}

const emptyForm = (): FormState => ({ workId: null, title: '', description: '', categories: [], isPublished: true, images: [], removedIds: [] });

let keyCounter = 0;
const nextKey = () => `w-${Date.now()}-${keyCounter++}`;

// Resolves seeded static paths ("/works/x.webp") as well as uploaded Supabase URLs
const previewUrl = (url: string, width: number) => (url.startsWith('/') ? url : getMediaUrl(url, width));

export default function AdminWorks() {
  const [works, setWorks] = useState<WorkItem[]>([]);
  const [settings, setSettings] = useState<WorksSettings>({ page_title: '', page_intro: '' });
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [formError, setFormError] = useState('');
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragWork, setDragWork] = useState<string | null>(null);
  const [customCategory, setCustomCategory] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replaceKey, setReplaceKey] = useState<string | null>(null);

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
    setLoading(true);
    const { data, error } = await api.works.adminGetAll();
    if (error) setMessage({ type: 'error', text: error.message });
    if (data) {
      setWorks(data.projects);
      setSettings(data.settings);
    }
    setLoading(false);
  };

  /* ---------------- page text ---------------- */
  const saveSettings = async () => {
    setSavingSettings(true);
    const { error } = await api.works.saveSettings(settings);
    setSavingSettings(false);
    setMessage(error ? { type: 'error', text: error.message } : { type: 'success', text: 'Page title and introduction saved.' });
  };

  /* ---------------- project list actions ---------------- */
  const persistOrder = async (list: WorkItem[]) => {
    setWorks(list);
    const { error } = await api.works.reorderProjects(list.map((w) => w.id));
    if (error) {
      setMessage({ type: 'error', text: error.message });
      load();
    } else setMessage({ type: 'success', text: 'Project order saved.' });
  };

  const moveWork = (from: number, to: number) => {
    if (to < 0 || to >= works.length || from === to) return;
    const list = [...works];
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    persistOrder(list);
  };

  const toggleVisibility = async (w: WorkItem) => {
    const { error } = await api.works.update(w.id, {
      title: w.title, description: w.description || '', categories: w.categories, is_published: !w.is_published,
    });
    if (error) setMessage({ type: 'error', text: error.message });
    else {
      setMessage({ type: 'success', text: `"${w.title}" is now ${w.is_published ? 'hidden' : 'visible'} on the Our Works page.` });
      load();
    }
  };

  const deleteWork = async (w: WorkItem) => {
    if (!confirm(`Delete "${w.title}" and all of its images? This cannot be undone.`)) return;
    const { error } = await api.works.delete(w.id);
    if (error) setMessage({ type: 'error', text: error.message });
    else {
      setMessage({ type: 'success', text: `"${w.title}" was deleted.` });
      load();
    }
  };

  /* ---------------- form ---------------- */
  const revokePreviews = (images: DraftImage[]) =>
    images.forEach((img) => img.file && img.preview.startsWith('blob:') && URL.revokeObjectURL(img.preview));

  const closeForm = () => {
    if (form) revokePreviews(form.images);
    setForm(null);
    setFormError('');
    setCustomCategory('');
  };

  const openEdit = (w: WorkItem) => {
    setFormError('');
    setForm({
      workId: w.id,
      title: w.title,
      description: w.description || '',
      categories: w.categories || [],
      isPublished: w.is_published,
      removedIds: [],
      images: w.images.map((img) => ({
        key: img.id, id: img.id, preview: previewUrl(img.image_url, 400), isMain: img.is_main_image,
        alt: img.alt_text || '', caption: img.caption || '',
      })),
    });
  };

  const validateFile = (file: File): string | null => {
    if (!ALLOWED_TYPES.includes(file.type)) return `"${file.name}" is not a JPG, PNG or WebP image.`;
    if (file.size > MAX_ORIGINAL_BYTES) return `"${file.name}" is larger than 20MB.`;
    return null;
  };

  const optimise = async (file: File): Promise<File> => {
    const optimised = await compressImage(file, 1800, 0.82);
    if (optimised.size > MAX_UPLOAD_BYTES) throw new Error(`"${file.name}" is still larger than 4MB after optimisation. Please use a smaller image.`);
    return optimised;
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || !form) return;
    const errors: string[] = [];
    const added: DraftImage[] = [];
    for (const file of Array.from(fileList)) {
      const problem = validateFile(file);
      if (problem) { errors.push(problem); continue; }
      try {
        const optimised = await optimise(file);
        added.push({ key: nextKey(), preview: URL.createObjectURL(optimised), file: optimised, isMain: false, alt: '', caption: '' });
      } catch (err: any) {
        errors.push(err.message);
      }
    }
    setFormError(errors.join(' '));
    setForm((prev) => {
      if (!prev) return prev;
      const images = [...prev.images, ...added];
      if (images.length > 0 && !images.some((i) => i.isMain)) images[0] = { ...images[0], isMain: true };
      return { ...prev, images };
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleReplaceSelected = async (fileList: FileList | null) => {
    const key = replaceKey;
    setReplaceKey(null);
    if (replaceInputRef.current) replaceInputRef.current.value = '';
    if (!fileList?.[0] || !key) return;
    const problem = validateFile(fileList[0]);
    if (problem) { setFormError(problem); return; }
    try {
      const optimised = await optimise(fileList[0]);
      setFormError('');
      setForm((prev) => prev && {
        ...prev,
        images: prev.images.map((img) => {
          if (img.key !== key) return img;
          if (img.file) URL.revokeObjectURL(img.preview);
          return { ...img, file: optimised, preview: URL.createObjectURL(optimised) };
        }),
      });
    } catch (err: any) {
      setFormError(err.message);
    }
  };

  const removeImage = (key: string) =>
    setForm((prev) => {
      if (!prev) return prev;
      const target = prev.images.find((i) => i.key === key);
      if (!target) return prev;
      if (target.file) URL.revokeObjectURL(target.preview);
      const images = prev.images.filter((i) => i.key !== key);
      if (target.isMain && images.length > 0) images[0] = { ...images[0], isMain: true };
      return { ...prev, images, removedIds: target.id ? [...prev.removedIds, target.id] : prev.removedIds };
    });

  const setMain = (key: string) => setForm((prev) => prev && { ...prev, images: prev.images.map((i) => ({ ...i, isMain: i.key === key })) });
  const patchImage = (key: string, patch: Partial<DraftImage>) =>
    setForm((prev) => prev && { ...prev, images: prev.images.map((i) => (i.key === key ? { ...i, ...patch } : i)) });

  const moveImage = (from: number, to: number) =>
    setForm((prev) => {
      if (!prev || to < 0 || to >= prev.images.length || from === to) return prev;
      const images = [...prev.images];
      const [moved] = images.splice(from, 1);
      images.splice(to, 0, moved);
      return { ...prev, images };
    });

  const toggleCategory = (name: string) =>
    setForm((prev) => prev && {
      ...prev,
      categories: prev.categories.includes(name) ? prev.categories.filter((c) => c !== name) : [...prev.categories, name],
    });

  const addCustomCategory = () => {
    const name = customCategory.trim();
    if (!name || !form) return;
    if (name.length > 60) return setFormError('Category names are limited to 60 characters.');
    if (!form.categories.includes(name)) setForm({ ...form, categories: [...form.categories, name] });
    setCustomCategory('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormError('');
    if (!form.title.trim()) return setFormError('Project title is required.');
    if (form.images.length === 0) return setFormError('Please add at least one image.');

    setSaving(true);
    let workId = form.workId;
    try {
      if (!workId) {
        const { data, error } = await api.works.create({ title: form.title.trim(), description: form.description.trim(), categories: form.categories });
        if (error || !data) throw new Error(error?.message || 'Could not create the project.');
        workId = data.id;
        setForm((prev) => prev && { ...prev, workId: data.id });
      }

      for (const imageId of form.removedIds) {
        const { error } = await api.works.deleteImage(workId, imageId);
        if (error) throw new Error(error.message);
      }
      setForm((prev) => prev && { ...prev, removedIds: [] });

      const finalIds: Record<string, string> = {};
      for (const img of form.images) {
        if (img.id && !img.file) { finalIds[img.key] = img.id; continue; }
        if (!img.file) continue;
        const setProgress = (progress: number, error?: string) => patchImage(img.key, { progress, error });
        setProgress(0);
        const { data, error } = await api.works.uploadImage(workId, img.file, (p) => setProgress(p), img.id);
        if (error || !data) {
          setProgress(0, error?.message || 'Upload failed');
          throw new Error(`Upload failed for one image: ${error?.message || 'unknown error'}`);
        }
        finalIds[img.key] = data.id;
        patchImage(img.key, { id: data.id, file: undefined, progress: 100, error: undefined });
      }

      const mainKey = form.images.find((i) => i.isMain)?.key || form.images[0].key;
      const mainRes = await api.works.setMainImage(workId, finalIds[mainKey]);
      if (mainRes.error) throw new Error(mainRes.error.message);
      const orderRes = await api.works.reorderImages(workId, form.images.map((i) => finalIds[i.key]));
      if (orderRes.error) throw new Error(orderRes.error.message);

      for (const img of form.images) {
        const metaRes = await api.works.updateImageMeta(workId, finalIds[img.key], { alt_text: img.alt.trim(), caption: img.caption.trim() });
        if (metaRes.error) throw new Error(metaRes.error.message);
      }

      const { error: updateError } = await api.works.update(workId, {
        title: form.title.trim(), description: form.description.trim(), categories: form.categories, is_published: form.isPublished,
      });
      if (updateError) throw new Error(updateError.message);

      setMessage({ type: 'success', text: `Project "${form.title.trim()}" saved successfully.` });
      closeForm();
      load();
    } catch (err: any) {
      setFormError(err.message || 'Saving failed. Please try again.');
      if (workId) load();
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-600 focus:outline-none';
  const categoryOptions = Array.from(new Set([...services.map((s) => s.title), ...(form?.categories || [])]));

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-800 mb-2">Our Works Management</h1>
          <p className="text-gray-600">Everything shown on the public “Our Works” page</p>
        </div>
        <button
          onClick={() => { setFormError(''); setForm(emptyForm()); }}
          className="inline-flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold px-5 py-3 rounded-xl shadow transition-colors"
        >
          <Plus size={20} /> Add New Project
        </button>
      </div>

      {message && (
        <div className={`mb-6 p-4 rounded-xl flex items-center gap-3 border ${message.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-700'}`} role="status">
          {message.type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />}
          <span className="text-sm font-medium">{message.text}</span>
        </div>
      )}

      {/* Page title + introduction */}
      <div className="bg-white rounded-2xl shadow-lg p-6 mb-6">
        <h2 className="text-lg font-bold text-gray-800 mb-4">Page title & introduction</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2" htmlFor="works-title">Main page title</label>
            <input id="works-title" type="text" maxLength={200} value={settings.page_title} onChange={(e) => setSettings({ ...settings, page_title: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2" htmlFor="works-intro">Introduction / description</label>
            <textarea id="works-intro" rows={3} maxLength={1500} value={settings.page_intro} onChange={(e) => setSettings({ ...settings, page_intro: e.target.value })} className={inputClass} />
          </div>
          <button onClick={saveSettings} disabled={savingSettings} className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-bold px-5 py-2.5 rounded-lg">
            {savingSettings ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} Save page text
          </button>
        </div>
      </div>

      {/* Projects */}
      <div className="bg-white rounded-2xl shadow-lg p-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-bold text-gray-800">Projects ({works.length})</h2>
          <button onClick={load} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600" title="Refresh" aria-label="Refresh projects"><RefreshCw size={18} /></button>
        </div>
        <p className="text-xs text-gray-500 mb-5">Drag cards (or use the arrows) to set the order shown on the public page. Hidden projects are not shown publicly.</p>

        {loading ? (
          <div className="py-12 text-center">
            <div className="w-8 h-8 border-4 border-green-200 border-t-green-600 rounded-full animate-spin mx-auto mb-2"></div>
            <p className="text-gray-600">Loading projects...</p>
          </div>
        ) : works.length === 0 ? (
          <div className="py-12 text-center text-gray-600">No projects yet. Click “Add New Project”.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {works.map((w, index) => {
              const cover = w.images.find((i) => i.is_main_image) || w.images[0];
              return (
                <div
                  key={w.id}
                  draggable
                  onDragStart={() => setDragWork(w.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragWork) moveWork(works.findIndex((x) => x.id === dragWork), index);
                    setDragWork(null);
                  }}
                  onDragEnd={() => setDragWork(null)}
                  className={`border border-gray-200 rounded-2xl overflow-hidden flex flex-col ${dragWork === w.id ? 'opacity-40' : ''}`}
                >
                  <div className="relative aspect-[4/3] bg-gray-100">
                    {cover ? <img src={previewUrl(cover.image_url, 500)} alt={cover.alt_text || w.title} loading="lazy" draggable={false} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-gray-400 text-sm">No images</div>}
                    <span className="absolute top-3 left-3 bg-black/60 text-white text-xs font-bold px-2 py-1 rounded-full">#{index + 1}</span>
                    <span className={`absolute top-3 right-3 text-xs font-bold px-2.5 py-1 rounded-full ${w.is_published ? 'bg-green-600 text-white' : 'bg-yellow-400 text-gray-900'}`}>{w.is_published ? 'Visible' : 'Hidden'}</span>
                    <span className="absolute bottom-3 right-3 text-xs font-semibold px-2.5 py-1 rounded-full bg-black/60 text-white">{w.images.length} photo{w.images.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="p-4 flex-1">
                    <h3 className="font-bold text-gray-800">{w.title}</h3>
                    {w.categories.length > 0 && <p className="text-xs font-semibold text-green-700 mt-0.5">{w.categories.join(' · ')}</p>}
                    {w.description && <p className="text-sm text-gray-600 mt-2 line-clamp-2">{w.description}</p>}
                  </div>
                  <div className="flex items-center gap-1 px-3 py-2 border-t border-gray-100 bg-gray-50">
                    <span className="p-2 text-gray-400 cursor-grab" aria-hidden="true"><GripVertical size={18} /></span>
                    <button onClick={() => moveWork(index, index - 1)} disabled={index === 0} className="p-2 rounded-lg hover:bg-gray-200 text-gray-600 disabled:opacity-30" aria-label="Move earlier"><ArrowUp size={18} /></button>
                    <button onClick={() => moveWork(index, index + 1)} disabled={index === works.length - 1} className="p-2 rounded-lg hover:bg-gray-200 text-gray-600 disabled:opacity-30" aria-label="Move later"><ArrowDown size={18} /></button>
                    <button onClick={() => openEdit(w)} className="p-2 rounded-lg hover:bg-yellow-100 text-yellow-700" title="Edit project"><Pencil size={18} /></button>
                    <button onClick={() => toggleVisibility(w)} className="p-2 rounded-lg hover:bg-blue-100 text-blue-600" title={w.is_published ? 'Hide from public page' : 'Show on public page'}>{w.is_published ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                    <button onClick={() => deleteWork(w)} className="p-2 rounded-lg hover:bg-red-100 text-red-600 ml-auto" title="Delete project"><Trash2 size={18} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/50 flex items-start justify-center p-4 z-50 overflow-y-auto">
          <form onSubmit={handleSave} className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl my-8">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-2xl font-bold text-gray-800">{form.workId ? 'Edit Project' : 'Add New Project'}</h2>
              <button type="button" onClick={closeForm} disabled={saving} className="p-2 hover:bg-gray-100 rounded-lg disabled:opacity-50" aria-label="Close"><X size={24} /></button>
            </div>

            <div className="p-6 space-y-5">
              {formError && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 font-medium flex gap-2">
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5" /> <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Project Title *</label>
                <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={150} required className={inputClass} />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Project Description</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} maxLength={2000} className={inputClass} />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Related services / categories</label>
                <div className="flex flex-wrap gap-2">
                  {categoryOptions.map((name) => {
                    const on = form.categories.includes(name);
                    return (
                      <button key={name} type="button" onClick={() => toggleCategory(name)} aria-pressed={on}
                        className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition-colors ${on ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
                        {name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2 mt-3">
                  <input type="text" value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomCategory(); } }} placeholder="Add another category…" maxLength={60} className={`${inputClass} !py-2`} />
                  <button type="button" onClick={addCustomCategory} className="px-4 rounded-lg bg-gray-100 hover:bg-gray-200 font-semibold text-sm">Add</button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Visibility</label>
                <div className="flex gap-3">
                  {[true, false].map((v) => (
                    <label key={String(v)} className={`flex-1 text-center cursor-pointer px-4 py-2.5 rounded-lg border-2 font-semibold text-sm transition-colors ${form.isPublished === v ? (v ? 'border-green-600 bg-green-50 text-green-700' : 'border-yellow-400 bg-yellow-50 text-yellow-800') : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                      <input type="radio" name="work-visibility" className="sr-only" checked={form.isPublished === v} onChange={() => setForm({ ...form, isPublished: v })} />
                      {v ? 'Published (visible)' : 'Hidden'}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-semibold text-gray-700">Project Images * ({form.images.length})</label>
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={saving} className="inline-flex items-center gap-2 text-sm font-bold text-green-700 hover:text-green-800 disabled:opacity-50">
                    <ImagePlus size={18} /> Add images
                  </button>
                </div>
                <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => handleFilesSelected(e.target.files)} />
                <input ref={replaceInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleReplaceSelected(e.target.files)} />

                {form.images.length === 0 ? (
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="w-full border-2 border-dashed border-gray-300 hover:border-green-500 rounded-xl p-8 text-center text-gray-500 transition-colors">
                    <ImagePlus size={32} className="mx-auto mb-2" />
                    <span className="block text-sm font-medium">Click to choose images from your device</span>
                    <span className="block text-xs mt-1">JPG, PNG or WebP · images are optimised automatically</span>
                  </button>
                ) : (
                  <>
                    <p className="text-xs text-gray-500 mb-3">Drag images (or use the arrows) to reorder. The star marks the main / cover image.</p>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {form.images.map((img, index) => (
                        <li
                          key={img.key}
                          draggable={!saving}
                          onDragStart={() => setDragKey(img.key)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => { if (dragKey) moveImage(form.images.findIndex((i) => i.key === dragKey), index); setDragKey(null); }}
                          onDragEnd={() => setDragKey(null)}
                          className={`relative rounded-xl overflow-hidden border-2 bg-gray-50 ${img.isMain ? 'border-green-600' : 'border-gray-200'} ${dragKey === img.key ? 'opacity-40' : ''}`}
                        >
                          <div className="relative">
                            <img src={img.preview} alt={img.alt || `Project image ${index + 1}`} className="w-full aspect-[4/3] object-cover" draggable={false} />
                            <span className="absolute top-1.5 left-1.5 bg-black/60 text-white rounded p-0.5 cursor-grab" aria-hidden="true"><GripVertical size={16} /></span>
                            {img.isMain && <span className="absolute top-1.5 right-1.5 bg-green-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">MAIN</span>}
                            {img.file && img.progress === undefined && <span className="absolute bottom-1.5 left-1.5 bg-yellow-400 text-gray-900 text-[10px] font-bold px-2 py-0.5 rounded-full">{img.id ? 'Replacement' : 'New'}</span>}
                            {img.progress !== undefined && img.progress < 100 && (
                              <div className="absolute inset-x-0 bottom-1.5 px-2"><div className="h-2 bg-white/70 rounded-full overflow-hidden"><div className="h-full bg-green-600 transition-all" style={{ width: `${img.progress}%` }} /></div></div>
                            )}
                            {img.error && <p className="absolute inset-x-0 bottom-0 bg-red-600 text-white text-[10px] px-2 py-0.5">{img.error}</p>}
                          </div>
                          <div className="p-2 space-y-1.5 bg-white">
                            <input type="text" value={img.alt} onChange={(e) => patchImage(img.key, { alt: e.target.value })} placeholder="Alt text (describe the image)" maxLength={255} className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md focus:ring-1 focus:ring-green-600 focus:outline-none" />
                            <input type="text" value={img.caption} onChange={(e) => patchImage(img.key, { caption: e.target.value })} placeholder="Caption (optional)" maxLength={255} className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md focus:ring-1 focus:ring-green-600 focus:outline-none" />
                          </div>
                          <div className="flex items-center justify-between px-1.5 py-1 bg-white border-t border-gray-100">
                            <button type="button" onClick={() => setMain(img.key)} disabled={saving} className={`p-1 rounded ${img.isMain ? 'text-yellow-500' : 'text-gray-400 hover:text-yellow-500'}`} title="Set as main image" aria-label="Set as main image"><Star size={16} fill={img.isMain ? 'currentColor' : 'none'} /></button>
                            <button type="button" onClick={() => moveImage(index, index - 1)} disabled={saving || index === 0} className="p-1 text-gray-500 hover:text-gray-800 disabled:opacity-30" aria-label="Move earlier"><ArrowUp size={16} /></button>
                            <button type="button" onClick={() => moveImage(index, index + 1)} disabled={saving || index === form.images.length - 1} className="p-1 text-gray-500 hover:text-gray-800 disabled:opacity-30" aria-label="Move later"><ArrowDown size={16} /></button>
                            <button type="button" onClick={() => { setReplaceKey(img.key); replaceInputRef.current?.click(); }} disabled={saving} className="p-1 text-gray-500 hover:text-blue-600" title="Replace image" aria-label="Replace image"><RefreshCw size={16} /></button>
                            <button type="button" onClick={() => removeImage(img.key)} disabled={saving} className="p-1 text-gray-500 hover:text-red-600" title="Delete image" aria-label="Delete image"><Trash2 size={16} /></button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>

            <div className="flex gap-3 p-6 border-t border-gray-200">
              <button type="submit" disabled={saving} className="flex-1 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-bold py-3 rounded-lg transition-all flex items-center justify-center gap-2">
                {saving && <Loader2 size={20} className="animate-spin" />}
                {saving ? 'Saving & uploading...' : form.workId ? 'Save Changes' : 'Create Project'}
              </button>
              <button type="button" onClick={closeForm} disabled={saving} className="flex-1 bg-gray-200 hover:bg-gray-300 disabled:opacity-50 text-gray-800 font-bold py-3 rounded-lg transition-all">Cancel</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
