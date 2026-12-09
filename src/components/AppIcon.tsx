import { Code2, Globe } from "lucide-react";
import { BRAND } from "./brands";

/** Slack's four-colour mark (not in Simple Icons), drawn as four rotated pill pairs. */
function SlackMark({ size }: { size: number }) {
  const pair = (color: string, rot: number) => (
    <g key={color} transform={`rotate(${rot} 12 12)`} stroke={color} strokeWidth="3.6" strokeLinecap="round">
      <line x1="3" y1="9.8" x2="9.6" y2="9.8" />
      <line x1="9.6" y1="3" x2="9.6" y2="3.6" />
    </g>
  );
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label="Slack">
      {pair("#36C5F0", 0)}
      {pair("#2EB67D", 90)}
      {pair("#ECB22E", 180)}
      {pair("#E01E5A", 270)}
    </svg>
  );
}

/**
 * A real app icon: the brand's logo in its colour on a soft white tile, like a phone home screen.
 * Falls back to a clean glyph for generic connectors (website, custom API).
 */
export function AppIcon({ id, size = 40 }: { id: string; size?: number }) {
  const inner = Math.round(size * 0.56);
  const tile = "flex shrink-0 items-center justify-center rounded-[28%] border border-line bg-white shadow-[0_1px_2px_rgba(25,23,18,0.06)]";
  const style = { width: size, height: size };
  if (id === "slack") return <span className={tile} style={style}><SlackMark size={inner} /></span>;
  if (id === "website") return <span className={tile} style={style}><Globe size={inner} className="text-sky" strokeWidth={1.8} /></span>;
  if (id === "restapi") return <span className={tile} style={style}><Code2 size={inner} className="text-ink-2" strokeWidth={1.8} /></span>;
  const b = BRAND[id];
  if (!b) return <span className={`${tile} text-[15px] font-bold text-ink`} style={style}>{id.charAt(0).toUpperCase()}</span>;
  return (
    <span className={tile} style={style} title={b.title}>
      <svg viewBox="0 0 24 24" width={inner} height={inner} role="img" aria-label={b.title} fill={b.hex}><path d={b.path} /></svg>
    </span>
  );
}
