/**
 * Marine One shared data model.
 * Every operational record carries the Job ID (job.id, e.g. MO-2027-000128),
 * which is the single key across Order Hub, Dispatch, DEV, SIMLAB, QA/QC,
 * e-Certificate, ERP billing and the SIM customer portal.
 */
export type ID = string;
export type ISO = string;

export type RoleKey = 'executive' | 'ops' | 'surveyor' | 'qaqc' | 'lab' | 'finance' | 'customer';
export type AppKey = 'cc' | 'sim' | 'dev';

export interface Role {
  id: RoleKey;
  name: string;
  app: AppKey;
  description: string;
  permissions: string[];
}

export interface Certification {
  id: ID;
  name: string;
  issuer: string;
  number: string;
  issuedAt: ISO;
  expiresAt: ISO;
}

export interface User {
  id: ID;
  name: string;
  email: string;
  role: RoleKey;
  title: string;
  phone: string;
  branchId?: ID;
  customerId?: ID;
  competencies?: ServiceCode[];
  certifications?: Certification[];
  availability?: 'on_duty' | 'off_shift' | 'leave';
  shift?: 'Day (07–19)' | 'Night (19–07)';
  homeBase?: { lat: number; lng: number };
  emergencyContact?: string;
  yearsExperience?: number;
  persona?: string; // short description for demo login
}

export interface Branch {
  id: ID;
  code: string;
  name: string;
  city: string;
  province: string;
  lat: number;
  lng: number;
  focus: string;
  headName: string;
  labName?: string;
}

export type LocationType = 'container_terminal' | 'depot' | 'berth' | 'anchorage' | 'jetty' | 'lpg_terminal' | 'lab';
export interface Location {
  id: ID;
  branchId: ID;
  name: string;
  type: LocationType;
  lat: number;
  lng: number;
}

export type ServiceCode =
  | 'CTR'
  | 'STF'
  | 'COAL'
  | 'DRAFT'
  | 'LPG'
  | 'BUNKER'
  | 'PRELOAD'
  | 'LASH'
  | 'HIRE'
  | 'HOLD'
  | 'TANK'
  | 'LIQQ'
  | 'TALLY'
  | 'LNG'
  | 'PNI';

export type ServiceModule = 'eir' | 'draft' | 'coal' | 'lpg' | 'bunker' | 'stuffing' | 'preload' | 'lashing' | 'hire' | 'generic';
export type PricingUnit = 'per_box' | 'per_mt' | 'per_survey' | 'per_transfer';

export type EvidenceCategory =
  | 'overview'
  | 'damage'
  | 'container_no'
  | 'seal'
  | 'draft_mark'
  | 'sampling'
  | 'safety'
  | 'document'
  | 'equipment'
  | 'measurement'
  | 'cargo'
  | 'other';

export type EquipmentType =
  | 'hydrometer'
  | 'draft_kit'
  | 'sounding_tape'
  | 'thermometer'
  | 'uti_meter'
  | 'gas_detector'
  | 'sampling_kit'
  | 'tablet'
  | 'measuring_tape'
  | 'ut_gauge'
  | 'pressure_gauge'
  | 'torch';

export interface Service {
  id: string; // = code
  code: ServiceCode;
  name: string;
  shortName: string;
  segment: 'Container' | 'Coal & Mineral' | 'Draft Survey' | 'LPG & LNG' | 'Liquid Bulk' | 'Other';
  vesselType: string;
  pricingUnit: PricingUnit;
  /** The order must state the cargo quantity (MT) whatever the pricing unit: sampling plan, draft survey comparison, LS. */
  tonnageRequired?: boolean;
  labRequired: boolean;
  module: ServiceModule;
  description: string;
  sopRef: string;
  scope: string[];
  requiredEquipment: EquipmentType[];
  requiredEvidence: { category: EvidenceCategory; min: number }[];
  certificateTitle: string;
}

export interface TariffTier {
  min: number;
  max?: number;
  price: number;
}
export interface Tariff {
  id: ID;
  serviceCode: ServiceCode;
  name: string;
  unitLabel: string;
  tiers: TariffTier[];
  minCharge?: number;
  effectiveFrom: ISO;
  notes?: string;
  active: boolean;
}

export interface Customer {
  id: ID;
  name: string;
  segment: string;
  industry: string;
  npwp: string;
  address: string;
  city: string;
  picName: string;
  picEmail: string;
  picPhone: string;
  technicalPicId: ID;
  accountTier: 'Key Account' | 'Corporate' | 'Spot';
  paymentTermsDays: number;
  portalEnabled: boolean;
  contractRef?: string;
  since: string;
}

export type VesselType = 'Container Ship' | 'Bulk Carrier' | 'LPG Carrier' | 'General Cargo' | 'Tanker' | 'Tug & Barge';
export interface HydroModel {
  cb0: number;
  cbk: number;
  lcf0: number; // LCF at 3 m draft, metres from amidships, + aft
  lcfk: number; // change per metre of draft
  mtc0: number; // MTC at 3 m (t·m/cm)
  mtck: number;
}
export interface Vessel {
  id: ID;
  name: string;
  imo: string;
  mmsi: string;
  callSign: string;
  type: VesselType;
  flag: string;
  built: number;
  loa: number;
  lbp: number;
  beam: number;
  depth: number;
  summerDraft: number;
  dwt: number;
  gt: number;
  lightship: number;
  teu?: number;
  operatorCustomerId?: ID;
  position: { lat: number; lng: number };
  heading: number;
  speed: number;
  navStatus: 'underway' | 'at_anchor' | 'moored' | 'arriving';
  destinationLocationId?: ID;
  lastPortLocationId?: ID;
  eta?: ISO;
  etd?: ISO;
  lastAisAt: ISO;
  draftMarks?: { fwdFromFP: number; aftFromAP: number; midFromMid: number };
  hydro?: HydroModel;
}

export type JobStatus =
  | 'new'
  | 'confirmed'
  | 'assigned'
  | 'accepted'
  | 'in_progress'
  | 'lab_testing'
  | 'qa_review'
  | 'revision'
  | 'certified'
  | 'closed'
  | 'cancelled';

export interface Attachment {
  id: ID;
  name: string;
  sizeKb: number;
  type: string;
  uploadedAt: ISO;
  uploadedBy: ID;
  dataUrl?: string;
}

export interface PricingLine {
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  amount: number;
}
export interface PricingQuote {
  lines: PricingLine[];
  subtotal: number;
  taxRate: number;
  tax: number;
  total: number;
  tariffIds: ID[];
  quotedAt: ISO;
}

/** ERP order classification: Bidang Jasa sets the ERP Order Type; Kelompok and Objek Komoditi ERP come from the same ERP master that SIMLAB uses. */
export interface ErpClassification {
  bidangJasa: string;
  orderType: string;
  kelompokKomoditi: string;
  objekKomoditi: string;
}

export interface ContainerItem {
  number: string;
  size: '20' | '40' | '45';
  type: string;
  seal?: string;
}

export interface Job {
  id: ID;
  status: JobStatus;
  source: 'sim_portal' | 'order_hub';
  customerId: ID;
  branchId: ID;
  locationId: ID;
  serviceCodes: ServiceCode[];
  vesselId: ID;
  cargo: { description: string; type: string; quantity?: number; unit?: string };
  containers?: ContainerItem[];
  boxCount?: number;
  eta?: ISO;
  etd?: ISO;
  scheduledStart?: ISO;
  instructions?: string;
  customerRef?: string;
  attachments: Attachment[];
  pricing: PricingQuote;
  priority: 'normal' | 'urgent';
  anchorage: boolean;
  labRequired: boolean;
  surveyorId?: ID;
  workOrderNo?: string;
  /** ERP classification, captured once in Order Hub and sent unchanged to ERP and SIMLAB. Required to confirm. */
  erp?: ErpClassification;
  /** ERP sales order created on confirmation (simulated); PENDING_ERP_SYNC while ERP is unreachable. */
  erpOrderNo?: string;
  /** SIMLAB analysis request created on confirmation of a laboratory job (simulated); PENDING_SIMLAB_SYNC while SIMLAB is unreachable. */
  simlabRequestNo?: string;
  certificateId?: ID;
  invoiceId?: ID;
  reportIds: ID[];
  revisionCount: number;
  qaReviewerId?: ID;
  qaComments: { id: ID; at: ISO; by: ID; text: string; kind: 'comment' | 'revision' | 'approval' }[];
  createdBy: ID;
  createdAt: ISO;
  submittedAt?: ISO;
  confirmedAt?: ISO;
  assignedAt?: ISO;
  acceptedAt?: ISO;
  startedAt?: ISO;
  fieldSubmittedAt?: ISO;
  labCompletedAt?: ISO;
  approvedAt?: ISO;
  certifiedAt?: ISO;
  closedAt?: ISO;
  invoicedAt?: ISO;
  cancelledAt?: ISO;
  cancelReason?: string;
  declineHistory?: { surveyorId: ID; at: ISO; reason: string }[];
  summary?: { findings: string; evidenceCount: number; result: string; sameShiftEvidence: boolean };
  demoTag?: 'featured_container' | 'featured_draft';
  slaAlerts?: ('warn' | 'breach')[];
  updatedAt: ISO;
}

export interface Assignment {
  id: ID;
  jobId: ID;
  surveyorId: ID;
  role: 'lead' | 'support';
  assignedAt: ISO;
  assignedBy: ID;
  status: 'active' | 'declined' | 'completed' | 'reassigned';
  dispatchMinutes?: number;
}

export interface Equipment {
  id: ID;
  tag: string;
  name: string;
  type: EquipmentType;
  branchId: ID;
  serial: string;
  status: 'available' | 'maintenance';
  calibrationDue: ISO;
  lastCalibrated: ISO;
}

export interface Calibration {
  id: ID;
  equipmentId: ID;
  calibratedAt: ISO;
  dueAt: ISO;
  certificateNo: string;
  lab: string;
  result: 'Pass' | 'Adjusted' | 'Fail';
}

/* ---------- Inspection data ---------- */

export interface CheckIn {
  lat: number;
  lng: number;
  accuracy?: number;
  source: 'device' | 'simulated';
  at: ISO;
  distanceM: number;
}

export type ContainerComponent = 'front' | 'left' | 'right' | 'roof' | 'floor' | 'doors' | 'corner_posts' | 'understructure';
export type DamageType =
  | 'Dent'
  | 'Hole'
  | 'Cut / Tear'
  | 'Bent'
  | 'Bulge'
  | 'Crack'
  | 'Corrosion'
  | 'Missing part'
  | 'Broken'
  | 'Delamination'
  | 'Scratch / Gouge'
  | 'Contamination'
  | 'Loose';
export type Severity = 'Minor' | 'Moderate' | 'Major' | 'Critical';

export interface DamageRecord {
  id: ID;
  component: ContainerComponent;
  x: number;
  y: number;
  locationLabel: string;
  type: DamageType;
  severity: Severity;
  length?: number;
  width?: number;
  depth?: number;
  repair: 'No repair' | 'Straighten' | 'Patch' | 'Weld' | 'Replace' | 'Clean';
  condition: 'Serviceable' | 'Repair required' | 'Unserviceable';
  remarks: string;
  photoIds: ID[];
  createdAt: ISO;
}

export interface EirData {
  eirNo: string;
  containerNo: string;
  size: '20' | '40' | '45';
  type: string;
  isoCode: string;
  seal: string;
  location: string;
  inspectedAt: ISO;
  movement: 'Condition survey' | 'Gate-in' | 'Gate-out' | 'Discharge' | 'On-hire' | 'Off-hire';
  overallCondition: 'Sound' | 'Damaged – serviceable' | 'Damaged – repair required' | 'Unserviceable';
  cleanliness: 'Clean' | 'Dirty' | 'Odour' | 'Wet';
  damages: DamageRecord[];
  remarks: string;
}

export interface DraftReadings {
  fwdP: number;
  fwdS: number;
  midP: number;
  midS: number;
  aftP: number;
  aftS: number;
}
export interface Deductibles {
  ballast: number;
  freshWater: number;
  fuelOil: number;
  dieselOil: number;
  lubOil: number;
  others: number;
}
export interface DraftStage {
  stage: 'initial' | 'intermediate' | 'final';
  at: ISO;
  readings: DraftReadings;
  density: number;
  deductibles: Deductibles;
  aiAssisted?: boolean;
}
export interface DraftSurveyData {
  operation: 'loading' | 'discharging';
  stages: DraftStage[];
  blQuantity?: number;
  notes?: string;
}

export interface SafetyChecklistState {
  items: Record<string, boolean>;
  notes?: string;
  completedAt?: ISO;
}

export interface Inspection {
  id: ID; // = jobId
  jobId: ID;
  surveyorId: ID;
  checklist?: SafetyChecklistState;
  checkIn?: CheckIn;
  eir?: EirData;
  draftSurvey?: DraftSurveyData;
  forms: Partial<Record<ServiceCode, Record<string, string | number | boolean>>>;
  findings: string;
  declaration?: { accepted: boolean; at: ISO; name: string };
  progress: number;
  syncedAt: ISO;
  submittedAt?: ISO;
  updatedAt: ISO;
}

export interface Measurement {
  id: ID;
  jobId: ID;
  parameter: string;
  value: number;
  unit: string;
  group: string;
  at: ISO;
  source: 'DEV' | 'SIMLAB';
}

export interface Evidence {
  id: ID;
  jobId: ID;
  surveyorId: ID;
  category: EvidenceCategory;
  object: string;
  notes: string;
  capturedAt: ISO;
  uploadedAt?: ISO;
  lat?: number;
  lng?: number;
  gpsSource: 'device' | 'simulated' | 'none';
  accuracy?: number;
  hash: string;
  width: number;
  height: number;
  sizeKb: number;
  thumb: string;
  src?: string; // inline full image for seeded illustrations
  hasBlob: boolean;
  annotated: boolean;
  damageId?: ID;
  synthetic?: boolean;
  deleted?: boolean;
}

/* ---------- Lab ---------- */

/**
 * Laboratory progress as reported by SIMLAB. Marine One registers the sample by API and then only receives
 * updates: analysis, verification and the Certificate of Analysis are done in SIMLAB.
 */
export type LabStatus = 'in_transit' | 'received' | 'preparation' | 'testing' | 'verification' | 'coa_issued';
export interface LabSample {
  id: ID;
  sampleNo: string;
  jobId: ID;
  type: 'coal' | 'mineral' | 'lpg';
  description: string;
  lab: string;
  sealNo: string;
  massKg?: number;
  collectedAt: ISO;
  collectedBy: ID;
  receivedAt?: ISO;
  status: LabStatus;
  spec: Record<string, { min?: number; max?: number }>;
  /** Sample reference in SIMLAB. */
  simlabRef: string;
  /** SIMLAB analysis request the sample is registered to (one per Job ID). */
  simlabRequestNo?: string;
  /** Whether the sample registration reached SIMLAB, or is queued because SIMLAB is unreachable. */
  apiStatus: 'sent' | 'queued';
  /** Progress updates received from SIMLAB, oldest first. */
  events: { status: LabStatus; at: ISO }[];
  coaNo?: string;
  coaIssuedAt?: ISO;
  updatedAt: ISO;
}
/** Read-only copy of the results SIMLAB sends with the COA. Names are as reported by SIMLAB. */
export interface LabResult {
  id: ID;
  sampleId: ID;
  jobId: ID;
  values: Record<string, number>;
  receivedAt: ISO;
  analyst: string;
  verifiedBy: string;
}

/* ---------- Documents & finance ---------- */

export type ReportType = 'work_order' | 'inspection' | 'eir' | 'draft_survey' | 'coa' | 'certificate' | 'lhv' | 'ls' | 'invoice';
export interface Report {
  id: ID;
  reportNo: string;
  jobId: ID;
  type: ReportType;
  title: string;
  createdAt: ISO;
  createdBy: ID;
  approved: boolean;
  approvedAt?: ISO;
  approvedBy?: ID;
  visibleToCustomer: boolean;
}

export interface Certificate {
  id: ID;
  certNo: string;
  jobId: ID;
  title: string;
  issuedAt: ISO;
  issuedBy: ID;
  verificationCode: string;
  status: 'valid' | 'revoked';
  eCertRef: string;
}

export interface InvoiceLine {
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  amount: number;
}
export interface Invoice {
  id: ID;
  invoiceNo: string;
  jobId: ID;
  customerId: ID;
  issuedAt: ISO;
  dueAt: ISO;
  lines: InvoiceLine[];
  subtotal: number;
  taxRate: number;
  tax: number;
  total: number;
  status: 'issued' | 'paid' | 'overdue' | 'partially_paid';
  paidAmount: number;
  paidAt?: ISO;
  vaNumber: string;
  erpRef: string;
  eFakturNo: string;
  remindersSent: number;
}
export interface Payment {
  id: ID;
  invoiceId: ID;
  jobId: ID;
  amount: number;
  paidAt: ISO;
  method: 'Virtual Account' | 'Bank Transfer' | 'Giro';
  reference: string;
  recordedBy: ID;
}

/* ---------- Customer service ---------- */

export type ComplaintCategory = 'Work process & quality' | 'Payment & billing' | 'After-sales service' | 'Quotation & order' | 'Other';
export interface ComplaintMessage {
  id: ID;
  authorId: ID;
  authorName: string;
  side: 'customer' | 'sucofindo' | 'system';
  text: string;
  at: ISO;
  attachment?: Attachment;
}
export interface Complaint {
  id: ID;
  ticketNo: string;
  customerId: ID;
  jobId?: ID;
  category: ComplaintCategory;
  subject: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  technicalPicId: ID;
  createdAt: ISO;
  createdBy: ID;
  firstResponseAt?: ISO;
  resolvedAt?: ISO;
  slaResponseHours: number;
  slaResolutionHours: number;
  responseDueAt: ISO;
  resolutionDueAt: ISO;
  escalated: boolean;
  escalatedAt?: ISO;
  attachments: Attachment[];
  messages: ComplaintMessage[];
  /** Internal resolution note, shown in the Command Center only and never to the customer. */
  resolution?: string;
}

export interface Notification {
  id: ID;
  at: ISO;
  title: string;
  body: string;
  level: 'info' | 'success' | 'warning' | 'critical';
  roles?: RoleKey[];
  userIds?: ID[];
  customerId?: ID;
  jobId?: ID;
  link?: string;
  readBy: ID[];
}

export interface ActivityLog {
  id: ID;
  at: ISO;
  actorId?: ID;
  actorName: string;
  actorRole: RoleKey | 'system' | 'integration';
  app: 'CC' | 'SIM' | 'DEV' | 'SYSTEM' | 'INTEGRATION';
  action: string;
  entityType: string;
  entityId: string;
  jobId?: ID;
  details?: string;
}

export type IntegrationSystem = 'SIMLAB' | 'e-Certificate' | 'ERP' | 'AIS Feed' | 'DEV Sync';
export interface IntegrationMessage {
  id: ID;
  at: ISO;
  system: IntegrationSystem;
  direction: 'outbound' | 'inbound';
  endpoint: string;
  event: string;
  jobId?: ID;
  status: 'success' | 'queued' | 'failed' | 'retried';
  latencyMs: number;
  payload: string;
}

export interface SosAlert {
  id: ID;
  at: ISO;
  surveyorId: ID;
  jobId?: ID;
  lat: number;
  lng: number;
  gpsSource: 'device' | 'simulated';
  incidentType: string;
  description: string;
  emergencyContact: string;
  status: 'active' | 'acknowledged' | 'resolved';
  acknowledgedBy?: ID;
  acknowledgedAt?: ISO;
  resolvedAt?: ISO;
  deliveredVia: 'live' | 'queued_offline';
}

export interface VesselRecord {
  id: ID;
  vesselId: ID;
  jobId?: ID;
  date: ISO;
  port: string;
  kind: 'draft_survey' | 'inspection';
  operation?: 'loading' | 'discharging';
  cargo?: string;
  cargoQty?: number;
  constant?: number;
  displacement?: number;
  holdCleanliness?: 'Passed' | 'Failed' | 'n/a';
  findings: string;
  surveyorName: string;
  reportNo?: string;
}

/** A party whose wet-ink signature a Report of Inspection needs. */
export interface RoiSignatory {
  role: string;
  organisation?: string;
  /** Pre-printed name; left blank when the person signs and writes their name by hand. */
  name?: string;
  /** When operations recorded that this party's wet signature is on the signed copy. */
  receivedAt?: ISO;
}

/**
 * LS / LHV (electronic, INATRADE – simulated) and ROI (Report of Inspection).
 * The ROI is never signed electronically (no TTE): it is printed, signed in wet ink by every
 * party, and the scan of the signed copy is uploaded.
 * Status flow – LS/LHV: pending → draft → submitted → issued; ROI: pending → draft → printed → signed.
 */
export interface ExportDoc {
  id: ID;
  jobId: ID;
  type: 'LHV' | 'LS' | 'ROI';
  docNo: string;
  status: 'pending' | 'draft' | 'submitted' | 'issued' | 'printed' | 'signed';
  createdAt: ISO;
  submittedAt?: ISO;
  issuedAt?: ISO;
  inatradeRef?: string;
  quantityMt?: number;
  qualitySummary?: string;
  /** ROI only. */
  signatories?: RoiSignatory[];
  printedAt?: ISO;
  signedCopy?: Attachment;
  signedAt?: ISO;
  signedConfirmedBy?: ID;
}

export interface DeviceHeartbeat {
  id: ID; // surveyorId
  surveyorId: ID;
  at: ISO;
  online: boolean;
  pending: number;
  lastSyncAt?: ISO;
  appVersion: string;
  battery?: number;
}

export interface DbMeta {
  id: 'meta';
  schemaVersion: number;
  seededAt: ISO;
  realSeededAt: number;
  clockOffsetMs: number;
  seq: Record<'job' | 'invoice' | 'cert' | 'complaint' | 'sample' | 'report' | 'eir' | 'wo', number>;
  demoMode: 'presubmitted' | 'clean';
  trackedJobId: ID;
  draftDemoJobId: ID;
  integrationOutage: IntegrationSystem[];
}

export interface Collections {
  roles: Record<ID, Role>;
  users: Record<ID, User>;
  branches: Record<ID, Branch>;
  locations: Record<ID, Location>;
  customers: Record<ID, Customer>;
  vessels: Record<ID, Vessel>;
  services: Record<ID, Service>;
  tariffs: Record<ID, Tariff>;
  jobs: Record<ID, Job>;
  assignments: Record<ID, Assignment>;
  equipment: Record<ID, Equipment>;
  calibrations: Record<ID, Calibration>;
  inspections: Record<ID, Inspection>;
  measurements: Record<ID, Measurement>;
  evidence: Record<ID, Evidence>;
  labSamples: Record<ID, LabSample>;
  labResults: Record<ID, LabResult>;
  reports: Record<ID, Report>;
  certificates: Record<ID, Certificate>;
  invoices: Record<ID, Invoice>;
  payments: Record<ID, Payment>;
  complaints: Record<ID, Complaint>;
  notifications: Record<ID, Notification>;
  activity: Record<ID, ActivityLog>;
  integrations: Record<ID, IntegrationMessage>;
  sosAlerts: Record<ID, SosAlert>;
  vesselRecords: Record<ID, VesselRecord>;
  exportDocs: Record<ID, ExportDoc>;
  heartbeats: Record<ID, DeviceHeartbeat>;
}
export type CollectionName = keyof Collections;
export const COLLECTIONS: CollectionName[] = [
  'roles',
  'users',
  'branches',
  'locations',
  'customers',
  'vessels',
  'services',
  'tariffs',
  'jobs',
  'assignments',
  'equipment',
  'calibrations',
  'inspections',
  'measurements',
  'evidence',
  'labSamples',
  'labResults',
  'reports',
  'certificates',
  'invoices',
  'payments',
  'complaints',
  'notifications',
  'activity',
  'integrations',
  'sosAlerts',
  'vesselRecords',
  'exportDocs',
  'heartbeats',
];

export interface ServerDB extends Collections {
  meta: DbMeta;
}

/* ---------- DEV device (field tablet / phone) local state ---------- */

export interface WorkOrderSnapshot {
  job: Job;
  vessel: Vessel;
  customerName: string;
  customerPic: string;
  customerPhone: string;
  locationName: string;
  locationLat: number;
  locationLng: number;
  branchName: string;
  coordinatorName: string;
  coordinatorPhone: string;
  downloadedAt: ISO;
}

export interface InspectionDraft {
  jobId: ID;
  checklist: SafetyChecklistState;
  checkIn?: CheckIn;
  eir?: EirData;
  draftSurvey?: DraftSurveyData;
  forms: Partial<Record<ServiceCode, Record<string, string | number | boolean>>>;
  findings: string;
  declaration?: { accepted: boolean; at: ISO; name: string };
  updatedAt: ISO;
  savedAt?: ISO;
}

export type SyncOpType =
  | 'job.accept'
  | 'job.decline'
  | 'job.start'
  | 'inspection.save'
  | 'evidence.upload'
  | 'evidence.delete'
  | 'job.submit'
  | 'sos.raise'
  | 'lab.dispatch';

export interface SyncOp {
  id: ID;
  type: SyncOpType;
  jobId?: ID;
  payload: Record<string, unknown>;
  label: string;
  createdAt: ISO;
  attempts: number;
  status: 'pending' | 'processing' | 'failed';
  lastError?: string;
  sizeKb: number;
}

export interface LocalEvidence extends Evidence {
  syncStatus: 'pending' | 'synced';
}

export interface DeviceState {
  surveyorId: ID;
  deviceId: string;
  simulatedOffline: boolean;
  poorConnectivity: boolean;
  lastSyncAt?: ISO;
  lastDownloadAt?: ISO;
  /** When this state was written to the browser's storage (set on the stored copy only). */
  savedAt?: ISO;
  workOrders: Record<ID, WorkOrderSnapshot>;
  drafts: Record<ID, InspectionDraft>;
  evidence: Record<ID, LocalEvidence>;
  localStatus: Record<ID, JobStatus>;
  queue: SyncOp[];
  log: { at: ISO; text: string; level: 'info' | 'success' | 'warning' | 'error' }[];
}
