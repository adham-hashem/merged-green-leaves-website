/*
  # Service project galleries + booking referral tracking

  Additive only: nothing is dropped or rewritten. The Express API (api/index.ts)
  also runs these statements idempotently on start-up (initDb), so applying this
  file manually is optional.

  1. New tables
     - projects (id, service_id -> services, title, description, status draft|published, created_at, updated_at)
     - project_images (id, project_id -> projects, image_url, storage_path, is_main_image, display_order, created_at)
  2. bookings: referral_source, referral_friend_name, referral_friend_email, referral_other_details (all nullable)
  3. Storage: public bucket "project-images" (created on first upload by the API using the service-role key).
     Public read, writes only through the authenticated admin API.
*/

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

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_source VARCHAR(50);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_friend_name VARCHAR(150);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_friend_email VARCHAR(150);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS referral_other_details VARCHAR(500);
