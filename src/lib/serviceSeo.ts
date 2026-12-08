// Per-service SEO copy (unique title, description, H1 and target keyword) plus related-service links.
// Pure data / helpers with no DOM access, so it is shared by the React app AND the build-time
// prerender script (scripts/prerender.ts) that gives crawlers real HTML.
// Services are matched by title so database records, IDs and URLs stay untouched.

export const HOME_SEO = {
  title: 'Gardening & Landscaping Services in Cambridge | Cambridge Green Leaves',
  description:
    'Professional gardening and landscaping services in Cambridge, including fencing, turfing, patios, tree surgery and garden maintenance. Contact us today.',
  h1: 'Professional Gardening & Landscaping Services in Cambridge',
  intro:
    'Cambridge Green Leaves is a local gardening and landscaping business serving Cambridge and the surrounding areas. From landscaping, fencing and turfing to patios, tree surgery, hedge trimming, grass cutting and garden clearance, we look after homes, allotments and commercial sites.',
};

export interface ServiceSeo {
  /** Primary search keyword this page targets */
  keyword: string;
  h1: string;
  title: string;
  description: string;
  /** Titles of related services to link to */
  related: string[];
}

const SUFFIX = ' | Cambridge Green Leaves';

const SERVICE_SEO: Record<string, ServiceSeo> = {
  landscaping: {
    keyword: 'Landscaping Services Cambridge',
    h1: 'Landscaping Services in Cambridge',
    title: `Landscaping Services in Cambridge${SUFFIX}`,
    description:
      'Landscaping services in Cambridge: bespoke garden design, installation, paving and flowerbed creation for modern, beautiful outdoor spaces. Get a free quote.',
    related: ['Patios', 'Turfing', 'Fencing'],
  },
  fencing: {
    keyword: 'Fencing Services Cambridge',
    h1: 'Fencing Services in Cambridge',
    title: `Fencing Services in Cambridge${SUFFIX}`,
    description:
      'Fencing services in Cambridge: closeboard, panel, trellis, picket and custom timber fencing, installed to last. Contact Cambridge Green Leaves for a free quote.',
    related: ['Fence & Shed Painting', 'Landscaping', 'Shed Refelt & Shed Bases'],
  },
  'shed refelt & shed bases': {
    keyword: 'Shed Roof Felt Replacement Cambridge',
    h1: 'Shed Roof Felt Replacement & Shed Bases in Cambridge',
    title: `Shed Roof Felt Replacement in Cambridge${SUFFIX}`,
    description:
      'Shed roof felt replacement in Cambridge plus concrete and paving slab shed bases. Weatherproof, level and long-lasting. Call Cambridge Green Leaves today.',
    related: ['Fence & Shed Painting', 'Groundworks', 'Fencing'],
  },
  turfing: {
    keyword: 'Turfing Services Cambridge',
    h1: 'Turfing Services in Cambridge',
    title: `Turfing Services in Cambridge${SUFFIX}`,
    description:
      'Turfing services in Cambridge: quality turf laid on carefully prepared soil for a healthy, instant lawn. Request a free quote from Cambridge Green Leaves.',
    related: ['Grass Cutting', 'Landscaping', 'Groundworks'],
  },
  patios: {
    keyword: 'Patio Installation Cambridge',
    h1: 'Patio Installation in Cambridge',
    title: `Patio Installation in Cambridge${SUFFIX}`,
    description:
      'Patio installation in Cambridge using sandstone, slate, porcelain and concrete flags on a properly prepared sub-base. Free quotes from Cambridge Green Leaves.',
    related: ['Groundworks', 'Landscaping', 'Garden Clearance'],
  },
  'tree surgery': {
    keyword: 'Tree Surgery Cambridge',
    h1: 'Tree Surgery in Cambridge',
    title: `Tree Surgery in Cambridge${SUFFIX}`,
    description:
      'Tree surgery in Cambridge: tree removal, felling, stump grinding, pruning and crown reduction by a safety-focused team. Contact us for a free quote.',
    related: ['Hedges & Shrubs', 'Garden Clearance', 'Grass Cutting'],
  },
  'hedges & shrubs': {
    keyword: 'Hedge Trimming Cambridge',
    h1: 'Hedge Trimming & Shrub Care in Cambridge',
    title: `Hedge Trimming in Cambridge${SUFFIX}`,
    description:
      'Hedge trimming in Cambridge: shaping, pruning and reducing hedges and shrubs of any size to keep your garden neat and healthy. Get a free quote today.',
    related: ['Tree Surgery', 'Grass Cutting', 'Garden Clearance'],
  },
  'grass cutting': {
    keyword: 'Grass Cutting Cambridge',
    h1: 'Grass Cutting in Cambridge',
    title: `Grass Cutting in Cambridge${SUFFIX}`,
    description:
      'Grass cutting in Cambridge: regular or one-off lawn mowing with edging and clippings removal, plus ongoing garden maintenance. Get a free quote today.',
    related: ['Turfing', 'Hedges & Shrubs', 'Garden Clearance'],
  },
  'garden clearance': {
    keyword: 'Garden Clearance Cambridge',
    h1: 'Garden Clearance in Cambridge',
    title: `Garden Clearance in Cambridge${SUFFIX}`,
    description:
      'Garden clearance in Cambridge: removal of brambles, ivy, weeds and overgrowth with responsible green waste disposal. Contact Cambridge Green Leaves today.',
    related: ['Tree Surgery', 'Allotment Clearing', 'Landscaping'],
  },
  'commercial sites': {
    keyword: 'Commercial Grounds Maintenance Cambridge',
    h1: 'Commercial Grounds Maintenance in Cambridge',
    title: `Commercial Grounds Maintenance in Cambridge${SUFFIX}`,
    description:
      'Commercial grounds maintenance in Cambridge for business parks, schools, retail yards and shared spaces. Reliable service from Cambridge Green Leaves.',
    related: ['Grass Cutting', 'Hedges & Shrubs', 'Tree Surgery'],
  },
  groundworks: {
    keyword: 'Groundworks Cambridge',
    h1: 'Groundworks in Cambridge',
    title: `Groundworks in Cambridge${SUFFIX}`,
    description:
      'Groundworks in Cambridge: excavation, site preparation, levelling and drainage to give patios, landscaping and driveways a solid base. Free quotes available.',
    related: ['Patios', 'Landscaping', 'Turfing'],
  },
  'allotment clearing': {
    keyword: 'Allotment Clearance Cambridge',
    h1: 'Allotment Clearance in Cambridge',
    title: `Allotment Clearance in Cambridge${SUFFIX}`,
    description:
      'Allotment clearance in Cambridge: weeds, brambles and overgrowth removed and your plot prepared, clean and ready for planting. Contact us for a quote.',
    related: ['Garden Clearance', 'Grass Cutting', 'Hedges & Shrubs'],
  },
  'fence & shed painting': {
    keyword: 'Fence Painting Cambridge',
    h1: 'Fence & Shed Painting in Cambridge',
    title: `Fence & Shed Painting in Cambridge${SUFFIX}`,
    description:
      'Fence painting and shed painting in Cambridge using weather-resistant paints and stains to protect and refresh your timber. Free quotes from our team.',
    related: ['Fencing', 'Shed Refelt & Shed Bases', 'Landscaping'],
  },
};

export function getServiceSeo(title: string, fallbackDescription?: string | null): ServiceSeo {
  const known = SERVICE_SEO[title.toLowerCase().trim()];
  if (known) return known;
  return {
    keyword: `${title} Cambridge`,
    h1: `${title} in Cambridge`,
    title: `${title} in Cambridge${SUFFIX}`,
    description:
      fallbackDescription ||
      `Professional ${title.toLowerCase()} services in Cambridge and surrounding areas by Cambridge Green Leaves. Get a free quote today.`,
    related: [],
  };
}

/** Short alt text for a service banner / card image. */
export function serviceImageAlt(title: string): string {
  return `${title} work by Cambridge Green Leaves in Cambridge`;
}
