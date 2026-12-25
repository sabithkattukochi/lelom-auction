import { useState } from 'react';
import { ClipboardList, Eye, EyeOff, Plus, Sparkles, Trash2 } from 'lucide-react';

export const STANDARD_FIELD_META = [
  { key: 'photo_url', defaultLabel: 'Player Image', defaultEnabled: true, defaultRequired: true, locked: false },
  { key: 'name', defaultLabel: 'Player Name', defaultEnabled: true, defaultRequired: true, locked: true },
  { key: 'phone', defaultLabel: 'Phone Number', defaultEnabled: true, defaultRequired: true, locked: false },
  { key: 'place', defaultLabel: 'Place', defaultEnabled: true, defaultRequired: false, locked: false },
  { key: 'category', defaultLabel: 'Playing Category', defaultEnabled: true, defaultRequired: true, locked: false },
  { key: 'jersey_size', defaultLabel: 'Jersey Size', defaultEnabled: true, defaultRequired: true, locked: false },
  { key: 'jersey_name', defaultLabel: 'Jersey Name', defaultEnabled: true, defaultRequired: false, locked: false },
  { key: 'jersey_number', defaultLabel: 'Jersey Number', defaultEnabled: true, defaultRequired: true, locked: false },
];

export const CUSTOM_FIELD_TYPES = [
  { value: 'text', label: 'Short Text' },
  { value: 'number', label: 'Number' },
  { value: 'select', label: 'Dropdown List' },
  { value: 'checkbox', label: 'Checkbox (Yes / No)' },
  { value: 'textarea', label: 'Multi-line Notes' },
  { value: 'date', label: 'Date' },
];

const QUICK_PRESETS = [
  { label: 'Full Sleeve Needed', type: 'checkbox', required: false, publicVisible: false, placeholder: '' },
  { label: 'Age', type: 'number', required: true, publicVisible: true, placeholder: 'Enter age' },
  { label: 'ID / Aadhaar Last 4', type: 'text', required: false, publicVisible: false, placeholder: 'e.g. 1234' },
  { label: 'Previous Club / Team', type: 'text', required: false, publicVisible: true, placeholder: 'Optional' },
  {
    label: 'Preferred Foot / Arm',
    type: 'select',
    required: false,
    publicVisible: true,
    options: ['Right', 'Left', 'Both'],
  },
];

export function getNormalizedRegForm(raw) {
  const std = {};
  for (const def of STANDARD_FIELD_META) {
    const cur = raw?.standardFields?.[def.key] || {};
    const enabled = def.locked ? true : cur.enabled !== undefined ? Boolean(cur.enabled) : def.defaultEnabled;
    const required = def.locked ? true : enabled && (cur.required !== undefined ? Boolean(cur.required) : def.defaultRequired);
    std[def.key] = {
      enabled,
      required,
      label: String(cur.label || def.defaultLabel),
      ...(def.key === 'jersey_size'
        ? { sizeMode: String(cur.sizeMode || 'LETTERS').toUpperCase() === 'NUMERIC' ? 'NUMERIC' : 'LETTERS' }
        : {}),
    };
  }
  const customFields = Array.isArray(raw?.customFields) ? raw.customFields : [];
  return { standardFields: std, customFields };
}

export function RegistrationFormBuilder({ value, onChange }) {
  const config = getNormalizedRegForm(value);
  const [draft, setDraft] = useState({
    label: '',
    type: 'text',
    required: false,
    placeholder: '',
    optionsText: '',
    publicVisible: true,
  });

  function updateStandard(key, mode) {
    const nextStd = { ...config.standardFields };
    const prev = nextStd[key];
    if (mode === 'REQUIRED') {
      nextStd[key] = { ...prev, enabled: true, required: true };
    } else if (mode === 'OPTIONAL') {
      nextStd[key] = { ...prev, enabled: true, required: false };
    } else {
      nextStd[key] = { ...prev, enabled: false, required: false };
    }
    onChange({ ...config, standardFields: nextStd });
  }

  function updateStandardLabel(key, label) {
    onChange({
      ...config,
      standardFields: {
        ...config.standardFields,
        [key]: { ...config.standardFields[key], label },
      },
    });
  }

  function updateJerseySizeMode(sizeMode) {
    onChange({
      ...config,
      standardFields: {
        ...config.standardFields,
        jersey_size: { ...config.standardFields.jersey_size, sizeMode },
      },
    });
  }

  function addCustomField(fieldSpec) {
    const label = String(fieldSpec.label || '').trim();
    if (!label) return;
    const baseId = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const id = `cf_${baseId || 'custom'}_${Date.now().toString().slice(-4)}`;
    const options =
      fieldSpec.type === 'select'
        ? Array.isArray(fieldSpec.options)
          ? fieldSpec.options
          : String(fieldSpec.optionsText || '')
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean)
        : [];
    const nextField = {
      id,
      label,
      type: fieldSpec.type || 'text',
      required: Boolean(fieldSpec.required),
      placeholder: String(fieldSpec.placeholder || '').trim(),
      options,
      publicVisible: Boolean(fieldSpec.publicVisible),
    };
    onChange({
      ...config,
      customFields: [...config.customFields, nextField],
    });
  }

  function handleAddDraft() {
    if (!draft.label.trim()) return;
    addCustomField(draft);
    setDraft({
      label: '',
      type: 'text',
      required: false,
      placeholder: '',
      optionsText: '',
      publicVisible: true,
    });
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
      <div>
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-white">
          <ClipboardList className="h-4 w-4 text-amber-400" />
          Player Registration Form Customization
        </div>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Choose which built-in fields are Required, Optional, or Hidden, and add custom fields for players to fill. (Remember to click Save Tournament Info below.)
        </p>
      </div>

      {/* Standard Built-in Fields */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Built-In Fields</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {STANDARD_FIELD_META.map((def) => {
            const cur = config.standardFields[def.key];
            const mode = cur.enabled ? (cur.required ? 'REQUIRED' : 'OPTIONAL') : 'HIDDEN';
            return (
              <div
                key={def.key}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    value={cur.label}
                    onChange={(e) => updateStandardLabel(def.key, e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-bold text-white hover:border-slate-700 focus:border-amber-400 focus:bg-slate-900 focus:outline-none"
                    title="Click to customize field label"
                  />
                  {def.locked && (
                    <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-300">
                      Always Required
                    </span>
                  )}
                </div>

                {!def.locked && (
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900 p-0.5 text-[10px] font-extrabold">
                    {[
                      { k: 'REQUIRED', label: 'Required *', activeCls: 'bg-rose-500 text-white' },
                      { k: 'OPTIONAL', label: 'Optional', activeCls: 'bg-emerald-500 text-slate-950' },
                      { k: 'HIDDEN', label: 'Hidden', activeCls: 'bg-slate-700 text-slate-200' },
                    ].map((opt) => (
                      <button
                        key={opt.k}
                        type="button"
                        onClick={() => updateStandard(def.key, opt.k)}
                        className={`rounded-md py-1 cursor-pointer transition ${
                          mode === opt.k ? opt.activeCls : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {def.key === 'jersey_size' && cur.enabled && (
                  <div className="space-y-1 pt-1 border-t border-slate-800/80">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Size Options</div>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900 p-0.5 text-[10px] font-extrabold">
                      {[
                        { k: 'LETTERS', label: 'S, M, L, XL...' },
                        { k: 'NUMERIC', label: '36, 38, 40...' },
                      ].map((mOpt) => (
                        <button
                          key={mOpt.k}
                          type="button"
                          onClick={() => updateJerseySizeMode(mOpt.k)}
                          className={`rounded-md py-1 cursor-pointer transition ${
                            (cur.sizeMode || 'LETTERS') === mOpt.k
                              ? 'bg-amber-400 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {mOpt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Fields Builder */}
      <div className="space-y-3 pt-2 border-t border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Custom Fields ({config.customFields.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => addCustomField(preset)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-amber-300 hover:border-amber-400 cursor-pointer"
              >
                <Sparkles className="h-2.5 w-2.5" /> + {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Add New Custom Field Form */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
          <div className="grid sm:grid-cols-3 gap-2">
            <input
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              placeholder="Custom field name (e.g. Batting Hand)"
              className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <select
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value })}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              {CUSTOM_FIELD_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          {draft.type === 'select' ? (
            <input
              value={draft.optionsText}
              onChange={(e) => setDraft({ ...draft, optionsText: e.target.value })}
              placeholder="Dropdown options separated by comma (e.g. Right-Hand, Left-Hand)"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          ) : draft.type !== 'checkbox' && draft.type !== 'date' ? (
            <input
              value={draft.placeholder}
              onChange={(e) => setDraft({ ...draft, placeholder: e.target.value })}
              placeholder="Hint / placeholder text (optional)"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.required}
                  onChange={(e) => setDraft({ ...draft, required: e.target.checked })}
                  className="h-4 w-4 accent-rose-500 cursor-pointer"
                />
                <span>Necessary / Required *</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.publicVisible}
                  onChange={(e) => setDraft({ ...draft, publicVisible: e.target.checked })}
                  className="h-4 w-4 accent-sky-400 cursor-pointer"
                />
                <span>Visible to Public Viewers</span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleAddDraft}
              disabled={!draft.label.trim() || (draft.type === 'select' && !draft.optionsText.trim())}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Custom Field
            </button>
          </div>
        </div>

        {/* Configured Custom Fields List */}
        {config.customFields.length > 0 && (
          <div className="space-y-2">
            {config.customFields.map((cf, idx) => (
              <div
                key={cf.id || idx}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white truncate">{cf.label}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                      {cf.type}
                    </span>
                    {cf.required ? (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-300">
                        Required *
                      </span>
                    ) : (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                        Optional
                      </span>
                    )}
                  </div>
                  {cf.type === 'select' && cf.options?.length > 0 && (
                    <div className="text-[11px] text-slate-400 truncate">
                      Options: {cf.options.join(', ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...config,
                        customFields: config.customFields.map((item, i) =>
                          i === idx ? { ...item, required: !item.required } : item
                        ),
                      })
                    }
                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${
                      cf.required
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {cf.required ? 'Required' : 'Optional'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...config,
                        customFields: config.customFields.map((item, i) =>
                          i === idx ? { ...item, publicVisible: !item.publicVisible } : item
                        ),
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${
                      cf.publicVisible
                        ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                    title="Toggle whether public viewers can see this field answer"
                  >
                    {cf.publicVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    {cf.publicVisible ? 'Public' : 'Organiser Only'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...config,
                        customFields: config.customFields.filter((_, i) => i !== idx),
                      })
                    }
                    className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    title="Delete custom field"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
