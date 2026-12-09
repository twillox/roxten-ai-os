/**
 * How every generated deliverable should look. The app turns the special blocks into visuals
 * (stat cards, bar/line/pie charts), so results read like a dashboard, not an essay.
 */
export const VISUAL = `FORMAT (the app turns these into visuals, follow exactly):
1. First line: "**In short:** <one sentence, max 25 words>".
2. If there are key numbers, a stats block (2-4 rows):
\`\`\`stats
Label | Value | tiny note
\`\`\`
3. If numbers compare things or change over time, a chart block (3-8 rows, plain numbers only, no units or commas in the number column):
\`\`\`chart
bar | Chart title
Label | 1200
Label | 800
\`\`\`
   Use "line" instead of "bar" for trends over time, "pie" for parts of a whole.
4. Then 2-4 short sections with "## " headings. Use bullets (max 14 words each) and tables, not paragraphs. Never more than 2 sentences in a row.
5. Keep it short: about 80-220 words outside tables. Ready-to-use content (captions, emails, code) goes in full, but nothing else extra.`;
