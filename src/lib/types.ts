export type EmployeeStatus = "idle" | "working" | "waiting" | "paused" | "error";

export interface MemoryItem {
  id: string;
  at: number;
  kind: "task" | "feedback" | "knowledge" | "note";
  text: string;
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  department: string;
  personality: string;
  tagline: string;
  bio: string;
  skills: string[];
  instructions: string;
  tools: string[];
  managerId: string | null; // null => reports to Founder
  color: string;
  status: EmployeeStatus;
  currentTask: string | null;
  hiredAt: number;
  kind?: "internal" | "external"; // external = talks to your customers via a public link / widget / channels
  external?: ExternalConfig;
  memory: MemoryItem[];
  stats: {
    tasksCompleted: number;
    tasksFailed: number;
    revisions: number;
    scoreSum: number;
    scoreCount: number;
    tokens: number;
    cost: number;
    thumbsUp: number;
    thumbsDown: number;
  };
}

export type Ability = "support" | "book_appointments" | "verify_identity" | "capture_leads" | "order_lookup";

export interface Playbook {
  workflow: string[]; // ordered steps the agent always follows
  rules: string[]; // hard rules / boundaries
  faqs: { q: string; a: string }[];
  collect: ("name" | "phone" | "email")[]; // details required before completing the job
  confirmEmail: boolean; // email the customer a confirmation
  reminderHours: number; // 0 = off; hours before the appointment
  followUp: boolean; // thank-you / review request after the appointment
  escalateOn: string[]; // topics that always go to a human
}

export interface ExternalConfig {
  playbook?: Playbook;
  slug: string; // public link: /a/<slug>
  enabled: boolean;
  greeting: string;
  abilities: Ability[];
  voice: boolean; // customers can talk by voice
  services: string[]; // bookable services
  channels: string[]; // "web", "embed", "telegram", "email"
}

export interface Candidate {
  id: string;
  name: string;
  role: string;
  department: string;
  style: string;
  tagline: string;
  bio: string;
  personality: string;
  skills: string[];
  approach: string;
  color: string;
}

export interface Blueprint {
  companyName: string;
  industry: string;
  overview: string;
  targetAudience: string;
  valueProposition: string;
  revenueModel: string;
  competitors: string;
  strengths: string;
  weaknesses: string;
  opportunities: string;
  threats: string;
  goals: string[];
  kpis: string[];
  risks: string[];
  team: { role: string; department: string; reason: string }[];
}

export interface Company {
  name: string;
  industry: string;
  founderName: string;
  founderEmail: string;
  stage: string;
  blueprint: Blueprint;
  createdAt: number;
}

export type TaskStatus = "pending" | "working" | "review" | "revising" | "done" | "failed";

export interface ProposedAction {
  type: "send_email";
  to: string;
  subject: string;
  body: string;
}

export interface MissionTask {
  id: string;
  title: string;
  description: string;
  assigneeId: string;
  dependsOn: string[];
  status: TaskStatus;
  output: string;
  attempts: number;
  reviewScore: number | null;
  reviewFeedback: string[];
  sources: string[];
  web?: { title: string; url: string }[];
  startedAt: number | null;
  finishedAt: number | null;
  error: string | null;
  /** The AI model that did the work, and the teammate (on a different model) who checked it. */
  model?: string;
  reviewerId?: string;
  reviewerModel?: string;
}

export interface AgentMessage {
  id: string;
  at: number;
  fromId: string; // employee id, "jarvis", "reviewer", "founder"
  toId: string;
  text: string;
  kind: "handoff" | "question" | "review" | "system" | "update";
  /** Which AI model wrote this message (multi-model collaboration). */
  model?: string;
}

export type MissionStatus = "planning" | "running" | "reviewing" | "awaiting_approval" | "completed" | "failed";

export interface Mission {
  id: string;
  goal: string;
  summary: string;
  status: MissionStatus;
  createdAt: number;
  finishedAt: number | null;
  tasks: MissionTask[];
  messages: AgentMessage[];
  deliverable: string;
  approvalIds: string[];
  source?: string; // e.g. "automation:Weekly report", "boardroom"
  tokens: number;
  cost: number;
  error: string | null;
  lite?: boolean; // trimmed copy in the live state; fetch /api/missions/[id] for the full one
  messageCount?: number;
}

export type ApprovalStatus = "pending" | "approved" | "rejected" | "executed" | "failed";

export interface Approval {
  id: string;
  createdAt: number;
  missionId: string | null;
  employeeId: string;
  action: ProposedAction;
  reason: string;
  status: ApprovalStatus;
  resolvedAt: number | null;
  note: string;
  result: string;
  mailto?: string;
}

export interface KnowledgeChunk {
  id: string;
  docId: string;
  index: number;
  text: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  kind: "upload" | "note" | "deliverable" | "blueprint";
  createdAt: number;
  size: number;
  tags: string[];
  chunks: KnowledgeChunk[];
}

export interface CompanyEvent {
  id: string;
  at: number;
  type:
    | "company"
    | "hire"
    | "fire"
    | "mission"
    | "task"
    | "review"
    | "message"
    | "approval"
    | "knowledge"
    | "email"
    | "config"
    | "meeting"
    | "error";
  actorId: string; // employee id | jarvis | founder | system
  text: string;
  missionId?: string;
}

export interface MeetingTurn {
  id: string;
  at: number;
  speakerId: string; // employee id, "jarvis" or "founder"
  text: string;
  round: number;
  replyTo?: string | null; // id of the message this one replies to
  mentions?: string[]; // employee ids (or "founder") tagged with @
  missionId?: string | null; // a task this message started
  model?: string; // which AI model wrote it
}

export interface Meeting {
  id: string;
  topic: string;
  participantIds: string[];
  status: "running" | "waiting" | "done" | "failed"; // waiting = agents paused, it's the founder's turn
  createdAt: number;
  finishedAt: number | null;
  turns: MeetingTurn[];
  waitingOn?: string | null; // agent that asked the founder a question
  seq?: number; // bumps on every founder message, so a speaking agent knows it was interrupted
  queue?: string[]; // who speaks next
  budget?: number; // agent messages left before handing back to the founder
  speakingId: string | null;
  summary: string;
  decisions: string[];
  actionItems: { text: string; assigneeId: string; missionId: string | null }[];
  error: string | null;
}

export interface SiteVersion {
  at: number;
  note: string;
  html: string;
}

export interface Site {
  id: string;
  name: string;
  prompt: string;
  builderId: string | null; // agent who built it
  status: "building" | "ready" | "failed";
  html: string;
  versions: SiteVersion[];
  createdAt: number;
  updatedAt: number;
  error: string | null;
}

export interface Automation {
  id: string;
  name: string;
  command: string;
  assigneeId: string | null;
  every: "hour" | "day" | "week";
  time: string; // "09:00" (day/week)
  weekday: number; // 0-6 (week)
  enabled: boolean;
  createdAt: number;
  lastRunAt: number | null;
  nextRunAt: number;
  runs: { at: number; missionId: string }[];
}

export interface ConvMessage {
  id: string;
  at: number;
  from: "customer" | "agent" | "human" | "system";
  text: string;
}

export interface Conversation {
  id: string;
  agentId: string;
  channel: "web" | "voice" | "embed" | "telegram" | "email";
  channelRef?: string; // e.g. telegram chat id / email address
  customer: { name: string; email: string; phone: string };
  messages: ConvMessage[];
  status: "open" | "handoff" | "resolved";
  verified: { field: string; value: string; ok: boolean; at: number }[];
  createdAt: number;
  updatedAt: number;
  unread: boolean;
}

export interface Appointment {
  id: string;
  agentId: string | null;
  conversationId: string | null;
  name: string;
  email: string;
  phone: string;
  service: string;
  start: number; // epoch ms
  durationMin: number;
  status: "booked" | "cancelled" | "done";
  notes: string;
  createdAt: number;
  confirmationSent?: boolean;
  reminderSent?: boolean;
  followUpSent?: boolean;
}

export interface Contact {
  id: string;
  name: string;
  email: string;
  phone: string;
  source: string; // "web chat", "telegram", "email", "import"
  status: "lead" | "customer" | "subscribed" | "unsubscribed";
  notes: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface InboxEmail {
  id: string;
  uid: number;
  messageId: string;
  from: string;
  fromName: string;
  subject: string;
  date: number;
  snippet: string;
  text: string;
  seen: boolean;
  analysis: { category: string; priority: "high" | "medium" | "low"; sentiment: "positive" | "neutral" | "negative"; summary: string; needsReply: boolean; action: string } | null;
  status: "new" | "drafted" | "replied" | "archived";
  reply: string;
  approvalId: string | null;
  repliedBy?: "ai" | "you"; // who sent the reply
  repliedAt?: number;
}

export interface InboxMeta {
  lastSync: number | null;
  error: string | null;
  autoReply: "off" | "draft" | "smart" | "send"; // smart: safe emails sent, the rest wait for your OK ("send" = old name for smart)
  categories: string[];
  agentId: string | null;
  enabledAt: number | null;
  lastReport: string;
}

export interface Campaign {
  id: string;
  kind: "content_calendar" | "email_campaign" | "seo_audit" | "ad_copy" | "competitor" | "social_post";
  title: string;
  brief: string;
  status: "working" | "ready" | "sent" | "failed";
  output: string;
  agentId: string | null;
  createdAt: number;
  email?: { subject: string; body: string; audience: string; recipients: number; sent: number; failed: number; sentAt: number | null };
  error: string | null;
}

export interface BusinessSettings {
  days: number[]; // open weekdays 0-6
  open: string; // "09:00"
  close: string; // "18:00"
  slotMin: number;
}

export interface DB {
  version: number;
  company: Company | null;
  employees: Employee[];
  missions: Mission[];
  approvals: Approval[];
  docs: KnowledgeDoc[];
  events: CompanyEvent[];
  meetings: Meeting[];
  sites: Site[];
  automations: Automation[];
  conversations: Conversation[];
  appointments: Appointment[];
  contacts: Contact[];
  business: BusinessSettings;
  inbox: InboxEmail[];
  inboxMeta: InboxMeta;
  campaigns: Campaign[];
  flags: Record<string, boolean>;
}

export interface ProviderInfo {
  mode: "live";
  providerId: string;
  provider: string;
  model: string;
  own: boolean; // a fast keyed model is available (workspace key or the built-in house keys)
  source: "workspace" | "house" | "free";
  poolSize: number; // keyed models available for failover
  houseKeys: number; // built-in keys from .env.local
  email: "smtp" | "mailapp";
}

export interface DocSummary extends Omit<KnowledgeDoc, "chunks"> {
  chunkCount: number;
  preview: string;
}

export type SiteSummary = Omit<Site, "html" | "versions"> & { versionCount: number; size: number };

export interface AppState extends Omit<DB, "docs" | "sites" | "flags" | "inbox"> {
  inbox: Omit<InboxEmail, "text">[];
  integrations: { id: string; name: string; status: string }[];
  docs: DocSummary[];
  sites: SiteSummary[];
  provider: ProviderInfo;
}
