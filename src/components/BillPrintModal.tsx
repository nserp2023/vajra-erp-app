import React, { useState } from 'react';
import { Printer, X, Share2, Download, Loader2 } from 'lucide-react';
import { formatINR, formatShortDate } from '../lib/format';
import { downloadBillImageFile, generateBillImage, shareBillToWhatsApp } from '../lib/billImage';
import { useToast } from './Toast';

export interface PrintableDocItem {
  item_code: string;
  item_name: string;
  hsn_code?: string;
  quantity: number;
  price: number;
  discount_percent?: number;
  gst_percent?: number;
  price_gst: number;
  department?: string;
}

export interface PrintableDocument {
  title: string;
  docNumber: string;
  date: string;
  customerName: string;
  customerMobile?: string;
  customerGst?: string;
  customerAddress?: string;
  paymentType?: string;
  paidAmount?: number;
  balanceAmount?: number;
  salesman?: string;
  remark?: string;
  totalAmount: number;
  roundOff?: number;
  items: PrintableDocItem[];
}

interface Props {
  doc: PrintableDocument | null;
  onClose: () => void;
}

export const BillPrintModal: React.FC<Props> = ({ doc, onClose }) => {
  const { toast } = useToast();
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState(false);

  if (!doc) return null;

  const isInterlock = doc.items.some((it) => String(it.department || '').toUpperCase() === 'INTERLOCK');
  const companyName = isInterlock ? 'SN TRADERS' : 'VAJRA LIGHTS & ELECTRICALS';
  const custGst = String(doc.customerGst || '').trim().toUpperCase();
  const isInterState = /^\d{2}/.test(custGst) && custGst.slice(0, 2) !== '32';

  const handleWhatsAppShare = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const res = await shareBillToWhatsApp(doc);
      if (res.method === 'download_fallback') {
        toast('Bill image downloaded — attach it in WhatsApp!', 'info');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to share bill image', 'error');
    } finally {
      setSharing(false);
    }
  };

  const handleDownloadBillImage = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const img = await generateBillImage(doc);
      await downloadBillImageFile(img);
      toast(`Bill image ready: ${img.filename}`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save bill image', 'error');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl max-h-[94vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 no-print">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">{doc.title}</h3>
            <p className="text-xs text-slate-500">{doc.docNumber}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={sharing}
              onClick={handleWhatsAppShare}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 transition"
              title="Share Bill Image + Details on WhatsApp"
            >
              {sharing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Share2 className="w-3.5 h-3.5" />}
              WhatsApp Bill
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadBillImage}
              className="p-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold flex items-center gap-1 disabled:opacity-60"
              title="Download Bill Image (PNG)"
              aria-label="Download Bill Image"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-slate-200 text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Surface */}
        <div id="vajra-print-area" className="p-5 sm:p-6 overflow-y-auto text-slate-900 text-xs">
          <div className="text-center border-b-2 border-slate-900 pb-3 mb-3">
            <div className="text-lg font-black tracking-wide">{companyName}</div>
            <div className="text-[11px] text-slate-600">GSTIN: 32APBPN5593H1ZT • State: KERALA [32]</div>
            <div className="inline-block mt-1.5 px-3 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold tracking-widest uppercase">
              {doc.title}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-500">Customer</div>
              <div className="font-bold text-sm text-slate-900">{doc.customerName || 'WALK-IN CUSTOMER'}</div>
              {doc.customerMobile && <div className="text-slate-600">Mob: {doc.customerMobile}</div>}
              {doc.customerGst && <div className="text-slate-600">GSTIN: {doc.customerGst}</div>}
              {doc.customerAddress && <div className="text-slate-600">{doc.customerAddress}</div>}
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase font-bold text-slate-500">Document No</div>
              <div className="font-bold text-sm">{doc.docNumber}</div>
              <div className="text-slate-600">Date: {formatShortDate(doc.date)}</div>
              {doc.paymentType && <div className="font-semibold text-slate-700">Payment: {doc.paymentType}</div>}
              {doc.salesman && <div className="text-slate-600">Staff: {doc.salesman}</div>}
            </div>
          </div>

          <table className="w-full border-collapse mb-4">
            <thead>
              <tr className="border-y border-slate-300 bg-slate-100 text-[10px] uppercase text-slate-600">
                <th className="py-2 px-1.5 text-left">#</th>
                <th className="py-2 px-1.5 text-left">Item</th>
                <th className="py-2 px-1.5 text-right">Qty</th>
                <th className="py-2 px-1.5 text-right">Rate</th>
                <th className="py-2 px-1.5 text-right">{isInterState ? 'IGST' : 'GST'}</th>
                <th className="py-2 px-1.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {doc.items.map((it, i) => {
                const lineTotal = Number(it.quantity || 0) * Number(it.price_gst || 0);
                return (
                  <tr key={`${it.item_code}-${i}`} className="border-b border-slate-100">
                    <td className="py-1.5 px-1.5 text-slate-500">{i + 1}</td>
                    <td className="py-1.5 px-1.5">
                      <div className="font-semibold text-slate-900">{it.item_name}</div>
                      <div className="text-[10px] text-slate-500">
                        {it.item_code}
                        {it.hsn_code ? ` • HSN ${it.hsn_code}` : ''}
                      </div>
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-semibold">{it.quantity}</td>
                    <td className="py-1.5 px-1.5 text-right">{Number(it.price_gst || 0).toFixed(2)}</td>
                    <td className="py-1.5 px-1.5 text-right text-slate-500">{Number(it.gst_percent || 0)}%</td>
                    <td className="py-1.5 px-1.5 text-right font-bold">{lineTotal.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="flex items-start justify-between gap-4 border-t-2 border-slate-900 pt-3">
            <div className="flex items-center gap-3">
              <img src="./paymentQR.png" alt="UPI QR" className="w-16 h-16 rounded-lg border border-slate-200 object-contain" />
              <div className="text-[10px] text-slate-600 max-w-[160px]">
                <div className="font-bold text-slate-900">Scan to Pay (UPI)</div>
                <div>q137103198@ybl</div>
                {doc.remark && <div className="mt-1 italic text-slate-500">Note: {doc.remark}</div>}
              </div>
            </div>
            <div className="text-right space-y-1 min-w-[150px]">
              {doc.roundOff !== undefined && Math.abs(doc.roundOff) > 0.001 && (
                <div className="text-slate-500">Round Off: {doc.roundOff.toFixed(2)}</div>
              )}
              <div className="text-base font-black text-slate-950">Total: {formatINR(doc.totalAmount)}</div>
              {doc.paidAmount !== undefined && (
                <div className="text-emerald-700 font-semibold">Paid: {formatINR(doc.paidAmount)}</div>
              )}
              {doc.balanceAmount !== undefined && doc.balanceAmount > 0 && (
                <div className="text-rose-600 font-bold">Balance: {formatINR(doc.balanceAmount)}</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
