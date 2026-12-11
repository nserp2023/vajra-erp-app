import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Package, RefreshCw, X, Image as ImageIcon } from 'lucide-react';
import { sb } from '../lib/supabase';
import { useToast } from '../components/Toast';
import { StockItemFull } from '../lib/types';
import { formatDateTime, formatINR, LoadProgress, optimizeCloudinaryUrl } from '../lib/format';
import { loadStockFullWithProgress } from '../lib/catalogCache';
import { LoadingProgressBar } from '../components/LoadingProgressBar';

interface MovementRow {
  reference_id?: number;
  txn_type?: string;
  final_effect?: number;
  last_updated?: string;
}

export const StockPage: React.FC = () => {
  const { toast } = useToast();
  const [items, setItems] = useState<StockItemFull[]>([]);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<LoadProgress>({
    label: 'Loading Stock...',
    loaded: 0,
    total: null,
    remaining: null,
    percent: 5,
  });
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'low' | 'zero'>('all');
  const [dept, setDept] = useState<'ALL' | 'ELECTRICAL' | 'PLUMBING' | 'INTERLOCK'>('ALL');

  const [selected, setSelected] = useState<StockItemFull | null>(null);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [loadingMov, setLoadingMov] = useState(false);

  const load = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setProgress({ label: 'Loading Stock...', loaded: 0, total: null, remaining: null, percent: 5 });
      try {
        const merged = await loadStockFullWithProgress(forceRefresh, (p) => setProgress(p));
        setItems(merged);
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Failed to load stock', 'error');
      } finally {
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    return items.filter((it) => {
      const bal = Number(it.balance || 0);
      const minQ = Number(it.minimum_qty || 0);
      if (dept !== 'ALL' && String(it.department || 'ALL').toUpperCase() !== dept) return false;
      if (stockFilter === 'in' && bal <= 0) return false;
      if (stockFilter === 'zero' && bal > 0) return false;
      if (stockFilter === 'low' && !(bal > 0 && minQ > 0 && bal <= minQ)) return false;
      if (!tokens.length) return true;
      const hay = `${it.item_code} ${it.item_name} ${it.barcode || ''} ${it.hsn_code || ''} ${it.brand || ''}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [items, search, stockFilter, dept]);

  const openMovements = async (it: StockItemFull) => {
    setSelected(it);
    setMovements([]);
    setLoadingMov(true);
    const { data } = await sb
      .from('stock_transaction_final')
      .select('*')
      .eq('item_code', it.item_code)
      .order('last_updated', { ascending: false })
      .limit(40);
    setMovements((data || []) as MovementRow[]);
    setLoadingMov(false);
  };

  return (
    <div className="space-y-4 animate-in">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs space-y-2.5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item name, code, barcode, brand..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
            />
          </div>
          <button
            onClick={() => load(true)}
            disabled={loading}
            className="px-3 h-10 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
            title="Refresh live stock"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: `All (${items.length})` },
              { id: 'in', label: 'In Stock' },
              { id: 'low', label: 'Low Stock' },
              { id: 'zero', label: 'Zero / Neg' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setStockFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                stockFilter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {f.label}
            </button>
          ))}
          <select
            value={dept}
            onChange={(e) => setDept(e.target.value as typeof dept)}
            className="ml-auto px-2.5 py-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
          >
            <option value="ALL">All Dept</option>
            <option value="ELECTRICAL">Electrical</option>
            <option value="PLUMBING">Plumbing</option>
            <option value="INTERLOCK">Interlock</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingProgressBar label="Loading Stock..." progress={progress} />
      ) : (
        <div className="space-y-2">
          {filtered.slice(0, 120).map((it) => {
            const bal = Number(it.balance || 0);
            return (
              <button
                key={it.item_code}
                onClick={() => openMovements(it)}
                className="w-full text-left bg-white rounded-2xl border border-slate-200/80 p-3 shadow-xs hover:border-blue-300 flex items-center gap-3 transition"
              >
                <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                  {it.product_image_url ? (
                    <img
                      src={optimizeCloudinaryUrl(it.product_image_url, 120)}
                      alt={it.item_name}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-slate-300" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{it.item_name}</div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                    <span>{it.item_code}</span>
                    {it.hsn_code && <span>HSN {it.hsn_code}</span>}
                    <span>P1: {formatINR(it.price1_gst || it.price1, false)}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-base font-black ${bal > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>{bal}</div>
                  <div className="text-[10px] font-bold text-slate-400">Stock</div>
                </div>
              </button>
            );
          })}
          {filtered.length > 120 && (
            <div className="text-center text-xs text-slate-400 py-3">
              Showing first 120 of {filtered.length} items — refine your search above.
            </div>
          )}
        </div>
      )}

      {/* Item Movement Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-blue-600">{selected.item_code}</div>
                <h3 className="text-sm font-black text-slate-900">{selected.item_name}</h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  Balance: <strong className="text-slate-900">{selected.balance || 0}</strong> • P1:{' '}
                  {formatINR(selected.price1_gst || selected.price1)} • P3: {formatINR(selected.price3_gst || selected.price3)}
                </div>
              </div>
              <button onClick={() => setSelected(null)} className="p-2 rounded-xl hover:bg-slate-200 text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" />
                Recent Stock Movements
              </div>
              {loadingMov ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading ledger...</div>
              ) : movements.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No ledger movements found.</div>
              ) : (
                movements.map((m, i) => {
                  const eff = Number(m.final_effect || 0);
                  return (
                    <div
                      key={i}
                      className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-800">{m.txn_type || 'TXN'}</div>
                        <div className="text-[10px] text-slate-500">
                          Ref #{m.reference_id || '—'} • {formatDateTime(m.last_updated)}
                        </div>
                      </div>
                      <span className={`font-black ${eff >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {eff >= 0 ? `+${eff}` : eff}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
