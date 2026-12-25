import { useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, Download, X, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import { downloadBulkImportTemplateCsv } from '../lib/exportSquad.js';

function pickField(row, keys) {
  for (const k of Object.keys(row)) {
    const norm = k.trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (keys.includes(norm)) return String(row[k] ?? '').trim();
  }
  return '';
}

export function BulkImportModal({ open, onClose, tournament, existingPlayers = [], onImport }) {
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [importing, setImporting] = useState(false);

  if (!open) return null;

  const existingPhones = new Set(
    existingPlayers
      .filter((p) => p.approval_status !== 'REJECTED')
      .map((p) => String(p.phone || '').replace(/[\s\-()]/g, ''))
      .filter(Boolean)
  );

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParseError('');
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
      const parsed = rawRows
        .map((r) => ({
          lot_number: pickField(r, ['lot', 'lotnumber', 'serial', 'serialno', 'slno', 'no']),
          name: pickField(r, ['name', 'playername', 'fullname']),
          phone: pickField(r, ['phone', 'mobile', 'phonenumber', 'contact', 'whatsapp']),
          place: pickField(r, ['place', 'city', 'town', 'location']),
          category: pickField(r, ['category', 'role', 'playingrole', 'playingcategory']) || 'ALLROUNDER',
          jersey_size:
            pickField(r, ['jerseysize', 'size']) ||
            (tournament?.registration_form?.standardFields?.jersey_size?.sizeMode === 'NUMERIC' ? '40' : 'M'),
          jersey_name: pickField(r, ['jerseyname', 'shirtname']),
          jersey_number: pickField(r, ['jerseynumber', 'jerseyno', 'number']) || 'NIL',
          auction_set: pickField(r, ['auctionset', 'set', 'pool', 'tier']),
          base_price: pickField(r, ['baseprice', 'basebid', 'price']),
          photo_url: pickField(r, ['photourl', 'photo', 'image', 'imageurl']),
          stats_text: pickField(r, ['stats', 'statstext', 'notes']),
        }))
        .filter((r) => r.name);

      if (parsed.length === 0) {
        setParseError('No valid player rows found. Make sure your sheet has a "Name" column.');
        setRows([]);
      } else {
        setRows(parsed);
      }
    } catch (err) {
      setParseError(`Could not parse file: ${err.message}`);
      setRows([]);
    }
  }

  async function handleConfirm() {
    if (rows.length === 0) return;
    setImporting(true);
    setParseError('');
    try {
      await onImport(rows);
      setRows([]);
      setFileName('');
      onClose();
    } catch (err) {
      setParseError(err.message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
            <h3 className="font-display text-2xl font-black uppercase text-white">Bulk Player Import (CSV / Excel)</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#0d1018] p-3 text-xs">
          <span className="text-slate-300">
            Upload <strong className="text-white">.csv</strong> or <strong className="text-white">.xlsx</strong> with columns:{' '}
            <span className="text-amber-300">Name, Phone, Place, Category, JerseySize, JerseyName, JerseyNumber, AuctionSet, BasePrice</span>.
          </span>
          <button
            type="button"
            onClick={() => downloadBulkImportTemplateCsv(tournament)}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer shrink-0"
          >
            <Download className="h-3.5 w-3.5" /> Sample CSV
          </button>
        </div>

        <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-700 bg-slate-900/60 p-6 cursor-pointer hover:border-amber-400 transition">
          <Upload className="h-7 w-7 text-amber-400 mb-2" />
          <span className="text-xs font-black uppercase text-white">
            {fileName ? `Selected: ${fileName} (${rows.length} players)` : 'Choose CSV or Excel File'}
          </span>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileChange} className="hidden" />
        </label>

        {parseError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200">
            {parseError}
          </div>
        )}

        {rows.length > 0 && (
          <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-800 bg-[#0d1018]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2.5">Name</th>
                  <th className="p-2.5">Category</th>
                  <th className="p-2.5">Phone</th>
                  <th className="p-2.5">Set</th>
                  <th className="p-2.5">Jersey</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {rows.slice(0, 60).map((r, i) => {
                  const cleanPhone = String(r.phone || '').replace(/[\s\-()]/g, '');
                  const dupPhone = cleanPhone && existingPhones.has(cleanPhone);
                  return (
                    <tr key={i} className="hover:bg-slate-900/50">
                      <td className="p-2.5 font-bold text-white">{r.name}</td>
                      <td className="p-2.5 text-amber-300">{r.category}</td>
                      <td className="p-2.5 text-slate-300">
                        {r.phone || '-'}
                        {dupPhone && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-400">
                            <AlertTriangle className="h-3 w-3" /> Dup
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 text-slate-400">{r.auction_set || '-'}</td>
                      <td className="p-2.5 text-slate-400">{r.jersey_size} #{r.jersey_number}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > 60 && (
              <div className="p-2 text-center text-[11px] text-slate-400">
                Showing first 60 of {rows.length} parsed players.
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={rows.length === 0 || importing}
            onClick={handleConfirm}
            className="rounded-xl bg-emerald-500 px-5 py-2 text-xs font-black uppercase text-slate-950 disabled:opacity-40 cursor-pointer"
          >
            {importing ? 'Importing...' : `Import ${rows.length} Approved Players`}
          </button>
        </div>
      </div>
    </div>
  );
}
