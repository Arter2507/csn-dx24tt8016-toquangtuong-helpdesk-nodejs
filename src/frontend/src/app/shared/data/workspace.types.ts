export type Value = string | number | boolean | null;
export type Row = Record<string, Value> & { id: number };
export type Resource = 'users' | 'tickets';
export interface TicketLink {
  id: number;
  code: string;
}
export interface SlaMetric {
  state: 'open' | 'near' | 'overdue' | 'met' | 'missed' | 'paused';
  remainingMs: number;
  elapsedMs: number;
  dueAt: string;
  riskAt: string;
  window: { start: number; end: number } | null;
}

export interface TicketDetails {
  sla?: {
    response?: SlaMetric;
    resolution?: SlaMetric;
    holdReason: string | null;
    sampledAt: number;
  } | null;
  feedbackHelpful?: boolean | null;
  firstContactResolved?: boolean | null;
  requireResolutionImage?: boolean;
  canProcess?: boolean;
  canClaim?: boolean;
  accessLost?: boolean;
  handlingUnitId?: number | null;
  handlingUnitName?: string | null;
  feedbackSubmitted?: boolean;
  attachments?: Attachment[];
  history?: TicketEvent[];
  assignments?: TicketAssignment[];
  hasLiveTranscript?: boolean;
  mergedInto?: TicketLink;
  mergedTickets?: TicketLink[];
}

export interface Field {
  key: string;
  label: string;
  kind?: 'select' | 'textarea' | 'email' | 'password';
  options?: ReadonlyArray<{ value: Value; label: string }>;
  placeholder?: string;
  maxLength?: number;
  optional?: boolean;
  wide?: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
  commentId?: number;
}

export interface TicketEvent {
  id?: number;
  status: string;
  at: string;
  note?: string;
  rating?: number;
  resolutionCode?: string;
  causeCode?: string;
  cause?: string;
}

export interface TicketAssignment {
  id: number;
  at: string;
  from: AssignmentPerson | null;
  to: AssignmentPerson | null;
  automatic: boolean;
}

export interface AssignmentPerson {
  name: string | null;
  position: string | null;
  id: number;
}

export interface TicketComment {
  id: number;
  authorName: string;
  body: string;
  createdAt: string;
  internal: boolean;
  kind?: 'COMMENT' | 'WORKLOG' | 'RESOLUTION';
  system?: boolean;
  attachments?: Attachment[];
  firstResponseAt?: string;
  ticketUpdate?: { status: string; version: number; at: string };
}

export interface TechnicianOption {
  id: number;
  fullName: string;
  workload: number;
  unitId: number | null;
  online: boolean;
}

export interface RoutingOptions {
  units: { id: number; name: string }[];
  technicians: TechnicianOption[];
}

export interface TicketAudit {
  id: number;
  type: string;
  note: string | null;
  actorName: string | null;
  createdAt: string;
  oldValue?: { priority?: string; assigneeId?: number | null; assignee?: AssignmentPerson };
  newValue?: {
    status?: string;
    priority?: string;
    assigneeId?: number | null;
    assignee?: AssignmentPerson;
  };
}
