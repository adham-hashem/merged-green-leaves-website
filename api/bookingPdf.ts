import PDFDocument from 'pdfkit';
import { LOGO_PNG_BASE64 } from './logoData.js';

/** Builds the single-booking A4 PDF for the admin "Download PDF" button. */
export async function buildBookingPdf(b: any): Promise<Buffer> {
  const GREEN = '#15803d';
  const DARK = '#1f2937';
  const MUTED = '#6b7280';
  const fmt = (d: any) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/London' }) : '—');
  const reference = `CGL-${String(b.id).split('-')[0].toUpperCase()}`;

  const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true, info: { Title: `Booking ${reference}`, Author: 'Cambridge Green Leaves' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - left - doc.page.margins.right;

  // Header band with logo + company details
  doc.rect(0, 0, doc.page.width, 110).fill(GREEN);
  try {
    doc.image(Buffer.from(LOGO_PNG_BASE64, 'base64'), left, 12, { height: 86 });
  } catch { /* logo is decorative; continue without it */ }
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('Cambridge Green Leaves', left + 80, 24, { width: contentWidth - 80 });
  doc.font('Helvetica').fontSize(10)
    .text('Professional gardening & landscaping services in Cambridge', left + 80, 50, { width: contentWidth - 80 })
    .text('Phone: 07961228431', left + 80, 66)
    .text('Email: greenleaves132@hotmail.co.uk', left + 80, 80);

  doc.fillColor(DARK).font('Helvetica-Bold').fontSize(18).text('Booking Details', left, 130);
  doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(`Reference: ${reference}`, left, 154);
  doc.y = 180;

  const section = (title: string) => {
    if (doc.y > doc.page.height - 140) doc.addPage();
    doc.moveDown(0.6);
    const y = doc.y;
    doc.rect(left, y, contentWidth, 22).fill('#ecfdf5');
    doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(11).text(title.toUpperCase(), left + 10, y + 6);
    doc.y = y + 30;
  };
  const row = (label: string, value: any) => {
    const text = value === null || value === undefined || String(value).trim() === '' ? '—' : String(value);
    const labelWidth = 150;
    const startY = doc.y;
    const height = Math.max(
      doc.font('Helvetica').fontSize(10).heightOfString(text, { width: contentWidth - labelWidth - 10 }),
      14
    );
    if (startY + height > doc.page.height - 80) { doc.addPage(); }
    const y = doc.y;
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(10).text(label, left + 10, y, { width: labelWidth - 10 });
    doc.fillColor(DARK).font('Helvetica').fontSize(10).text(text, left + labelWidth, y, { width: contentWidth - labelWidth - 10 });
    doc.y = y + height + 6;
    doc.moveTo(left, doc.y - 3).lineTo(left + contentWidth, doc.y - 3).strokeColor('#f3f4f6').lineWidth(0.5).stroke();
  };

  section('Booking Information');
  row('Booking Reference / ID', `${reference}  (${b.id})`);
  row('Booking Date', fmt(b.created_at));
  row('Requested Service', b.service);
  row('Requested Date & Time', 'Not specified (the booking form does not collect a preferred date)');
  row('Budget', b.budget);
  row('Booking Status', String(b.status || '').charAt(0).toUpperCase() + String(b.status || '').slice(1));

  section('Customer Details');
  row('Customer Name', b.full_name);
  row('Phone Number', b.phone_number);
  row('Email', b.email);
  row('Address', b.address);

  section('Customer Notes / Additional Requirements');
  row('Notes', b.notes);
  if (b.image_url) row('Attached Image', b.image_url);

  section('Referral Information');
  row('How did you hear about us?', b.referral_source || 'Not provided');
  if (b.referral_source === 'Friend / Referral') {
    row("Friend's Name", b.referral_friend_name);
    row("Friend's Email", b.referral_friend_email);
  }
  if (b.referral_source === 'Other') {
    row('Other Source Details', b.referral_other_details);
  }

  // Footer + page numbers on every page
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc.page.margins.bottom = 0; // allow drawing in the bottom margin without triggering a new page
    doc.fillColor(MUTED).font('Helvetica').fontSize(8)
      .text(
        `Generated on ${fmt(new Date())}  |  Cambridge Green Leaves  |  Confidential - internal use only  |  Page ${i + 1} of ${range.count}`,
        left, doc.page.height - 40, { width: contentWidth, align: 'center', lineBreak: false }
      );
  }

  doc.end();

  return finished;
}
