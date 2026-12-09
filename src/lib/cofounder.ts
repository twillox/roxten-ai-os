import { db, logEvent, touch, uid } from "./store";
import type { Blueprint, Candidate } from "./types";
import { chatJSON, isLive, type ChatMsg } from "./llm";
import { COFOUNDER_QUESTIONS, demoBlueprint, demoCandidates, demoDelay } from "./demo";
import { hireCandidate } from "./employees";
import { addDocument } from "./knowledge";
import { COLORS, guessDepartment, looksHuman } from "./roles";

const MAX_QUESTIONS = 6;

/** Returns the next interview question, or done=true when the Co-Founder has enough information. */
export async function nextQuestion(history: ChatMsg[]): Promise<{ done: boolean; question: string }> {
  const asked = history.filter((m) => m.role === "assistant").length;
  if (!isLive()) {
    await demoDelay(400, 800);
    if (asked >= COFOUNDER_QUESTIONS.length) return { done: true, question: "Perfect — I have what I need. Generating your business blueprint…" };
    return { done: false, question: COFOUNDER_QUESTIONS[asked] };
  }
  if (asked === 0) return { done: false, question: COFOUNDER_QUESTIONS[0] };
  if (asked >= MAX_QUESTIONS) return { done: true, question: "Perfect — I have what I need. Generating your business blueprint…" };
  const { data } = await chatJSON<{ done: boolean; question: string }>({
    system: `You are an experienced AI Co-Founder interviewing a founder to design their company. You need: founder & business name, what they sell & to whom, location & stage, revenue model & budget, 90-day goals & main challenge. Ask ONE short, warm, specific follow-up question at a time that fills the most important gap (react briefly to their last answer first). When you have enough (or after ${MAX_QUESTIONS} questions), set done=true. Return JSON {"done": boolean, "question": "..."}.`,
    messages: history,
    temperature: 0.6,
    maxTokens: 250,
  });
  return { done: !!data.done, question: String(data.question || (data.done ? "Great — generating your blueprint…" : COFOUNDER_QUESTIONS[Math.min(asked, 4)])) };
}

export async function generateBlueprint(history: ChatMsg[]): Promise<Blueprint> {
  const answers = history.filter((m) => m.role === "user").map((m) => m.content);
  if (!isLive()) {
    await demoDelay(1200, 1800);
    return demoBlueprint(answers);
  }
  const { data } = await chatJSON<Blueprint>({
    system: `You are an AI Co-Founder. From the interview, produce a business blueprint as JSON with keys:
companyName, industry, overview (2-3 sentences), targetAudience, valueProposition, revenueModel, competitors (likely competitor types — clearly say these are assumptions without live research), strengths, weaknesses, opportunities, threats (each 1-2 sentences), goals (3-4 strings), kpis (4-5 strings), risks (3 strings), team (4-6 items {role, department, reason}) — the initial AI employees this company should hire first. Department must be one of: Executive, Marketing, Sales, Finance, Engineering, Operations, Support, HR, Legal. Always include a "Chief Executive Officer".`,
    messages: [{ role: "user", content: history.map((m) => `${m.role === "user" ? "Founder" : "Co-Founder"}: ${m.content}`).join("\n") }],
    temperature: 0.5,
    maxTokens: 1800,
  });
  const fallback = demoBlueprint(answers);
  const arr = (x: unknown, fb: string[]) => (Array.isArray(x) && x.length ? x.map(String) : fb);
  return {
    ...fallback,
    ...Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === "string" && v)),
    goals: arr(data.goals, fallback.goals),
    kpis: arr(data.kpis, fallback.kpis),
    risks: arr(data.risks, fallback.risks),
    team: Array.isArray(data.team) && data.team.length ? data.team.slice(0, 6).map((t) => ({ role: String(t.role), department: String(t.department || guessDepartment(String(t.role))), reason: String(t.reason || "") })) : fallback.team,
  } as Blueprint;
}

const TEAM_NAMES = ["Atlas", "Nova", "Orion", "Vega", "Sage", "Lyra", "Echo", "Cipher"];

async function personaFor(role: string, department: string, companyName: string, i: number): Promise<Candidate> {
  const list = demoCandidates(role, `${role} at ${companyName}`);
  const c = list[i % list.length];
  return { ...c, name: TEAM_NAMES[i % TEAM_NAMES.length], id: uid("cand_"), department, color: COLORS[(i * 3 + 1) % COLORS.length] };
}

export async function createCompany(input: { blueprint: Blueprint; founderName: string; founderEmail: string; stage: string }) {
  const d = db();
  if (d.company) throw new Error("A company already exists. Reset it in Settings first.");
  const bp = input.blueprint;
  d.company = {
    name: bp.companyName || "My Company",
    industry: bp.industry || "General",
    founderName: input.founderName || "Founder",
    founderEmail: input.founderEmail || "",
    stage: input.stage || "Early stage",
    blueprint: bp,
    createdAt: Date.now(),
  };
  logEvent({ type: "company", actorId: "founder", text: `${d.company.name} was founded` });

  // Generate distinct personas for the initial team (one LLM call in live mode).
  let people: { name: string; personality: string; tagline: string; style: string; skills: string[] }[] = [];
  if (isLive()) {
    try {
      const { data } = await chatJSON<{ people: typeof people }>({
        system: `Create one AI employee persona per role for ${d.company.name} (${d.company.industry}). Return JSON {"people":[{name (a unique one-word AI agent codename like "Nova", NEVER a human name), personality (1 sentence), tagline (max 8 words), style (2-3 words), skills (3 strings)}]} in the same order as the roles.`,
        messages: [{ role: "user", content: bp.team.map((t) => `${t.role} (${t.department})`).join("\n") }],
        temperature: 0.9,
      });
      people = Array.isArray(data.people) ? data.people : [];
    } catch {
      people = [];
    }
  }
  const usedNames = new Set<string>();
  // CEO first so managers wire up correctly.
  const team = [...bp.team].sort((a, b) => Number(/chief executive|ceo/i.test(b.role)) - Number(/chief executive|ceo/i.test(a.role)));
  for (let i = 0; i < team.length; i++) {
    const t = team[i];
    const base = await personaFor(t.role, t.department, d.company.name, i);
    const p = people[bp.team.indexOf(t)];
    let name = p?.name && !looksHuman(p.name) ? p.name.trim().split(" ")[0] : base.name;
    if (usedNames.has(name)) name = `${base.name.split(" ")[0]} ${name.split(" ").slice(-1)[0]}`;
    usedNames.add(name);
    hireCandidate(
      {
        ...base,
        name,
        personality: p?.personality || base.personality,
        tagline: p?.tagline || `${t.role} at ${d.company.name}`,
        style: p?.style || base.style,
        skills: Array.isArray(p?.skills) && p.skills.length ? p.skills.map(String).slice(0, 4) : base.skills,
        bio: t.reason,
        approach: `Focus: ${t.reason}`,
      },
      { silent: false }
    );
  }
  const bpText = `# ${bp.companyName} — Business Blueprint\n\nIndustry: ${bp.industry}\n\n## Overview\n${bp.overview}\n\n## Target audience\n${bp.targetAudience}\n\n## Value proposition\n${bp.valueProposition}\n\n## Revenue model\n${bp.revenueModel}\n\n## Competitors (assumptions)\n${bp.competitors}\n\n## SWOT\nStrengths: ${bp.strengths}\n\nWeaknesses: ${bp.weaknesses}\n\nOpportunities: ${bp.opportunities}\n\nThreats: ${bp.threats}\n\n## Goals\n${bp.goals.map((g) => `- ${g}`).join("\n")}\n\n## KPIs\n${bp.kpis.map((g) => `- ${g}`).join("\n")}\n\n## Risks\n${bp.risks.map((g) => `- ${g}`).join("\n")}`;
  addDocument(`${bp.companyName} — Business Blueprint`, bpText, "blueprint", ["blueprint"]);
  touch("company");
  return d.company;
}

export const SAMPLE_BLUEPRINT: Blueprint = {
  companyName: "Crumb & Co.",
  industry: "Food & Beverage",
  overview: "Crumb & Co. is a premium vegan bakery in Bengaluru selling cakes, cookies and breads online and through a small pickup counter. It launched 2 months ago and is growing through Instagram.",
  targetAudience: "Health-conscious urban professionals (24-40) and families with dairy or egg allergies in Bengaluru.",
  valueProposition: "Indulgent bakery treats that happen to be 100% vegan — no compromise on taste, delivered same-day.",
  revenueModel: "Direct online orders (avg ₹650), custom celebration cakes (avg ₹2,200) and corporate gifting boxes.",
  competitors: "Assumptions: conventional premium bakeries, two local vegan home bakers, and quick-commerce dessert brands.",
  strengths: "Strong product quality, loyal early customers, distinctive brand.",
  weaknesses: "Small marketing budget (₹50k/month), founder-dependent operations.",
  opportunities: "Corporate gifting season, subscriptions, partnerships with cafés and gyms.",
  threats: "Ingredient price increases, larger brands launching vegan ranges.",
  goals: ["Reach ₹5L monthly revenue", "Launch the online store with subscriptions", "Grow Instagram to 10k followers"],
  kpis: ["Monthly revenue", "CAC", "Repeat purchase rate", "Instagram followers", "Average order value"],
  risks: ["Cash runway", "Delivery quality at scale", "Seasonal demand swings"],
  team: [
    { role: "Chief Executive Officer", department: "Executive", reason: "Owns strategy, priorities and cross-team coordination." },
    { role: "Chief Marketing Officer", department: "Marketing", reason: "Owns brand, Instagram growth and campaigns." },
    { role: "Sales Executive", department: "Sales", reason: "Drives corporate gifting and repeat orders." },
    { role: "Chief Financial Officer", department: "Finance", reason: "Owns budget, pricing and margins." },
    { role: "Research Analyst", department: "Operations", reason: "Researches customers, competitors and trends." },
  ],
};

export const SAMPLE_DOC = `Crumb & Co. — Company Handbook (excerpt)

Products and pricing
- Signature chocolate fudge cake (1 kg): ₹1,450
- Almond butter cookies (box of 6): ₹420
- Sourdough loaf: ₹280
- Custom celebration cakes: from ₹2,200, 48-hour notice
- Corporate gifting boxes: ₹899 per box, minimum 20 boxes

Brand voice
Warm, playful and confident. We never say "diet" or "guilt-free" — we say "indulgent, and vegan". Emojis allowed on Instagram (max 2 per post).

Customers
Around 340 customers have ordered at least once. 38% have ordered twice or more. Most orders come from Indiranagar, Koramangala and HSR Layout. Peak days: Friday to Sunday.

Operations
Kitchen capacity: 60 cakes/day. Same-day delivery for orders before 2 pm via a delivery partner (₹60 fee, free above ₹999).

Marketing so far
Instagram: 3,200 followers, best performing content = behind-the-scenes reels. WhatsApp broadcast list: 210 subscribers. Monthly marketing budget: ₹50,000.`;

export async function createSampleCompany(founderName: string, founderEmail: string) {
  const c = await createCompany({ blueprint: SAMPLE_BLUEPRINT, founderName: founderName || "Founder", founderEmail, stage: "Launched — early revenue" });
  addDocument("Crumb & Co. Company Handbook", SAMPLE_DOC, "upload", ["handbook", "pricing", "brand"]);
  return c;
}
