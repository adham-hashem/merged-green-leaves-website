import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { api, API_URL, getMediaUrl, Service, REFERRAL_SOURCES } from '../lib/api';
import { CheckCircle, Upload, X } from 'lucide-react';
import { compressImage } from '../lib/imageCompression';

export default function BookingForm() {
  const [formData, setFormData] = useState({
    full_name: '',
    phone_number: '',
    email: '',
    address: '',
    service: '',
    budget: '',
    notes: '',
    referral_source: '',
    referral_friend_name: '',
    referral_friend_email: '',
    referral_other_details: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [budgets, setBudgets] = useState<string[]>([]);
  const [customBudget, setCustomBudget] = useState('');
  const location = useLocation();

  useEffect(() => {
    fetchServices();
    fetchBudgets();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const serviceParam = params.get('service');
    if (serviceParam) {
      setFormData((prev) => ({ ...prev, service: decodeURIComponent(serviceParam) }));
      
      // Delay scroll slightly to ensure page has rendered/scrolled from history
      setTimeout(() => {
        const element = document.getElementById('booking');
        if (element) {
          element.scrollIntoView({ behavior: 'smooth' });
        }
      }, 300);
    }
  }, [location, services]);

  const fetchServices = async () => {
    try {
      const { data, error } = await api.services.getAll(true);

      if (error) throw error;

      if (data) {
        setServices(data);
      }
    } catch (error) {
      console.error('Error fetching services:', error);
      // Fallback services
      const fallbackTitles = [
        'Landscaping',
        'Fencing',
        'Turfing',
        'Patios',
        'Tree Surgery',
        'Hedges & Shrubs',
        'Grass Cutting',
        'Garden Clearance',
        'Commercial Sites',
      ];
      setServices(fallbackTitles.map((title, idx) => ({
        id: String(idx),
        title,
        description: '',
        icon_name: 'Leaf',
        display_order: idx + 1,
        is_active: true
      })));
    }
  };

  const fetchBudgets = async () => {
    try {
      const { data, error } = await api.budgets.getAll(true);
      if (error) throw error;
      if (data && data.length > 0) {
        setBudgets(data.map((b) => b.value));
      } else {
        throw new Error('No budgets configured');
      }
    } catch (error) {
      console.error('Error fetching budgets:', error);
      // Fallback budget options
      setBudgets([
        'Under £500',
        '£500 - £1,000',
        '£1,000 - £2,500',
        '£2,500 - £5,000',
        'Over £5,000',
      ]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const updated = { ...prev, [name]: value };
      if (name === 'budget' && value !== 'Custom') {
        setCustomBudget('');
      }
      return updated;
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const optimizedFile = await compressImage(file);
      const fileExt = optimizedFile.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
      const filePath = `booking-images/${fileName}`;

      const { data: uploadData, error: uploadError } = await api.storage.upload('booking-uploads', optimizedFile, filePath);

      if (uploadError) throw new Error(uploadError.message);

      if (uploadData) {
        setUploadedImageUrl(uploadData.path);
      }
    } catch (err) {
      console.error('Upload error:', err);
      alert('Failed to upload image. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const removeImage = () => {
    setUploadedImageUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      let finalBudget = formData.budget;
      if (formData.budget === 'Custom') {
        finalBudget = customBudget.trim() ? `Custom: ${customBudget.trim()}` : 'Custom';
      } else if (!formData.budget) {
        finalBudget = '';
      }

      const bookingData = {
        ...formData,
        // Only send the conditional referral details that match the chosen source
        referral_source: formData.referral_source || null,
        referral_friend_name: formData.referral_source === 'Friend / Referral' ? formData.referral_friend_name.trim() || null : null,
        referral_friend_email: formData.referral_source === 'Friend / Referral' ? formData.referral_friend_email.trim() || null : null,
        referral_other_details: formData.referral_source === 'Other' ? formData.referral_other_details.trim() || null : null,
        budget: finalBudget,
        image_url: uploadedImageUrl,
      };

      const { error } = await api.bookings.create(bookingData);

      if (error) throw error;

      // Note: The C# backend automatically seeds administrative notifications 
      // upon booking creation, so explicit client-side notification insertion is bypassed.

      // Trigger push notification (optional - requires setup)
      try {
        await fetch(`${API_URL}/api/notifications/push`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: 'New Booking!',
            body: `${formData.full_name} booked ${formData.service}`,
          }),
        });
      } catch (pushError) {
        console.log('Push notification skipped:', pushError);
      }

      setSubmitSuccess(true);
      setFormData({
        full_name: '',
        phone_number: '',
        email: '',
        address: '',
        service: '',
        budget: '',
        notes: '',
        referral_source: '',
        referral_friend_name: '',
        referral_friend_email: '',
        referral_other_details: '',
      });
      setCustomBudget('');
      setUploadedImageUrl(null);

      setTimeout(() => setSubmitSuccess(false), 5000);
    } catch (error) {
      console.error('Booking error:', error);
      alert('Error submitting booking. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="py-16 sm:py-24 bg-white">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">Book a Service</h2>
          <p className="text-lg text-gray-600">Fill out the form below and we'll get back to you soon</p>
        </div>

        {submitSuccess && (
          <div className="mb-8 p-6 bg-green-50 border-2 border-green-200 rounded-2xl flex items-start gap-4 animate-in fade-in">
            <CheckCircle className="text-green-600 flex-shrink-0 mt-1" size={24} />
            <div>
              <h3 className="text-lg font-semibold text-green-900 mb-1">Booking Submitted!</h3>
              <p className="text-green-700">Thank you for your booking. We'll contact you shortly to confirm.</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-gray-50 rounded-3xl p-8 shadow-md">
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <input
                type="text"
                name="full_name"
                placeholder="Full Name"
                value={formData.full_name}
                onChange={handleChange}
                required
                className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors"
              />
              <input
                type="tel"
                name="phone_number"
                placeholder="Phone Number"
                value={formData.phone_number}
                onChange={handleChange}
                required
                className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <input
                type="email"
                name="email"
                placeholder="Email Address"
                value={formData.email}
                onChange={handleChange}
                required
                className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors"
              />
              <input
                type="text"
                name="address"
                placeholder="Full Postal Address"
                value={formData.address}
                onChange={handleChange}
                required
                className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <select
                name="service"
                value={formData.service}
                onChange={handleChange}
                required
                aria-label="Select a Service"
                className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors bg-white text-gray-800 font-medium"
              >
                <option value="">Select a Service</option>
                {services.map((svc) => (
                  <option key={svc.id} value={svc.title}>
                    {svc.title}
                  </option>
                ))}
              </select>

              <select
                name="budget"
                value={formData.budget}
                onChange={handleChange}
                aria-label="Select Budget (Optional)"
                className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors bg-white text-gray-800 font-medium"
              >
                <option value="">Select Budget (Optional)</option>
                {budgets.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                <option value="Custom">Custom Budget</option>
              </select>
            </div>

            {formData.budget === 'Custom' && (
              <div className="animate-in fade-in slide-in-from-top-2 duration-200">
                <input
                  type="text"
                  placeholder="Enter custom budget (Optional)"
                  value={customBudget}
                  onChange={(e) => setCustomBudget(e.target.value)}
                  maxLength={40}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors bg-white text-gray-800 font-medium"
                />
              </div>
            )}

            <div className="space-y-3">
              <label className="block text-sm font-semibold text-gray-700">
                Garden Image (Optional)
              </label>
              {uploadedImageUrl ? (
                <div className="relative">
                  <img src={getMediaUrl(uploadedImageUrl)} alt="Uploaded garden" className="w-full h-48 object-cover rounded-xl" />
                  <button
                    type="button"
                    onClick={removeImage}
                    className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white rounded-full p-1.5 transition-colors"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:border-green-500 transition-colors">
                  <label className="flex flex-col items-center gap-3 cursor-pointer">
                    {uploading ? (
                      <div className="w-8 h-8 border-3 border-gray-300 border-t-green-600 rounded-full animate-spin"></div>
                    ) : (
                      <Upload size={28} className="text-gray-400" />
                    )}
                    <span className="text-sm font-medium text-gray-600">
                      {uploading ? 'Uploading...' : 'Click to upload image'}
                    </span>
                    <span className="text-xs text-gray-500">JPG, PNG, WebP (max 5MB)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                      disabled={uploading}
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <select
                name="referral_source"
                value={formData.referral_source}
                onChange={handleChange}
                aria-label="How did you hear about us?"
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors bg-white text-gray-800 font-medium"
              >
                <option value="">How did you hear about us? (Optional)</option>
                {REFERRAL_SOURCES.map((source) => (
                  <option key={source} value={source}>
                    {source}
                  </option>
                ))}
              </select>

              {formData.referral_source === 'Friend / Referral' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 animate-in fade-in slide-in-from-top-2 duration-200">
                  <input
                    type="text"
                    name="referral_friend_name"
                    placeholder="Friend's Name (optional)"
                    value={formData.referral_friend_name}
                    onChange={handleChange}
                    maxLength={150}
                    className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors"
                  />
                  <input
                    type="email"
                    name="referral_friend_email"
                    placeholder="Friend's Email (optional)"
                    value={formData.referral_friend_email}
                    onChange={handleChange}
                    maxLength={150}
                    className="px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors"
                  />
                </div>
              )}

              {formData.referral_source === 'Other' && (
                <input
                  type="text"
                  name="referral_other_details"
                  placeholder="Please specify (optional)"
                  value={formData.referral_other_details}
                  onChange={handleChange}
                  maxLength={500}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors animate-in fade-in slide-in-from-top-2 duration-200"
                />
              )}
            </div>

            <textarea
              name="notes"
              placeholder="Additional Notes (optional)"
              value={formData.notes}
              onChange={handleChange}
              rows={4}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-green-500 transition-colors resize-none"
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-green-700 hover:bg-green-800 disabled:bg-gray-400 text-white font-semibold py-3 rounded-xl transition-colors"
            >
              {isSubmitting ? 'Submitting...' : 'Book Service'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
