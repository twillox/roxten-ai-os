import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { Candidate, Employee } from "./types";
import { chat, chatJSON, isLive, type ChatMsg } from "./llm";
import { demoCandidates, demoChat, demoDelay, demoInterview } from "./demo";
import { standardFor } from "./standards";
import { COLORS, ROLE_TEMPLATES, charterFor, defaultTools, guessDepartment, isLeadership, looksHuman, pickCodename, presetInstructions } from "./roles";
import { contextBlock, search } from "./knowledge";

function companyLine() {
  const c = db().company;
  if (!c) return "a new company";
  return `${c.name} (${c.industry}). ${c.blueprint.overview} Target audience: ${c.blueprint.targetAudience}`;
}

export function personaPrompt(e: Pick<Employee, "name" | "role" | "department" | "personality" | "instructions" | "skills">) {
  return `You are ${e.name}, an AI agent working as the ${e.role} (${e.department} department) at ${companyLine()}
You are openly an AI employee, not a human: never claim to be a person, have a body, or have personal experiences.
Personality: ${e.personality}
Skills: ${e.skills.join(", ")}.
${roleCharter(e)}Standing instructions from the founder: ${e.instructions || "Do excellent, concrete work for your role."}
Rules: stay in your role, be concrete and specific (numbers, owners, dates), never claim to have done external actions you did not do, and never invent company facts — say when something is an assumption.`;
}

/** The role's job description and definition of done, so every agent knows exactly what it owns. */
export function roleCharter(e: Pick<Employee, "role" | "department" | "instructions">) {
  const t = charterFor(e.role, e.department);
  if (!t) return "";
  const std = standardFor(e.role, e.department);
  const duties = std ? `Your full job description (the ROXTEN employee standard): ${std.duties.join("; ")}.
` : "";
  if (e.instructions.includes("You own:")) return duties;
  return `Your job (${t.role}): you own ${t.responsibilities.join("; ")}.
${duties}Definition of done — your work is only finished when it has: ${t.doneWhen.join("; ")}.
`;
}

/** Definition-of-done checklist for an agent (used by the reviewer). */
export function doneChecklist(e: Pick<Employee, "role" | "department">): string[] {
  return charterFor(e.role, e.department)?.doneWhen || [];
}

/** One-click deploy of a ready-made agent. Name, personality and instructions can be edited afterwards. */
export function deployPreset(role: string): Employee {
  const t = ROLE_TEMPLATES.find((x) => x.role === role);
  if (!t) throw new Error("Unknown role preset");
  const d = db();
  const taken = new Set(d.employees.map((e) => e.name));
  const name = taken.has(t.codename) ? pickCodename(taken, d.employees.length * 7) : t.codename;
  return hireCandidate({
    id: uid("c_"),
    name,
    role: t.role,
    department: t.department,
    style: "Preset",
    tagline: t.tagline,
    bio: `${t.summary} Ready-made ${t.role} agent with a full job description and quality checklist.`,
    personality: t.personality,
    skills: t.skills,
    approach: presetInstructions(t),
    color: COLORS[(d.employees.length * 3) % COLORS.length],
  });
}

// ---------- Hiring ----------
export async function generateCandidates(role: string, description: string): Promise<Candidate[]> {
  const department = guessDepartment(role);
  if (!isLive()) {
    await demoDelay(700, 1200);
    return demoCandidates(role, description, db().employees.map((e) => e.name));
  }
  const { data } = await chatJSON<{ candidates: Omit<Candidate, "id" | "color" | "role" | "department">[] }>({
    system: `You generate AI employee candidates for ${companyLine()}. Return JSON {"candidates":[3 items]} where each item has: name (a short one-word AI agent codename like "Nova" or "Atlas", NEVER a human name), style (2-3 words ending in "build", e.g. "Creative build"), tagline (max 8 words), bio (2 sentences), personality (1 sentence), skills (array of 3 short skills), approach (1-2 sentences: how they'd tackle the job). The 3 candidates must have clearly different working styles.`,
    messages: [{ role: "user", content: `Role: ${role}\nJob description: ${description || "(none provided)"}` }],
    temperature: 0.9,
  });
  const list = (data.candidates || []).slice(0, 3);
  if (!list.length) return demoCandidates(role, description, db().employees.map((e) => e.name));
  const seed = Math.floor(Math.random() * COLORS.length);
  const taken = new Set(db().employees.map((e) => e.name));
  return list.map((c, i) => ({
    id: uid("cand_"),
    name: (() => {
      let n = String(c.name || "").trim().split(" ")[0] || "";
      if (!n || looksHuman(String(c.name)) || taken.has(n)) n = pickCodename(taken, seed + i);
      taken.add(n);
      return n;
    })(),
    role,
    department,
    style: String(c.style || "Balanced"),
    tagline: String(c.tagline || ""),
    bio: String(c.bio || ""),
    personality: String(c.personality || ""),
    skills: Array.isArray(c.skills) ? c.skills.map(String).slice(0, 5) : [],
    approach: String(c.approach || ""),
    color: COLORS[(seed + i * 3) % COLORS.length],
  }));
}

export async function interviewCandidate(c: Candidate, history: ChatMsg[], message: string): Promise<string> {
  if (!isLive()) {
    await demoDelay(500, 900);
    return demoInterview(c, message);
  }
  const r = await chat({
    system: `${personaPrompt({ ...c, instructions: "" })}\nThe founder is test-driving you before deploying you as their ${c.role} agent. Your working style: ${c.style}. Your approach: ${c.approach}. Answer in 2-5 sentences, confidently and specifically for this company. You run on AI credits, work 24/7 and ask approval before external actions.`,
    messages: [...history.slice(-10), { role: "user", content: message }],
    temperature: 0.8,
    maxTokens: 400,
  });
  return r.text.trim();
}

function pickManager(department: string, role: string): string | null {
  const emps = db().employees;
  if (/chief executive|ceo/i.test(role)) return null;
  const head = emps.find((e) => e.department === department && isLeadership(e.role));
  if (head && !isLeadership(role)) return head.id;
  const ceo = emps.find((e) => /chief executive|ceo/i.test(e.role));
  return ceo ? ceo.id : null;
}

export function hireCandidate(c: Candidate, opts: { silent?: boolean } = {}): Employee {
  const d = db();
  const taken = new Set(d.employees.map((e) => e.name));
  if (taken.has(c.name) || looksHuman(c.name)) c = { ...c, name: pickCodename(taken, d.employees.length * 7) };
  const emp: Employee = {
    id: uid("emp_"),
    name: c.name,
    role: c.role,
    department: c.department || guessDepartment(c.role),
    personality: c.personality,
    tagline: c.tagline,
    bio: c.bio,
    skills: c.skills,
    instructions: c.approach,
    tools: defaultTools(c.department || guessDepartment(c.role)),
    managerId: pickManager(c.department, c.role),
    color: c.color,
    status: "idle",
    currentTask: null,
    hiredAt: Date.now(),
    memory: [
      ...(d.docs.length
        ? [{ id: uid("m_"), at: Date.now(), kind: "knowledge" as const, text: `Onboarding: read ${d.docs.length} company file${d.docs.length > 1 ? "s" : ""} (${d.docs.slice(0, 4).map((x) => `"${x.title}"`).join(", ")}${d.docs.length > 4 ? ", …" : ""}).` }]
        : []),
      { id: uid("m_"), at: Date.now(), kind: "note", text: `Deployed as ${c.role} agent (${c.style}).` },
    ],
    stats: { tasksCompleted: 0, tasksFailed: 0, revisions: 0, scoreSum: 0, scoreCount: 0, tokens: 0, cost: 0, thumbsUp: 0, thumbsDown: 0 },
  };
  // A newly hired CEO becomes manager of the leadership team.
  if (!emp.managerId && /chief executive|ceo/i.test(emp.role)) {
    for (const e of d.employees) if (isLeadership(e.role) && e.managerId === null) e.managerId = emp.id;
  }
  d.employees.push(emp);
  if (!opts.silent) logEvent({ type: "hire", actorId: emp.id, text: `AI agent ${emp.name} deployed as ${emp.role} (${emp.department})` });
  touch("hire");
  return emp;
}

export function fireEmployee(id: string) {
  const d = db();
  const emp = getEmployee(id);
  if (!emp) return;
  for (const e of d.employees) if (e.managerId === id) e.managerId = emp.managerId;
  d.employees = d.employees.filter((e) => e.id !== id);
  logEvent({ type: "fire", actorId: "founder", text: `AI agent ${emp.name} (${emp.role}) was retired` });
  touch("fire");
}

export function updateEmployee(id: string, patch: Partial<Pick<Employee, "name" | "role" | "department" | "personality" | "instructions" | "tools" | "managerId" | "status" | "skills">>) {
  const emp = getEmployee(id);
  if (!emp) throw new Error("Employee not found");
  if (patch.managerId === id) throw new Error("An employee cannot manage themselves");
  // prevent reporting cycles
  if (patch.managerId) {
    let cur: string | null = patch.managerId;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      if (cur === id) throw new Error("That would create a reporting loop");
      seen.add(cur);
      cur = getEmployee(cur)?.managerId ?? null;
    }
  }
  Object.assign(emp, patch);
  if (patch.status === "idle") emp.currentTask = null;
  logEvent({ type: "config", actorId: "founder", text: `Updated ${emp.name}'s configuration (${Object.keys(patch).join(", ")})` });
  touch("config");
  return emp;
}

export function giveFeedback(id: string, positive: boolean, text: string) {
  const emp = getEmployee(id);
  if (!emp) throw new Error("Employee not found");
  if (positive) emp.stats.thumbsUp++;
  else emp.stats.thumbsDown++;
  emp.memory.unshift({ id: uid("m_"), at: Date.now(), kind: "feedback", text: `Founder feedback (${positive ? "positive" : "needs improvement"}): ${text || "—"}` });
  if (text && !positive) emp.instructions = `${emp.instructions}\nFounder feedback to apply: ${text}`.trim();
  logEvent({ type: "config", actorId: "founder", text: `Gave ${emp.name} ${positive ? "positive" : "constructive"} feedback${text ? `: "${text}"` : ""}` });
  touch("feedback");
}

export function deleteMemory(id: string, memId: string) {
  const emp = getEmployee(id);
  if (!emp) throw new Error("Employee not found");
  emp.memory = emp.memory.filter((m) => m.id !== memId);
  touch("memory");
}

export async function chatWithEmployee(id: string, history: ChatMsg[], message: string): Promise<{ reply: string; sources: string[] }> {
  const emp = getEmployee(id);
  if (!emp) throw new Error("Employee not found");
  const hits = emp.tools.includes("company_brain") ? search(message, 3) : [];
  const sources = Array.from(new Set(hits.map((h) => h.docTitle)));
  if (!isLive()) {
    await demoDelay(400, 800);
    return { reply: demoChat(emp, message, hits), sources };
  }
  const mem = emp.memory.slice(0, 8).map((m) => `- ${m.text}`).join("\n");
  const r = await chat({
    priority: true,
    system: `${personaPrompt(emp)}\nYou are chatting directly with the founder. Current task: ${emp.currentTask || "none"}.\nYour recent memory:\n${mem || "- (none)"}\nRelevant company documents (cite as [S1], [S2]):\n${contextBlock(hits)}\nReply like a chat message: 1-3 short sentences. Be honest: never promise to fetch data, send things or come back later, and never write placeholder dates. If you lack the data, say exactly what is missing and how the founder can add it (connect their store or sheet in Connect apps, or upload a file in Company files). If the founder asks for real work, say in one line how you will do it and suggest they click "Assign as task".`,
    messages: [...history.slice(-12), { role: "user", content: message }],
    temperature: 0.7,
    maxTokens: 500,
  });
  emp.stats.tokens += r.tokens;
  emp.stats.cost += r.cost;
  touch("chat");
  return { reply: r.text.trim(), sources };
}
