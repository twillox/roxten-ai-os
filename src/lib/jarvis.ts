import { db, logEvent } from "./store";
import { chat, chatJSON, isFast, isLive } from "./llm";
import { startMission } from "./engine";
import { generateCandidates, hireCandidate } from "./employees";
import { demoDelay } from "./demo";
import { contextBlock, search } from "./knowledge";

export type CommandResult =
  | { type: "mission"; missionId: string; text: string }
  | { type: "hire"; employeeIds: string[]; text: string }
  | { type: "answer"; text: string };

interface Intent {
  intent: "mission" | "hire" | "question";
  roles?: string[];
  assigneeName?: string;
}

function detectLocal(text: string): Intent {
  const t = text.trim();
  const hire = t.match(/^(?:please\s+)?(?:hire|recruit|onboard|add|deploy|create)\s+(?:an?\s+|two\s+|2\s+|three\s+|3\s+)?(.+?)(?:\s+to\s+.*)?[.!]?$/i);
  if (hire) {
    const roles = hire[1].split(/\s*(?:,|\band\b)\s*/i).map((r) => r.replace(/^(an?|the)\s+/i, "").trim()).filter(Boolean).slice(0, 4);
    const count = /\b(two|2)\b/i.test(t) ? 2 : /\b(three|3)\b/i.test(t) ? 3 : 1;
    return { intent: "hire", roles: roles.length === 1 && count > 1 ? Array(count).fill(roles[0]) : roles };
  }
  if (/\?$/.test(t) || /^(how many|who is|who's|what is|what's|status|show me|list|which)\b/i.test(t)) return { intent: "question" };
  return { intent: "mission" };
}

function titleCase(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function stateSummary() {
  const d = db();
  const emps = d.employees.map((e) => `${e.name} — ${e.role} (${e.department}), status ${e.status}${e.currentTask ? `, working on "${e.currentTask}"` : ""}, ${e.stats.tasksCompleted} tasks done`).join("\n");
  const missions = d.missions.slice(0, 8).map((m) => `"${m.goal}" — ${m.status}, ${m.tasks.filter((t) => t.status === "done").length}/${m.tasks.length} tasks`).join("\n");
  const approvals = d.approvals.filter((a) => a.status === "pending").length;
  return `Company: ${d.company?.name}\nEmployees:\n${emps || "none"}\nRecent missions:\n${missions || "none"}\nPending approvals: ${approvals}`;
}

export async function handleCommand(text: string): Promise<CommandResult> {
  const d = db();
  if (!d.company) throw new Error("Create your company first.");
  const clean = text.trim().replace(/^jarvis[,:]?\s*/i, "");
  if (!clean) throw new Error("Type a command.");

  let intent = detectLocal(clean);
  if (isFast() && intent.intent !== "hire") {
    try {
      const { data } = await chatJSON<Intent>({
        system: `Classify a founder's command to their AI company OS. Return JSON {"intent": "mission" | "hire" | "question", "roles": [job titles if hire]}. "hire" = they want to add/deploy new AI agents (employees). "question" = they ask about the company's current state (employees, tasks, status, approvals, documents). Everything that requires doing work (plans, strategies, emails, research, content, analysis) = "mission".`,
        messages: [{ role: "user", content: clean }],
        temperature: 0,
        maxTokens: 120,
      });
      if (data && ["mission", "hire", "question"].includes(data.intent)) intent = data;
    } catch {
      /* keep local intent */
    }
  }

  // Direct assignment: "Maya, write ..." / "@Maya write ..."
  const direct = clean.match(/^@?([A-Za-z]+)[,:]\s+(.+)$/);
  if (direct && intent.intent === "mission") {
    const emp = d.employees.find((e) => e.name.split(" ")[0].toLowerCase() === direct[1].toLowerCase());
    if (emp) {
      const m = startMission(direct[2], { assigneeId: emp.id });
      return { type: "mission", missionId: m.id, text: `Assigned directly to ${emp.name}.` };
    }
  }

  if (intent.intent === "hire") {
    const roles = (intent.roles && intent.roles.length ? intent.roles : ["Operations Manager"]).slice(0, 4).map(titleCase);
    const ids: string[] = [];
    for (const role of roles) {
      const cands = await generateCandidates(role, `Hired by JARVIS from the command: "${clean}"`);
      const emp = hireCandidate(cands[0]);
      ids.push(emp.id);
    }
    logEvent({ type: "hire", actorId: "jarvis", text: `JARVIS deployed ${ids.length} AI agent${ids.length > 1 ? "s" : ""} from your command` });
    const names = ids.map((id) => d.employees.find((e) => e.id === id)).filter(Boolean).map((e) => `${e!.name} (${e!.role})`);
    return { type: "hire", employeeIds: ids, text: `Deployed AI agent${names.length > 1 ? "s" : ""} ${names.join(", ")}. Ready to work 24/7 with your company files.` };
  }

  if (intent.intent === "question") {
    if (!isLive()) {
      await demoDelay(300, 600);
      const working = d.employees.filter((e) => e.status === "working");
      const pending = d.approvals.filter((a) => a.status === "pending").length;
      return {
        type: "answer",
        text: `${d.company.name} has ${d.employees.length} AI employees (${working.length} working right now${working.length ? `: ${working.map((e) => e.name.split(" ")[0]).join(", ")}` : ""}). ${d.missions.length} missions so far, ${d.missions.filter((m) => m.status === "completed").length} completed. ${pending} approval${pending === 1 ? "" : "s"} waiting for you.`,
      };
    }
    const hits = search(clean, 3);
    const r = await chat({
      priority: true,
      system: `You are JARVIS, the orchestrator of the founder's AI company. Answer the founder in 1-2 short sentences using ONLY this live state and documents.\n\nLIVE STATE:\n${stateSummary()}\n\nDOCUMENTS:\n${contextBlock(hits)}`,
      messages: [{ role: "user", content: clean }],
      temperature: 0.3,
      maxTokens: 300,
    });
    return { type: "answer", text: r.text.trim() };
  }

  const m = startMission(clean);
  return { type: "mission", missionId: m.id, text: "JARVIS is planning the mission and assembling your team." };
}
