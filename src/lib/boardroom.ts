import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { Employee, Meeting, MeetingTurn } from "./types";
import { chat, chatJSON, isFast, laneFor } from "./llm";
import { personaPrompt } from "./employees";
import { contextBlock, search } from "./knowledge";
import { startMission } from "./engine";

/**
 * Team meetings work like a group chat between the founder and AI agents.
 * - Agents take turns talking to each other, reply to specific messages (#N) and @tag teammates.
 * - When they need a decision, info or approval they @tag the founder, ask one question and the chat waits.
 * - When the founder writes, whoever is mid-thought drops it and the right agent answers the founder first.
 * - Work only starts after the founder says yes: the agent then posts a TASK line and it becomes a real task.
 * - "Wrap up" makes JARVIS record decisions and action items.
 */

const drivers = new Set<string>();

function find(id: string) {
  return (db().meetings || []).find((m) => m.id === id);
}

function people(m: Meeting) {
  return m.participantIds.map((x) => getEmployee(x)).filter((x): x is Employee => !!x);
}

function post(m: Meeting, speakerId: string, text: string, extra: Partial<MeetingTurn> = {}) {
  const t: MeetingTurn = { id: uid("turn_"), at: Date.now(), speakerId, text: text.trim(), round: 0, replyTo: null, mentions: [], missionId: null, ...extra };
  m.turns.push(t);
  if (m.turns.length > 300) m.turns.splice(0, m.turns.length - 300);
  touch("meeting");
  return t;
}

function who(id: string) {
  if (id === "jarvis") return "JARVIS (moderator)";
  if (id === "founder") return "Founder";
  const e = getEmployee(id);
  return e ? `${e.name} (${e.role})` : "Former agent";
}

/** Transcript with message numbers, so agents can reply to "#N". */
function transcript(m: Meeting, last = 30) {
  const start = Math.max(0, m.turns.length - last);
  return m.turns.slice(start).map((t, i) => {
    const n = start + i + 1;
    const re = t.replyTo ? m.turns.findIndex((x) => x.id === t.replyTo) + 1 : 0;
    return `#${n} ${who(t.speakerId)}${re > 0 ? ` (replying to #${re})` : ""}: ${t.text}`;
  }).join("\n");
}

/** @mentions in a message → participant ids (and "founder"). */
function mentionsIn(text: string, m: Meeting): string[] {
  const out: string[] = [];
  const lower = text.toLowerCase();
  if (/@(founder|you|boss)\b/i.test(text)) out.push("founder");
  for (const p of people(m)) if (lower.includes(`@${p.name.toLowerCase()}`)) out.push(p.id);
  if (/@(all|everyone|team)\b/i.test(text)) for (const p of people(m)) if (!out.includes(p.id)) out.push(p.id);
  return out;
}

/** The agent best placed to answer a message, by role and skills. */
function bestFor(text: string, m: Meeting, exclude?: string): Employee {
  const words = text.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  const list = people(m).filter((p) => p.id !== exclude);
  const score = (p: Employee) => words.filter((w) => `${p.role} ${p.department} ${p.skills.join(" ")}`.toLowerCase().includes(w.slice(0, 5))).length;
  return [...(list.length ? list : people(m))].sort((a, b) => score(b) - score(a))[0];
}

function nextSpeaker(m: Meeting): Employee | null {
  const ps = people(m);
  if (!ps.length) return null;
  while (m.queue && m.queue.length) {
    const e = getEmployee(m.queue.shift()!);
    if (e && m.participantIds.includes(e.id)) return e;
  }
  // whoever has been quiet the longest (never the agent who just spoke)
  const lastSpoke = (id: string) => {
    for (let i = m.turns.length - 1; i >= 0; i--) if (m.turns[i].speakerId === id) return i;
    return -1;
  };
  const last = m.turns[m.turns.length - 1]?.speakerId;
  return [...ps].filter((p) => p.id !== last || ps.length === 1).sort((a, b) => lastSpoke(a.id) - lastSpoke(b.id))[0] || null;
}

export function startMeeting(topic: string, participantIds: string[]): Meeting {
  const d = db();
  if (!d.meetings) d.meetings = [];
  const t = topic.trim();
  if (!t) throw new Error("Give the meeting a topic.");
  const ids = participantIds.filter((id) => getEmployee(id)).slice(0, 6);
  if (ids.length < 2) throw new Error("Pick at least 2 AI agents for a meeting.");
  const m: Meeting = {
    id: uid("mtg_"),
    topic: t,
    participantIds: ids,
    status: "running",
    createdAt: Date.now(),
    finishedAt: null,
    turns: [],
    speakingId: "jarvis",
    summary: "",
    decisions: [],
    actionItems: [],
    error: null,
    waitingOn: null,
    seq: 0,
    queue: [...ids],
    budget: isFast() ? Math.min(10, ids.length * 2) : ids.length,
  };
  d.meetings.unshift(m);
  if (d.meetings.length > 40) d.meetings.length = 40;
  const ps = people(m);
  post(m, "jarvis", `Topic: "${t}". ${ps.map((p) => `@${p.name}`).join(", ")}: share your view from your role and respond to each other. If you need a decision or info from the founder, tag @Founder and ask. Founder, jump in any time.`);
  logEvent({ type: "meeting", actorId: "founder", text: `Team meeting started: "${t}"` });
  drive(m.id);
  return m;
}

/** The founder posts in the meeting chat. Interrupts whoever is talking; the right agent answers first. */
export function founderMessage(meetingId: string, text: string, replyTo?: string | null) {
  const m = find(meetingId);
  if (!m) throw new Error("Meeting not found");
  const clean = text.trim();
  if (!clean) throw new Error("Write a message first.");
  const mentions = mentionsIn(clean, m).filter((x) => x !== "founder");
  const replied = replyTo ? m.turns.find((t) => t.id === replyTo) : null;
  post(m, "founder", clean, { replyTo: replied?.id || null, mentions });
  m.seq = (m.seq || 0) + 1;
  // who answers: tagged agents → the agent being replied to → the one who asked → best match by role
  let queue = mentions;
  if (!queue.length && replied && m.participantIds.includes(replied.speakerId)) queue = [replied.speakerId];
  if (!queue.length && m.waitingOn && m.participantIds.includes(m.waitingOn)) queue = [m.waitingOn];
  if (!queue.length) queue = [bestFor(clean, m).id];
  m.queue = queue;
  m.budget = Math.max(queue.length, isFast() ? queue.length + 3 : queue.length + 1);
  m.waitingOn = null;
  m.error = null;
  if (m.status === "done" || m.status === "failed") m.finishedAt = null;
  m.status = "running";
  touch("meeting");
  drive(m.id);
  return m;
}

/** Hand the turn back to the founder right away. */
export function pauseMeeting(meetingId: string) {
  const m = find(meetingId);
  if (!m) throw new Error("Meeting not found");
  m.budget = 0;
  m.queue = [];
  m.seq = (m.seq || 0) + 1;
  if (m.status === "running") m.status = "waiting";
  m.speakingId = null;
  touch("meeting");
}

function drive(id: string) {
  if (drivers.has(id)) return; // the running loop picks up the new state
  drivers.add(id);
  void loop(id)
    .catch((e) => {
      const m = find(id);
      if (m) {
        m.status = "waiting";
        m.speakingId = null;
        m.error = `${(e as Error).message}. Send a message to continue.`;
      }
      touch("meeting");
    })
    .finally(() => drivers.delete(id));
}

async function loop(id: string) {
  const hits = (() => {
    const m = find(id);
    return m ? search(m.topic, 3) : [];
  })();
  for (;;) {
    const m = find(id);
    if (!m || m.status !== "running") return;
    if ((m.budget ?? 0) <= 0) {
      m.status = "waiting";
      m.speakingId = null;
      touch("meeting");
      return;
    }
    const p = nextSpeaker(m);
    if (!p) return;
    m.speakingId = p.id;
    touch("meeting");
    const seq = m.seq || 0;
    const { text, model } = await agentTurn(m, p, hits);
    const now = find(id);
    if (!now || now.status === "done") return;
    if ((now.seq || 0) !== seq) continue; // the founder spoke meanwhile: drop this and answer them instead
    publish(now, p, text, model);
    if (now.status !== "running") return;
  }
}

async function agentTurn(m: Meeting, p: Employee, hits: ReturnType<typeof search>) {
  const ps = people(m);
  const lastFounder = [...m.turns].reverse().find((t) => t.speakerId === "founder");
  const founderLast = m.turns[m.turns.length - 1]?.speakerId === "founder";
  const r = await chat({
    priority: founderLast,
    lane: laneFor(p.id),
    system: `${personaPrompt(p)}
You are in a live group chat (a team meeting) at ${db().company?.name || "the company"} with the founder (your boss, a human) and these AI teammates: ${ps.filter((x) => x.id !== p.id).map((x) => `${x.name} (${x.role})`).join(", ")}. JARVIS moderates.
Meeting topic: "${m.topic}"
Relevant company documents:\n${contextBlock(hits)}
HOW TO TALK — like a real teammate in a group chat:
- Very short and natural: 1-2 sentences, max 40 words, first person, no headings, no lists, no greetings.
- Build on the LAST message: agree and add to it, push back with a reason, or hand it to the right teammate. This is teamwork, not separate speeches.
- Speak from YOUR role and responsibilities. Add something new each time: a number, a risk, a concrete proposal, or a clear agree/disagree with a reason. Don't repeat others.
- To reply to a specific message, start with "re #N:". Tag a teammate with @Name when you want their input.
- ${founderLast ? `The founder just wrote to the group${lastFounder?.mentions?.includes(p.id) ? " and tagged you" : ""}: answer THEM directly first, like a person would.` : "If the founder said something recently, take it into account."}
- When you need a decision, missing information, a budget, or approval from the founder: tag @Founder, ask ONE clear question, and stop there. The chat will wait for their answer.
- Never start work, send anything or claim you did something without the founder's OK. To propose doing a piece of work, ask @Founder first.
- ONLY if the founder has clearly said yes to a specific piece of work for you, add a last line exactly like: TASK: <the exact task, specific and complete>. It will be started right away and assigned to you.`,
    messages: [{ role: "user", content: `Chat so far:\n${transcript(m)}\n\nYour message, ${p.name}:` }],
    temperature: 0.75,
    maxTokens: 320,
  });
  p.stats.tokens += r.tokens;
  p.stats.cost += r.cost;
  return { text: r.text, model: r.model };
}

function publish(m: Meeting, p: Employee, raw: string, model?: string) {
  let text = raw.trim()
    .replace(/^\s*#?\d*\s*\**[A-Za-z][\w-]*\**\s*(\([^)]*\))?\s*:\s*/, "") // "Nova (Research Analyst): ..."
    .replace(/^["“]|["”]$/g, "")
    .trim();
  let replyTo: string | null = null;
  const re = text.match(/^re\s*#(\d+)\s*[:,-]?\s*/i);
  if (re) {
    replyTo = m.turns[Number(re[1]) - 1]?.id || null;
    text = text.slice(re[0].length);
  }
  let task: string | null = null;
  const tm = text.match(/\n?\s*TASK:\s*(.+)\s*$/i);
  if (tm) {
    task = tm[1].trim();
    text = text.slice(0, tm.index).trim();
  }
  if (!text) text = task ? `On it. Starting now.` : "…";
  const mentions = mentionsIn(text, m).filter((x) => x !== p.id);
  const turn = post(m, p.id, text, { replyTo, mentions, ...(model ? { model } : {}) });
  m.budget = (m.budget ?? 1) - 1;

  // A TASK line is honoured only right after the founder has spoken (their go-ahead), never on the agent's own.
  const recentFounder = m.turns.slice(-4).some((t) => t.speakerId === "founder");
  if (task && recentFounder) {
    const mission = startMission(`${task} (agreed in team meeting: "${m.topic}")`, { assigneeId: p.id, source: "boardroom" });
    turn.missionId = mission.id;
    m.actionItems.push({ text: task, assigneeId: p.id, missionId: mission.id });
    post(m, "jarvis", `Task started for ${p.name}: "${task}". Its progress is in Tasks.`, { missionId: mission.id });
  }

  // Tagged teammates answer next; a question to the founder pauses the chat.
  if (mentions.includes("founder")) {
    m.status = "waiting";
    m.waitingOn = p.id;
    m.speakingId = null;
    m.queue = [];
    touch("meeting");
    return;
  }
  const tagged = mentions.filter((x) => x !== "founder" && !(m.queue || []).includes(x));
  if (tagged.length) m.queue = [...tagged, ...(m.queue || [])];
  touch("meeting");
}

/** JARVIS records the outcome: summary, decisions and action items. */
export async function wrapUp(meetingId: string) {
  const m = find(meetingId);
  if (!m) throw new Error("Meeting not found");
  pauseMeeting(meetingId);
  const ps = people(m);
  m.speakingId = "jarvis";
  m.status = "running";
  m.budget = 0;
  touch("meeting");
  type S = { summary: string; decisions: string[]; actionItems: { text: string; owner: string }[] };
  try {
    const r = await chatJSON<S>({
      priority: true,
      system: `You are JARVIS, the moderator. Summarise this team meeting chat for the founder. Return JSON {"summary": "2-3 sentences", "decisions": ["clear decision", ...] (0-5, only what was actually agreed), "actionItems": [{"text": "specific task starting with a verb", "owner": "exact agent name from: ${ps.map((p) => p.name).join(", ")}"}] (0-5, not already started)}. The founder's words carry final authority. Only include what was actually discussed.`,
      messages: [{ role: "user", content: `Topic: ${m.topic}\n\n${transcript(m, 80)}` }],
      temperature: 0.3,
      maxTokens: 900,
    });
    const s = r.data;
    m.summary = String(s.summary || "");
    m.decisions = (Array.isArray(s.decisions) ? s.decisions : []).map(String).slice(0, 6);
    const started = m.actionItems.filter((a) => a.missionId);
    const fresh = (Array.isArray(s.actionItems) ? s.actionItems : []).slice(0, 6).map((a, i) => {
      const owner = ps.find((p) => p.name.toLowerCase() === String(a.owner || "").toLowerCase().trim()) || ps[i % ps.length];
      return { text: String(a.text || ""), assigneeId: owner.id, missionId: null as string | null };
    }).filter((a) => a.text && !started.some((x) => x.text.toLowerCase() === a.text.toLowerCase()));
    m.actionItems = [...started, ...fresh];
    post(m, "jarvis", `Wrapped up: ${m.decisions.length} decision${m.decisions.length === 1 ? "" : "s"} and ${fresh.length} open action item${fresh.length === 1 ? "" : "s"}. You can still keep chatting.`);
    m.status = "done";
    m.finishedAt = Date.now();
    for (const p of ps) {
      p.memory.unshift({ id: uid("m_"), at: Date.now(), kind: "note", text: `Team meeting "${m.topic.slice(0, 80)}". Decisions: ${m.decisions.join("; ").slice(0, 200)}` });
      if (p.memory.length > 60) p.memory.length = 60;
    }
    logEvent({ type: "meeting", actorId: "jarvis", text: `Team meeting wrapped up: "${m.topic}" with ${m.decisions.length} decisions` });
  } catch (e) {
    m.status = "waiting";
    m.error = `Couldn't wrap up: ${(e as Error).message}`;
  } finally {
    m.speakingId = null;
    touch("meeting");
  }
}

/** Turns one (or all) action items into tasks assigned to their owners. */
export function executeActionItems(meetingId: string, index?: number) {
  const m = find(meetingId);
  if (!m) throw new Error("Meeting not found");
  const targets = index === undefined ? m.actionItems.map((_, i) => i) : [index];
  const started: string[] = [];
  for (const i of targets) {
    const a = m.actionItems[i];
    if (!a || a.missionId) continue;
    if (!getEmployee(a.assigneeId)) continue;
    const mission = startMission(`${a.text} (from team meeting: "${m.topic}")`, { assigneeId: a.assigneeId, source: "boardroom" });
    a.missionId = mission.id;
    started.push(mission.id);
  }
  touch("meeting");
  return started;
}
