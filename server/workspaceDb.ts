import { DatabaseSync } from 'node:sqlite';
import { getFinanceDb } from './financeDb.ts';
import type {
  CountryRecord,
  DocumentTemplate,
  DocumentTemplateItem,
} from '../src/types/crm.ts';

export interface AgencyBrandingRecord {
  agencyId: string;
  name: string;
  tagline: string;
  country: string;
  defaultCurrency: string;
  logoDataUrl?: string;
  logoMimeType?: string;
  brandColor?: string;
  updatedAt: string;
}

export interface WorkspaceAgencyState {
  branding: AgencyBrandingRecord;
  countries: CountryRecord[];
  templates: DocumentTemplate[];
}

const MAX_DATA_URL_LENGTH = 2_400_000; // Covers ~1.5 MB binary image encoded in base64

let workspaceSchemaInitialized = false;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeCountryName(raw: string): { display: string; normalized: string } {
  const display = raw.trim().replace(/\s+/g, ' ');
  return {
    display,
    normalized: display.toLowerCase(),
  };
}

function sanitizeLogoDataUrl(
  rawDataUrl: string | null | undefined,
  rawMimeType?: string | null
): { dataUrl?: string; mimeType?: string } {
  if (rawDataUrl === null || rawDataUrl === undefined || rawDataUrl === '') {
    return { dataUrl: undefined, mimeType: undefined };
  }
  const trimmed = String(rawDataUrl).trim();
  if (trimmed.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Logo payload exceeds maximum allowed size (1.5 MB).');
  }

  const pngPrefix = 'data:image/png;base64,';
  const jpgPrefix = 'data:image/jpeg;base64,';
  const svgB64Prefix = 'data:image/svg+xml;base64,';
  const svgUtf8Prefix = 'data:image/svg+xml;utf8,';

  if (trimmed.startsWith(pngPrefix)) {
    const b64 = trimmed.slice(pngPrefix.length);
    if (!/^[A-Za-z0-9+/=]+$/.test(b64)) {
      throw new Error('Invalid PNG base64 image data.');
    }
    return { dataUrl: trimmed, mimeType: 'image/png' };
  }

  if (trimmed.startsWith(jpgPrefix)) {
    const b64 = trimmed.slice(jpgPrefix.length);
    if (!/^[A-Za-z0-9+/=]+$/.test(b64)) {
      throw new Error('Invalid JPEG base64 image data.');
    }
    return { dataUrl: trimmed, mimeType: 'image/jpeg' };
  }

  if (trimmed.startsWith(svgB64Prefix) || trimmed.startsWith(svgUtf8Prefix)) {
    let rawSvg = '';
    if (trimmed.startsWith(svgB64Prefix)) {
      const b64 = trimmed.slice(svgB64Prefix.length);
      if (!/^[A-Za-z0-9+/=]+$/.test(b64)) {
        throw new Error('Invalid SVG base64 payload.');
      }
      rawSvg = Buffer.from(b64, 'base64').toString('utf8');
    } else {
      rawSvg = decodeURIComponent(trimmed.slice(svgUtf8Prefix.length));
    }

    const svgStart = rawSvg.search(/<svg[\s>]/i);
    const svgEnd = rawSvg.search(/<\/svg>/i);
    if (svgStart === -1 || svgEnd === -1 || svgEnd < svgStart) {
      throw new Error('Uploaded SVG is missing a valid <svg> element.');
    }

    let cleaned = rawSvg.slice(svgStart, svgEnd + 6);
    cleaned = cleaned
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(
        /<\s*(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[\s\S]*?<\s*\/\s*\1\s*>/gi,
        ''
      )
      .replace(
        /<\s*(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[^>]*\/?\s*>/gi,
        ''
      )
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(
        /(?:href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:text\/html)[^"]*"|'\s*(?:javascript:|vbscript:|data:text\/html)[^']*')/gi,
        'href="#"'
      )
      .replace(/url\(\s*(?:"|')?\s*(?:javascript:|data:text\/html)[^)]*\)/gi, 'none');

    const reEncoded = `data:image/svg+xml;base64,${Buffer.from(cleaned, 'utf8').toString('base64')}`;
    return { dataUrl: reEncoded, mimeType: rawMimeType === 'image/svg+xml' ? 'image/svg+xml' : 'image/svg+xml' };
  }

  throw new Error('Unsupported logo format. Allowed formats: PNG, JPG/JPEG, SVG.');
}

function runTx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const out = fn();
    db.exec('COMMIT;');
    return out;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

function ensureWorkspaceSchema(): DatabaseSync {
  const db = getFinanceDb();
  if (workspaceSchemaInitialized) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS agency_profiles (
      agency_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      country TEXT NOT NULL,
      default_currency TEXT NOT NULL,
      logo_data_url TEXT,
      logo_mime_type TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS countries (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(agency_id, normalized_name)
    );

    CREATE TABLE IF NOT EXISTS document_templates (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      name TEXT NOT NULL,
      country_id TEXT,
      country TEXT NOT NULL,
      study_level TEXT NOT NULL,
      application_type TEXT NOT NULL,
      university TEXT NOT NULL,
      items_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const profileCols = db
    .prepare('PRAGMA table_info(agency_profiles)')
    .all() as { name: string }[];
  if (!profileCols.some((c) => c.name === 'brand_color')) {
    db.exec('ALTER TABLE agency_profiles ADD COLUMN brand_color TEXT;');
  }

  seedInitialWorkspaceData(db);
  workspaceSchemaInitialized = true;
  return db;
}

function seedInitialWorkspaceData(db: DatabaseSync) {
  const now = new Date().toISOString();

  runTx(db, () => {
    const profiles: Array<{
      id: string;
      name: string;
      tagline: string;
      country: string;
      currency: string;
      countries: string[];
    }> = [
      {
        id: 'org-meridian-01',
        name: 'Meridian Global Education',
        tagline: 'International Admissions & Visa Advisory',
        country: 'India',
        currency: 'USD',
        countries: ['United Kingdom', 'Australia', 'Canada', 'Germany', 'Ireland', 'United States'],
      },
      {
        id: 'org-horizon-02',
        name: 'Horizon Overseas Advisory',
        tagline: 'Dhaka Global Study & Visa Experts',
        country: 'Bangladesh',
        currency: 'BDT',
        countries: ['United Kingdom', 'Australia', 'Canada', 'Malaysia'],
      },
    ];

    for (const agency of profiles) {
      const existingProfile = db
        .prepare('SELECT agency_id FROM agency_profiles WHERE agency_id = ?')
        .get(agency.id) as { agency_id: string } | undefined;

      if (!existingProfile) {
        const finRow = db
          .prepare(
            'SELECT agency_name, default_currency, logo_data_url, logo_mime_type FROM agency_financial_settings WHERE agency_id = ?'
          )
          .get(agency.id) as Record<string, unknown> | undefined;

        db.prepare(
          `INSERT INTO agency_profiles (
            agency_id, name, tagline, country, default_currency, logo_data_url, logo_mime_type, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          agency.id,
          finRow?.agency_name ? String(finRow.agency_name) : agency.name,
          agency.tagline,
          agency.country,
          finRow?.default_currency ? String(finRow.default_currency) : agency.currency,
          finRow?.logo_data_url ? String(finRow.logo_data_url) : null,
          finRow?.logo_mime_type ? String(finRow.logo_mime_type) : null,
          now
        );
      }

      const countryCount = db
        .prepare('SELECT COUNT(*) AS cnt FROM countries WHERE agency_id = ?')
        .get(agency.id) as { cnt: number };

      if (countryCount.cnt === 0) {
        const insertCountry = db.prepare(
          `INSERT INTO countries (
            id, agency_id, name, normalized_name, active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 1, ?, ?)`
        );
        for (const cName of agency.countries) {
          const { display, normalized } = normalizeCountryName(cName);
          insertCountry.run(
            `cty-${agency.id.slice(4, 7)}-${normalized.replace(/[^a-z0-9]/g, '-')}`,
            agency.id,
            display,
            normalized,
            now,
            now
          );
        }
      }
    }

    // Seed Meridian document templates if none exist yet
    const meridianTplCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM document_templates WHERE agency_id = ?')
      .get('org-meridian-01') as { cnt: number };

    if (meridianTplCount.cnt === 0) {
      const insertTpl = db.prepare(
        `INSERT INTO document_templates (
          id, agency_id, name, country_id, country, study_level, application_type, university, items_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const resolveCid = (agencyId: string, name: string): string | null => {
        const row = db
          .prepare('SELECT id FROM countries WHERE agency_id = ? AND normalized_name = ?')
          .get(agencyId, name.toLowerCase()) as { id: string } | undefined;
        return row?.id || null;
      };

      const meridianTemplates: DocumentTemplate[] = [
        {
          id: 'tpl-uk-pg',
          name: 'UK Postgraduate Taught (MSc / MA)',
          country: 'United Kingdom',
          studyLevel: 'Postgraduate',
          applicationType: 'Direct University Application',
          university: 'Any',
          updatedAt: now,
          items: [
            {
              id: 'ti-uk-1',
              documentType: 'Valid Passport Bio Page',
              category: 'Identity',
              requiredStatus: 'Required',
              description: 'Must remain valid for at least 6 months past course start.',
            },
            {
              id: 'ti-uk-2',
              documentType: 'Bachelor Degree Certificate',
              category: 'Academic',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-uk-3',
              documentType: 'Consolidated Academic Transcripts',
              category: 'Academic',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-uk-4',
              documentType: 'IELTS / English Test Score Report',
              category: 'English Proficiency',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-uk-5',
              documentType: 'Statement of Purpose (SOP)',
              category: 'Application Support',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-uk-6',
              documentType: 'Two Academic / Employer References (LOR)',
              category: 'Application Support',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-uk-7',
              documentType: 'Curriculum Vitae (CV)',
              category: 'Application Support',
              requiredStatus: 'Optional',
            },
          ],
        },
        {
          id: 'tpl-aus-pg',
          name: 'Australia Postgraduate + GTE Financial Pack',
          country: 'Australia',
          studyLevel: 'Postgraduate',
          applicationType: 'Direct University Application',
          university: 'Any',
          updatedAt: now,
          items: [
            {
              id: 'ti-aus-1',
              documentType: 'Valid Passport Bio Page',
              category: 'Identity',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-aus-2',
              documentType: 'Bachelor Degree Certificate',
              category: 'Academic',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-aus-3',
              documentType: 'Consolidated Academic Transcripts',
              category: 'Academic',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-aus-4',
              documentType: 'IELTS / English Test Score Report',
              category: 'English Proficiency',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-aus-5',
              documentType: 'Genuine Student (GS) Statement',
              category: 'Immigration',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-aus-6',
              documentType: 'Sponsor Bank Balance / Loan Sanction Letter',
              category: 'Financial',
              requiredStatus: 'Required',
            },
          ],
        },
        {
          id: 'tpl-can-ug',
          name: 'Canada Undergraduate Admission',
          country: 'Canada',
          studyLevel: 'Undergraduate',
          applicationType: 'Direct University Application',
          university: 'Any',
          updatedAt: now,
          items: [
            {
              id: 'ti-can-1',
              documentType: 'Valid Passport Bio Page',
              category: 'Identity',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-can-2',
              documentType: 'Grade 10 & 12 Official Transcripts',
              category: 'Academic',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-can-3',
              documentType: 'IELTS / English Test Score Report',
              category: 'English Proficiency',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-can-4',
              documentType: 'GIC / Financial Support Declaration',
              category: 'Financial',
              requiredStatus: 'Optional',
            },
          ],
        },
        {
          id: 'tpl-de-msc',
          name: 'Germany MSc (APS + Uni-Assist Pack)',
          country: 'Germany',
          studyLevel: 'Postgraduate',
          applicationType: 'Uni-Assist Portal',
          university: 'Technical University of Munich',
          updatedAt: now,
          items: [
            {
              id: 'ti-de-1',
              documentType: 'Valid Passport Bio Page',
              category: 'Identity',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-de-2',
              documentType: 'APS Academic Verification Certificate',
              category: 'Immigration',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-de-3',
              documentType: 'Bachelor Degree Certificate',
              category: 'Academic',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-de-4',
              documentType: 'Module Handbook & Credit Breakdown',
              category: 'Academic',
              requiredStatus: 'Required',
            },
            {
              id: 'ti-de-5',
              documentType: 'IELTS / English Test Score Report',
              category: 'English Proficiency',
              requiredStatus: 'Required',
            },
          ],
        },
      ];

      for (const tpl of meridianTemplates) {
        insertTpl.run(
          tpl.id,
          'org-meridian-01',
          tpl.name,
          resolveCid('org-meridian-01', tpl.country),
          tpl.country,
          tpl.studyLevel,
          tpl.applicationType,
          tpl.university,
          JSON.stringify(tpl.items),
          tpl.updatedAt
        );
      }
    }

    // Seed Horizon isolated starter template if none exists yet
    const horizonTplCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM document_templates WHERE agency_id = ?')
      .get('org-horizon-02') as { cnt: number };

    if (horizonTplCount.cnt === 0) {
      const ukCid = db
        .prepare('SELECT id FROM countries WHERE agency_id = ? AND normalized_name = ?')
        .get('org-horizon-02', 'united kingdom') as { id: string } | undefined;

      db.prepare(
        `INSERT INTO document_templates (
          id, agency_id, name, country_id, country, study_level, application_type, university, items_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        'tpl-hor-uk-1',
        'org-horizon-02',
        'Horizon Dhaka UK Standard Document Checklist',
        ukCid?.id ?? null,
        'United Kingdom',
        'Postgraduate',
        'Direct University Application',
        'Any',
        JSON.stringify([
          {
            id: 'ti-hor-1',
            documentType: 'Valid Passport Bio Page',
            category: 'Identity',
            requiredStatus: 'Required',
          },
          {
            id: 'ti-hor-2',
            documentType: 'Bachelor Degree Certificate & Transcript',
            category: 'Academic',
            requiredStatus: 'Required',
          },
          {
            id: 'ti-hor-3',
            documentType: 'IELTS / MOI English Proof',
            category: 'English Proficiency',
            requiredStatus: 'Required',
          },
          {
            id: 'ti-hor-4',
            documentType: 'Sponsor Bank Solvency Statement',
            category: 'Financial',
            requiredStatus: 'Optional',
          },
        ]),
        now
      );
    }
  });
}

function ensureAgencyProfile(db: DatabaseSync, agencyId: string): AgencyBrandingRecord {
  let row = db
    .prepare('SELECT * FROM agency_profiles WHERE agency_id = ?')
    .get(agencyId) as Record<string, unknown> | undefined;

  if (!row) {
    const finRow = db
      .prepare(
        'SELECT agency_name, default_currency, logo_data_url, logo_mime_type FROM agency_financial_settings WHERE agency_id = ?'
      )
      .get(agencyId) as Record<string, unknown> | undefined;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO agency_profiles (
        agency_id, name, tagline, country, default_currency, logo_data_url, logo_mime_type, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      agencyId,
      finRow?.agency_name ? String(finRow.agency_name) : 'Consultancy Agency',
      'International Admissions & Visa Advisory',
      'India',
      finRow?.default_currency ? String(finRow.default_currency) : 'USD',
      finRow?.logo_data_url ? String(finRow.logo_data_url) : null,
      finRow?.logo_mime_type ? String(finRow.logo_mime_type) : null,
      now
    );
    row = db
      .prepare('SELECT * FROM agency_profiles WHERE agency_id = ?')
      .get(agencyId) as Record<string, unknown>;
  }

  return {
    agencyId: String(row.agency_id),
    name: String(row.name),
    tagline: String(row.tagline),
    country: String(row.country),
    defaultCurrency: String(row.default_currency),
    logoDataUrl: row.logo_data_url ? String(row.logo_data_url) : undefined,
    logoMimeType: row.logo_mime_type ? String(row.logo_mime_type) : undefined,
    brandColor: row.brand_color ? String(row.brand_color) : undefined,
    updatedAt: String(row.updated_at),
  };
}

export function getWorkspaceAgencyState(agencyId: string): WorkspaceAgencyState {
  const db = ensureWorkspaceSchema();
  const branding = ensureAgencyProfile(db, agencyId);

  const countries: CountryRecord[] = (
    db
      .prepare('SELECT * FROM countries WHERE agency_id = ? ORDER BY active DESC, name ASC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    name: String(r.name),
    active: Boolean(r.active),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const templates: DocumentTemplate[] = (
    db
      .prepare('SELECT * FROM document_templates WHERE agency_id = ? ORDER BY updated_at DESC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    countryId: r.country_id ? String(r.country_id) : undefined,
    name: String(r.name),
    country: String(r.country),
    studyLevel: String(r.study_level),
    applicationType: String(r.application_type),
    university: String(r.university),
    items: JSON.parse(String(r.items_json)) as DocumentTemplateItem[],
    updatedAt: String(r.updated_at),
  }));

  return {
    branding,
    countries,
    templates,
  };
}

export function updateAgencyBranding(
  agencyId: string,
  patch: {
    name?: string;
    tagline?: string;
    country?: string;
    defaultCurrency?: string;
    logoDataUrl?: string | null;
    logoMimeType?: string | null;
    brandColor?: string | null;
  }
): WorkspaceAgencyState {
  const db = ensureWorkspaceSchema();
  const current = ensureAgencyProfile(db, agencyId);
  const now = new Date().toISOString();

  let nextLogoUrl = current.logoDataUrl;
  let nextLogoMime = current.logoMimeType;

  if (patch.logoDataUrl !== undefined) {
    const sanitized = sanitizeLogoDataUrl(patch.logoDataUrl, patch.logoMimeType);
    nextLogoUrl = sanitized.dataUrl;
    nextLogoMime = sanitized.mimeType;
  }

  let nextBrandColor = current.brandColor;
  if (patch.brandColor !== undefined) {
    const rawColor = (patch.brandColor || '').trim();
    if (!rawColor) {
      nextBrandColor = undefined;
    } else if (/^#[0-9a-fA-F]{6}$/.test(rawColor)) {
      nextBrandColor = rawColor.toUpperCase();
    } else {
      throw new Error('Brand color must be a valid 6-digit hex color (e.g. #1D4ED8).');
    }
  }

  const nextName =
    typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : current.name;
  const nextTagline =
    typeof patch.tagline === 'string' ? patch.tagline.trim() : current.tagline;
  const nextCountry =
    typeof patch.country === 'string' && patch.country.trim()
      ? patch.country.trim()
      : current.country;
  const nextCurrency =
    typeof patch.defaultCurrency === 'string' && patch.defaultCurrency.trim()
      ? patch.defaultCurrency.trim()
      : current.defaultCurrency;

  runTx(db, () => {
    db.prepare(
      `UPDATE agency_profiles
       SET name = ?, tagline = ?, country = ?, default_currency = ?, logo_data_url = ?, logo_mime_type = ?, brand_color = ?, updated_at = ?
       WHERE agency_id = ?`
    ).run(
      nextName,
      nextTagline,
      nextCountry,
      nextCurrency,
      nextLogoUrl ?? null,
      nextLogoMime ?? null,
      nextBrandColor ?? null,
      now,
      agencyId
    );

    // Sync agency name, logo & brand color with agency_financial_settings for unified invoices & receipts
    const finExists = db
      .prepare('SELECT agency_id FROM agency_financial_settings WHERE agency_id = ?')
      .get(agencyId) as { agency_id: string } | undefined;

    if (finExists) {
      db.prepare(
        `UPDATE agency_financial_settings
         SET agency_name = ?, logo_data_url = ?, logo_mime_type = ?, brand_color = ?, updated_at = ?
         WHERE agency_id = ?`
      ).run(
        nextName,
        nextLogoUrl ?? null,
        nextLogoMime ?? null,
        nextBrandColor ?? null,
        now,
        agencyId
      );
    }
  });

  return getWorkspaceAgencyState(agencyId);
}

export function createCountryForAgency(
  agencyId: string,
  rawName: string
): { created: CountryRecord; state: WorkspaceAgencyState } {
  const db = ensureWorkspaceSchema();
  const { display, normalized } = normalizeCountryName(rawName);
  if (display.length < 2 || display.length > 80) {
    throw new Error('Country name must be between 2 and 80 characters.');
  }

  const duplicate = db
    .prepare('SELECT id, name FROM countries WHERE agency_id = ? AND normalized_name = ?')
    .get(agencyId, normalized) as { id: string; name: string } | undefined;

  if (duplicate) {
    throw new Error(`Country "${duplicate.name}" already exists for this agency.`);
  }

  const now = new Date().toISOString();
  const id = makeId('cty');

  db.prepare(
    `INSERT INTO countries (
      id, agency_id, name, normalized_name, active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 1, ?, ?)`
  ).run(id, agencyId, display, normalized, now, now);

  const created: CountryRecord = {
    id,
    agencyId,
    name: display,
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  return {
    created,
    state: getWorkspaceAgencyState(agencyId),
  };
}

export function toggleCountryActiveForAgency(
  agencyId: string,
  countryId: string,
  active: boolean
): WorkspaceAgencyState {
  const db = ensureWorkspaceSchema();
  const row = db
    .prepare('SELECT id FROM countries WHERE id = ? AND agency_id = ?')
    .get(countryId, agencyId) as { id: string } | undefined;

  if (!row) {
    throw new Error('Country record not found for this agency.');
  }

  db.prepare('UPDATE countries SET active = ?, updated_at = ? WHERE id = ? AND agency_id = ?').run(
    active ? 1 : 0,
    new Date().toISOString(),
    countryId,
    agencyId
  );

  return getWorkspaceAgencyState(agencyId);
}

export function saveDocumentTemplateForAgency(
  agencyId: string,
  payload: Omit<DocumentTemplate, 'id' | 'updatedAt'> & { id?: string }
): { saved: DocumentTemplate; state: WorkspaceAgencyState } {
  const db = ensureWorkspaceSchema();
  const now = new Date().toISOString();
  const cleanName = (payload.name || '').trim();
  const cleanCountry = (payload.country || '').trim();
  if (!cleanName || !cleanCountry) {
    throw new Error('Template name and destination country are required.');
  }

  // Resolve or auto-register country in centralized country list
  let countryRow = db
    .prepare('SELECT id, name FROM countries WHERE agency_id = ? AND (id = ? OR normalized_name = ?)')
    .get(agencyId, payload.countryId || '', cleanCountry.toLowerCase()) as
    | { id: string; name: string }
    | undefined;

  if (!countryRow) {
    const createdCountry = createCountryForAgency(agencyId, cleanCountry).created;
    countryRow = { id: createdCountry.id, name: createdCountry.name };
  }

  const tplId = payload.id || makeId('tpl');
  const existing = payload.id
    ? (db
        .prepare('SELECT id FROM document_templates WHERE id = ? AND agency_id = ?')
        .get(payload.id, agencyId) as { id: string } | undefined)
    : undefined;

  const itemsJson = JSON.stringify(Array.isArray(payload.items) ? payload.items : []);
  const studyLevel = (payload.studyLevel || 'Postgraduate').trim();
  const appType = (payload.applicationType || 'Direct University Application').trim();
  const university = (payload.university || 'Any').trim();

  if (existing) {
    db.prepare(
      `UPDATE document_templates
       SET name = ?, country_id = ?, country = ?, study_level = ?, application_type = ?,
           university = ?, items_json = ?, updated_at = ?
       WHERE id = ? AND agency_id = ?`
    ).run(
      cleanName,
      countryRow.id,
      countryRow.name,
      studyLevel,
      appType,
      university,
      itemsJson,
      now,
      tplId,
      agencyId
    );
  } else {
    db.prepare(
      `INSERT INTO document_templates (
        id, agency_id, name, country_id, country, study_level, application_type, university, items_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      tplId,
      agencyId,
      cleanName,
      countryRow.id,
      countryRow.name,
      studyLevel,
      appType,
      university,
      itemsJson,
      now
    );
  }

  const saved: DocumentTemplate = {
    id: tplId,
    agencyId,
    countryId: countryRow.id,
    name: cleanName,
    country: countryRow.name,
    studyLevel,
    applicationType: appType,
    university,
    items: Array.isArray(payload.items) ? payload.items : [],
    updatedAt: now,
  };

  return {
    saved,
    state: getWorkspaceAgencyState(agencyId),
  };
}

export function deleteDocumentTemplateForAgency(
  agencyId: string,
  templateId: string
): WorkspaceAgencyState {
  const db = ensureWorkspaceSchema();
  db.prepare('DELETE FROM document_templates WHERE id = ? AND agency_id = ?').run(
    templateId,
    agencyId
  );
  return getWorkspaceAgencyState(agencyId);
}
