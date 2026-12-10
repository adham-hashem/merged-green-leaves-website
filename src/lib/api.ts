let rawApiUrl = import.meta.env.VITE_API_URL 
  || (typeof window !== 'undefined' 
      ? (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'
          ? window.location.origin 
          : '')
      : '');

// Auto-correct domain-only URLs (e.g., green-leaves.runasp.net) to use https://
if (rawApiUrl && !rawApiUrl.startsWith('http://') && !rawApiUrl.startsWith('https://')) {
  rawApiUrl = `https://${rawApiUrl}`;
}

export const API_URL = rawApiUrl;

export const getMediaUrl = (url: string | undefined | null, width?: number): string => {
  if (!url) return '';
  
  let finalUrl = url;
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    // Normalize path with leading slash
    let formattedUrl = url.startsWith('/') ? url : `/${url}`;
    finalUrl = `${API_URL}${formattedUrl}`;
  }
  
  // If it is a Supabase storage URL, we can optimize it dynamically!
  if (finalUrl.includes('supabase.co/storage/v1/object/public/')) {
    const pathPart = finalUrl.split('?')[0];
    const extension = pathPart.substring(pathPart.lastIndexOf('.')).toLowerCase();
    const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.heic', '.tiff', '.bmp', '.gif'];
    
    if (IMAGE_EXTENSIONS.includes(extension)) {
      // Convert object/public/ to render/image/public/
      const optimizedUrl = finalUrl.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/');
      const cleanUrl = optimizedUrl.split('?')[0];
      const targetWidth = width || 800; // default optimized width
      return `${cleanUrl}?width=${targetWidth}&quality=80`;
    }
  }
  
  return finalUrl;
};

// Entity Interfaces
// Entity Interfaces
export interface Service {
  id: string;
  title: string;
  description: string;
  icon_name: string;
  display_order: number;
  is_active: boolean;
  image_url?: string | null;
  content?: string;
  created_at?: string;
}

export interface Booking {
  id: string;
  full_name: string;
  phone_number: string;
  email: string;
  address: string;
  service: string;
  budget: string;
  notes?: string;
  image_url?: string | null;
  status: 'pending' | 'contacted' | 'completed';
  created_at?: string;
  referral_source?: string | null;
  referral_friend_name?: string | null;
  referral_friend_email?: string | null;
  referral_other_details?: string | null;
}

export const REFERRAL_SOURCES = [
  'Google Search',
  'Facebook',
  'Instagram',
  'TikTok',
  'Website',
  'Friend / Referral',
  'Recommendation',
  'Other',
] as const;

export interface ProjectImage {
  id: string;
  project_id: string;
  image_url: string;
  is_main_image: boolean;
  display_order: number;
  created_at?: string;
}

export interface ServiceProject {
  id: string;
  service_id: string;
  service_title?: string;
  title: string;
  description?: string | null;
  status: 'draft' | 'published';
  created_at?: string;
  updated_at?: string;
  images: ProjectImage[];
}

export interface BudgetOption {
  id: string;
  value: string;
  display_order: number;
  is_active: boolean;
  created_at?: string;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  before_image_url: string;
  after_image_url: string;
  before_video_url?: string;
  after_video_url?: string;
  media_type: string;
  created_at: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  booking_id?: string | null;
  is_read: boolean;
  created_at: string;
}

interface ApiResponse<T> {
  data: T | null;
  error: { message: string } | null;
}

// Helpers to get headers
function getHeaders(includeContentType = true): HeadersInit {
  const headers: HeadersInit = {};
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  const token = localStorage.getItem('cam_auth_token');
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function handleResponse<T>(response: Response): Promise<ApiResponse<T>> {
  try {
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return { 
        data: null, 
        error: { message: errorData.message || `API error with status ${response.status}` } 
      };
    }

    if (response.status === 204) {
      return { data: {} as T, error: null };
    }

    const data = await response.json();
    return { data, error: null };
  } catch (err: any) {
    return { data: null, error: { message: err.message || 'Unknown network error' } };
  }
}

/** Single-file upload with progress (admin). */
function xhrUpload<T>(method: 'POST' | 'PUT', url: string, file: File, onProgress?: (percent: number) => void): Promise<ApiResponse<T>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    const token = localStorage.getItem('cam_auth_token');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => resolve({ data: null, error: { message: 'Network error while uploading.' } });
    xhr.onload = () => {
      let body: any = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON error body */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve({ data: body, error: null });
      else resolve({ data: null, error: { message: body.message || `Upload failed (status ${xhr.status}).` } });
    };
    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export interface WorksSettings { page_title: string; page_intro: string }
export interface WorkImage { id: string; image_url: string; alt_text: string | null; caption: string | null; is_main_image: boolean; display_order: number }
export interface WorkItem { id: string; title: string; description: string | null; categories: string[]; is_published: boolean; display_order: number; images: WorkImage[] }

export interface MagazineCategory { id: string; name: string; slug: string; description: string | null; image_url: string | null; is_visible: boolean; display_order: number; article_count?: number }
export interface MagazineSettings {
  is_visible: boolean; heading: string; headline: string; intro: string; section_image_url: string | null; home_count: number;
  read_more_text: string; show_on_mobile: boolean; show_on_tablet: boolean; show_on_desktop: boolean; cta_visible: boolean;
  cta_heading: string; cta_text: string; cta_primary_text: string; cta_primary_link: string; cta_secondary_text: string; cta_secondary_link: string;
}
export interface MagazineArticle {
  id: string; slug: string; title: string; intro: string | null; content: string;
  featured_image_url: string | null; featured_image_alt: string | null; featured_image_caption: string | null;
  status: 'draft' | 'published'; publish_at: string | null; is_featured: boolean; show_on_home: boolean; display_order: number;
  seo_title: string | null; meta_description: string | null; focus_keyword: string | null; keywords: string | null;
  social_title: string | null; social_description: string | null; social_image_url: string | null;
  related_service_ids: string[]; cta_heading: string | null; cta_text: string | null; cta_button_text: string | null; cta_button_link: string | null;
  categories?: { id: string; name: string; slug: string }[]; category_ids?: string[]; updated_at?: string;
}
export interface MagazineListItem {
  id: string; slug: string; title: string; intro: string | null; status: 'draft' | 'published'; publish_at: string | null;
  is_featured: boolean; show_on_home: boolean; display_order: number; featured_image_url: string | null; updated_at: string; category_ids: string[];
}
export interface MagazineOverview { settings: MagazineSettings; categories: MagazineCategory[]; articles: MagazineListItem[] }
export interface MagazineHome { settings: Partial<MagazineSettings>; articles: MagazineArticle[] }
export interface MagazineArticleResponse {
  article: MagazineArticle;
  services: { id: string; title: string }[];
  more: { slug: string; title: string; intro: string | null; featured_image_url: string | null; featured_image_alt: string | null }[];
  settings: Partial<MagazineSettings>;
}

export const api = {
  // Authentication services
  auth: {
    async getSession() {
      const token = localStorage.getItem('cam_auth_token');
      const email = localStorage.getItem('cam_auth_email');
      if (token && email) {
        const session = { user: { email }, token };
        return { data: { session }, error: null };
      }
      return { data: { session: null }, error: null };
    },

    async signInWithPassword({ email, password }: any) {
      try {
        const response = await fetch(`${API_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          return { data: null, error: { message: errorData.message || 'Login failed.' } };
        }

        const data = await response.json();
        
        localStorage.setItem('cam_auth_token', data.token);
        localStorage.setItem('cam_auth_email', data.email);

        const session = { user: { email: data.email }, token: data.token };
        return { data: { user: session.user, session }, error: null };
      } catch (error: any) {
        return { data: null, error: { message: error.message } };
      }
    },

    async signOut() {
      localStorage.removeItem('cam_auth_token');
      localStorage.removeItem('cam_auth_email');
      return { error: null };
    }
  },

  // Services CRUD
  services: {
    async getAll(activeOnly = false): Promise<ApiResponse<Service[]>> {
      const endpoint = `${API_URL}/api/services${activeOnly ? '?activeOnly=true' : ''}`;
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<Service[]>(response);
    },

    async getById(id: string): Promise<ApiResponse<Service>> {
      const response = await fetch(`${API_URL}/api/services/${id}`, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<Service>(response);
    },

    async create(service: Partial<Service>): Promise<ApiResponse<Service>> {
      const response = await fetch(`${API_URL}/api/services`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(service)
      });
      return handleResponse<Service>(response);
    },

    async update(id: string, service: Partial<Service>): Promise<ApiResponse<Service>> {
      const response = await fetch(`${API_URL}/api/services/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(service)
      });
      return handleResponse<Service>(response);
    },

    async delete(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/services/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      return handleResponse<void>(response);
    }
  },

  // Bookings CRUD
  bookings: {
    async getAll(page?: number, pageSize?: number, status?: string): Promise<ApiResponse<any>> {
      const params = new URLSearchParams();
      if (page) params.append('page', page.toString());
      if (pageSize) params.append('pageSize', pageSize.toString());
      if (status) params.append('status', status);
      
      const queryString = params.toString();
      const url = queryString ? `${API_URL}/api/bookings?${queryString}` : `${API_URL}/api/bookings`;
      const response = await fetch(url, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<any>(response);
    },

    async getStats(): Promise<ApiResponse<any>> {
      const response = await fetch(`${API_URL}/api/bookings/stats`, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<any>(response);
    },

    async getById(id: string): Promise<ApiResponse<Booking>> {
      const response = await fetch(`${API_URL}/api/bookings/${id}`, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<Booking>(response);
    },

    async create(booking: Partial<Booking>): Promise<ApiResponse<Booking>> {
      const response = await fetch(`${API_URL}/api/bookings`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(booking)
      });
      return handleResponse<Booking>(response);
    },

    async update(id: string, booking: Partial<Booking>): Promise<ApiResponse<Booking>> {
      const response = await fetch(`${API_URL}/api/bookings/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(booking)
      });
      return handleResponse<Booking>(response);
    },

    async updateStatus(id: string, status: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/bookings/${id}/status`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(status)
      });
      return handleResponse<void>(response);
    },

    async delete(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/bookings/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      return handleResponse<void>(response);
    },

    /** Downloads the PDF of ONE booking (admin only) and triggers a browser download. */
    async downloadPdf(id: string): Promise<{ error: { message: string } | null }> {
      try {
        const response = await fetch(`${API_URL}/api/bookings/${id}/pdf`, {
          method: 'GET',
          headers: getHeaders(false)
        });
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          return { error: { message: errorData.message || `PDF download failed (status ${response.status})` } };
        }
        const blob = await response.blob();
        const disposition = response.headers.get('Content-Disposition') || '';
        const match = /filename="?([^";]+)"?/i.exec(disposition);
        const filename = match ? match[1] : `booking-${id}.pdf`;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return { error: null };
      } catch (err: any) {
        return { error: { message: err.message || 'PDF download failed' } };
      }
    }
  },

  // Service project galleries
  serviceProjects: {
    /** Public: published projects of one service only. */
    async getPublishedForService(serviceId: string): Promise<ApiResponse<ServiceProject[]>> {
      const response = await fetch(`${API_URL}/api/services/${serviceId}/projects`);
      return handleResponse<ServiceProject[]>(response);
    },

    // ---- Admin ----
    async adminGetAll(serviceId?: string): Promise<ApiResponse<ServiceProject[]>> {
      const qs = serviceId ? `?serviceId=${encodeURIComponent(serviceId)}` : '';
      const response = await fetch(`${API_URL}/api/admin/projects${qs}`, { headers: getHeaders() });
      return handleResponse<ServiceProject[]>(response);
    },
    async adminGet(id: string): Promise<ApiResponse<ServiceProject>> {
      const response = await fetch(`${API_URL}/api/admin/projects/${id}`, { headers: getHeaders() });
      return handleResponse<ServiceProject>(response);
    },
    async create(project: { service_id: string; title: string; description?: string }): Promise<ApiResponse<ServiceProject>> {
      const response = await fetch(`${API_URL}/api/admin/projects`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(project)
      });
      return handleResponse<ServiceProject>(response);
    },
    async update(id: string, project: { service_id: string; title: string; description?: string; status: 'draft' | 'published' }): Promise<ApiResponse<ServiceProject>> {
      const response = await fetch(`${API_URL}/api/admin/projects/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(project)
      });
      return handleResponse<ServiceProject>(response);
    },
    async delete(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/projects/${id}`, { method: 'DELETE', headers: getHeaders() });
      return handleResponse<void>(response);
    },
    async setMainImage(projectId: string, imageId: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/projects/${projectId}/images/${imageId}/main`, { method: 'PUT', headers: getHeaders() });
      return handleResponse<void>(response);
    },
    async reorderImages(projectId: string, order: string[]): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/projects/${projectId}/images-order`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({ order })
      });
      return handleResponse<void>(response);
    },
    async deleteImage(projectId: string, imageId: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/projects/${projectId}/images/${imageId}`, { method: 'DELETE', headers: getHeaders() });
      return handleResponse<void>(response);
    },

    /** Uploads one image (POST) or replaces an existing one (PUT) with progress reporting. */
    uploadImage(
      projectId: string,
      file: File,
      onProgress?: (percent: number) => void,
      replaceImageId?: string
    ): Promise<ApiResponse<{ id: string; image_url: string; is_main_image?: boolean }>> {
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        const url = replaceImageId
          ? `${API_URL}/api/admin/projects/${projectId}/images/${replaceImageId}/file`
          : `${API_URL}/api/admin/projects/${projectId}/images`;
        xhr.open(replaceImageId ? 'PUT' : 'POST', url);
        const token = localStorage.getItem('cam_auth_token');
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onerror = () => resolve({ data: null, error: { message: 'Network error while uploading.' } });
        xhr.onload = () => {
          let body: any = {};
          try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON error body */ }
          if (xhr.status >= 200 && xhr.status < 300) resolve({ data: body, error: null });
          else resolve({ data: null, error: { message: body.message || `Upload failed (status ${xhr.status}).` } });
        };
        const formData = new FormData();
        formData.append('file', file);
        xhr.send(formData);
      });
    }
  },

  // Our Works page (admin-managed)
  works: {
    /** Public: page text + published projects in the admin-chosen order. */
    async getPublic(): Promise<ApiResponse<{ settings: WorksSettings; projects: WorkItem[] }>> {
      const response = await fetch(`${API_URL}/api/works`);
      return handleResponse<{ settings: WorksSettings; projects: WorkItem[] }>(response);
    },
    async adminGetAll(): Promise<ApiResponse<{ settings: WorksSettings; projects: WorkItem[] }>> {
      const response = await fetch(`${API_URL}/api/admin/works`, { headers: getHeaders() });
      return handleResponse<{ settings: WorksSettings; projects: WorkItem[] }>(response);
    },
    async saveSettings(settings: WorksSettings): Promise<ApiResponse<WorksSettings>> {
      const response = await fetch(`${API_URL}/api/admin/works/settings`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(settings) });
      return handleResponse<WorksSettings>(response);
    },
    async reorderProjects(order: string[]): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/works-order`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify({ order }) });
      return handleResponse<void>(response);
    },
    async create(p: { title: string; description?: string; categories: string[] }): Promise<ApiResponse<WorkItem>> {
      const response = await fetch(`${API_URL}/api/admin/works`, { method: 'POST', headers: getHeaders(), body: JSON.stringify(p) });
      return handleResponse<WorkItem>(response);
    },
    async update(id: string, p: { title: string; description?: string; categories: string[]; is_published: boolean }): Promise<ApiResponse<WorkItem>> {
      const response = await fetch(`${API_URL}/api/admin/works/${id}`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(p) });
      return handleResponse<WorkItem>(response);
    },
    async delete(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/works/${id}`, { method: 'DELETE', headers: getHeaders() });
      return handleResponse<void>(response);
    },
    async setMainImage(id: string, imageId: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/works/${id}/images/${imageId}/main`, { method: 'PUT', headers: getHeaders() });
      return handleResponse<void>(response);
    },
    async reorderImages(id: string, order: string[]): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/works/${id}/images-order`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify({ order }) });
      return handleResponse<void>(response);
    },
    async updateImageMeta(id: string, imageId: string, meta: { alt_text: string; caption: string }): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/works/${id}/images/${imageId}`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(meta) });
      return handleResponse<void>(response);
    },
    async deleteImage(id: string, imageId: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/works/${id}/images/${imageId}`, { method: 'DELETE', headers: getHeaders() });
      return handleResponse<void>(response);
    },
    uploadImage(id: string, file: File, onProgress?: (percent: number) => void, replaceImageId?: string) {
      const url = replaceImageId ? `${API_URL}/api/admin/works/${id}/images/${replaceImageId}/file` : `${API_URL}/api/admin/works/${id}/images`;
      return xhrUpload<{ id: string; image_url: string }>(replaceImageId ? 'PUT' : 'POST', url, file, onProgress);
    },
  },

  // Climate-smart gardening magazine
  magazine: {
    async getHome(): Promise<ApiResponse<MagazineHome>> {
      const response = await fetch(`${API_URL}/api/magazine/home`);
      return handleResponse<MagazineHome>(response);
    },
    async getArticle(slug: string): Promise<ApiResponse<MagazineArticleResponse>> {
      const response = await fetch(`${API_URL}/api/magazine/articles/${encodeURIComponent(slug)}`);
      return handleResponse<MagazineArticleResponse>(response);
    },
    async adminOverview(): Promise<ApiResponse<MagazineOverview>> {
      const response = await fetch(`${API_URL}/api/admin/magazine`, { headers: getHeaders() });
      return handleResponse<MagazineOverview>(response);
    },
    async saveSettings(s: Partial<MagazineSettings>): Promise<ApiResponse<MagazineSettings>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/settings`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(s) });
      return handleResponse<MagazineSettings>(response);
    },
    async getArticleAdmin(id: string): Promise<ApiResponse<MagazineArticle>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/articles/${id}`, { headers: getHeaders() });
      return handleResponse<MagazineArticle>(response);
    },
    async createArticle(a: Partial<MagazineArticle>): Promise<ApiResponse<MagazineArticle>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/articles`, { method: 'POST', headers: getHeaders(), body: JSON.stringify(a) });
      return handleResponse<MagazineArticle>(response);
    },
    async updateArticle(id: string, a: Partial<MagazineArticle>): Promise<ApiResponse<MagazineArticle>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/articles/${id}`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(a) });
      return handleResponse<MagazineArticle>(response);
    },
    async patchArticle(id: string, patch: { status?: 'draft' | 'published'; is_featured?: boolean; show_on_home?: boolean }): Promise<ApiResponse<MagazineArticle>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/articles/${id}`, { method: 'PATCH', headers: getHeaders(), body: JSON.stringify(patch) });
      return handleResponse<MagazineArticle>(response);
    },
    async duplicateArticle(id: string): Promise<ApiResponse<MagazineArticle>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/articles/${id}/duplicate`, { method: 'POST', headers: getHeaders() });
      return handleResponse<MagazineArticle>(response);
    },
    async deleteArticle(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/articles/${id}`, { method: 'DELETE', headers: getHeaders() });
      return handleResponse<void>(response);
    },
    async reorderArticles(order: string[]): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/articles-order`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify({ order }) });
      return handleResponse<void>(response);
    },
    async saveCategory(c: Partial<MagazineCategory>, id?: string): Promise<ApiResponse<MagazineCategory>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/categories${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', headers: getHeaders(), body: JSON.stringify(c) });
      return handleResponse<MagazineCategory>(response);
    },
    async deleteCategory(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/categories/${id}`, { method: 'DELETE', headers: getHeaders() });
      return handleResponse<void>(response);
    },
    async reorderCategories(order: string[]): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/admin/magazine/categories-order`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify({ order }) });
      return handleResponse<void>(response);
    },
    uploadImage(file: File, onProgress?: (percent: number) => void) {
      return xhrUpload<{ image_url: string }>('POST', `${API_URL}/api/admin/magazine/upload`, file, onProgress);
    },
  },

  // Before & After Projects CRUD
  projects: {
    async getAll(page?: number, pageSize?: number, mediaType?: string): Promise<ApiResponse<any>> {
      const params = new URLSearchParams();
      if (page) params.append('page', page.toString());
      if (pageSize) params.append('pageSize', pageSize.toString());
      if (mediaType) params.append('mediaType', mediaType);
      
      const queryString = params.toString();
      const url = queryString ? `${API_URL}/api/beforeafterprojects?${queryString}` : `${API_URL}/api/beforeafterprojects`;
      const response = await fetch(url, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<any>(response);
    },

    async create(project: Partial<Project>): Promise<ApiResponse<Project>> {
      const response = await fetch(`${API_URL}/api/beforeafterprojects`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(project)
      });
      return handleResponse<Project>(response);
    },

    async update(id: string, project: Partial<Project>): Promise<ApiResponse<Project>> {
      const response = await fetch(`${API_URL}/api/beforeafterprojects/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(project)
      });
      return handleResponse<Project>(response);
    },

    async delete(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/beforeafterprojects/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      return handleResponse<void>(response);
    }
  },

  // Notifications CRUD
  notifications: {
    async getAll(limit = 20, page?: number, pageSize?: number): Promise<ApiResponse<any>> {
      const url = page && pageSize
        ? `${API_URL}/api/notifications?page=${page}&pageSize=${pageSize}`
        : `${API_URL}/api/notifications?limit=${limit}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<any>(response);
    },

    async markRead(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/notifications/${id}/read`, {
        method: 'PATCH',
        headers: getHeaders()
      });
      return handleResponse<void>(response);
    },

    async markAllRead(): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/notifications/read-all`, {
        method: 'POST',
        headers: getHeaders()
      });
      return handleResponse<void>(response);
    },

    async delete(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/notifications/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      return handleResponse<void>(response);
    }
  },

  // Budgets CRUD
  budgets: {
    async getAll(activeOnly = false): Promise<ApiResponse<BudgetOption[]>> {
      const endpoint = `${API_URL}/api/budgets${activeOnly ? '?activeOnly=true' : ''}`;
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: getHeaders()
      });
      return handleResponse<BudgetOption[]>(response);
    },
    async create(budget: Partial<BudgetOption>): Promise<ApiResponse<BudgetOption>> {
      const response = await fetch(`${API_URL}/api/budgets`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(budget)
      });
      return handleResponse<BudgetOption>(response);
    },
    async update(id: string, budget: Partial<BudgetOption>): Promise<ApiResponse<BudgetOption>> {
      const response = await fetch(`${API_URL}/api/budgets/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(budget)
      });
      return handleResponse<BudgetOption>(response);
    },
    async delete(id: string): Promise<ApiResponse<void>> {
      const response = await fetch(`${API_URL}/api/budgets/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      return handleResponse<void>(response);
    }
  },

  // File uploads
  storage: {
    async upload(bucket: string, file: File, filePath?: string): Promise<ApiResponse<{ path: string }>> {
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('bucket', bucket);
        if (filePath) {
          formData.append('path', filePath);
        }

        const headers = getHeaders(false) as Record<string, string>;

        const response = await fetch(`${API_URL}/api/upload`, {
          method: 'POST',
          headers,
          body: formData
        });

        if (!response.ok) {
          const errorText = await response.text();
          return { data: null, error: { message: errorText || `Upload failed with status: ${response.status}` } };
        }

        const result = await response.json();
        return { data: { path: result.public_url || result.publicUrl }, error: null };
      } catch (error: any) {
        return { data: null, error: { message: error.message } };
      }
    },

    getPublicUrl(bucket: string, filePath: string): string {
      if (!filePath) return '';
      if (filePath.startsWith('http://') || filePath.startsWith('https://')) return filePath;
      
      const formattedPath = filePath.startsWith('/') ? filePath : `/${filePath}`;
      if (formattedPath.startsWith('/uploads/') || formattedPath.startsWith('/upload/')) {
        return `${API_URL}${formattedPath}`;
      }
      return `${API_URL}/upload/${bucket}${formattedPath}`;
    }
  }
};
