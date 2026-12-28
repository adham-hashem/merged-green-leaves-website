// Clean, SEO-friendly URLs for the service pages, keyed by the service's database id.
// Database records keep their ids; only the public URL changes. No DOM or Node access, so this is
// shared by the React app, the API sitemap and the build-time prerender script.
// vercel.json holds the matching 301 redirects from the old /services/<id> URLs: keep both in step.

const SERVICE_SLUGS: Record<string, string> = {
  '31a8c5ad-c8e0-4d3a-ae51-d7644652e5da': 'landscaping-cambridge',
  '6eeafbe3-b927-4364-aab7-f58a4e8c646f': 'fencing-cambridge',
  '345ff2d0-41cd-466c-8ccf-a925a9673878': 'shed-bases-cambridge',
  '4e6f5673-ae54-4159-bc8e-5bd6c5fccf16': 'turfing-cambridge',
  '5b3f5018-52bf-4cd2-b106-b967677c3a44': 'patios-cambridge',
  'cd57a957-7fea-4384-b070-814b528d36a6': 'tree-surgery-cambridge',
  'f25320e8-5842-47e4-a323-89eac9332c05': 'hedge-trimming-cambridge',
  '4d1ef3d0-0cdc-40af-97dc-3687fe9aa891': 'christmas-tree-collection-cambridge',
  'e5abef81-8a9d-423c-97cd-f531fd7406ae': 'grass-cutting-cambridge',
  '78e07b33-45aa-463d-b0b3-fdd6c2d90187': 'garden-clearance-cambridge',
  '945d8a39-0c49-4139-859f-f8e2944f55d4': 'commercial-grounds-maintenance-cambridge',
  'b0471849-8294-4479-8672-131aa143f19e': 'groundworks-cambridge',
  'ccc17eab-30a2-4ec5-8147-471697b077b4': 'allotment-clearance-cambridge',
  '114c9c6b-0dfa-47b3-a513-fff2cdc266f8': 'fence-shed-painting-cambridge',
};

/** URL segment for a service. Services without a clean URL (e.g. added later) keep using their id. */
export function serviceSlug(id: string): string {
  return SERVICE_SLUGS[id] ?? id;
}

/** Site-relative path of a service page, e.g. "/services/fencing-cambridge". */
export function servicePath(id: string): string {
  return `/services/${serviceSlug(id)}`;
}

/** Database id for a URL segment. Anything that is not a known slug is returned unchanged. */
export function serviceIdFromSlug(slug: string): string {
  return Object.keys(SERVICE_SLUGS).find((id) => SERVICE_SLUGS[id] === slug) ?? slug;
}
