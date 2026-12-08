import { Leaf, Facebook } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api, Service } from '../lib/api';

// Display order requested for the footer (matched case-insensitively by service title)
const FOOTER_SERVICE_ORDER = [
  'Landscaping',
  'Fencing',
  'Shed Refelt & Shed Bases',
  'Turfing',
  'Patios',
  'Tree Surgery',
  'Hedges & Shrubs',
  'Grass Cutting',
  'Garden Clearance',
  'Commercial Sites',
  'Groundworks',
  'Allotment Clearing',
  'Fence & Shed Painting',
];

function sortFooterServices(services: Service[]): Service[] {
  const rank = (title: string) => {
    const i = FOOTER_SERVICE_ORDER.findIndex(t => t.toLowerCase() === title.toLowerCase().trim());
    return i === -1 ? FOOTER_SERVICE_ORDER.length : i;
  };
  return [...services].sort((a, b) => rank(a.title) - rank(b.title) || a.display_order - b.display_order);
}

export default function Footer() {
  const currentYear = new Date().getFullYear();
  const [services, setServices] = useState<Service[]>([]);

  useEffect(() => {
    let cancelled = false;
    api.services.getAll(true)
      .then(({ data }) => {
        if (!cancelled && data) setServices(sortFooterServices(data));
      })
      .catch(() => { /* footer simply shows the generic link below */ });
    return () => { cancelled = true; };
  }, []);

  const half = Math.ceil(services.length / 2);
  const serviceColumns = [services.slice(0, half), services.slice(half)];

  return (
    <footer className="bg-gray-950 text-gray-400 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1.6fr_0.8fr_1.2fr] gap-8 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-4">
              <Leaf className="text-green-500" size={24} />
              <span className="font-bold text-white">Cambridge Green Leaves</span>
            </div>
            <p className="text-sm">Professional gardening and landscaping services in Cambridge.</p>
            <div className="mt-4 flex flex-col gap-2.5">
              <a
                href="https://g.page/r/CXnFitKlbSsjEAE/review"
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-3 bg-white/5 hover:bg-yellow-400 hover:text-gray-950 text-white text-xs font-bold px-4 py-2.5 rounded-xl border border-white/10 transition-all duration-300 shadow-md w-fit"
              >
                <span className="text-yellow-400 group-hover:text-gray-950 transition-colors duration-300 tracking-wider">
                  ★ ★ ★ ★ ★
                </span>
                <span>Review us on Google</span>
              </a>

              <a
                href="https://www.facebook.com/greenleavesgardness"
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-3 bg-white/5 hover:bg-blue-600 hover:text-white text-white text-xs font-bold px-4 py-2.5 rounded-xl border border-white/10 transition-all duration-300 shadow-md w-fit"
              >
                <Facebook size={16} className="text-blue-500 group-hover:text-white transition-colors duration-300" />
                <span>Facebook Page</span>
              </a>
            </div>
          </div>

          <div>
            <h4 className="font-semibold text-white mb-4">Services</h4>
            {services.length === 0 ? (
              <ul className="text-sm space-y-2">
                <li>
                  <Link to="/#services" className="hover:text-green-400 transition-colors">
                    All Services
                  </Link>
                </li>
              </ul>
            ) : (
              <div className="grid grid-cols-2 gap-x-4">
                {serviceColumns.map((column, colIndex) => (
                  <ul key={colIndex} className="text-sm space-y-2 min-w-0">
                    {column.map(service => (
                      <li key={service.id}>
                        <Link
                          to={`/services/${service.id}`}
                          className="hover:text-green-400 transition-colors break-words"
                        >
                          {service.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            )}
          </div>
 
          <div>
            <h4 className="font-semibold text-white mb-4">Company</h4>
            <ul className="text-sm space-y-2">
              <li>
                <Link to="/" className="hover:text-green-400 transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-green-400 transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/#contact" className="hover:text-green-400 transition-colors">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-white mb-4">Contact</h4>
            <ul className="text-sm space-y-2">
              <li>
                <a href="tel:07961228431" className="hover:text-green-400 transition-colors">
                  07961228431
                </a>
              </li>
              <li>
                <a href="mailto:greenleaves132@hotmail.co.uk" className="hover:text-green-400 transition-colors">
                  greenleaves132@hotmail.co.uk
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-gray-800 pt-8">
          <div className="flex flex-col sm:flex-row justify-between items-center text-sm gap-4">
            <div className="text-center sm:text-left">
              <p>&copy; {currentYear} Cambridge Green Leaves. All rights reserved.</p>
              <div className="text-xs text-gray-400 mt-2 flex flex-wrap justify-center sm:justify-start items-center gap-2">
                <span>Website developed by:</span>
                <a href="https://wa.me/201013989517" target="_blank" rel="noopener noreferrer" className="text-green-500 hover:text-green-400 transition-colors inline-flex items-center" title="Chat with Developer 1" aria-label="Chat with Developer 1 on WhatsApp">
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 448 512" xmlns="http://www.w3.org/2000/svg">
                    <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L3 480l117.7-30.9c32.4 17.7 68.9 27 106.3 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
                  </svg>
                </a>
                {/* <span>&</span> */}
                <a href="https://wa.me/201101733491" target="_blank" rel="noopener noreferrer" className="text-green-500 hover:text-green-400 transition-colors inline-flex items-center" title="Chat with Developer 2" aria-label="Chat with Developer 2 on WhatsApp">
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 448 512" xmlns="http://www.w3.org/2000/svg">
                    <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L3 480l117.7-30.9c32.4 17.7 68.9 27 106.3 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
                  </svg>
                </a>
              </div>
            </div>
            <div className="flex gap-6 mt-4 sm:mt-0">
              <Link to="/privacy" className="hover:text-green-400 transition-colors">
                Privacy Policy
              </Link>
              <Link to="/terms" className="hover:text-green-400 transition-colors">
                Terms of Service
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
