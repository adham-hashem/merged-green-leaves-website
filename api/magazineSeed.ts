// Initial editorial content for the Climate-Smart Gardening magazine (seeded once when the tables are empty).
// Everything here is editable afterwards from Admin → Magazine.

export const MAGAZINE_DEFAULTS = {
  heading: 'Climate-Smart Gardening & Sustainable Landscapes',
  headline: 'Creating Beautiful Gardens That Thrive in a Changing Climate',
  intro:
    'Discover how thoughtful garden design, sustainable landscaping and climate-resilient planting can help protect your outdoor space against changing weather conditions in Cambridge and surrounding areas.',
  read_more_text: 'Read More',
  cta_heading: 'Ready to Create a Climate-Ready Garden?',
  cta_text:
    'Let Cambridge Green Leaves help you transform your outdoor space with professional landscaping and thoughtful garden solutions designed for changing weather conditions.',
  cta_primary_text: 'Book a Free Consultation',
  cta_primary_link: '/#booking',
  cta_secondary_text: 'Explore Our Landscaping Services',
  cta_secondary_link: '/#services',
};

interface SeedArticle {
  slug: string;
  category: string;
  title: string;
  intro: string;
  image: string;
  imageAlt: string;
  services: string[];
  focus: string;
  keywords: string;
  seoTitle: string;
  metaDescription: string;
  content: string;
  featured?: boolean;
}

export const MAGAZINE_CATEGORIES = [
  { name: 'Climate Change and Your Garden', slug: 'climate-change-and-your-garden', description: 'How warmer, wetter and less predictable weather affects UK gardens.' },
  { name: 'Drought-Resistant Garden Design', slug: 'drought-resistant-garden-design', description: 'Planting and design ideas that stay green with less water.' },
  { name: 'Sustainable Landscaping', slug: 'sustainable-landscaping', description: 'Materials, planting and building methods that last and respect the environment.' },
  { name: 'Rainwater Management and Garden Drainage', slug: 'rainwater-management-and-garden-drainage', description: 'Dealing with heavy rain, waterlogged lawns and surface water.' },
  { name: 'Biodiversity and Wildlife-Friendly Gardens', slug: 'biodiversity-and-wildlife-friendly-gardens', description: 'Making space for pollinators, birds and hedgehogs.' },
  { name: 'Future-Proof Your Garden', slug: 'future-proof-your-garden', description: 'Planning a garden that copes with the next decades of weather.' },
];

export const MAGAZINE_ARTICLES: SeedArticle[] = [
  {
    slug: 'how-climate-change-is-affecting-your-cambridge-garden',
    category: 'Climate Change and Your Garden',
    title: 'How Climate Change Is Affecting Your Cambridge Garden',
    intro: 'Hotter, drier summers and heavier winter downpours are changing what grows well in East Anglia. Here is what to watch for.',
    image: '/reducedSizeImages/landscaping.webp',
    imageAlt: 'Landscaped garden in Cambridge designed for changing weather',
    services: ['Landscaping'],
    focus: 'climate change gardening UK',
    keywords: 'climate-smart gardening Cambridge, climate change gardening UK, garden resilience',
    seoTitle: 'Climate Change Gardening UK: What Cambridge Gardens Need',
    metaDescription: 'How hotter summers and heavier rain affect Cambridge gardens, and the practical changes that keep lawns, borders and trees healthy.',
    featured: true,
    content: `<h2>A garden in a changing climate</h2>
<p>Cambridge is one of the driest parts of the UK, and recent summers have pushed lawns, hedges and young trees harder than ever. At the same time, winter rainfall now tends to arrive in short, heavy bursts that soil struggles to absorb.</p>
<h2>What gardeners are noticing</h2>
<ul><li>Lawns that scorch earlier in the summer and recover slowly.</li><li>Borders that dry out between watering rounds.</li><li>Waterlogged patches after heavy rain, especially on compacted clay soil.</li><li>Plants flowering earlier and being caught by late frosts.</li></ul>
<h2>Small changes that make a big difference</h2>
<p>Improving the soil with compost, mulching beds, choosing plants suited to drier conditions and planning drainage before problems appear all help a garden cope. A well-planned landscape is easier to look after and uses less water.</p>
<p>If you are thinking about changes to your outdoor space, our team can advise on layout, planting and groundwork that suit local conditions.</p>`,
  },
  {
    slug: 'drought-resistant-garden-design-ideas-for-cambridge',
    category: 'Drought-Resistant Garden Design',
    title: 'Drought-Resistant Garden Design Ideas for Cambridge',
    intro: 'A garden that stays attractive with far less watering starts with good design, the right plants and healthy soil.',
    image: '/reducedSizeImages/Turfing.webp',
    imageAlt: 'Healthy lawn and borders suited to dry weather',
    services: ['Landscaping', 'Turfing'],
    focus: 'drought-resistant landscaping Cambridge',
    keywords: 'water-efficient garden design, drought-resistant landscaping Cambridge, low maintenance garden',
    seoTitle: 'Drought-Resistant Landscaping Cambridge: Design Ideas',
    metaDescription: 'Practical drought-resistant garden design ideas for Cambridge: plant choices, soil preparation, mulching and lawn care for dry summers.',
    content: `<h2>Design for dry summers</h2>
<p>Drought-resistant does not mean bare gravel. Many attractive plants cope well with dry spells, including lavender, sedum, salvia, ornamental grasses and Mediterranean herbs.</p>
<h2>Start with the soil</h2>
<p>Adding organic matter helps soil hold moisture, and a layer of mulch around plants slows evaporation and keeps roots cooler. Grouping plants with similar water needs makes watering far more efficient.</p>
<h2>Think about the lawn</h2>
<ul><li>Cut grass a little higher in summer to shade the roots.</li><li>Water deeply and less often, ideally early in the morning.</li><li>Quality turf laid on well-prepared ground establishes deeper roots.</li><li>Reduce lawn area where it is rarely used and replace it with planting or paving.</li></ul>
<p>We can help you plan planting areas, prepare the ground and lay turf so your garden looks good through dry summers.</p>`,
  },
  {
    slug: 'sustainable-landscaping-for-long-lasting-gardens',
    category: 'Sustainable Landscaping',
    title: 'Sustainable Landscaping for Long-Lasting Gardens',
    intro: 'Sustainable landscaping is about building a garden once, building it well, and looking after the environment while you do it.',
    image: '/reducedSizeImages/Hedges & Shrubs.webp',
    imageAlt: 'Mixed hedging and shrub planting in a sustainable garden',
    services: ['Landscaping', 'Hedges & Shrubs'],
    focus: 'sustainable landscaping Cambridge',
    keywords: 'eco-friendly gardening, sustainable garden design UK, environmentally friendly gardening',
    seoTitle: 'Sustainable Landscaping Cambridge: Eco-Friendly Garden Ideas',
    metaDescription: 'Eco-friendly landscaping ideas for Cambridge gardens: durable materials, native hedging, permeable surfaces and low-waste maintenance.',
    content: `<h2>What makes landscaping sustainable?</h2>
<p>A sustainable garden uses durable materials, reduces water and waste, and supports local wildlife. It also costs less to maintain over time because it is built to last.</p>
<h2>Practical choices</h2>
<ul><li>Use long-lasting, responsibly sourced timber, stone and paving.</li><li>Choose permeable surfaces so rainwater soaks into the ground.</li><li>Plant native or mixed hedging that provides shelter for birds and insects.</li><li>Compost garden waste and reuse materials where possible.</li></ul>
<h2>Maintenance matters too</h2>
<p>Regular hedge and shrub care keeps plants healthy and avoids the cost of replacing them. Careful clearance and responsible waste disposal keep unnecessary material out of landfill.</p>
<p>Talk to us about a landscape plan that balances appearance, longevity and environmental impact.</p>`,
  },
  {
    slug: 'rainwater-management-and-garden-drainage-guide',
    category: 'Rainwater Management and Garden Drainage',
    title: 'Rainwater Management and Garden Drainage: A Practical Guide',
    intro: 'Heavy rain is more common, and a garden that drains badly can quickly become a muddy, unusable space.',
    image: '/reducedSizeImages/Garden Clearance.webp',
    imageAlt: 'Cleared garden ground prepared for drainage and landscaping',
    services: ['Groundworks'],
    focus: 'garden drainage Cambridge',
    keywords: 'garden drainage Cambridge, rainwater management, water-efficient garden design, groundworks Cambridge',
    seoTitle: 'Garden Drainage Cambridge: Rainwater Management Guide',
    metaDescription: 'How to manage rainwater and fix poor garden drainage in Cambridge: permeable paving, soakaways, levels and soil improvement.',
    content: `<h2>Why drainage problems are increasing</h2>
<p>Short, intense downpours can overwhelm compacted soil, hard surfaces and old drains. Water then pools on lawns, patios and paths.</p>
<h2>Ways to manage rainwater</h2>
<ul><li>Correct ground levels so water runs away from the house.</li><li>Use permeable paving or gravel so water can soak in.</li><li>Install soakaways or drainage channels where water collects.</li><li>Improve compacted soil to help it absorb rainfall.</li><li>Collect roof water in a water butt and use it in dry spells.</li></ul>
<h2>Plan before you build</h2>
<p>Drainage is much easier and cheaper to get right during groundworks than to fix afterwards. If your garden floods or stays wet for days, we can assess the site and suggest a practical solution.</p>`,
  },
  {
    slug: 'wildlife-friendly-garden-design-biodiversity',
    category: 'Biodiversity and Wildlife-Friendly Gardens',
    title: 'Wildlife-Friendly Garden Design: Boosting Biodiversity at Home',
    intro: 'Even a small garden can become a refuge for bees, birds and hedgehogs with a few thoughtful changes.',
    image: '/reducedSizeImages/Tree Surgery.webp',
    imageAlt: 'Mature trees and hedging providing wildlife habitat in a garden',
    services: ['Hedges & Shrubs', 'Tree Surgery'],
    focus: 'wildlife-friendly garden design',
    keywords: 'wildlife-friendly garden design, biodiversity garden UK, hedgehog friendly garden',
    seoTitle: 'Wildlife-Friendly Garden Design: Biodiversity Tips for the UK',
    metaDescription: 'Simple ways to make your garden wildlife-friendly: native hedging, pollinator planting, log piles, water and hedgehog access.',
    content: `<h2>Gardens matter for wildlife</h2>
<p>Gardens make up a large share of green space in towns and cities, so how we manage them has a real effect on local wildlife.</p>
<h2>Easy ways to help</h2>
<ul><li>Plant a mixed native hedge for nesting birds and insects.</li><li>Include flowers that bloom across the seasons for pollinators.</li><li>Leave a small area a little wilder, with a log pile or longer grass.</li><li>Provide a shallow source of water.</li><li>Make a gap at the base of fences so hedgehogs can travel between gardens.</li></ul>
<h2>Care with pruning</h2>
<p>Trim hedges and trees outside the main bird nesting season wherever possible, and keep mature trees healthy with sensible, professional pruning.</p>
<p>We can help you create planting and boundaries that look good and support wildlife.</p>`,
  },
  {
    slug: 'how-to-future-proof-your-garden',
    category: 'Future-Proof Your Garden',
    title: 'How to Future-Proof Your Garden for the Next Decade',
    intro: 'A little planning now means a garden that copes with heat, heavy rain and changing seasons for years to come.',
    image: '/reducedSizeImages/Patios.webp',
    imageAlt: 'Patio and planting designed to last in changing weather',
    services: ['Landscaping', 'Patios'],
    focus: 'future-proof garden design',
    keywords: 'future-proof garden design, climate-resilient garden design, professional garden landscaping Cambridge',
    seoTitle: 'Future-Proof Garden Design: Climate-Resilient Landscaping',
    metaDescription: 'Plan a climate-resilient garden: durable patios, drainage, shade, tough planting and low-maintenance design that lasts.',
    content: `<h2>Plan for variety in the weather</h2>
<p>The best gardens are flexible. They stay usable in a wet autumn, stay green through a dry summer and are easy to keep tidy all year.</p>
<h2>Key elements of a resilient garden</h2>
<ul><li><strong>Strong foundations:</strong> well-built patios and paths on properly prepared bases.</li><li><strong>Good drainage:</strong> levels and surfaces that move water away.</li><li><strong>Shade and shelter:</strong> trees, hedges and structures that cool the garden in summer.</li><li><strong>Tough planting:</strong> a mix of species so one weather extreme does not affect everything.</li><li><strong>Easy maintenance:</strong> a layout you can keep up with in every season.</li></ul>
<h2>Start with a plan</h2>
<p>Whether you are renovating a whole garden or improving one area, our team can help you design and build a landscape that is ready for the years ahead.</p>`,
  },
];
