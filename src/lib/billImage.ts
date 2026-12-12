import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PrintableDocument } from '../components/BillPrintModal';
import { formatINR, formatShortDate, normalizeMobile10, openWhatsApp } from './format';

interface BillShareNativePlugin {
  shareBill(options: {
    base64: string;
    filename: string;
    text: string;
    phone?: string;
    preferWhatsApp?: boolean;
  }): Promise<{ shared: boolean }>;
}

const BillShareNative = registerPlugin<BillShareNativePlugin>('BillShare');

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      // Break super long unbroken tokens if needed
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function buildBillWhatsAppText(doc: PrintableDocument): string {
  const isInterlock = doc.items.some((it) => String(it.department || '').toUpperCase() === 'INTERLOCK');
  const companyName = isInterlock ? 'SN TRADERS' : 'VAJRA LIGHTS & ELECTRICALS';
  const lines = [
    `🏬 *${companyName}*`,
    `🧾 *${doc.title}: ${doc.docNumber}*`,
    `📅 Date: ${formatShortDate(doc.date)}`,
    `👤 Customer: ${doc.customerName || 'Walk-in'}`,
    '',
    ...doc.items.slice(0, 15).map(
      (it, idx) =>
        `${idx + 1}. ${it.item_name} (${it.quantity} × ₹${Number(it.price_gst || 0).toFixed(2)}) = ₹${(
          it.quantity * Number(it.price_gst || 0)
        ).toFixed(2)}`
    ),
    ...(doc.items.length > 15 ? [`... +${doc.items.length - 15} more items`] : []),
    '',
    `💰 *Total: ${formatINR(doc.totalAmount)}*`,
    ...(doc.paymentType ? [`💳 Mode: ${doc.paymentType}`] : []),
    ...(doc.paidAmount !== undefined && doc.paymentType && doc.paymentType !== 'CASH'
      ? [`✅ Paid: ${formatINR(doc.paidAmount)}`]
      : []),
    ...(doc.balanceAmount && doc.balanceAmount > 0 ? [`⏳ Balance: ${formatINR(doc.balanceAmount)}`] : []),
    '',
    'Thank you for shopping with VAJRA! 🙏',
  ];
  return lines.join('\n');
}

export interface GeneratedBillImage {
  blob: Blob;
  file: File;
  base64: string;
  filename: string;
}

/**
 * Renders a razor-sharp 1080px HD printable GST Invoice PNG on an offscreen Canvas.
 * Works 100% offline, in Dark Mode, on Android 8.1+, iOS Safari, and Desktop with zero CSS/oklch issues.
 */
export async function generateBillImage(doc: PrintableDocument): Promise<GeneratedBillImage> {
  const W = 1080;
  const PAD = 48;
  const INNER = W - PAD * 2;
  const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';

  const isInterlock = doc.items.some((it) => String(it.department || '').toUpperCase() === 'INTERLOCK');
  const companyName = isInterlock ? 'SN TRADERS' : 'VAJRA LIGHTS & ELECTRICALS';
  const custGst = String(doc.customerGst || '').trim().toUpperCase();
  const isInterState = /^\d{2}/.test(custGst) && custGst.slice(0, 2) !== '32';

  const qrImg = await loadImage('./paymentQR.png');

  // Measure pass to compute exact dynamic height
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d')!;

  const colItemW = 470;
  mctx.font = `700 22px ${FONT}`;
  const measuredItems = doc.items.map((it) => {
    const nameLines = wrapText(mctx, it.item_name || it.item_code, colItemW);
    const subParts = [it.item_code];
    if (it.hsn_code) subParts.push(`HSN ${it.hsn_code}`);
    if (it.discount_percent && Number(it.discount_percent) > 0) subParts.push(`Disc ${it.discount_percent}%`);
    const subText = subParts.filter(Boolean).join(' • ');
    const rowH = Math.max(66, nameLines.length * 28 + 34);
    return { item: it, nameLines, subText, rowH };
  });

  // Customer info height
  const custLinesCount =
    2 +
    (doc.customerMobile ? 1 : 0) +
    (doc.customerGst ? 1 : 0) +
    (doc.customerAddress ? 1 : 0);
  const metaRightCount =
    3 + (doc.paymentType ? 1 : 0) + (doc.salesman ? 1 : 0);
  const metaBoxH = Math.max(custLinesCount, metaRightCount) * 30 + 38;

  const headerH = 162;
  const tableHeaderH = 50;
  const itemsTotalH = measuredItems.reduce((s, r) => s + r.rowH, 0);
  const footerH = 235 + (doc.remark ? 30 : 0);
  const totalH = PAD + headerH + 22 + metaBoxH + 26 + tableHeaderH + itemsTotalH + 26 + footerH + PAD;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Math.ceil(totalH);
  const ctx = canvas.getContext('2d')!;

  // Crisp White Invoice Paper Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top brand accent bar
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1d4ed8');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 12);

  let y = PAD + 14;

  // Company Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 38px ${FONT}`;
  ctx.fillText(companyName, W / 2, y + 32);

  ctx.fillStyle = '#475569';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('GSTIN: 32APBPN5593H1ZT  •  State: KERALA [32]', W / 2, y + 66);

  // Document Title Pill
  ctx.font = `800 20px ${FONT}`;
  const titleUpper = doc.title.toUpperCase();
  const titleW = Math.max(240, ctx.measureText(titleUpper).width + 56);
  drawRoundedRect(ctx, (W - titleW) / 2, y + 84, titleW, 40, 20);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(titleUpper, W / 2, y + 111);

  y += headerH;

  // Divider
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();

  y += 22;

  // Customer & Document Metadata Card
  drawRoundedRect(ctx, PAD, y, INNER, metaBoxH, 18);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let ly = y + 32;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = `800 16px ${FONT}`;
  ctx.fillText('CUSTOMER', PAD + 22, ly);
  ly += 30;
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 24px ${FONT}`;
  const custNameShort = (doc.customerName || 'WALK-IN CUSTOMER').slice(0, 32);
  ctx.fillText(custNameShort, PAD + 22, ly);
  ctx.fillStyle = '#475569';
  ctx.font = `600 19px ${FONT}`;
  if (doc.customerMobile) {
    ly += 28;
    ctx.fillText(`Mob: ${doc.customerMobile}`, PAD + 22, ly);
  }
  if (doc.customerGst) {
    ly += 28;
    ctx.fillText(`GSTIN: ${doc.customerGst}`, PAD + 22, ly);
  }
  if (doc.customerAddress) {
    ly += 28;
    ctx.fillText(doc.customerAddress.slice(0, 40), PAD + 22, ly);
  }

  let ry = y + 32;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = `800 16px ${FONT}`;
  ctx.fillText('DOCUMENT NO', W - PAD - 22, ry);
  ry += 30;
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 24px ${FONT}`;
  ctx.fillText(doc.docNumber || 'AUTO', W - PAD - 22, ry);
  ctx.fillStyle = '#475569';
  ctx.font = `600 19px ${FONT}`;
  ry += 28;
  ctx.fillText(`Date: ${formatShortDate(doc.date)}`, W - PAD - 22, ry);
  if (doc.paymentType) {
    ry += 28;
    ctx.fillStyle = '#1e293b';
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(`Payment: ${doc.paymentType}`, W - PAD - 22, ry);
  }
  if (doc.salesman) {
    ry += 28;
    ctx.fillStyle = '#475569';
    ctx.font = `600 19px ${FONT}`;
    ctx.fillText(`Staff: ${doc.salesman}`, W - PAD - 22, ry);
  }

  y += metaBoxH + 26;

  // Table Header
  drawRoundedRect(ctx, PAD, y, INNER, tableHeaderH, 10);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();

  const xHash = PAD + 14;
  const xItem = PAD + 56;
  const xQty = PAD + 615;
  const xRate = PAD + 745;
  const xGst = PAD + 835;
  const xTotal = W - PAD - 16;

  ctx.fillStyle = '#334155';
  ctx.font = `800 17px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('#', xHash, y + 32);
  ctx.fillText('ITEM DESCRIPTION', xItem, y + 32);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', xQty, y + 32);
  ctx.fillText('RATE', xRate, y + 32);
  ctx.fillText(isInterState ? 'IGST' : 'GST', xGst, y + 32);
  ctx.fillText('TOTAL', xTotal, y + 32);

  y += tableHeaderH;

  // Table Rows
  measuredItems.forEach((row, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(PAD, y, INNER, row.rowH);
    }

    const it = row.item;
    const lineTotal = Number(it.quantity || 0) * Number(it.price_gst || 0);
    const firstLineY = y + 30;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(String(idx + 1), xHash, firstLineY);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 22px ${FONT}`;
    row.nameLines.forEach((line, li) => {
      ctx.fillText(line, xItem, firstLineY + li * 28);
    });

    ctx.fillStyle = '#64748b';
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText(row.subText, xItem, firstLineY + row.nameLines.length * 28 - 2);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 21px ${FONT}`;
    ctx.fillText(String(it.quantity), xQty, firstLineY);

    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(Number(it.price_gst || 0).toFixed(2), xRate, firstLineY);

    ctx.fillStyle = '#64748b';
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText(`${Number(it.gst_percent || 0)}%`, xGst, firstLineY);

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText(lineTotal.toFixed(2), xTotal, firstLineY);

    y += row.rowH;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, y);
    ctx.lineTo(W - PAD, y);
    ctx.stroke();
  });

  y += 22;

  // Bold Top Border for Footer
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();

  y += 26;

  // Footer Left: Payment QR + UPI ID + Remark
  if (qrImg) {
    drawRoundedRect(ctx, PAD, y, 132, 132, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.drawImage(qrImg, PAD + 6, y + 6, 120, 120);
  }

  const qrTextX = qrImg ? PAD + 152 : PAD;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 21px ${FONT}`;
  ctx.fillText('Scan to Pay (UPI)', qrTextX, y + 34);
  ctx.fillStyle = '#475569';
  ctx.font = `600 19px ${FONT}`;
  ctx.fillText('q137103198@ybl', qrTextX, y + 64);
  const totalQty = doc.items.reduce((s, r) => s + Number(r.quantity || 0), 0);
  ctx.fillStyle = '#64748b';
  ctx.font = `700 18px ${FONT}`;
  ctx.fillText(`Items: ${doc.items.length}  •  Total Qty: ${totalQty}`, qrTextX, y + 98);
  if (doc.remark) {
    ctx.fillStyle = '#475569';
    ctx.font = `italic 600 17px ${FONT}`;
    ctx.fillText(`Note: ${doc.remark.slice(0, 42)}`, qrTextX, y + 128);
  }

  // Footer Right: Totals Box
  let ty = y + 24;
  ctx.textAlign = 'right';
  if (doc.roundOff !== undefined && Math.abs(doc.roundOff) > 0.001) {
    ctx.fillStyle = '#64748b';
    ctx.font = `600 19px ${FONT}`;
    ctx.fillText(`Round Off: ${doc.roundOff > 0 ? '+' : ''}${doc.roundOff.toFixed(2)}`, W - PAD, ty);
    ty += 34;
  }

  // Highlighted Grand Total Pill
  const totalPillW = 360;
  drawRoundedRect(ctx, W - PAD - totalPillW, ty - 24, totalPillW, 56, 14);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText('GRAND TOTAL', W - PAD - totalPillW + 20, ty + 11);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'right';
  ctx.font = `900 28px ${FONT}`;
  ctx.fillText(formatINR(doc.totalAmount), W - PAD - 20, ty + 13);
  ty += 56;

  if (doc.paidAmount !== undefined) {
    ctx.fillStyle = '#047857';
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(`Paid: ${formatINR(doc.paidAmount)}`, W - PAD, ty);
    ty += 30;
  }
  if (doc.balanceAmount !== undefined && doc.balanceAmount > 0) {
    ctx.fillStyle = '#e11d48';
    ctx.font = `800 21px ${FONT}`;
    ctx.fillText(`Balance Due: ${formatINR(doc.balanceAmount)}`, W - PAD, ty);
  }

  // Bottom Thank You Strip
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = `600 17px ${FONT}`;
  ctx.fillText(`Thank you for shopping with ${companyName}!`, W / 2, canvas.height - PAD + 6);

  const safeDocNo = (doc.docNumber || 'BILL').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `VAJRA_${safeDocNo}.png`;

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to generate bill image'))), 'image/png');
  });
  const file = new File([blob], filename, { type: 'image/png' });

  return { blob, file, base64, filename };
}

export async function downloadBillImageFile(img: GeneratedBillImage) {
  if (Capacitor.isNativePlatform()) {
    await BillShareNative.shareBill({
      base64: img.base64,
      filename: img.filename,
      text: '',
      preferWhatsApp: false,
    });
    return;
  }
  const url = URL.createObjectURL(img.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = img.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareBillToWhatsApp(
  doc: PrintableDocument
): Promise<{ method: 'native' | 'webshare' | 'download_fallback' | 'cancelled' }> {
  const text = buildBillWhatsAppText(doc);
  const img = await generateBillImage(doc);
  const phone = normalizeMobile10(doc.customerMobile);

  // 1. Native Android APK (Capacitor custom FileProvider + WhatsApp/Share Intent)
  if (Capacitor.isNativePlatform()) {
    await BillShareNative.shareBill({
      base64: img.base64,
      filename: img.filename,
      text,
      phone,
      preferWhatsApp: true,
    });
    return { method: 'native' };
  }

  // 2. Web App PWA (Android Chrome / iOS Safari native share sheet with PNG file + text)
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };
  if (typeof nav.share === 'function') {
    const shareData: ShareData = {
      files: [img.file],
      title: `${doc.title} ${doc.docNumber}`,
      text,
    };
    const canShareFiles = typeof nav.canShare === 'function' ? nav.canShare(shareData) : true;
    if (canShareFiles) {
      try {
        await nav.share(shareData);
        return { method: 'webshare' };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { method: 'cancelled' };
        }
        // Fall through to download + WhatsApp fallback if browser blocked file share
      }
    }
  }

  // 3. Desktop / Unsupported browser fallback: save Bill PNG + open WhatsApp with text
  downloadBillImageFile(img);
  openWhatsApp(doc.customerMobile, text);
  return { method: 'download_fallback' };
}
