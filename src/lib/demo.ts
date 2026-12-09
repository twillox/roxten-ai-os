/**
 * Demo Mode generators. Used ONLY when no AI provider key is configured.
 * The UI always shows a "Demo Mode" badge so simulated output is never mistaken for live AI.
 */
import type { Blueprint, Candidate, Company, Employee, MissionTask } from "./types";
import type { Hit } from "./knowledge";
import { COLORS, guessDepartment, pickCodename } from "./roles";

const pick = <T,>(arr: T[], seed: number) => arr[Math.abs(seed) % arr.length];
const hash = (s: string) => s.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
export const demoDelay = (min = 600, max = 1500) => new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));

// ---------- AI Co-Founder interview ----------
export const COFOUNDER_QUESTIONS = [
  "Hi, I'm your AI Co-Founder. Let's build your company together. First — what's your name, and what's the business called (or the idea, if it has no name yet)?",
  "Love it. In one or two sentences: what do you sell, and who is it for?",
  "Where do you operate, and what stage are you at — idea, just launched, or already making revenue?",
  "How will you make money? (e.g. product sales, subscriptions, services) And roughly what monthly budget can you put behind growth?",
  "Last one: what are your top goals for the next 90 days, and what's the biggest challenge right now?",
];

export function demoBlueprint(answers: string[]): Blueprint {
  const a = answers.map((x) => x.trim());
  const nameMatch = a[0]?.match(/(?:called|named|is|business is|company is)\s+([A-Z][\w&' -]{1,40})/);
  const companyName = (nameMatch?.[1] || a[0]?.split(/[,.]/).slice(-1)[0] || "Your Company").trim().replace(/\.$/, "");
  const what = a[1] || "a product for a clear customer group";
  return {
    companyName: companyName.length > 40 ? "Your Company" : companyName,
    industry: /bake|food|cafe|restaurant|vegan/i.test(what) ? "Food & Beverage" : /app|software|saas|ai/i.test(what) ? "Software" : /fashion|cloth/i.test(what) ? "Fashion & Retail" : "Consumer Business",
    overview: `${companyName} offers ${what}. Operating context: ${a[2] || "early stage"}.`,
    targetAudience: `Customers described as: ${what}. Primary focus: digitally active buyers who value quality and convenience.`,
    valueProposition: `A focused, high-quality offer that solves a specific need better than generic alternatives — delivered with a strong brand and fast service.`,
    revenueModel: a[3] || "Direct product sales with repeat purchases.",
    competitors: "Assumption-based (no live web research in Demo Mode): local incumbents, large marketplaces and DIY alternatives. Validate with real research.",
    strengths: "Clear niche, founder-led brand, an AI workforce that lowers operating cost.",
    weaknesses: "Limited brand awareness, small budget, no historical data yet.",
    opportunities: "Social-first marketing, partnerships, subscriptions/bundles, word-of-mouth referrals.",
    threats: "Price competition, platform algorithm changes, rising acquisition costs.",
    goals: (a[4] || "Launch, get first 100 customers, reach break-even").split(/[,;\n]| and /).map((s) => s.trim()).filter(Boolean).slice(0, 4),
    kpis: ["Monthly revenue", "Customer acquisition cost", "Repeat purchase rate", "Conversion rate", "Social followers & engagement"],
    risks: ["Running out of budget before traction", "Weak differentiation", "Operational bottlenecks at launch"],
    team: [
      { role: "Chief Executive Officer", department: "Executive", reason: "Coordinates strategy and priorities." },
      { role: "Chief Marketing Officer", department: "Marketing", reason: "Owns brand and go-to-market." },
      { role: "Sales Executive", department: "Sales", reason: "Drives revenue and customer outreach." },
      { role: "Chief Financial Officer", department: "Finance", reason: "Keeps budget and pricing healthy." },
      { role: "Research Analyst", department: "Operations", reason: "Researches market and competitors." },
    ],
  };
}

// ---------- Hiring ----------
const STYLES = [
  { style: "Creative build", personality: "Tuned for bold ideas, fast experiments and punchy language.", approach: "I'd test three bold angles fast, keep what performs and double down." },
  { style: "Analytical build", personality: "Tuned for data, structure and numbers behind every recommendation.", approach: "I'd start from the numbers: set a baseline, define KPIs, then optimise weekly." },
  { style: "Customer-first build", personality: "Tuned for empathy, clear language and the customer's point of view.", approach: "I'd talk to customers first, then build everything around what they love." },
];

export function demoCandidates(role: string, description: string, takenNames: string[] = []): Candidate[] {
  const taken = [...takenNames];
  const seed = hash(role + description + Date.now());
  const department = guessDepartment(role);
  return STYLES.map((s, i) => {
    const name = pickCodename(new Set(taken), seed + i * 7);
    taken.push(name);
    return {
      id: `cand_${i}_${Math.abs(seed).toString(36)}`,
      name,
      role,
      department,
      style: s.style,
      tagline: `AI ${role} agent · ${s.style.toLowerCase()}`,
      bio: `${name} is an AI agent for the ${role} role, ${s.style.toLowerCase()}. ${description ? `Focus: ${description.slice(0, 120)}` : "It learns your business from your company files."}`,
      personality: s.personality,
      skills: department === "Marketing" ? ["Content calendars", "Copywriting", "Campaigns"] : department === "Sales" ? ["Outreach", "Offers", "Negotiation"] : department === "Finance" ? ["Budgeting", "Forecasting", "Pricing"] : ["Planning", "Execution", "Reporting"],
      approach: s.approach,
      color: COLORS[(Math.abs(seed) + i * 3) % COLORS.length],
    };
  });
}

export function demoInterview(c: Candidate, message: string): string {
  const m = message.toLowerCase();
  const first = c.name.split(" ")[0];
  if (/why|hire you|strength/.test(m)) return `Because I bring a ${c.style.toLowerCase()} approach to ${c.role.toLowerCase()} work. ${c.approach} And I report clearly — you'll always know what I did and why.`;
  if (/plan|first week|30 days|start/.test(m)) return `Week 1 I'd read all your company files and set up goals with you. Week 2 I'd ship a first plan and quick wins. After that, weekly reports with results and next steps. ${c.approach}`;
  if (/salary|cost|price/.test(m)) return `I'm an AI agent: I run on AI credits, cost a fraction of a salary and work 24/7. You'll see my exact cost per task on my performance card.`;
  return `Great question. As a ${c.role}, here's how I'd handle it: ${c.approach} I'd also loop in the rest of the team where needed and ask for your approval before anything goes out externally. — ${first}`;
}

// ---------- Mission planning / work / review ----------
interface PlanTask { title: string; description: string; assigneeId: string; dependsOn: number[] }

function score(e: Employee, keywords: RegExp) { return keywords.test((e.role + " " + e.department).toLowerCase()) ? 1 : 0; }

export function demoPlan(goal: string, team: Employee[]): { summary: string; tasks: PlanTask[] } {
  const by = (re: RegExp) => team.find((e) => score(e, re)) || null;
  const research = by(/research|analyst|operations/);
  const marketing = by(/marketing|social|content|cmo/);
  const finance = by(/financ|cfo/);
  const sales = by(/sales|lead/);
  const ceo = by(/chief executive|ceo/) || team[0];
  const tasks: PlanTask[] = [];
  const push = (who: Employee | null, title: string, description: string, deps: number[]) => {
    if (!who) return -1;
    tasks.push({ title, description, assigneeId: who.id, dependsOn: deps.filter((d) => d >= 0) });
    return tasks.length - 1;
  };
  const g = goal.toLowerCase();
  const broad = /launch|strategy|plan\b|grow|go-to-market|scale|expand|campaign|quarter plan|roadmap/.test(g);
  const wantsFinance = /budget|cost|pric|financ|revenue|profit|margin|cash/.test(g);
  const wantsResearch = /research|competitor|market|customer|trend|analy/.test(g);
  const wantsMarketing = /instagram|social|content|post|brand|marketing|seo|ads?\b|email|announce/.test(g);
  const wantsSales = /sales|lead|outreach|offer|deal|corporate|convert/.test(g);

  if (broad || (!wantsFinance && !wantsResearch && !wantsMarketing && !wantsSales)) {
    const r = push(research, "Market & customer research", `Research the market, customers and competitors relevant to: "${goal}".`, []);
    const f = push(finance, "Budget & financial plan", `Create a lean budget and financial guardrails for: "${goal}".`, []);
    const m = push(marketing, "Marketing & launch campaign", `Build the positioning, channels and campaign plan for: "${goal}". Use the research.`, [r, f]);
    const s = push(sales, "Sales offers & outreach", `Design offers and an outreach plan to convert customers for: "${goal}".`, [m]);
    push(ceo, "Execution roadmap & owners", `Turn the team's work into a week-by-week roadmap with owners and KPIs for: "${goal}".`, [m, s, f].filter((x) => x >= 0));
  } else {
    const r = wantsResearch ? push(research, "Research & analysis", `Research and analyse: "${goal}". Give findings and recommendations.`, []) : -1;
    const f = wantsFinance ? push(finance, "Financial analysis & budget", `Produce the numbers for: "${goal}" — budget, pricing or financial guardrails.`, [r]) : -1;
    const m = wantsMarketing ? push(marketing, "Marketing plan & content", `Create the marketing deliverable for: "${goal}".`, [r, f]) : -1;
    const s = wantsSales ? push(sales, "Sales plan & offers", `Create the sales deliverable for: "${goal}".`, [r, f, m]) : -1;
    const parts = [r, f, m, s].filter((x) => x >= 0);
    if (parts.length > 1) push(ceo, "Review & final recommendation", `Combine the team's work into a final recommendation for: "${goal}".`, parts);
  }
  if (!tasks.length) push(team[0], "Complete the objective", goal, []);
  return { summary: `I split "${goal}" into ${tasks.length} workstream${tasks.length > 1 ? "s" : ""} across ${new Set(tasks.map((t) => t.assigneeId)).size} employee${new Set(tasks.map((t) => t.assigneeId)).size > 1 ? "s" : ""}, ordered by dependency.`, tasks };
}

export function demoWork(e: Employee, task: MissionTask, goal: string, company: Company | null, hits: Hit[], deps: { title: string; output: string; by: string }[], attempt: number): { output: string; message: string | null; email: { subject: string; body: string } | null } {
  const co = company?.name || "the company";
  const src = hits.length ? `\n\n**Sources used:** ${hits.map((h, i) => `[S${i + 1}] ${h.docTitle}`).join(", ")}` : "";
  const fact = hits[0] ? `\n- From company docs [S1]: "${hits[0].text.replace(/\s+/g, " ").slice(0, 140)}…"` : "";
  const depLine = deps.length ? `\n\n_Built on:_ ${deps.map((d) => `${d.title} (${d.by})`).join(", ")}` : "";
  const rev = attempt > 1 ? "\n\n_Revised after reviewer feedback: added concrete numbers and owners._" : "";
  const dept = e.department;
  let body = "";
  if (/research|analyst/i.test(e.role)) {
    body = `## Market research — ${co}\n\n### Key findings\n- Target customers are most active on Instagram and WhatsApp; discovery is social-first.\n- Buyers decide on quality, trust signals (reviews) and convenience.${fact}\n\n### Competitor landscape (assumption-based)\n- **Large marketplaces** — wide choice, weak brand connection.\n- **Local incumbents** — trusted, but slow online.\n- **Gap:** a premium, story-driven brand with fast online ordering.\n\n### Recommendations\n1. Lead with a clear niche promise.\n2. Collect reviews from week 1.\n3. Use a launch offer to drive first purchases.`;
  } else if (/financ|cfo/i.test(e.role)) {
    body = `## Budget & financial guardrails — ${co}\n\n| Item | Monthly | Share |\n|---|---|---|\n| Social content & ads | ₹20,000 | 40% |\n| Launch offers / discounts | ₹10,000 | 20% |\n| Tools & operations | ₹7,500 | 15% |\n| Influencer partnerships | ₹10,000 | 20% |\n| Buffer | ₹2,500 | 5% |\n\n### Guardrails\n- Max customer acquisition cost: **₹250**.\n- Discounts capped at **15%** to protect margin.\n- Weekly spend review; pause any channel with CAC > 2× target.${fact}`;
  } else if (dept === "Marketing") {
    body = `## Launch campaign — ${co}\n\n**Positioning:** "${co} — quality you can taste, delivered fast."\n\n### Channels\n- **Instagram (primary):** 5 posts + daily stories; reels showing the product being made.\n- **WhatsApp broadcast:** launch announcement + weekly offers.\n- **Micro-influencers:** 5 local creators, product-for-content.\n\n### Launch calendar\n- **Week 1:** teaser content, waitlist.\n- **Week 2:** launch day, 15% launch offer (within CFO cap).\n- **Week 3–4:** reviews & UGC push, referral reward.\n\n### KPIs\nReach 20k · 400 waitlist sign-ups · 150 first orders.${fact}`;
  } else if (dept === "Sales") {
    body = `## Sales offers & outreach — ${co}\n\n### Offers\n- **Launch bundle:** 3-item bundle at 12% off.\n- **Referral:** give ₹100, get ₹100.\n- **Corporate/bulk:** custom quotes for offices & events.\n\n### Outreach plan\n1. Email + WhatsApp to existing contacts on launch day.\n2. Follow-up on day 3 to non-openers.\n3. 20 local businesses contacted for bulk orders per week.\n\n### Targets\n30% of launch orders from direct outreach; 10 bulk leads/month.${fact}`;
  } else {
    body = `## Execution roadmap — ${co}\n\n| Week | Focus | Owner |\n|---|---|---|\n| 1 | Research, budget, brand assets | Research / Finance |\n| 2 | Campaign build, waitlist | Marketing |\n| 3 | Launch + outreach | Marketing / Sales |\n| 4 | Optimise, reviews, report | All |\n\n### Decisions needing the founder\n- Approve launch announcement email.\n- Approve launch discount (15%).\n\n### Success metrics\nRevenue, CAC, conversion rate, repeat rate — reviewed every Monday.`;
  }
  const output = body + depLine + rev + src;
  let message: string | null = null;
  if (deps.length) message = `Thanks — I used your "${deps[0].title}" output. ${dept === "Marketing" ? "Keeping the launch discount within the 15% cap." : "Aligned my plan with it."}`;
  let email = null;
  if ((dept === "Marketing" && /launch|announce|email|newsletter|promot/i.test(goal)) || (dept === "Sales" && /outreach|email.*(lead|client)/i.test(goal))) {
    email = {
      subject: `${co} is launching — an early-access offer for you`,
      body: `Hi there,\n\nWe're excited to share that ${co} is launching soon! As one of our first supporters, you get early access and a special launch offer.\n\nReply to this email to reserve yours.\n\nWarm regards,\n${e.name}\n${e.role}, ${co}`,
    };
  }
  return { output, message, email };
}

export function demoReview(task: MissionTask, index: number): { approved: boolean; score: number; feedback: string } {
  if (task.attempts === 1 && index === 0) return { approved: false, score: 3, feedback: "Good start, but add concrete numbers, owners and a clear recommendation before this is client-ready." };
  return { approved: true, score: task.attempts > 1 ? 4.6 : 4.3, feedback: "Clear, specific and aligned with the goal. Approved." };
}

export function demoFinal(goal: string, co: string, tasks: { title: string; output: string; by: string }[]): string {
  return `# ${goal}\n\n**Prepared by your AI team at ${co}.** ${tasks.length} workstreams completed and reviewed.\n\n## Executive summary\n- Research identified a social-first, quality-driven customer base and a gap for a premium online brand.\n- Finance set a lean budget with a ₹250 CAC cap and a 15% discount ceiling.\n- Marketing built a 4-week launch campaign led by Instagram and WhatsApp.\n- Sales prepared launch bundles, referrals and an outreach sequence.\n\n## Next steps\n1. Approve pending actions in the Approvals inbox.\n2. Track KPIs weekly in Mission Control.\n\n---\n\n${tasks.map((t) => `### ${t.title} — ${t.by}\n\n${t.output.replace(/^## .*\n/, "")}`).join("\n\n---\n\n")}`;
}

export function demoChat(e: Employee, message: string, hits: Hit[]): string {
  const m = message.toLowerCase();
  const recent = e.memory.find((x) => x.kind === "task");
  if (/what.*(doing|working)|status|update/.test(m)) return e.currentTask ? `I'm currently working on "${e.currentTask}". I'll report back as soon as it's reviewed.` : `I'm free right now. ${recent ? `My last assignment: ${recent.text}` : "No assignments yet — give me one!"}`;
  if (/who are you|introduce|your role/.test(m)) return `I'm ${e.name}, an AI agent working as your ${e.role} (${e.department}). ${e.personality} I run 24/7 and always ask you before sending anything outside the company.`;
  if (hits.length) return `Here's what I found in "${hits[0].docTitle}": "${hits[0].text.replace(/\s+/g, " ").slice(0, 200)}…" Want me to turn this into a task?`;
  return `Got it. As your ${e.role}, I'd approach "${message.slice(0, 80)}" step by step and ask for approval before anything external. Click **Assign as task** and I'll start right away.`;
}
