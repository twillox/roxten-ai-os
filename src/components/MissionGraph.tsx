"use client";

import { useEffect, useMemo, useRef } from "react";
import { ReactFlow, ReactFlowProvider, Background, Handle, Position, useReactFlow, useNodesInitialized, type Edge, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { Employee, Mission, MissionTask } from "@/lib/types";
import { Avatar, Badge } from "./ui";

type TaskData = { task: MissionTask; emp?: Employee; selected: boolean };
type SysData = { label: string; sub: string; dark?: boolean; active?: boolean };

function TaskNode({ data }: NodeProps<Node<TaskData>>) {
  const { task, emp, selected } = data;
  const active = ["working", "review", "revising"].includes(task.status);
  return (
    <div className={`w-[230px] rounded-lg border bg-white p-3 shadow-sm transition-all ${selected ? "border-ink ring-2 ring-ink/10" : active ? "border-[#9fb3ee] shadow-[0_0_0_3px_#e9efff]" : "border-line"}`}>
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-faint" />
      <div className="flex items-center gap-2">
        {emp ? <Avatar name={emp.name} color={emp.color} size={26} status={emp.status} /> : <div className="h-[26px] w-[26px] rounded-full bg-line" />}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold">{emp?.name || "Former employee"}</div>
          <div className="truncate text-[11px] text-muted">{emp?.role}</div>
        </div>
      </div>
      <div className="mt-2 line-clamp-2 text-[12px] leading-snug text-ink-2">{task.title}</div>
      <div className="mt-2 flex items-center justify-between">
        <Badge s={task.status} />
        <span className="text-[10.5px] text-faint">
          {[task.attempts > 1 ? `attempt ${task.attempts}` : "", task.reviewScore !== null ? `★ ${task.reviewScore.toFixed(1)}` : ""].filter(Boolean).join(" · ")}
        </span>
      </div>
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-0 !bg-faint" />
    </div>
  );
}

function SysNode({ data }: NodeProps<Node<SysData>>) {
  return (
    <div className={`w-[150px] rounded-lg border p-3 text-center shadow-sm ${data.dark ? "border-ink bg-ink text-white" : "border-line bg-white"} ${data.active ? "pulse" : ""}`}>
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-faint" />
      <div className="text-[13px] font-semibold">{data.label}</div>
      <div className={`mt-0.5 text-[11px] ${data.dark ? "text-white/60" : "text-muted"}`}>{data.sub}</div>
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-0 !bg-faint" />
    </div>
  );
}

const nodeTypes = { task: TaskNode, sys: SysNode };

function MissionGraphInner({ mission, employees, selectedId, onSelect }: { mission: Mission; employees: Employee[]; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const { nodes, edges } = useMemo(() => {
    const depth = new Map<string, number>();
    const getDepth = (t: MissionTask, seen = new Set<string>()): number => {
      if (depth.has(t.id)) return depth.get(t.id)!;
      if (seen.has(t.id)) return 0;
      seen.add(t.id);
      const ds = t.dependsOn.map((d) => mission.tasks.find((x) => x.id === d)).filter(Boolean) as MissionTask[];
      const v = ds.length ? Math.max(...ds.map((x) => getDepth(x, seen))) + 1 : 0;
      depth.set(t.id, v);
      return v;
    };
    mission.tasks.forEach((t) => getDepth(t));
    const cols = new Map<number, MissionTask[]>();
    mission.tasks.forEach((t) => {
      const d = depth.get(t.id) || 0;
      cols.set(d, [...(cols.get(d) || []), t]);
    });
    const maxDepth = Math.max(0, ...Array.from(cols.keys()));
    const COLW = 290;
    const ROWH = 140;
    const maxRows = Math.max(1, ...Array.from(cols.values()).map((c) => c.length));
    const midY = ((maxRows - 1) * ROWH) / 2;

    const planning = mission.status === "planning";
    const finishing = mission.status === "reviewing";
    const nodes: Node[] = [
      { id: "jarvis", type: "sys", position: { x: 0, y: midY + 25 }, data: { label: "JARVIS", sub: planning ? "Planning…" : "Team lead", dark: true, active: planning } satisfies SysData, draggable: false },
    ];
    cols.forEach((list, d) => {
      const offset = ((maxRows - list.length) * ROWH) / 2;
      list.forEach((t, i) => {
        nodes.push({
          id: t.id,
          type: "task",
          position: { x: 200 + d * COLW, y: offset + i * ROWH },
          data: { task: t, emp: employees.find((e) => e.id === t.assigneeId), selected: selectedId === t.id } satisfies TaskData,
          draggable: false,
        });
      });
    });
    const outX = 200 + (maxDepth + 1) * COLW;
    const deliverableSub = mission.status === "completed" ? "Delivered" : mission.status === "awaiting_approval" ? "Awaiting approval" : finishing ? "Consolidating…" : mission.status === "failed" ? "Failed" : "Pending";
    if (mission.tasks.length) nodes.push({ id: "out", type: "sys", position: { x: outX, y: midY + 25 }, data: { label: "Final result", sub: deliverableSub, active: finishing } satisfies SysData, draggable: false });

    const edgeStyle = (active: boolean, done: boolean) => ({ stroke: active ? "#2251d1" : done ? "#9aa0aa" : "#d4d6db", strokeWidth: active ? 2 : 1.5 });
    const edges: Edge[] = [];
    for (const t of mission.tasks) {
      const active = ["working", "review", "revising"].includes(t.status);
      if (!t.dependsOn.length) edges.push({ id: `j-${t.id}`, source: "jarvis", target: t.id, animated: active, style: edgeStyle(active, t.status === "done") });
      for (const d of t.dependsOn) edges.push({ id: `${d}-${t.id}`, source: d, target: t.id, animated: active, style: edgeStyle(active, t.status === "done") });
      const hasChild = mission.tasks.some((x) => x.dependsOn.includes(t.id));
      if (!hasChild) edges.push({ id: `${t.id}-out`, source: t.id, target: "out", animated: finishing, style: edgeStyle(finishing, mission.status === "completed") });
    }
    return { nodes, edges };
  }, [mission, employees, selectedId]);

  return (
    <div ref={wrap} className="h-full w-full">
    <ReactFlow
      key={`${mission.id}-${mission.tasks.length}`}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      zoomOnScroll={false}
      panOnScroll={false}
      preventScrolling={false}
      zoomOnDoubleClick={false}
      minZoom={0.2}
      maxZoom={1.4}
      onNodeClick={(_, n) => onSelect(n.type === "task" ? n.id : n.id === "out" ? null : null)}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={20} size={1} color="#e6e7ea" />
      <AutoFit wrap={wrap} signature={`${mission.tasks.length}-${mission.status}`} />
    </ReactFlow>
    </div>
  );
}

/** Keeps the whole graph in view when the container resizes or the plan changes. */
function AutoFit({ wrap, signature }: { wrap: React.RefObject<HTMLDivElement | null>; signature: string }) {
  const { fitView } = useReactFlow();
  const ready = useNodesInitialized();
  useEffect(() => {
    if (!ready) return;
    const fit = () => void fitView({ padding: 0.18, maxZoom: 1, duration: 200 });
    fit();
    const el = wrap.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(() => {
      if (t) clearTimeout(t);
      t = setTimeout(fit, 80);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (t) clearTimeout(t);
    };
  }, [ready, signature, fitView, wrap]);
  return null;
}

export function MissionGraph(props: { mission: Mission; employees: Employee[]; selectedId: string | null; onSelect: (id: string | null) => void }) {
  return (
    <ReactFlowProvider>
      <MissionGraphInner {...props} />
    </ReactFlowProvider>
  );
}
