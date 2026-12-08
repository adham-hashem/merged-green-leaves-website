import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, ArrowDown, ArrowUp, CheckCircle, Eye, EyeOff, GripVertical, ImagePlus, Loader2,
  Pencil, Plus, RefreshCw, Star, Trash2, X,
} from 'lucide-react';
import { api, getMediaUrl, Service, ServiceProject } from '../../lib/api';
import { compressImage } from '../../lib/imageCompression';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024; // before optimisation
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // after optimisation (server limit)

interface DraftImage {
  key: string;
  /** Present for images that already exist on the server */
  id?: string;
  preview: string;
  /** New file to upload (new image) or replacement file (existing image) */
  file?: File;
  isMain: boolean;
  progress?: number;
  error?: string;
}

interface FormState {
  projectId: string | null; // set once the project exists on the server
  title: string;
  service_id: string;
  description: string;
  status: 'draft' | 'published';
  images: DraftImage[];
  removedIds: string[];
}

const emptyForm = (serviceId = ''): FormState => ({
  projectId: null,
  title: '',
  service_id: serviceId,
  description: '',
  status: 'published',
  images: [],
  removedIds: [],
});

let keyCounter = 0;
const nextKey = () => `img-${Date.now()}-${keyCounter++}`;

export default function AdminProjects() {
  const [projects, setProjects] = useState<ServiceProject[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterService, setFilterService] = useState('all');
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [formError, setFormError] = useState('');
  const [dragKey, setDragKey] = useState<string | null>(null);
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
    const { data, error } = await api.serviceProjects.adminGetAll();
    if (error) setMessage({ type: 'error', text: error.message });
    setProjects(data || []);
    setLoading(false);
  };

  const revokePreviews = (images: DraftImage[]) =>
    images.forEach((img) => img.file && img.preview.startsWith('blob:') && URL.revokeObjectURL(img.preview));

  const closeForm = () => {
    if (form) revokePreviews(form.images);
    setForm(null);
    setFormError('');
  };

  const openCreate = () => {
    setFormError('');
    setForm(emptyForm(filterService !== 'all' ? filterService : ''));
  };

  const openEdit = (project: ServiceProject) => {
    setFormError('');
    setForm({
      projectId: project.id,
      title: project.title,
      service_id: project.service_id,
      description: project.description || '',
      status: project.status,
      removedIds: [],
      images: project.images.map((img) => ({
        key: img.id,
        id: img.id,
        preview: getMediaUrl(img.image_url, 400),
        isMain: img.is_main_image,
      })),
    });
  };

  /* ---------------- image selection ---------------- */

  const validateFile = (file: File): string | null => {
    if (!ALLOWED_TYPES.includes(file.type)) return `"${file.name}" is not a JPG, PNG or WebP image.`;
    if (file.size > MAX_ORIGINAL_BYTES) return `"${file.name}" is larger than 20MB.`;
    return null;
  };

  const optimise = async (file: File): Promise<File> => {
    const optimised = await compressImage(file, 1800, 0.82);
    if (optimised.size > MAX_UPLOAD_BYTES) {
      throw new Error(`"${file.name}" is still larger than 4MB after optimisation. Please use a smaller image.`);
    }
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
        added.push({ key: nextKey(), preview: URL.createObjectURL(optimised), file: optimised, isMain: false });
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
    const file = fileList[0];
    const problem = validateFile(file);
    if (problem) { setFormError(problem); return; }
    try {
      const optimised = await optimise(file);
      setFormError('');
      setForm((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          images: prev.images.map((img) => {
            if (img.key !== key) return img;
            if (img.file) URL.revokeObjectURL(img.preview);
            return { ...img, file: optimised, preview: URL.createObjectURL(optimised) };
          }),
        };
      });
    } catch (err: any) {
      setFormError(err.message);
    }
  };

  const removeImage = (key: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      const target = prev.images.find((i) => i.key === key);
      if (!target) return prev;
      if (target.file) URL.revokeObjectURL(target.preview);
      const images = prev.images.filter((i) => i.key !== key);
      if (target.isMain && images.length > 0) images[0] = { ...images[0], isMain: true };
      return { ...prev, images, removedIds: target.id ? [...prev.removedIds, target.id] : prev.removedIds };
    });
  };

  const setMain = (key: string) =>
    setForm((prev) => prev && { ...prev, images: prev.images.map((i) => ({ ...i, isMain: i.key === key })) });

  const moveImage = (from: number, to: number) =>
    setForm((prev) => {
      if (!prev || to < 0 || to >= prev.images.length || from === to) return prev;
      const images = [...prev.images];
      const [moved] = images.splice(from, 1);
      images.splice(to, 0, moved);
      return { ...prev, images };
    });

  /* ---------------- save ---------------- */

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormError('');
    if (!form.title.trim()) return setFormError('Project title is required.');
    if (!form.service_id) return setFormError('Please choose the related service.');
    if (form.images.length === 0) return setFormError('Please add at least one image.');

    setSaving(true);
    let projectId = form.projectId;
    try {
      // 1. Create the project (as a draft) if it does not exist yet
      if (!projectId) {
        const { data, error } = await api.serviceProjects.create({
          service_id: form.service_id,
          title: form.title.trim(),
          description: form.description.trim(),
        });
        if (error || !data) throw new Error(error?.message || 'Could not create the project.');
        projectId = data.id;
        setForm((prev) => prev && { ...prev, projectId: data.id });
      }

      // 2. Delete removed images
      for (const imageId of form.removedIds) {
        const { error } = await api.serviceProjects.deleteImage(projectId, imageId);
        if (error) throw new Error(error.message);
      }
      setForm((prev) => prev && { ...prev, removedIds: [] });

      // 3. Upload new images / replace existing ones, one at a time with progress
      const finalIds: Record<string, string> = {};
      for (const img of form.images) {
        if (img.id && !img.file) { finalIds[img.key] = img.id; continue; }
        if (!img.file) continue;
        const setProgress = (progress: number, error?: string) =>
          setForm((prev) => prev && { ...prev, images: prev.images.map((i) => (i.key === img.key ? { ...i, progress, error } : i)) });
        setProgress(0);
        const { data, error } = await api.serviceProjects.uploadImage(projectId, img.file, (p) => setProgress(p), img.id);
        if (error || !data) {
          setProgress(0, error?.message || 'Upload failed');
          throw new Error(`Upload failed for one image: ${error?.message || 'unknown error'}`);
        }
        finalIds[img.key] = data.id;
        // Mark as uploaded so a retry does not upload it twice
        setForm((prev) =>
          prev && {
            ...prev,
            images: prev.images.map((i) => (i.key === img.key ? { ...i, id: data.id, file: undefined, progress: 100, error: undefined } : i)),
          }
        );
      }

      // 4. Main image + order
      const mainKey = form.images.find((i) => i.isMain)?.key || form.images[0].key;
      const orderedIds = form.images.map((i) => finalIds[i.key]);
      const mainRes = await api.serviceProjects.setMainImage(projectId, finalIds[mainKey]);
      if (mainRes.error) throw new Error(mainRes.error.message);
      const orderRes = await api.serviceProjects.reorderImages(projectId, orderedIds);
      if (orderRes.error) throw new Error(orderRes.error.message);

      // 5. Details + status
      const { error: updateError } = await api.serviceProjects.update(projectId, {
        service_id: form.service_id,
        title: form.title.trim(),
        description: form.description.trim(),
        status: form.status,
      });
      if (updateError) throw new Error(updateError.message);

      setMessage({ type: 'success', text: `Project "${form.title.trim()}" saved successfully.` });
      closeForm();
      load();
    } catch (err: any) {
      setFormError(err.message || 'Saving failed. Please try again.');
      if (projectId) load(); // keep the list in sync with whatever was already stored
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (project: ServiceProject) => {
    const next = project.status === 'published' ? 'draft' : 'published';
    const { error } = await api.serviceProjects.update(project.id, {
      service_id: project.service_id,
      title: project.title,
      description: project.description || '',
      status: next,
    });
    if (error) setMessage({ type: 'error', text: error.message });
    else {
      setMessage({ type: 'success', text: `"${project.title}" is now ${next === 'published' ? 'published' : 'a draft'}.` });
      load();
    }
  };

  const deleteProject = async (project: ServiceProject) => {
    if (!confirm(`Delete "${project.title}" and all of its images? This cannot be undone.`)) return;
    const { error } = await api.serviceProjects.delete(project.id);
    if (error) setMessage({ type: 'error', text: error.message });
    else {
      setMessage({ type: 'success', text: `"${project.title}" was deleted.` });
      load();
    }
  };

  const visible = projects.filter((p) => filterService === 'all' || p.service_id === filterService);
  const inputClass = 'w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-600 focus:outline-none';

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-800 mb-2">Projects Management</h1>
          <p className="text-gray-600">Manage the photo galleries shown on each service page</p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold px-5 py-3 rounded-xl shadow transition-colors"
        >
          <Plus size={20} /> Add New Project
        </button>
      </div>

      {message && (
        <div
          className={`mb-6 p-4 rounded-xl flex items-center gap-3 border ${
            message.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-700'
          }`}
          role="status"
        >
          {message.type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />}
          <span className="text-sm font-medium">{message.text}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-lg p-6">
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <label className="text-sm font-semibold text-gray-700" htmlFor="project-service-filter">Service:</label>
          <select
            id="project-service-filter"
            value={filterService}
            onChange={(e) => setFilterService(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-600 focus:outline-none"
          >
            <option value="all">All services</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>
          <button onClick={load} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600" title="Refresh" aria-label="Refresh projects">
            <RefreshCw size={18} />
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center">
            <div className="w-8 h-8 border-4 border-green-200 border-t-green-600 rounded-full animate-spin mx-auto mb-2"></div>
            <p className="text-gray-600">Loading projects...</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="py-12 text-center text-gray-600">No projects yet. Click “Add New Project” to create the first one.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {visible.map((project) => {
              const cover = project.images.find((i) => i.is_main_image) || project.images[0];
              return (
                <div key={project.id} className="border border-gray-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="relative aspect-[4/3] bg-gray-100">
                    {cover ? (
                      <img src={getMediaUrl(cover.image_url, 500)} alt={project.title} loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-sm">No images</div>
                    )}
                    <span
                      className={`absolute top-3 left-3 text-xs font-bold px-2.5 py-1 rounded-full ${
                        project.status === 'published' ? 'bg-green-600 text-white' : 'bg-yellow-400 text-gray-900'
                      }`}
                    >
                      {project.status === 'published' ? 'Published' : 'Draft'}
                    </span>
                    <span className="absolute top-3 right-3 text-xs font-semibold px-2.5 py-1 rounded-full bg-black/60 text-white">
                      {project.images.length} photo{project.images.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="p-4 flex-1">
                    <h3 className="font-bold text-gray-800">{project.title}</h3>
                    <p className="text-xs font-semibold text-green-700 mt-0.5">{project.service_title}</p>
                    {project.description && <p className="text-sm text-gray-600 mt-2 line-clamp-2">{project.description}</p>}
                  </div>
                  <div className="flex items-center gap-1 px-3 py-2 border-t border-gray-100 bg-gray-50">
                    <button onClick={() => openEdit(project)} className="p-2 rounded-lg hover:bg-yellow-100 text-yellow-700" title="Edit project">
                      <Pencil size={18} />
                    </button>
                    <button
                      onClick={() => toggleStatus(project)}
                      className="p-2 rounded-lg hover:bg-blue-100 text-blue-600"
                      title={project.status === 'published' ? 'Unpublish (make draft)' : 'Publish'}
                    >
                      {project.status === 'published' ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                    <button onClick={() => deleteProject(project)} className="p-2 rounded-lg hover:bg-red-100 text-red-600 ml-auto" title="Delete project">
                      <Trash2 size={18} />
                    </button>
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
              <h2 className="text-2xl font-bold text-gray-800">{form.projectId ? 'Edit Project' : 'Add New Project'}</h2>
              <button type="button" onClick={closeForm} disabled={saving} className="p-2 hover:bg-gray-100 rounded-lg disabled:opacity-50" aria-label="Close">
                <X size={24} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {formError && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 font-medium flex gap-2">
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5" /> <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Project Title *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    maxLength={150}
                    required
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Related Service *</label>
                  <select
                    value={form.service_id}
                    onChange={(e) => setForm({ ...form, service_id: e.target.value })}
                    required
                    className={inputClass}
                  >
                    <option value="">Select a service</option>
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>{s.title}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Project Description (optional)</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  maxLength={2000}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Display Status</label>
                <div className="flex gap-3">
                  {(['published', 'draft'] as const).map((status) => (
                    <label
                      key={status}
                      className={`flex-1 text-center cursor-pointer px-4 py-2.5 rounded-lg border-2 font-semibold text-sm transition-colors ${
                        form.status === status
                          ? status === 'published' ? 'border-green-600 bg-green-50 text-green-700' : 'border-yellow-400 bg-yellow-50 text-yellow-800'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="project-status"
                        className="sr-only"
                        checked={form.status === status}
                        onChange={() => setForm({ ...form, status })}
                      />
                      {status === 'published' ? 'Published' : 'Draft (hidden)'}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-semibold text-gray-700">Project Images * ({form.images.length})</label>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={saving}
                    className="inline-flex items-center gap-2 text-sm font-bold text-green-700 hover:text-green-800 disabled:opacity-50"
                  >
                    <ImagePlus size={18} /> Add images
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                />
                <input
                  ref={replaceInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleReplaceSelected(e.target.files)}
                />

                {form.images.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full border-2 border-dashed border-gray-300 hover:border-green-500 rounded-xl p-8 text-center text-gray-500 transition-colors"
                  >
                    <ImagePlus size={32} className="mx-auto mb-2" />
                    <span className="block text-sm font-medium">Click to choose images from your device</span>
                    <span className="block text-xs mt-1">JPG, PNG or WebP · images are optimised automatically</span>
                  </button>
                ) : (
                  <>
                    <p className="text-xs text-gray-500 mb-3">
                      Drag images (or use the arrows) to reorder. The star marks the main / cover image.
                    </p>
                    <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {form.images.map((img, index) => (
                        <li
                          key={img.key}
                          draggable={!saving}
                          onDragStart={() => setDragKey(img.key)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragKey) moveImage(form.images.findIndex((i) => i.key === dragKey), index);
                            setDragKey(null);
                          }}
                          onDragEnd={() => setDragKey(null)}
                          className={`relative rounded-xl overflow-hidden border-2 bg-gray-50 ${
                            img.isMain ? 'border-green-600' : 'border-gray-200'
                          } ${dragKey === img.key ? 'opacity-40' : ''}`}
                        >
                          <img src={img.preview} alt={`Project image ${index + 1}`} className="w-full aspect-[4/3] object-cover" draggable={false} />
                          <span className="absolute top-1.5 left-1.5 bg-black/60 text-white rounded p-0.5 cursor-grab" aria-hidden="true">
                            <GripVertical size={16} />
                          </span>
                          {img.isMain && (
                            <span className="absolute top-1.5 right-1.5 bg-green-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                              MAIN
                            </span>
                          )}
                          {img.file && img.progress === undefined && (
                            <span className="absolute bottom-10 left-1.5 bg-yellow-400 text-gray-900 text-[10px] font-bold px-2 py-0.5 rounded-full">
                              {img.id ? 'Replacement' : 'New'}
                            </span>
                          )}
                          {img.progress !== undefined && img.progress < 100 && (
                            <div className="absolute inset-x-0 bottom-9 px-2">
                              <div className="h-2 bg-white/70 rounded-full overflow-hidden">
                                <div className="h-full bg-green-600 transition-all" style={{ width: `${img.progress}%` }} />
                              </div>
                            </div>
                          )}
                          {img.error && <p className="absolute inset-x-0 bottom-9 bg-red-600 text-white text-[10px] px-2 py-0.5">{img.error}</p>}
                          <div className="flex items-center justify-between px-1.5 py-1 bg-white border-t border-gray-100">
                            <button
                              type="button"
                              onClick={() => setMain(img.key)}
                              disabled={saving}
                              className={`p-1 rounded ${img.isMain ? 'text-yellow-500' : 'text-gray-400 hover:text-yellow-500'}`}
                              title="Set as main image"
                              aria-label="Set as main image"
                            >
                              <Star size={16} fill={img.isMain ? 'currentColor' : 'none'} />
                            </button>
                            <button type="button" onClick={() => moveImage(index, index - 1)} disabled={saving || index === 0} className="p-1 text-gray-500 hover:text-gray-800 disabled:opacity-30" aria-label="Move earlier">
                              <ArrowUp size={16} />
                            </button>
                            <button type="button" onClick={() => moveImage(index, index + 1)} disabled={saving || index === form.images.length - 1} className="p-1 text-gray-500 hover:text-gray-800 disabled:opacity-30" aria-label="Move later">
                              <ArrowDown size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => { setReplaceKey(img.key); replaceInputRef.current?.click(); }}
                              disabled={saving}
                              className="p-1 text-gray-500 hover:text-blue-600"
                              title="Replace image"
                              aria-label="Replace image"
                            >
                              <RefreshCw size={16} />
                            </button>
                            <button type="button" onClick={() => removeImage(img.key)} disabled={saving} className="p-1 text-gray-500 hover:text-red-600" title="Delete image" aria-label="Delete image">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>

            <div className="flex gap-3 p-6 border-t border-gray-200">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-bold py-3 rounded-lg transition-all flex items-center justify-center gap-2"
              >
                {saving && <Loader2 size={20} className="animate-spin" />}
                {saving ? 'Saving & uploading...' : form.projectId ? 'Save Changes' : 'Create Project'}
              </button>
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="flex-1 bg-gray-200 hover:bg-gray-300 disabled:opacity-50 text-gray-800 font-bold py-3 rounded-lg transition-all"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
