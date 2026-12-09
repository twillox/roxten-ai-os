import { db, logEvent, touch, uid } from "./store";
import type { KnowledgeChunk, KnowledgeDoc } from "./types";

/**
 * Company Brain: document ingestion, chunking and BM25 retrieval with citations.
 * Runs fully locally (no embedding API needed) so it works offline and in Demo Mode.
 */

const STOP = new Set(
  "a an the and or of to in on for with by at from is are was were be been it this that as our your we you i they he she them their its not but if then so do does did can will would should could have has had about into over under more most very just also than which who what when where how".split(" ")
);

export function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9₹$%\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

export function chunkText(text: string, size = 700, overlap = 120): string[] {
  const clean = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  const paras = clean.split(/\n\n+/);
  const chunks: string[] = [];
  let cur = "";
  for (const p of paras) {
    if ((cur + "\n\n" + p).length > size && cur) {
      chunks.push(cur.trim());
      cur = cur.slice(Math.max(0, cur.length - overlap)) + "\n\n" + p;
    } else {
      cur = cur ? cur + "\n\n" + p : p;
    }
    while (cur.length > size * 1.6) {
      chunks.push(cur.slice(0, size).trim());
      cur = cur.slice(size - overlap);
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

export function addDocument(title: string, text: string, kind: KnowledgeDoc["kind"] = "upload", tags: string[] = []): KnowledgeDoc {
  const id = uid("doc_");
  const chunks: KnowledgeChunk[] = chunkText(text).map((t, i) => ({ id: `${id}_${i}`, docId: id, index: i, text: t }));
  const doc: KnowledgeDoc = { id, title: title.trim() || "Untitled", kind, createdAt: Date.now(), size: text.length, tags, chunks };
  const d = db();
  d.docs.unshift(doc);
  // Every employee "reads" new uploaded company knowledge (long-term memory).
  if (kind === "upload" || kind === "note") {
    for (const e of d.employees) {
      e.memory.unshift({ id: uid("m_"), at: Date.now(), kind: "knowledge", text: `Read company document "${doc.title}".` });
      if (e.memory.length > 60) e.memory.length = 60;
    }
  }
  logEvent({ type: "knowledge", actorId: kind === "deliverable" ? "jarvis" : "founder", text: `Added "${doc.title}" to company files` });
  touch("doc");
  return doc;
}

export function deleteDocument(id: string) {
  const d = db();
  const doc = d.docs.find((x) => x.id === id);
  d.docs = d.docs.filter((x) => x.id !== id);
  if (doc) logEvent({ type: "knowledge", actorId: "founder", text: `Removed "${doc.title}" from company files` });
  touch("doc");
}

export interface Hit {
  docId: string;
  docTitle: string;
  chunkId: string;
  text: string;
  score: number;
}

export function search(query: string, k = 4): Hit[] {
  const d = db();
  const q = Array.from(new Set(tokenize(query)));
  if (!q.length) return [];
  const all: { doc: KnowledgeDoc; chunk: KnowledgeChunk; toks: string[] }[] = [];
  for (const doc of d.docs) for (const chunk of doc.chunks) all.push({ doc, chunk, toks: tokenize(doc.title + " " + chunk.text) });
  if (!all.length) return [];
  const N = all.length;
  const avgdl = all.reduce((s, x) => s + x.toks.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const term of q) df.set(term, all.filter((x) => x.toks.includes(term)).length);
  const k1 = 1.4;
  const b = 0.75;
  const scored = all.map(({ doc, chunk, toks }) => {
    let score = 0;
    for (const term of q) {
      const n = df.get(term) || 0;
      if (!n) continue;
      let tf = 0;
      for (const t of toks) if (t === term || (term.length > 4 && t.startsWith(term.slice(0, -1)))) tf++;
      if (!tf) continue;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * toks.length) / avgdl)));
    }
    return { docId: doc.id, docTitle: doc.title, chunkId: chunk.id, text: chunk.text, score };
  });
  return scored.filter((x) => x.score > 0).sort((a, b2) => b2.score - a.score).slice(0, k);
}

export function contextBlock(hits: Hit[]): string {
  if (!hits.length) return "No relevant company documents found.";
  return hits.map((h, i) => `[S${i + 1}] (${h.docTitle})\n${h.text}`).join("\n\n");
}
