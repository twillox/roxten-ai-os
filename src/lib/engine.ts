import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { AgentMessage, Approval, Employee, Mission, MissionTask } from "./types";
import { chat, chatJSON, estimateTokens, isFast, isLive, laneFor, parseJSON, type ChatMsg } from "./llm";
import { VISUAL } from "./style";
import { contextBlock, addDocument, search } from "./knowledge";
import { doneChecklist, personaPrompt } from "./employees";
import { demoDelay, demoWork } from "./demo";
import { sendEmail } from "./email";
import { webBlock, webResearch, type WebSource } from "./web";
import { businessSnapshot } from "./datasources";
import { emitEvent, notify, saveToNotion } from "./integrations";

/**
 * Multi-agent collaboration engine:
 * JARVIS (planner) → worker employees (parallel waves by dependency) → reviewer → revisions (max 2)
 * → human approval for external actions → consolidated deliverable.
 */

const MAX_ATTEMPTS = 3;

function findMission(id: string) {
  return db().missions.find((m) => m.id === id);
}

function say(m: Mission, fromId: string, toId: string, text: string, kind: AgentMessage["kind"], model?: string) {
  m.messages.push({ id: uid("msg_"), at: Date.now(), fromId, toId, text, kind, ...(model ? { model } : {}) });
  touch("message");
}

function addCost(m: Mission, e: Employee | undefined, tokens: number, cost: number) {
  m.tokens += tokens;
  m.cost += cost;
  if (e) {
    e.stats.tokens += tokens;
    e.stats.cost += cost;
  }
}

function teamRoster(team: Employee[]) {
  return team.map((e) => `- id=${e.id} | ${e.name} | ${e.role} | ${e.department} | skills: ${e.skills.join(", ")}`).join("\n");
}

export function startMission(goal: string, opts: { assigneeId?: string; source?: string } = {}): Mission {
  const d = db();
  const mission: Mission = {
    id: uid("mis_"),
    goal: goal.trim(),
    summary: "",
    status: "planning",
    createdAt: Date.now(),
    finishedAt: null,
    tasks: [],
    messages: [],
    deliverable: "",
    approvalIds: [],
    source: opts.source,
    tokens: 0,
    cost: 0,
    error: null,
  };
  d.missions.unshift(mission);
  if (d.missions.length > 60) d.missions.length = 60;
  logEvent({ type: "mission", actorId: "founder", text: `New mission: "${mission.goal}"`, missionId: mission.id });
  say(mission, "founder", "jarvis", mission.goal, "system");
  void runMission(mission.id, opts).catch((e) => {
    const m = findMission(mission.id);
    if (m) {
      m.status = "failed";
      m.error = (e as Error).message;
      m.finishedAt = Date.now();
      logEvent({ type: "error", actorId: "jarvis", text: `Mission failed: ${(e as Error).message}`, missionId: m.id });
    }
    for (const emp of db().employees) if (emp.status === "working") { emp.status = "idle"; emp.currentTask = null; }
    touch("mission");
  });
  return mission;
}

async function plan(m: Mission, team: Employee[], assigneeId?: string) {
  const company = db().company;
  if (assigneeId) {
    const e = getEmployee(assigneeId);
    if (!e) throw new Error("Assigned employee not found");
    m.summary = `Given straight to ${e.name}.`;
    m.tasks = [mkTask(m.goal, m.goal, e.id, [])];
    return;
  }
  type P = { summary: string; tasks: { title: string; description: string; assigneeId: string; dependsOn: number[] }[] };
  let p: P;
  {
    const hits = search(m.goal, 3);
    const fast = isFast();
    const r = await chatJSON<P>({
      system: `You are JARVIS, the central orchestrator of ${company?.name || "the company"} — an AI workforce operating system.
Break the founder's goal into ${fast ? "2-6" : "1-3"} concrete tasks (fewer is better when the goal is simple) and assign each to the BEST employee from the roster (use their exact id). Use each employee at most twice. Order tasks so research/inputs come first. dependsOn lists indices (0-based) of EARLIER tasks whose output this task needs.
Company context: ${company?.blueprint.overview || ""}
Relevant docs:\n${contextBlock(hits)}
Roster:\n${teamRoster(team)}
Return JSON: {"summary": "1-2 sentence plan explanation", "tasks": [{"title": "...", "description": "specific instructions incl. expected output", "assigneeId": "emp_...", "dependsOn": [0]}]}`,
      messages: [{ role: "user", content: m.goal }],
      temperature: 0.4,
    }).catch(() => null);
    if (r) addCost(m, undefined, r.tokens, r.cost);
    p = r?.data || { summary: "", tasks: [] };
    const ids = new Set(team.map((e) => e.id));
    p.tasks = (p.tasks || []).filter((t) => t && t.title).slice(0, fast ? 6 : 3);
    // repair invalid assignees by role keyword, else round-robin
    p.tasks.forEach((t, i) => {
      if (!ids.has(t.assigneeId)) {
        const byName = team.find((e) => String(t.assigneeId).toLowerCase().includes(e.name.split(" ")[0].toLowerCase()) || String(t.assigneeId).toLowerCase().includes(e.role.toLowerCase()));
        t.assigneeId = (byName || team[i % team.length]).id;
      }
    });
    if (!p.tasks.length) {
      // Planner gave nothing usable: hand the whole goal to the agent whose role/skills match it best.
      const words = m.goal.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      const score = (e: Employee) => words.filter((w) => `${e.role} ${e.skills.join(" ")} ${e.department}`.toLowerCase().includes(w)).length;
      const best = [...team].sort((x, y) => score(y) - score(x))[0];
      p = { summary: `Assigned to ${best.name}, the best match on the team.`, tasks: [{ title: m.goal.slice(0, 90), description: m.goal, assigneeId: best.id, dependsOn: [] }] };
    }
  }
  m.summary = p.summary || "";
  const ids: string[] = [];
  p.tasks.forEach((t, i) => {
    const deps = (Array.isArray(t.dependsOn) ? t.dependsOn : []).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x < i).map((x) => ids[x]);
    const task = mkTask(String(t.title), String(t.description || t.title), t.assigneeId, Array.from(new Set(deps)));
    ids.push(task.id);
    m.tasks.push(task);
  });
}

function mkTask(title: string, description: string, assigneeId: string, dependsOn: string[]): MissionTask {
  return { id: uid("t_"), title, description, assigneeId, dependsOn, status: "pending", output: "", attempts: 0, reviewScore: null, reviewFeedback: [], sources: [], startedAt: null, finishedAt: null, error: null };
}

async function runMission(id: string, opts: { assigneeId?: string }) {
  const m = findMission(id);
  if (!m) return;
  const team = db().employees.filter((e) => e.status !== "paused" && e.kind !== "external");
  if (!team.length) throw new Error("No active employees. Hire your first AI employee to run missions.");

  await plan(m, team, opts.assigneeId);
  m.status = "running";
  say(m, "jarvis", "founder", m.tasks.length > 1 ? `${m.summary} Splitting it into ${m.tasks.length} tasks.` : m.summary || `Given to ${getEmployee(m.tasks[0]?.assigneeId || "")?.name || "the team"}.`, "system");
  for (const t of m.tasks) {
    const e = getEmployee(t.assigneeId);
    say(m, "jarvis", t.assigneeId, `${e?.name.split(" ")[0] || "Team"}, please take "${t.title}".${t.dependsOn.length ? " Start when your teammates’ parts are ready." : ""}`, "handoff");
  }
  logEvent({ type: "mission", actorId: "jarvis", text: `Planned "${m.goal}" into ${m.tasks.length} tasks`, missionId: m.id });
  await huddle(m).catch(() => undefined);

  // Execute in dependency waves.
  for (let guard = 0; guard < 20; guard++) {
    const pending = m.tasks.filter((t) => t.status === "pending");
    if (!pending.length) break;
    const ready = pending.filter((t) => t.dependsOn.every((d) => {
      const dep = m.tasks.find((x) => x.id === d);
      return !dep || dep.status === "done" || dep.status === "failed";
    }));
    if (!ready.length) {
      for (const t of pending) { t.status = "failed"; t.error = "Blocked by unresolved dependencies"; }
      break;
    }
    await Promise.all(ready.map((t, idx) => runTask(m, t, idx + m.tasks.indexOf(t))));
  }

  // Consolidate.
  m.status = "reviewing";
  touch("mission");
  const done = m.tasks.filter((t) => t.status === "done");
  if (!done.length) throw new Error(m.tasks.find((t) => t.error)?.error || "All tasks failed");
  const parts = done.map((t) => ({ title: t.title, output: t.output, by: getEmployee(t.assigneeId)?.name || "Employee" }));
  const coName = db().company?.name || "your company";
  if (m.tasks.length === 1) {
    m.deliverable = done[0].output;
  } else if (!isFast()) {
    // Shared free model: skip the extra consolidation call and stitch the reviewed parts together.
    m.deliverable = `# ${m.goal.slice(0, 80)}\n\n${m.summary ? `${m.summary}\n\n` : ""}${parts.map((p) => `${p.output}\n\n_— ${p.by}_`).join("\n\n---\n\n")}`;
  } else {
    const r = await chat({
      lane: laneFor("jarvis"),
      system: `You are JARVIS. Merge your team's reviewed work into ONE short result for the founder of ${coName}, in Markdown. Start with "# <title>". Keep every real number and ready-to-use item, resolve contradictions, and end with "## Next steps" (table: step | owner | when) and "## Your decisions" (max 3 bullets). Do not invent facts.
${VISUAL}`,
      messages: [{ role: "user", content: `Goal: ${m.goal}\n\n${parts.map((p) => `### ${p.title} (by ${p.by})\n${p.output}`).join("\n\n")}` }],
      temperature: 0.4,
      maxTokens: 2200,
    });
    addCost(m, undefined, r.tokens, r.cost);
    m.deliverable = r.text.trim();
  }
  addDocument(`Deliverable: ${m.goal.slice(0, 70)}`, m.deliverable, "deliverable", ["deliverable"]);
  void saveToNotion(m.goal.slice(0, 120), m.deliverable).then((url) => { if (url) say(m, "jarvis", "founder", `Saved to Notion: ${url}`, "system"); }).catch(() => undefined);
  void emitEvent("task.completed", { goal: m.goal, missionId: m.id });
  void notify(`✅ Done: ${m.goal.slice(0, 140)}`);

  const pendingApprovals = db().approvals.filter((a) => m.approvalIds.includes(a.id) && a.status === "pending");
  if (pendingApprovals.length) {
    m.status = "awaiting_approval";
    say(m, "jarvis", "founder", `Result ready. ${pendingApprovals.length} thing${pendingApprovals.length > 1 ? "s need" : " needs"} your OK before anything is sent.`, "system");
  } else {
    m.status = "completed";
    m.finishedAt = Date.now();
    say(m, "jarvis", "founder", `All done. ${done.length} of ${m.tasks.length} tasks finished and checked.`, "system");
  }
  logEvent({ type: "mission", actorId: "jarvis", text: `Deliverable ready for "${m.goal}"`, missionId: m.id });
  touch("mission");
}

/** Rule-based quality check used on the rate-limited free model (saves an AI call per task). */
function localReview(output: string, title = "", checklist: string[] = []): { approved: boolean; score: number; feedback: string } {
  const lower = output.toLowerCase();
  const words = output.split(/\s+/).filter(Boolean).length;
  const hasHeading = /^#{1,3} /m.test(output);
  const hasSpecifics = /\d/.test(output);
  const hasList = /^\s*([-*|]|\d+\.) /m.test(output);
  const key = title.toLowerCase().split(/\W+/).filter((w) => w.length > 4);
  const onTopic = !key.length || key.some((w) => lower.includes(w.slice(0, 5)));
  const vague = /\b(i would|i will|we could consider|i can help)\b/i.test(output) && words < 120;
  const score = 1 + (words >= 60 ? 1 : 0) + (hasSpecifics ? 1 : 0) + (hasHeading && hasList ? 1 : 0) + (onTopic && !vague ? 1 : 0);
  const missing: string[] = [words < 60 && "more detail", !hasSpecifics && "concrete numbers or dates", !(hasHeading && hasList) && "clear structure", !onTopic && "a direct answer to the task", vague && "the finished work itself instead of describing it"].filter((x): x is string => !!x);
  if (missing.length && checklist.length) missing.push(`and make sure it has: ${checklist.join("; ")}`);
  return { approved: score >= 4, score, feedback: missing.length ? `Add ${missing.join(", ")}.` : "Clear, specific and well structured." };
}

async function runTask(m: Mission, t: MissionTask, index: number) {
  const e = getEmployee(t.assigneeId);
  if (!e) {
    t.status = "failed";
    t.error = "Employee no longer exists";
    return;
  }
  const company = db().company;
  t.status = "working";
  t.startedAt = Date.now();
  e.status = "working";
  e.currentTask = t.title;
  logEvent({ type: "task", actorId: e.id, text: `${e.name} started "${t.title}"`, missionId: m.id });

  const hits = e.tools.includes("company_brain") ? search(`${m.goal} ${t.title} ${t.description}`, 3) : [];
  t.sources = Array.from(new Set(hits.map((h) => h.docTitle)));
  const biz = e.tools.includes("business_data") ? await businessSnapshot().catch(() => "") : "";
  let web: WebSource[] = [];
  if (e.tools.includes("web_research")) {
    web = await webResearch(`${t.title} ${m.goal}`, t.description).catch(() => []);
    t.web = web.map((w) => ({ title: w.title, url: w.url }));
    if (web.length) touch("task");
  }
  const deps = t.dependsOn.map((d) => m.tasks.find((x) => x.id === d)).filter((x): x is MissionTask => !!x && x.status === "done").map((x) => ({ title: x.title, output: x.output, by: getEmployee(x.assigneeId)?.name || "teammate", byId: x.assigneeId }));
  let email: { to?: string; subject: string; body: string } | null = null;
  let teamMessage: string | null = null;

  try {
    while (t.attempts < MAX_ATTEMPTS) {
      t.attempts++;
      touch("task");
      // ---- Work ----
      if (!isLive()) {
        await demoDelay(1400, 2600);
        const w = demoWork(e, t, m.goal, company, hits, deps, t.attempts);
        t.output = w.output;
        teamMessage = teamMessage ?? w.message;
        email = email ?? w.email;
        addCost(m, e, estimateTokens(w.output) * 3, 0);
      } else {
        const r = await workCall({
          lane: laneFor(e.id),
          system: `${personaPrompt(e)}
You are executing a task in a multi-agent mission led by JARVIS. Mission goal: "${m.goal}".
Relevant company documents (cite inline as [S1], [S2] when used):\n${contextBlock(hits)}
${biz ? `Live business data (real numbers — use them, don't invent others):\n${biz}\n` : ""}${web.length ? `Live web research (cite inline as [W1], [W2] when used; only use what is relevant):\n${webBlock(web)}\n` : ""}${deps.length ? `Inputs from teammates:\n${deps.map((d) => `### ${d.title} (by ${d.by})\n${d.output.slice(0, 2500)}`).join("\n\n")}` : ""}
Return JSON with:
- "output": the FINISHED deliverable in Markdown, ready to use as-is. Do the actual work (the real captions, the real budget table, the real email); never just describe what you would do. Use concrete numbers, owners and dates; mark assumptions. Build on your teammates' inputs and say whose work you used.
${VISUAL}
 Before answering, check it against your definition of done${doneChecklist(e).length ? ` (${doneChecklist(e).join("; ")})` : ""} and fix anything missing.
- "message_to_team": ${m.tasks.length > 1 ? `one short chat line to a teammate, starting with @TheirName (a teammate, not JARVIS): what you used from them, what you're handing over, or what you disagree with (or null).` : "null (you are working alone on this task)."}
- "email": ${e.tools.includes("send_email") ? `ONLY if this task genuinely requires sending an external email, an object {"to": "${company?.founderEmail || "founder@example.com"}", "subject": "...", "body": "..."} — it will be held for founder approval. Otherwise null.` : "null (you have no email permission)."}`,
          messages: [{ role: "user", content: `Task: ${t.title}\nInstructions: ${t.description}${t.reviewFeedback.length ? `\n\nReviewer feedback to address in this revision:\n- ${t.reviewFeedback.join("\n- ")}\n\nPrevious draft:\n${t.output.slice(0, 3000)}` : ""}` }],
          temperature: 0.6,
          maxTokens: 1600,
        });
        addCost(m, e, r.tokens, r.cost);
        t.model = r.model;
        t.output = String(r.data.output || "").trim() || "_(no output)_";
        if (r.data.message_to_team) teamMessage = String(r.data.message_to_team);
        if (r.data.email && r.data.email.subject && r.data.email.body && e.tools.includes("send_email")) email = { to: r.data.email.to, subject: String(r.data.email.subject), body: String(r.data.email.body) };
      }
      if (teamMessage && t.attempts === 1 && m.tasks.length > 1) {
        const named = m.tasks.map((x) => getEmployee(x.assigneeId)).find((x) => x && x.id !== e.id && new RegExp(`\\b${x.name.split(" ")[0]}\\b`, "i").test(teamMessage!));
        const to = named?.id || deps[0]?.byId || "jarvis";
        say(m, e.id, to, teamMessage, deps.length ? "handoff" : "update", t.model);
      }

      // ---- Review ----
      t.status = "review";
      touch("task");
      let verdict: { approved: boolean; score: number; feedback: string };
      if (!isFast()) {
        verdict = localReview(t.output, t.title, doneChecklist(e));
      } else {
        const rev = peerReviewer(m, e, t);
        t.reviewerId = rev.id;
        const r = await chatJSON<{ approved: boolean; score: number; feedback: string }>({
          lane: rev.lane,
          system: `${rev.emp ? `You are ${rev.emp.name}, ${rev.emp.role}, checking a teammate's work before it goes to the founder. ` : ""}You are the reviewer. Strictly evaluate a teammate's output for correctness, completeness against the instructions, specificity (numbers/owners/dates), internal contradictions and invented facts. Judge it against the task instructions first. Approve if it is genuinely usable and covers what the task asked for; do not reject it for checklist items the task did not need. The stats and chart blocks are visuals the app draws, not filler. Also reject it if it is long-winded, essay-like or uses fancy words. Return JSON {"approved": boolean, "score": number 1-5, "feedback": "1-2 short sentences to your teammate, like a chat message: what's good and exactly what to fix"}.`,
          messages: [{ role: "user", content: `Mission: ${m.goal}\nTask: ${t.title}\nInstructions: ${t.description}\nAgent role: ${e.role}\nRole quality checklist (apply only the items that fit THIS task; the task instructions come first):\n- ${doneChecklist(e).join("\n- ") || "usable, specific and complete"}\n\nOutput:\n${t.output}` }],
          temperature: 0.2,
          maxTokens: 300,
        });
        addCost(m, undefined, r.tokens, r.cost);
        t.reviewerModel = r.model;
        verdict = { approved: !!r.data.approved, score: Math.max(1, Math.min(5, Number(r.data.score) || 3)), feedback: String(r.data.feedback || "") };
      }
      t.reviewScore = verdict.score;
      say(m, t.reviewerId || "reviewer", e.id, `${verdict.approved ? "Approved" : "Revision needed"} (${verdict.score}/5): ${verdict.feedback}`, "review", t.reviewerModel);
      if (!verdict.approved && t.attempts < MAX_ATTEMPTS) say(m, e.id, t.reviewerId || "reviewer", "On it, fixing that now.", "update", t.model);
      if (verdict.approved || t.attempts >= MAX_ATTEMPTS) {
        if (!verdict.approved) say(m, "jarvis", e.id, "Tried 3 times. Keeping the best version and flagging it for you.", "system");
        break;
      }
      t.reviewFeedback.push(verdict.feedback);
      t.status = "revising";
      e.stats.revisions++;
      logEvent({ type: "review", actorId: "reviewer", text: `Reviewer sent "${t.title}" back to ${e.name}`, missionId: m.id });
    }

    t.status = "done";
    t.finishedAt = Date.now();
    e.stats.tasksCompleted++;
    if (t.reviewScore !== null) {
      e.stats.scoreSum += t.reviewScore;
      e.stats.scoreCount++;
    }
    e.memory.unshift({ id: uid("m_"), at: Date.now(), kind: "task", text: `Completed "${t.title}" for mission "${m.goal.slice(0, 80)}" (review ${t.reviewScore ?? "-"}/5).` });
    if (e.memory.length > 60) e.memory.length = 60;
    logEvent({ type: "task", actorId: e.id, text: `${e.name} completed "${t.title}"`, missionId: m.id });

    if (email) {
      const to = (email.to && /@/.test(email.to) ? email.to : company?.founderEmail) || "founder@example.com";
      const approval: Approval = {
        id: uid("apr_"),
        createdAt: Date.now(),
        missionId: m.id,
        employeeId: e.id,
        action: { type: "send_email", to, subject: email.subject, body: email.body },
        reason: `${e.name} wants to send an external email as part of "${t.title}".`,
        status: "pending",
        resolvedAt: null,
        note: "",
        result: "",
      };
      db().approvals.unshift(approval);
      m.approvalIds.push(approval.id);
      say(m, e.id, "founder", `I drafted an email to ${to}. Holding it for your approval.`, "question");
      logEvent({ type: "approval", actorId: e.id, text: `${e.name} requested approval to email ${to}`, missionId: m.id });
    }
  } catch (err) {
    t.status = "failed";
    t.error = (err as Error).message;
    t.finishedAt = Date.now();
    e.stats.tasksFailed++;
    say(m, "jarvis", "founder", `${e.name} could not finish "${t.title}": ${t.error}`, "system");
    logEvent({ type: "error", actorId: e.id, text: `${e.name} failed "${t.title}": ${t.error}`, missionId: m.id });
  } finally {
    const stillBusy = db().missions.some((mm) => mm.tasks.some((x) => x.assigneeId === e.id && (x.status === "working" || x.status === "review" || x.status === "revising")));
    if (!stillBusy) {
      e.status = db().approvals.some((a) => a.employeeId === e.id && a.status === "pending") ? "waiting" : "idle";
      e.currentTask = null;
    }
    touch("task");
  }
}

export async function resolveApproval(id: string, decision: "approve" | "reject", edits?: { to?: string; subject?: string; body?: string }, note = "") {
  const d = db();
  const a = d.approvals.find((x) => x.id === id);
  if (!a) throw new Error("Approval not found");
  if (a.status !== "pending") throw new Error("This request was already resolved");
  if (edits) {
    if (edits.to !== undefined) a.action.to = edits.to.trim();
    if (edits.subject !== undefined) a.action.subject = edits.subject;
    if (edits.body !== undefined) a.action.body = edits.body;
  }
  a.note = note;
  a.resolvedAt = Date.now();
  const emp = getEmployee(a.employeeId);
  const m = a.missionId ? findMission(a.missionId) : undefined;
  if (decision === "reject") {
    a.status = "rejected";
    a.result = "Rejected by founder — nothing was sent.";
    logEvent({ type: "approval", actorId: "founder", text: `Rejected ${emp?.name || "employee"}'s email to ${a.action.to}`, missionId: a.missionId || undefined });
    if (m) say(m, "founder", a.employeeId, `Rejected the email.${note ? ` Note: ${note}` : ""}`, "system");
  } else {
    a.status = "approved";
    touch("approval");
    const res = await sendEmail(a.action.to, a.action.subject, a.action.body, `${emp?.name || "Roxten"} · ${d.company?.name || "Roxten"}`);
    a.status = res.ok ? "executed" : "failed";
    a.result = res.detail;
    a.mailto = res.mailto;
    logEvent({ type: "email", actorId: a.employeeId, text: `${res.ok ? (res.real ? "Sent" : "Handed to your mail app:") : "Failed to send"} email to ${a.action.to}: "${a.action.subject}"`, missionId: a.missionId || undefined });
    if (m) say(m, "founder", a.employeeId, `Approved. ${res.detail}`, "system");
  }
  const inboxMail = d.inbox.find((x) => x.approvalId === a.id);
  if (inboxMail) {
    inboxMail.status = a.status === "executed" ? "replied" : a.status === "rejected" ? "new" : inboxMail.status;
    if (a.status === "executed") { inboxMail.repliedBy = "you"; inboxMail.repliedAt = Date.now(); }
    touch("inbox");
  }
  if (emp && emp.status === "waiting" && !d.approvals.some((x) => x.employeeId === emp.id && x.status === "pending")) emp.status = "idle";
  if (m && m.status === "awaiting_approval" && !d.approvals.some((x) => m.approvalIds.includes(x.id) && x.status === "pending")) {
    m.status = "completed";
    m.finishedAt = Date.now();
    say(m, "jarvis", "founder", "All approvals done. Task complete.", "system");
  }
  touch("approval");
  return a;
}


type WorkResult = { output: string; message_to_team?: string | null; email?: { to?: string; subject?: string; body?: string } | null };
/** Runs an agent's work step. If the model answers in prose instead of JSON, the prose IS the deliverable. */
async function workCall(opts: { system: string; messages: ChatMsg[]; temperature?: number; maxTokens?: number; lane?: string }): Promise<{ data: WorkResult; tokens: number; cost: number; model?: string }> {
  const r = await chat({ ...opts, json: true });
  try {
    const data = parseJSON<WorkResult>(r.text);
    if (data && typeof data.output === "string" && data.output.trim()) return { data, tokens: r.tokens, cost: r.cost, model: r.model };
  } catch {
    /* fall through */
  }
  const text = r.text.trim().replace(/^```(?:json|markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  const m = text.match(/"output"\s*:\s*"([\s\S]*?)"\s*,\s*"(?:message_to_team|email)"/);
  const output = m ? m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"') : text;
  return { data: { output }, tokens: r.tokens, cost: r.cost, model: r.model };
}

/**
 * Kickoff huddle: before work starts, each agent posts one line in the team chat from its own AI model:
 * what it will deliver and what it needs from (or hands to) a named teammate.
 */
async function huddle(m: Mission) {
  if (m.tasks.length < 2 || !isFast()) return;
  const crew = Array.from(new Set(m.tasks.map((t) => t.assigneeId))).map((id) => getEmployee(id)).filter((e): e is Employee => !!e);
  if (crew.length < 2) return;
  const roster = m.tasks.map((t) => `- ${getEmployee(t.assigneeId)?.name || "?"} (${getEmployee(t.assigneeId)?.role || ""}): ${t.title}`).join("\n");
  await Promise.all(crew.map(async (e) => {
    const r = await chat({
      lane: laneFor(e.id),
      system: `${personaPrompt(e)}\nYou are in a quick kickoff chat with your teammates for the goal: "${m.goal}".\nWho does what:\n${roster}\nWrite ONE chat message (max 30 words): what you'll deliver, and @mention one teammate by first name with what you need from them or will give them. Sound like a real colleague. No greetings. You are AI agents working right now, so never mention days, dates or deadlines like "tomorrow" or "by Friday".`,
      messages: [{ role: "user", content: "Your kickoff message:" }],
      temperature: 0.7,
      maxTokens: 160,
      timeoutMs: 30_000,
    }).catch(() => null);
    if (!r?.text) return;
    addCost(m, e, r.tokens, r.cost);
    const text = r.text.replace(/^["']|["']$/g, "").trim().slice(0, 280);
    const target = crew.find((x) => x.id !== e.id && new RegExp(`\\b${x.name.split(" ")[0]}\\b`, "i").test(text));
    say(m, e.id, target?.id || "jarvis", text, "update", r.model);
  }));
}

/**
 * Peer review across models: a teammate on a DIFFERENT AI model checks the work, so no model grades its own homework.
 * Prefers another agent on this mission, then a leader, then the built-in reviewer.
 */
function peerReviewer(m: Mission, worker: Employee, t: MissionTask): { id: string; emp?: Employee; lane?: string } {
  const workerLane = laneFor(worker.id);
  const onMission = Array.from(new Set(m.tasks.map((x) => x.assigneeId))).filter((id) => id !== worker.id).map((id) => getEmployee(id)).filter((x): x is Employee => !!x);
  const pool = [...onMission, ...db().employees.filter((x) => x.kind !== "external" && x.id !== worker.id && x.status !== "paused" && !onMission.includes(x))];
  const diff = pool.find((x) => laneFor(x.id) !== workerLane) || pool[0];
  if (diff) return { id: diff.id, emp: diff, lane: laneFor(diff.id) !== workerLane ? laneFor(diff.id) : laneFor(`review:${t.id}`, workerLane) };
  return { id: "reviewer", lane: laneFor(`review:${t.id}`, workerLane) };
}
