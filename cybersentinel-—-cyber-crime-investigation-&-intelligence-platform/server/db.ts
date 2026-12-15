import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// DATA_DIR can point at a persistent disk in production (e.g. Render disk mounted at /var/data).
export const DATA_DIR = path.resolve(process.env.DATA_DIR?.trim() || path.resolve(process.cwd(), 'data'));
export const EVIDENCE_DIR = path.resolve(DATA_DIR, 'evidence');
const DB_PATH = path.resolve(DATA_DIR, 'cybersentinel.db');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  badge_number TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('ADMINISTRATOR', 'INVESTIGATION_OFFICER', 'SUPERVISOR')),
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS firs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fir_number TEXT NOT NULL UNIQUE,
  crime_category TEXT NOT NULL,
  crime_description TEXT NOT NULL,
  incident_date TEXT NOT NULL,
  incident_location TEXT NOT NULL,
  victim_name TEXT NOT NULL,
  victim_phone TEXT NOT NULL,
  suspect_details TEXT NOT NULL,
  investigation_officer TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'UNDER_INVESTIGATION', 'EVIDENCE_ANALYSIS', 'CHARGESHEET_FILED', 'CLOSED', 'ARCHIVED')),
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fir_id INTEGER NOT NULL REFERENCES firs(id) ON DELETE CASCADE,
  evidence_code TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  sha256_hash TEXT NOT NULL,
  extracted_text TEXT NOT NULL DEFAULT '',
  processing_status TEXT NOT NULL CHECK (processing_status IN ('PENDING', 'PROCESSED', 'OCR_PROCESSED', 'FAILED')),
  ocr_applied INTEGER NOT NULL DEFAULT 0,
  last_verified_at TEXT,
  last_verify_result TEXT,
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fir_id INTEGER NOT NULL REFERENCES firs(id) ON DELETE CASCADE,
  evidence_id INTEGER REFERENCES evidence(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('PHONE', 'EMAIL', 'UPI_ID', 'BANK_ACCOUNT', 'IFSC', 'IP_ADDRESS', 'URL', 'IMEI', 'TRANSACTION_ID')),
  original_value TEXT NOT NULL,
  normalized_value TEXT NOT NULL,
  confidence REAL NOT NULL,
  extraction_stage TEXT NOT NULL CHECK (extraction_stage IN ('REGEX', 'GEMINI_NER', 'HYBRID_MERGED')),
  extracted_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entities_norm ON entities(entity_type, normalized_value);
CREATE INDEX IF NOT EXISTS idx_entities_fir ON entities(fir_id);

CREATE TABLE IF NOT EXISTS cross_case_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  normalized_value TEXT NOT NULL,
  first_fir_id INTEGER NOT NULL REFERENCES firs(id) ON DELETE CASCADE,
  related_fir_id INTEGER NOT NULL REFERENCES firs(id) ON DELETE CASCADE,
  first_fir_number TEXT NOT NULL,
  related_fir_number TEXT NOT NULL,
  confidence REAL NOT NULL,
  matched_at TEXT NOT NULL,
  UNIQUE(entity_type, normalized_value, first_fir_id, related_fir_id)
);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_code TEXT NOT NULL UNIQUE,
  match_id INTEGER NOT NULL REFERENCES cross_case_matches(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  matched_entity TEXT NOT NULL,
  first_fir_number TEXT NOT NULL,
  related_fir_number TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('NEW', 'REVIEWING', 'CONFIRMED_LINK', 'DISMISSED')),
  confidence REAL NOT NULL,
  review_notes TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  user_email TEXT NOT NULL,
  user_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details TEXT NOT NULL,
  ip_address TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`);

function makeValidImei(prefix14: string): string {
  const digits = prefix14.replace(/\D/g, '').slice(0, 14).padEnd(14, '0').split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = digits[i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  const check = (10 - (sum % 10)) % 10;
  return digits.join('') + String(check);
}

const CRIME_CATEGORIES = [
  'UPI Fraud',
  'Phishing',
  'Online Banking Fraud',
  'Investment/Cryptocurrency Scam',
  'Fake Loan Application',
  'SIM Swap Fraud',
  'Ransomware',
] as const;

const LOCATIONS = [
  'Bengaluru Urban Cyber Cell, KA',
  'Mumbai BKC Cyber Wing, MH',
  'Hyderabad Cyberabad PS, TS',
  'Pune Shivajinagar Cyber Unit, MH',
  'Delhi Dwarka Cyber Station, DL',
  'Chennai Egmore Cyber Desk, TN',
  'Gurugram Sector-43 Cyber Cell, HR',
  'Ahmedabad Navrangpura Cyber Unit, GJ',
  'Kochi InfoPark Cyber PS, KL',
  'Jaipur Malviya Nagar Cyber Cell, RJ',
];

const OFFICERS = [
  'Insp. Aarav Kulkarni (Fictional)',
  'SI Meera Deshmukh (Fictional)',
  'Insp. Vikramaditya Nair (Fictional)',
  'SI Ananya Subramanian (Fictional)',
  'Insp. Rohan Chatterjee (Fictional)',
  'SI Kavita Rathore (Fictional)',
];

const FICTIONAL_VICTIMS = [
  'Rameshwar Patil', 'Sujata Krishnan', 'Harishankar Menon', 'Nandini Joshi',
  'Prakash Malhotra', 'Deepika Venkataraman', 'Suresh Babu Rao', 'Meenakshi Iyer',
  'Arvind Chaudhary', 'Lakshmi Narayanan', 'Gaurav Sengupta', 'Bhavana Trivedi',
  'Kishore Kulkarni', 'Padmavathi Reddy', 'Vivek Agarwal', 'Shalini Gokhale',
  'Rajeshwar Verma', 'Anjali Mukherjee', 'Nikhil Deshpande', 'Usha Balakrishnan',
  'Manoj Tiwari', 'Priyanka Nambiar', 'Siddharth Kapoor', 'Rekha Saxena',
  'Tarun Bhattacharya', 'Vasudha Hegde', 'Ashwin Rajagopal', 'Kalyani Mishra',
  'Dinesh Choudhary', 'Sarita Bhardwaj', 'Hemant Sawant', 'Vaishali Bansal',
  'Mahesh Shetty', 'Poornima Saini', 'Chetan Solanki', 'Geetanjali Kaur',
  'Pradeep Mahajan', 'Rashmi Kulkarni', 'Yogeshwar Pandit', 'Sunita Nair',
  'Alok Shrivastava', 'Nivedita Bose', 'Kiranmayi Prasad', 'Sandeep Varma',
  'Rohini Deshmukh', 'Venkatesh Murthy', 'Chitra Ramanathan', 'Pankaj Sinha',
  'Divya Parikh', 'Subhashis Roy',
];

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const STATUSES = [
  'OPEN',
  'UNDER_INVESTIGATION',
  'EVIDENCE_ANALYSIS',
  'CHARGESHEET_FILED',
  'CLOSED',
] as const;

export function seedDemoDatasetIfEmpty(): void {
  const existingCount = (db.prepare('SELECT COUNT(*) as c FROM firs').get() as { c: number }).c;
  if (existingCount > 0) {
    return;
  }

  // Seed default system settings
  const nowIso = new Date().toISOString();
  const upsertSetting = db.prepare(
    'INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  upsertSetting.run('max_upload_mb', '10', nowIso);
  upsertSetting.run('exact_matching_only', 'true', nowIso);
  upsertSetting.run('rag_temperature', '0.2', nowIso);
  upsertSetting.run('ocr_language', 'eng', nowIso);
  upsertSetting.run('retention_days', '365', nowIso);

  // Shared syndicate clusters (clearly fictional synthetic identifiers) to produce >= 23 realistic cross-case matches
  const sharedPhones = [
    '9800001011',
    '9800001022',
    '9800001033',
    '9800001044',
    '9800001055',
    '9800001066',
  ];
  const sharedUpis = [
    'merchant.payhelp@okaxis',
    'kyc.verifydesk@ybl',
    'instantloan.fee@paytm',
    'crypto.escrow88@okicici',
    'refund.portal@ibl',
  ];
  const sharedAccounts = [
    '40091000221188',
    '50100099881122',
    '62201100445566',
    '33019922001144',
  ];
  const sharedIfscs = [
    'DEMO0001024',
    'SYNT0004410',
    'TEST0008821',
    'SIMB0000512',
  ];
  const sharedEmails = [
    'support.verify@fictional-kyc.test',
    'desk.alerts@sim-bank-portal.test',
    'returns.vip@crypto-syndicate.test',
    'loan.approval@fastcash-demo.test',
  ];
  const sharedIps = [
    '198.51.100.42',
    '203.0.113.77',
    '192.0.2.154',
    '198.51.100.89',
  ];
  const sharedUrls = [
    'https://kyc-update-portal.test/login',
    'https://fastloan-disbursal.test/apply',
    'https://cryptoyield-vip.test/deposit',
    'https://netbank-reverify.test/auth',
  ];
  const sharedImeis = [
    makeValidImei('35482910441021'),
    makeValidImei('86729104229103'),
    makeValidImei('35910482710055'),
  ];
  const sharedTxns = [
    'UTR431099281742',
    'IMPS88210044912',
    'TXN99201448210A',
  ];

  const insertFir = db.prepare(`
    INSERT INTO firs (
      fir_number, crime_category, crime_description, incident_date, incident_location,
      victim_name, victim_phone, suspect_details, investigation_officer, priority, status,
      is_archived, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)
  `);

  const insertEvidence = db.prepare(`
    INSERT INTO evidence (
      fir_id, evidence_code, original_filename, stored_filename, mime_type, file_size,
      sha256_hash, extracted_text, processing_status, ocr_applied, last_verified_at,
      last_verify_result, uploaded_by, uploaded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
  `);

  const insertEntity = db.prepare(`
    INSERT INTO entities (
      fir_id, evidence_id, entity_type, original_value, normalized_value,
      confidence, extraction_stage, extracted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMatch = db.prepare(`
    INSERT OR IGNORE INTO cross_case_matches (
      entity_type, normalized_value, first_fir_id, related_fir_id,
      first_fir_number, related_fir_number, confidence, matched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAlert = db.prepare(`
    INSERT OR IGNORE INTO alerts (
      alert_code, match_id, entity_type, matched_entity, first_fir_number,
      related_fir_number, status, confidence, review_notes, reviewed_by, reviewed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (
      user_id, user_email, user_role, action, resource_type, resource_id, details, ip_address, created_at
    ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Target: 50 FIRs and 127 evidence files (27 FIRs with 3 evidence files + 23 FIRs with 2 evidence files = 81 + 46 = 127!)
  const firRows: { id: number; firNumber: string; category: string; createdAt: string }[] = [];
  const entityOccurrenceMap = new Map<string, { firId: number; firNumber: string; type: string; value: string }[]>();

  const baseDate = new Date('2026-08-01T09:00:00Z').getTime();

  const registerEntity = (
    firId: number,
    firNumber: string,
    evidenceId: number,
    type: string,
    original: string,
    normalized: string,
    confidence: number,
    stage: 'REGEX' | 'GEMINI_NER' | 'HYBRID_MERGED',
    extractedAt: string
  ) => {
    insertEntity.run(firId, evidenceId, type, original, normalized, confidence, stage, extractedAt);
    const key = `${type}::${normalized}`;
    const list = entityOccurrenceMap.get(key) ?? [];
    if (!list.some((item) => item.firId === firId)) {
      list.push({ firId, firNumber, type, value: normalized });
      entityOccurrenceMap.set(key, list);
    }
  };

  let evidenceCounter = 1;

  for (let i = 0; i < 50; i++) {
    const firNum = `FIR-${1001 + i}`;
    const category = CRIME_CATEGORIES[i % CRIME_CATEGORIES.length];
    const location = LOCATIONS[i % LOCATIONS.length];
    const officer = OFFICERS[i % OFFICERS.length];
    const victimName = `${FICTIONAL_VICTIMS[i]} (Fictional)`;
    const victimPhone = `97000${String(10000 + i * 73).slice(0, 5)}`;
    const priority = PRIORITIES[(i * 3 + 1) % PRIORITIES.length];
    const status = STATUSES[(i * 2) % STATUSES.length];
    const incidentDate = new Date(baseDate + i * 36 * 3600 * 1000).toISOString().slice(0, 10);
    const createdAt = new Date(baseDate + i * 36 * 3600 * 1000 + 4 * 3600 * 1000).toISOString();

    // Assign cluster entities so multiple realistic cross-case links form naturally
    const phone = i < 24 ? sharedPhones[i % sharedPhones.length] : `98111${String(20000 + i * 19).slice(0, 5)}`;
    const upi = i < 20 ? sharedUpis[i % sharedUpis.length] : `case${1001 + i}.mule@okaxis`;
    const acct = i < 16 ? sharedAccounts[i % sharedAccounts.length] : `770011${String(100000 + i * 97)}`;
    const ifsc = i < 16 ? sharedIfscs[i % sharedIfscs.length] : `FICT000${String(1000 + i)}`;
    const email = i < 14 ? sharedEmails[i % sharedEmails.length] : `actor${i}@synthetic-mail.test`;
    const ip = i < 14 ? sharedIps[i % sharedIps.length] : `198.51.100.${110 + i}`;
    const url = i < 14 ? sharedUrls[i % sharedUrls.length] : `https://phish-sim-${1001 + i}.test/verify`;
    const imei = i < 10 ? sharedImeis[i % sharedImeis.length] : makeValidImei(`35810029${String(100000 + i * 13).slice(0, 6)}`);
    const txn = i < 9 ? sharedTxns[i % sharedTxns.length] : `UTR2026${String(880000 + i * 41)}`;

    const descriptionByCategory: Record<string, string> = {
      'UPI Fraud': `[Fictional Case] Complainant ${victimName} reported an unauthorized UPI collect-request fraud totaling INR ${(25 + (i % 9) * 12) * 1000} via deceptive QR verification initiated from +91-${phone} targeting UPI handle ${upi} under transaction ${txn}.`,
      'Phishing': `[Fictional Case] Victim received a spoofed KYC suspension alert directing to ${url} hosted on ${ip}. Credentials and OTP tokens were harvested via phishing kit linked to contact email ${email}.`,
      'Online Banking Fraud': `[Fictional Case] Unauthorized IMPS/NEFT funds transfer from complainant savings account to beneficiary account ${acct} (IFSC ${ifsc}) following remote screen-sharing social engineering call from ${phone}.`,
      'Investment/Cryptocurrency Scam': `[Fictional Case] Fraudulent high-yield USDT/crypto trading syndicate operating at ${url} induced deposits via ${upi} and mule account ${acct} (${ifsc}). Communication traced to ${email}.`,
      'Fake Loan Application': `[Fictional Case] Predatory instant-loan mobile APK demanded upfront processing fees via ${upi} (Ref: ${txn}) and exfiltrated contacts. C2 server observed at ${ip} and handset IMEI ${imei}.`,
      'SIM Swap Fraud': `[Fictional Case] Victim mobile number experienced sudden SIM deactivation followed by fraudulent port-out and banking OTP interception using device IMEI ${imei} and call-back ${phone}.`,
      'Ransomware': `[Fictional Case] Small business workstation encrypted with synthetic .ciphertest extension; ransom note demanded payment via portal ${url} referencing contact ${email} and staging node ${ip}.`,
    };

    const suspectDetails = `Unidentified threat actor(s) using alias Desk-${100 + i}, contact +91-${phone}, beneficiary ${acct} (${ifsc}), and infrastructure ${ip}. [Fictional demonstration record]`;

    const res = insertFir.run(
      firNum,
      category,
      descriptionByCategory[category],
      incidentDate,
      location,
      victimName,
      victimPhone,
      suspectDetails,
      officer,
      priority,
      status,
      createdAt,
      createdAt
    );

    const firId = Number(res.lastInsertRowid);
    firRows.push({ id: firId, firNumber: firNum, category, createdAt });

    // Create 3 evidence files for first 27 FIRs, 2 evidence files for remaining 23 FIRs => 127 total evidence files
    const numEv = i < 27 ? 3 : 2;
    for (let e = 0; e < numEv; e++) {
      const evCode = `EV-${String(evidenceCounter).padStart(4, '0')}`;
      evidenceCounter++;

      const fileTemplates = [
        {
          origName: `${firNum}_transaction_statement.csv`,
          ext: '.csv',
          mime: 'text/csv',
          content: [
            'txn_id,date,payer_vpa,payee_vpa,beneficiary_account,ifsc,amount_inr,status',
            `${txn},${incidentDate},victim${i}@okhdfc,${upi},${acct},${ifsc},${(25 + (i % 9) * 12) * 1000},DEBITED`,
            `# Source Contact: +91-${phone} | Investigating Officer: ${officer}`,
          ].join('\n'),
          status: 'PROCESSED',
          ocr: 0,
        },
        {
          origName: `${firNum}_telecom_cdr_log.txt`,
          ext: '.txt',
          mime: 'text/plain',
          content: [
            `FICTIONAL CYBER FORENSICS TELECOM & NETWORK LOG — ${firNum}`,
            `Suspect MSISDN: +91-${phone}`,
            `Suspect Device IMEI: ${imei}`,
            `Observed Phishing URL: ${url}`,
            `Source IPv4 Telemetry: ${ip}`,
            `Actor Email Artifact: ${email}`,
            `Linked Transaction Reference: ${txn}`,
          ].join('\n'),
          status: 'PROCESSED',
          ocr: 0,
        },
        {
          origName: `${firNum}_scanned_complaint_ocr.txt`,
          ext: '.txt',
          mime: 'text/plain',
          content: [
            `[OCR TRANSCRIPT — FICTIONAL SCANNED EXHIBIT ${evCode}]`,
            `Case Reference: ${firNum} | Category: ${category}`,
            `Beneficiary Account: ${acct} | IFSC: ${ifsc}`,
            `UPI Handle Reported: ${upi}`,
            `Contact Phone: ${phone} | Phishing Link: ${url}`,
          ].join('\n'),
          status: 'OCR_PROCESSED',
          ocr: 1,
        },
      ];

      const tpl = fileTemplates[e % fileTemplates.length];
      const storedFilename = `seed_${evCode.toLowerCase()}_${crypto.randomBytes(4).toString('hex')}${tpl.ext}`;
      const absFilePath = path.resolve(EVIDENCE_DIR, storedFilename);
      const buf = Buffer.from(tpl.content, 'utf8');
      fs.writeFileSync(absFilePath, buf);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

      const evRes = insertEvidence.run(
        firId,
        evCode,
        tpl.origName,
        storedFilename,
        tpl.mime,
        buf.byteLength,
        sha256,
        tpl.content,
        tpl.status,
        tpl.ocr,
        officer,
        createdAt
      );
      const evidenceId = Number(evRes.lastInsertRowid);

      // Register extracted entities from this evidence exhibit
      if (e === 0) {
        registerEntity(firId, firNum, evidenceId, 'TRANSACTION_ID', txn, txn.toUpperCase(), 0.98, 'REGEX', createdAt);
        registerEntity(firId, firNum, evidenceId, 'UPI_ID', upi, upi.toLowerCase(), 0.96, 'HYBRID_MERGED', createdAt);
        registerEntity(firId, firNum, evidenceId, 'BANK_ACCOUNT', acct, acct.replace(/\D/g, ''), 0.95, 'HYBRID_MERGED', createdAt);
        registerEntity(firId, firNum, evidenceId, 'IFSC', ifsc, ifsc.toUpperCase(), 0.99, 'REGEX', createdAt);
      } else if (e === 1) {
        registerEntity(firId, firNum, evidenceId, 'PHONE', `+91-${phone}`, phone, 0.97, 'HYBRID_MERGED', createdAt);
        registerEntity(firId, firNum, evidenceId, 'IMEI', imei, imei, 0.99, 'REGEX', createdAt);
        registerEntity(firId, firNum, evidenceId, 'URL', url, url.toLowerCase(), 0.95, 'HYBRID_MERGED', createdAt);
        registerEntity(firId, firNum, evidenceId, 'IP_ADDRESS', ip, ip, 0.98, 'REGEX', createdAt);
        registerEntity(firId, firNum, evidenceId, 'EMAIL', email, email.toLowerCase(), 0.96, 'GEMINI_NER', createdAt);
      } else {
        registerEntity(firId, firNum, evidenceId, 'UPI_ID', upi, upi.toLowerCase(), 0.93, 'GEMINI_NER', createdAt);
        registerEntity(firId, firNum, evidenceId, 'PHONE', phone, phone, 0.94, 'REGEX', createdAt);
      }
    }
  }

  // Generate cross-case matches & alerts from shared entities (>= 23 guaranteed!)
  let alertSeq = 1;
  const alertStates = ['NEW', 'REVIEWING', 'CONFIRMED_LINK', 'DISMISSED'] as const;

  for (const [, occurrences] of entityOccurrenceMap.entries()) {
    if (occurrences.length < 2) continue;
    const first = occurrences[0];
    for (let j = 1; j < occurrences.length; j++) {
      const related = occurrences[j];
      const matchDate = related.firId > first.firId ? firRows[related.firId - 1].createdAt : nowIso;
      const confidence = 0.95;

      const matchRes = insertMatch.run(
        first.type,
        first.value,
        first.firId,
        related.firId,
        first.firNumber,
        related.firNumber,
        confidence,
        matchDate
      );

      const matchId = Number(matchRes.lastInsertRowid);
      if (matchId > 0) {
        const alertCode = `ALT-${String(alertSeq).padStart(4, '0')}`;
        const status = alertStates[(alertSeq - 1) % alertStates.length];
        const reviewNote =
          status === 'CONFIRMED_LINK'
            ? 'Verified shared infrastructure/mule identifier across both FIR dossiers; linked for joint investigation.'
            : status === 'DISMISSED'
              ? 'Reviewed and marked non-actionable lead (shared telecom NAT / benign coincidence).'
              : status === 'REVIEWING'
                ? 'Assigned to senior cyber analyst for CDR & bank KYC corroboration.'
                : '';
        const reviewedBy = status === 'NEW' ? null : 'Insp. Aarav Kulkarni (Fictional)';
        const reviewedAt = status === 'NEW' ? null : nowIso;

        insertAlert.run(
          alertCode,
          matchId,
          first.type,
          first.value,
          first.firNumber,
          related.firNumber,
          status,
          confidence,
          reviewNote,
          reviewedBy,
          reviewedAt,
          matchDate
        );
        alertSeq++;
      }
    }
  }

  // Sample investigation audit logs
  const sampleAudits = [
    ['system.seeder@cybersentinel.local', 'ADMINISTRATOR', 'SYSTEM_SEED', 'DATABASE', 'INIT', 'Seeded 50 fictional FIRs, 127 disk-backed evidence exhibits, and cross-case intelligence links.'],
    ['aarav.kulkarni@cybersentinel.local', 'INVESTIGATION_OFFICER', 'FIR_CREATED', 'FIR', 'FIR-1001', 'Registered UPI Fraud FIR-1001 at Bengaluru Urban Cyber Cell.'],
    ['aarav.kulkarni@cybersentinel.local', 'INVESTIGATION_OFFICER', 'EVIDENCE_UPLOADED', 'EVIDENCE', 'EV-0001', 'Uploaded FIR-1001_transaction_statement.csv with SHA-256 integrity digest recorded.'],
    ['meera.deshmukh@cybersentinel.local', 'INVESTIGATION_OFFICER', 'ENTITY_EXTRACTED', 'FIR', 'FIR-1007', 'Hybrid Stage-1 Regex + Stage-2 Gemini NER completed on 3 exhibits.'],
    ['vikram.nair@cybersentinel.local', 'SUPERVISOR', 'ALERT_REVIEWED', 'ALERT', 'ALT-0003', 'Confirmed cross-case investigative link between FIR-1001 and FIR-1013 on shared UPI ID.'],
    ['ananya.subramanian@cybersentinel.local', 'INVESTIGATION_OFFICER', 'REPORT_GENERATED', 'FIR', 'FIR-1002', 'Generated forensic PDF investigation dossier for FIR-1002.'],
  ];

  for (let k = 0; k < sampleAudits.length; k++) {
    const [email, role, action, resType, resId, details] = sampleAudits[k];
    const ts = new Date(Date.now() - (sampleAudits.length - k) * 3600 * 1000).toISOString();
    insertAudit.run(email, role, action, resType, resId, details, '127.0.0.1', ts);
  }
}

seedDemoDatasetIfEmpty();

export default db;
