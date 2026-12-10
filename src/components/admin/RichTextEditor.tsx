import { useEffect, useRef, useState } from 'react';
import { Bold, Heading2, Heading3, Image as ImageIcon, Italic, Link2, List, ListOrdered, Loader2, Minus, Pilcrow, Quote, Redo2, Undo2 } from 'lucide-react';
import { api } from '../../lib/api';
import { compressImage } from '../../lib/imageCompression';

interface Props {
  value: string;
  onChange: (html: string) => void;
  onError?: (message: string) => void;
}

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Small visual editor (no HTML knowledge needed). The HTML it produces is sanitised again on the server
 * before it is stored, so only headings, paragraphs, lists, links, quotes, dividers and images survive.
 */
export default function RichTextEditor({ value, onChange, onError }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const savedRange = useRef<Range | null>(null);
  const [uploading, setUploading] = useState(false);

  // Initial content only; later edits come from the user typing (the parent re-mounts us per article)
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = value || '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = () => ref.current && onChange(ref.current.innerHTML);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
  };
  const restoreSelection = () => {
    ref.current?.focus();
    const sel = window.getSelection();
    if (sel && savedRange.current) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
  };

  const exec = (command: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(command, false, arg);
    emit();
  };

  const addLink = () => {
    saveSelection();
    const url = window.prompt('Link address (https://…, /services/…, mailto:… or tel:…)');
    if (!url) return;
    const clean = url.trim();
    if (!/^(https?:\/\/|\/|mailto:|tel:)/i.test(clean)) {
      onError?.('Links must start with https://, /, mailto: or tel:');
      return;
    }
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.isCollapsed) {
      document.execCommand('insertHTML', false, `<a href="${escapeAttr(clean)}">${escapeText(clean)}</a>`);
    } else {
      document.execCommand('createLink', false, clean);
    }
    emit();
  };

  const pickImage = () => {
    saveSelection();
    fileRef.current?.click();
  };

  const handleImage = async (files: FileList | null) => {
    const file = files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return onError?.('Only JPG, PNG or WebP images can be inserted.');
    if (file.size > 20 * 1024 * 1024) return onError?.('That image is larger than 20MB.');
    const alt = window.prompt('Describe the image (alt text, for accessibility and SEO)') || '';
    const caption = window.prompt('Caption (optional)') || '';
    setUploading(true);
    try {
      const optimised = await compressImage(file, 1600, 0.82);
      if (optimised.size > 4 * 1024 * 1024) throw new Error('Image is still larger than 4MB after optimisation.');
      const { data, error } = await api.magazine.uploadImage(optimised);
      if (error || !data) throw new Error(error?.message || 'Upload failed.');
      restoreSelection();
      const figure = `<figure><img src="${escapeAttr(data.image_url)}" alt="${escapeAttr(alt)}">${caption ? `<figcaption>${escapeText(caption)}</figcaption>` : ''}</figure><p><br></p>`;
      document.execCommand('insertHTML', false, figure);
      emit();
    } catch (err: any) {
      onError?.(err.message || 'Could not insert the image.');
    } finally {
      setUploading(false);
    }
  };

  const Btn = ({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      // keep the editor selection while clicking toolbar buttons
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="p-2 rounded-md text-gray-700 hover:bg-green-100 hover:text-green-800 transition-colors"
    >
      {children}
    </button>
  );

  return (
    <div className="border border-gray-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-green-600">
      <div className="flex flex-wrap items-center gap-0.5 p-1.5 bg-gray-50 border-b border-gray-200">
        <Btn title="Heading" onClick={() => exec('formatBlock', 'h2')}><Heading2 size={18} /></Btn>
        <Btn title="Subheading" onClick={() => exec('formatBlock', 'h3')}><Heading3 size={18} /></Btn>
        <Btn title="Paragraph" onClick={() => exec('formatBlock', 'p')}><Pilcrow size={18} /></Btn>
        <span className="w-px h-5 bg-gray-300 mx-1" />
        <Btn title="Bold" onClick={() => exec('bold')}><Bold size={18} /></Btn>
        <Btn title="Italic" onClick={() => exec('italic')}><Italic size={18} /></Btn>
        <span className="w-px h-5 bg-gray-300 mx-1" />
        <Btn title="Bullet list" onClick={() => exec('insertUnorderedList')}><List size={18} /></Btn>
        <Btn title="Numbered list" onClick={() => exec('insertOrderedList')}><ListOrdered size={18} /></Btn>
        <Btn title="Quote" onClick={() => exec('formatBlock', 'blockquote')}><Quote size={18} /></Btn>
        <Btn title="Divider" onClick={() => exec('insertHorizontalRule')}><Minus size={18} /></Btn>
        <span className="w-px h-5 bg-gray-300 mx-1" />
        <Btn title="Link" onClick={addLink}><Link2 size={18} /></Btn>
        <Btn title="Insert image" onClick={pickImage}>{uploading ? <Loader2 size={18} className="animate-spin" /> : <ImageIcon size={18} />}</Btn>
        <span className="w-px h-5 bg-gray-300 mx-1" />
        <Btn title="Undo" onClick={() => exec('undo')}><Undo2 size={18} /></Btn>
        <Btn title="Redo" onClick={() => exec('redo')}><Redo2 size={18} /></Btn>
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleImage(e.target.files)} />
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Article content"
        onInput={emit}
        onBlur={() => { saveSelection(); emit(); }}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        className="article-body min-h-[320px] max-h-[60vh] overflow-y-auto p-4 focus:outline-none bg-white"
      />
    </div>
  );
}
