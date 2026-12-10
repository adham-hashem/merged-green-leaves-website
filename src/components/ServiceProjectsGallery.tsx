import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Images, X } from 'lucide-react';
import { api, getMediaUrl, ServiceProject } from '../lib/api';

/** <img> that falls back to the original (untransformed) URL if the optimised one fails. */
function GalleryImage({ src, width, alt, className, eager }: { src: string; width: number; alt: string; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      src={failed ? src : getMediaUrl(src, width)}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
      draggable={false}
    />
  );
}

function Lightbox({
  project,
  startIndex,
  onClose,
}: {
  project: ServiceProject;
  startIndex: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(startIndex);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const total = project.images.length;

  const go = (delta: number) => setIndex((i) => (i + delta + total) % total);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  // Warm the neighbouring images so navigation feels instant
  useEffect(() => {
    [index + 1, index - 1].forEach((i) => {
      const img = project.images[(i + total) % total];
      if (img) new Image().src = getMediaUrl(img.image_url, 1600);
    });
  }, [index, project.images, total]);

  const current = project.images[index];

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/95 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`${project.title} photo viewer`}
      onClick={onClose}
    >
      <div className="flex items-center justify-between px-4 py-3 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="min-w-0">
          <p className="font-semibold truncate">{project.title}</p>
          <p className="text-xs text-gray-300">
            {index + 1} / {total}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          aria-label="Close image viewer"
        >
          <X size={24} />
        </button>
      </div>

      <div
        className="flex-1 min-h-0 flex items-center justify-center px-2 sm:px-16 relative"
        onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchStartX === null) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          if (Math.abs(dx) > 50 && total > 1) go(dx < 0 ? 1 : -1);
          setTouchStartX(null);
        }}
      >
        {total > 1 && (
          <button
            onClick={(e) => { e.stopPropagation(); go(-1); }}
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors"
            aria-label="Previous image"
          >
            <ChevronLeft size={28} />
          </button>
        )}
        <GalleryImage
          key={current.id}
          src={current.image_url}
          width={1600}
          alt={`${project.title} - photo ${index + 1} of ${total}`}
          eager
          className="max-h-full max-w-full object-contain select-none"
        />
        {total > 1 && (
          <button
            onClick={(e) => { e.stopPropagation(); go(1); }}
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors"
            aria-label="Next image"
          >
            <ChevronRight size={28} />
          </button>
        )}
      </div>

      {total > 1 && (
        <div className="flex items-center justify-center gap-6 py-4 text-white sm:hidden" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => go(-1)} className="p-3 rounded-full bg-white/10 active:bg-white/25" aria-label="Previous image">
            <ChevronLeft size={24} />
          </button>
          <span className="text-sm">{index + 1} / {total}</span>
          <button onClick={() => go(1)} className="p-3 rounded-full bg-white/10 active:bg-white/25" aria-label="Next image">
            <ChevronRight size={24} />
          </button>
        </div>
      )}
    </div>
  );
}

function ProjectCard({ project, onOpen }: { project: ServiceProject; onOpen: (index: number) => void }) {
  // Each card keeps its own index, so navigation can never leak into another project
  const [index, setIndex] = useState(0);
  const total = project.images.length;
  const current = project.images[index];

  return (
    <article className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col hover:shadow-lg transition-shadow duration-300">
      <button
        type="button"
        onClick={() => onOpen(index)}
        className="relative block w-full aspect-[4/3] bg-gray-100 overflow-hidden group"
        aria-label={`Open ${project.title} photos`}
      >
        <GalleryImage
          key={current.id}
          src={current.image_url}
          width={640}
          alt={`${project.title}${project.service_title ? ` - ${project.service_title} project in Cambridge` : ''}`}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {total > 1 && (
          <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 bg-black/60 text-white text-xs font-semibold px-2.5 py-1 rounded-full backdrop-blur">
            <Images size={14} />
            {total} photos
          </span>
        )}
      </button>

      {total > 1 && (
        <div className="flex items-center justify-between px-3 py-2 bg-gray-50 border-t border-gray-100">
          <button
            type="button"
            onClick={() => setIndex((i) => (i - 1 + total) % total)}
            className="p-1.5 rounded-full text-green-700 hover:bg-green-100 transition-colors"
            aria-label={`Previous image of ${project.title}`}
          >
            <ChevronLeft size={20} />
          </button>
          <span className="text-xs font-medium text-gray-500 tabular-nums">
            {index + 1} / {total}
          </span>
          <button
            type="button"
            onClick={() => setIndex((i) => (i + 1) % total)}
            className="p-1.5 rounded-full text-green-700 hover:bg-green-100 transition-colors"
            aria-label={`Next image of ${project.title}`}
          >
            <ChevronRight size={20} />
          </button>
        </div>
      )}

      <div className="p-4">
        <h3 className="font-bold text-gray-800">{project.title}</h3>
        {project.description && <p className="text-sm text-gray-600 mt-1 line-clamp-2">{project.description}</p>}
      </div>
    </article>
  );
}

export default function ServiceProjectsGallery({ serviceId }: { serviceId: string }) {
  const [projects, setProjects] = useState<ServiceProject[]>([]);
  const [lightbox, setLightbox] = useState<{ project: ServiceProject; index: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setProjects([]);
    api.serviceProjects
      .getPublishedForService(serviceId)
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data)) setProjects(data.filter((p) => p.images?.length > 0));
      })
      .catch(() => { /* gallery is optional; stay hidden on errors */ });
    return () => { cancelled = true; };
  }, [serviceId]);

  // No published projects -> render nothing (no empty container)
  if (projects.length === 0) return null;

  return (
    <section className="mt-10 pt-8 border-t border-green-100" aria-labelledby="recent-projects-heading">
      <div className="flex items-center gap-3 mb-6">
        <Images className="text-green-600" size={26} />
        <h2 id="recent-projects-heading" className="text-2xl sm:text-3xl font-bold text-gray-800">
          Our Recent Projects
        </h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {projects.map((project) => (
          <ProjectCard key={project.id} project={project} onOpen={(index) => setLightbox({ project, index })} />
        ))}
      </div>
      {lightbox && <Lightbox project={lightbox.project} startIndex={lightbox.index} onClose={() => setLightbox(null)} />}
    </section>
  );
}
