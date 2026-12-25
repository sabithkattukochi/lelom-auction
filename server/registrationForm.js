/**
 * Configurable player registration form schema, defaults, and submission validator.
 * Allows tournament organisers to toggle which built-in fields are Required / Optional / Hidden
 * and define arbitrary custom fields (text, number, select, checkbox, textarea, date).
 */

export const JERSEY_SIZE_LETTERS = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
export const JERSEY_SIZE_NUMERIC = ['36', '38', '40', '42', '44', '46', '48'];
export const VALID_JERSEY_SIZES = [
  ...JERSEY_SIZE_LETTERS,
  'Small',
  'Medium',
  'Large',
  ...JERSEY_SIZE_NUMERIC,
];
export const VALID_CUSTOM_FIELD_TYPES = ['text', 'number', 'select', 'checkbox', 'textarea', 'date'];

export const STANDARD_FIELD_DEFS = [
  { key: 'photo_url', defaultLabel: 'Player Image', defaultEnabled: true, defaultRequired: true, lockedRequired: false },
  { key: 'name', defaultLabel: 'Player Name', defaultEnabled: true, defaultRequired: true, lockedRequired: true },
  { key: 'phone', defaultLabel: 'Phone Number', defaultEnabled: true, defaultRequired: true, lockedRequired: false },
  { key: 'place', defaultLabel: 'Place', defaultEnabled: true, defaultRequired: false, lockedRequired: false },
  { key: 'category', defaultLabel: 'Playing Category', defaultEnabled: true, defaultRequired: true, lockedRequired: false },
  { key: 'jersey_size', defaultLabel: 'Jersey Size', defaultEnabled: true, defaultRequired: true, lockedRequired: false },
  { key: 'jersey_name', defaultLabel: 'Jersey Name', defaultEnabled: true, defaultRequired: false, lockedRequired: false },
  { key: 'jersey_number', defaultLabel: 'Jersey Number', defaultEnabled: true, defaultRequired: true, lockedRequired: false },
];

export function getDefaultRegistrationFormConfig() {
  const standardFields = {};
  for (const def of STANDARD_FIELD_DEFS) {
    standardFields[def.key] = {
      enabled: def.defaultEnabled,
      required: def.defaultRequired,
      label: def.defaultLabel,
      ...(def.key === 'jersey_size' ? { sizeMode: 'LETTERS' } : {}),
    };
  }
  return {
    standardFields,
    customFields: [],
  };
}

function slugifyFieldId(raw, fallbackIdx) {
  const base = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base ? `cf_${base}` : `cf_field_${fallbackIdx + 1}`;
}

export function normalizeRegistrationFormConfig(raw) {
  const defaults = getDefaultRegistrationFormConfig();
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return defaults;
  }

  const rawStd = parsed.standardFields && typeof parsed.standardFields === 'object' ? parsed.standardFields : {};
  const standardFields = {};
  for (const def of STANDARD_FIELD_DEFS) {
    const incoming = rawStd[def.key] && typeof rawStd[def.key] === 'object' ? rawStd[def.key] : {};
    const enabled = def.lockedRequired
      ? true
      : incoming.enabled !== undefined
      ? Boolean(incoming.enabled)
      : def.defaultEnabled;
    const required = def.lockedRequired
      ? true
      : enabled && (incoming.required !== undefined ? Boolean(incoming.required) : def.defaultRequired);
    const label = String(incoming.label || def.defaultLabel).trim() || def.defaultLabel;
    standardFields[def.key] = {
      enabled,
      required,
      label,
      ...(def.key === 'jersey_size'
        ? { sizeMode: String(incoming.sizeMode || 'LETTERS').toUpperCase() === 'NUMERIC' ? 'NUMERIC' : 'LETTERS' }
        : {}),
    };
  }

  const seenIds = new Set();
  const rawCustom = Array.isArray(parsed.customFields) ? parsed.customFields : [];
  const customFields = [];
  for (let i = 0; i < Math.min(rawCustom.length, 30); i++) {
    const item = rawCustom[i];
    if (!item || typeof item !== 'object') continue;
    const label = String(item.label || '').trim().slice(0, 80);
    if (!label) continue;

    let id = String(item.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!id) id = slugifyFieldId(label, i);
    while (seenIds.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seenIds.add(id);

    const rawType = String(item.type || 'text').trim().toLowerCase();
    const type = VALID_CUSTOM_FIELD_TYPES.includes(rawType) ? rawType : 'text';
    const rawOptions = Array.isArray(item.options)
      ? item.options
      : typeof item.options === 'string'
      ? item.options.split(',')
      : [];
    const options =
      type === 'select'
        ? rawOptions.map((o) => String(o).trim()).filter(Boolean).slice(0, 40)
        : [];

    customFields.push({
      id,
      label,
      type,
      required: Boolean(item.required),
      placeholder: String(item.placeholder || '').trim().slice(0, 120),
      options,
      publicVisible: Boolean(item.publicVisible),
    });
  }

  return { standardFields, customFields };
}

export function sanitizeCustomFieldValues(rawValues) {
  if (!rawValues) return {};
  let obj = rawValues;
  if (typeof rawValues === 'string') {
    try {
      obj = JSON.parse(rawValues);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = String(k || '').trim().slice(0, 80);
    if (!key) continue;
    if (typeof v === 'boolean') {
      clean[key] = v;
    } else {
      const str = String(v ?? '').trim().slice(0, 500);
      if (str !== '') clean[key] = str;
    }
  }
  return clean;
}

export function filterPublicCustomFields(rawValues, formConfig) {
  const values = sanitizeCustomFieldValues(rawValues);
  const config = normalizeRegistrationFormConfig(formConfig);
  const publicIds = new Set(config.customFields.filter((f) => f.publicVisible).map((f) => f.id));
  const out = {};
  for (const [k, v] of Object.entries(values)) {
    if (publicIds.has(k)) out[k] = v;
  }
  return out;
}

export function validatePlayerRegistrationSubmission(
  rawConfig,
  body = {},
  {
    sanitizeImageUrl = (v) => String(v || '').trim(),
    normalizePhone = (v) => String(v || '').trim().replace(/[\s\-()]/g, ''),
  } = {}
) {
  const config = normalizeRegistrationFormConfig(rawConfig);
  const sf = config.standardFields;

  const photoUrl = sf.photo_url.enabled ? sanitizeImageUrl(body.photo_url || '') : '';
  const name = String(body.name || '').trim();
  const phone = sf.phone.enabled ? normalizePhone(body.phone || '') : '';
  const place = sf.place.enabled ? String(body.place || '').trim() : '';
  const rawCategory = sf.category.enabled ? String(body.category || '').trim() : '';
  const category = rawCategory ? rawCategory.toUpperCase() : '';
  const rawJerseySize = sf.jersey_size.enabled ? String(body.jersey_size || '').trim() : '';
  const jerseyName = sf.jersey_name.enabled ? String(body.jersey_name || '').trim() : '';
  const jerseyNumber = sf.jersey_number.enabled ? String(body.jersey_number || '').trim() : '';

  if (sf.photo_url.enabled && sf.photo_url.required && !photoUrl) {
    return { ok: false, error: `${sf.photo_url.label} is required.` };
  }
  if (!name) {
    return { ok: false, error: `${sf.name.label} is required.` };
  }
  if (sf.phone.enabled && sf.phone.required && (!phone || phone.length < 7)) {
    return { ok: false, error: `Valid ${sf.phone.label} is required.` };
  }
  if (sf.phone.enabled && phone && phone.length < 7) {
    return { ok: false, error: `Please enter a valid ${sf.phone.label}.` };
  }
  if (sf.place.enabled && sf.place.required && !place) {
    return { ok: false, error: `${sf.place.label} is required.` };
  }
  if (sf.category.enabled && sf.category.required && !category) {
    return { ok: false, error: `${sf.category.label} is required.` };
  }
  if (sf.jersey_size.enabled && sf.jersey_size.required && !rawJerseySize) {
    return { ok: false, error: `${sf.jersey_size.label} is required.` };
  }
  const allowedJerseySizes =
    sf.jersey_size.sizeMode === 'NUMERIC'
      ? JERSEY_SIZE_NUMERIC
      : [...JERSEY_SIZE_LETTERS, 'Small', 'Medium', 'Large'];
  const canonicalJerseySize = rawJerseySize
    ? allowedJerseySizes.find((s) => s.toLowerCase() === rawJerseySize.toLowerCase()) || ''
    : '';
  if (rawJerseySize && !canonicalJerseySize) {
    return { ok: false, error: `Invalid ${sf.jersey_size.label}.` };
  }
  if (sf.jersey_name.enabled && sf.jersey_name.required && !jerseyName) {
    return { ok: false, error: `${sf.jersey_name.label} is required.` };
  }
  if (sf.jersey_number.enabled && sf.jersey_number.required && !jerseyNumber) {
    return { ok: false, error: `${sf.jersey_number.label} is required (enter NIL if not needed).` };
  }

  // Validate custom fields
  const rawCustomInput =
    body.custom_fields && typeof body.custom_fields === 'object' && !Array.isArray(body.custom_fields)
      ? body.custom_fields
      : {};
  const customFields = {};

  for (const field of config.customFields) {
    const rawVal = rawCustomInput[field.id] !== undefined ? rawCustomInput[field.id] : rawCustomInput[field.label];

    if (field.type === 'checkbox') {
      const checked = rawVal === true || rawVal === 'true' || rawVal === 'yes' || rawVal === 'Yes' || rawVal === 1;
      if (field.required && !checked) {
        return { ok: false, error: `"${field.label}" is required.` };
      }
      customFields[field.id] = checked;
      continue;
    }

    const strVal = String(rawVal ?? '').trim().slice(0, 500);
    if (field.required && !strVal) {
      return { ok: false, error: `"${field.label}" is required.` };
    }
    if (strVal) {
      if (field.type === 'number' && !Number.isFinite(Number(strVal))) {
        return { ok: false, error: `"${field.label}" must be a valid number.` };
      }
      if (field.type === 'select' && field.options.length > 0 && !field.options.includes(strVal)) {
        return { ok: false, error: `Please select a valid option for "${field.label}".` };
      }
      customFields[field.id] = strVal;
    }
  }

  return {
    ok: true,
    config,
    values: {
      photoUrl,
      name,
      phone,
      place,
      category: category || (sf.category.enabled ? '' : 'PLAYER'),
      jerseySize: canonicalJerseySize,
      jerseyName,
      jerseyNumber,
    },
    customFields,
  };
}
