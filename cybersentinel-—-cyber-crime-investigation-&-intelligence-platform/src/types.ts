export type UserRole = 'ADMINISTRATOR' | 'INVESTIGATION_OFFICER' | 'SUPERVISOR';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  badge_number: string;
  role: UserRole;
  is_active?: number;
  created_at?: string;
}

export type PageId =
  | 'dashboard'
  | 'firs'
  | 'fir-create'
  | 'fir-detail'
  | 'evidence'
  | 'evidence-verify'
  | 'entities'
  | 'cross-case'
  | 'alerts'
  | 'graph'
  | 'ai-assistant'
  | 'reports'
  | 'users'
  | 'audit-logs'
  | 'settings';

export interface FirRecord {
  id: number;
  fir_number: string;
  crime_category: string;
  crime_description: string;
  incident_date: string;
  incident_location: string;
  victim_name: string;
  victim_phone: string;
  suspect_details: string;
  investigation_officer: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'UNDER_INVESTIGATION' | 'EVIDENCE_ANALYSIS' | 'CHARGESHEET_FILED' | 'CLOSED' | 'ARCHIVED';
  is_archived: number;
  created_at: string;
  updated_at: string;
  evidence_count?: number;
  entity_count?: number;
  match_count?: number;
}

export interface EvidenceRecord {
  id: number;
  fir_id: number;
  fir_number?: string;
  crime_category?: string;
  evidence_code: string;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  file_size: number;
  sha256_hash: string;
  extracted_text: string;
  processing_status: 'PENDING' | 'PROCESSED' | 'OCR_PROCESSED' | 'FAILED';
  ocr_applied: number;
  last_verified_at: string | null;
  last_verify_result: 'VERIFIED' | 'TAMPERED' | null;
  uploaded_by: string;
  uploaded_at: string;
}

export interface EntityRecord {
  id: number;
  fir_id: number;
  fir_number?: string;
  crime_category?: string;
  evidence_id: number | null;
  evidence_code?: string | null;
  original_filename?: string | null;
  entity_type:
    | 'PHONE'
    | 'EMAIL'
    | 'UPI_ID'
    | 'BANK_ACCOUNT'
    | 'IFSC'
    | 'IP_ADDRESS'
    | 'URL'
    | 'IMEI'
    | 'TRANSACTION_ID';
  original_value: string;
  normalized_value: string;
  confidence: number;
  extraction_stage: 'REGEX' | 'GEMINI_NER' | 'HYBRID_MERGED';
  extracted_at: string;
}

export interface CrossCaseMatch {
  id: number;
  entity_type: string;
  normalized_value: string;
  first_fir_id: number;
  related_fir_id: number;
  first_fir_number: string;
  related_fir_number: string;
  first_category?: string;
  related_category?: string;
  first_status?: string;
  related_status?: string;
  confidence: number;
  matched_at: string;
  alert_code?: string;
  alert_status?: string;
  alert_id?: number;
}

export interface AlertRecord {
  id: number;
  alert_code: string;
  match_id: number;
  entity_type: string;
  matched_entity: string;
  first_fir_number: string;
  related_fir_number: string;
  first_fir_id?: number;
  related_fir_id?: number;
  status: 'NEW' | 'REVIEWING' | 'CONFIRMED_LINK' | 'DISMISSED';
  confidence: number;
  review_notes: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  user_id: number | null;
  user_email: string;
  user_role: string;
  action: string;
  resource_type: string;
  resource_id: string;
  details: string;
  ip_address: string;
  created_at: string;
}

export interface DashboardData {
  metrics: {
    totalFirs: number;
    totalEvidence: number;
    totalEntities: number;
    totalMatches: number;
    pendingAlerts: number;
    confirmedLinks: number;
    dismissedAlerts: number;
  };
  categoryDist: { category: string; count: number }[];
  statusDist: { status: string; count: number }[];
  recentFirs: FirRecord[];
  recentAlerts: AlertRecord[];
  recentActivity: AuditLogRecord[];
}

export const CRIME_CATEGORIES = [
  'UPI Fraud',
  'Phishing',
  'Online Banking Fraud',
  'Investment/Cryptocurrency Scam',
  'Fake Loan Application',
  'SIM Swap Fraud',
  'Ransomware',
] as const;

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  PHONE: 'Phone Number',
  EMAIL: 'Email Address',
  UPI_ID: 'UPI ID',
  BANK_ACCOUNT: 'Bank Account',
  IFSC: 'IFSC Code',
  IP_ADDRESS: 'IPv4 Address',
  URL: 'URL / Domain',
  IMEI: 'IMEI Number',
  TRANSACTION_ID: 'Transaction ID',
};
