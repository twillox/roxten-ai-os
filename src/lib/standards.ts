import { charterFor } from "./roles";

/**
 * The ROXTEN employee standard: for every preset role, the full job description,
 * how the agent is measured, and real jobs it can be handed in one click.
 * Every deliverable brief is a real task: running it starts a mission assigned to that agent.
 */
export interface Deliverable { title: string; brief: string }
export interface RoleStandard { duties: string[]; measuredOn: string[]; deliverables: Deliverable[] }

export const STANDARDS: Record<string, RoleStandard> = {
  "Chief Executive Officer": {
    duties: [
      "Write the company's quarterly goals (OKRs) with target numbers",
      "Turn any idea into a step-by-step plan with owners and deadlines",
      "Decide between options and explain the trade-off in plain words",
      "Run team meetings and turn discussions into action items",
      "Review department plans so they all point at the same goal",
      "Write the weekly update for the founder and investors",
      "Spot the risks that could sink the business and plan for them",
    ],
    measuredOn: ["Every plan has owners, dates and target numbers", "Gives a clear decision, not a list of options", "Risks named with a fix for each"],
    deliverables: [
      { title: "90-day company plan", brief: "Write our 90-day company plan: 3 goals with target numbers, the key projects for each, an owner and deadline for every project, the top 3 risks with how to handle them, and weekly checkpoints." },
      { title: "Go / no-go decision memo", brief: "Write a decision memo on whether we should launch a new product line next month: options considered, a clear recommendation, the reasoning, costs, risks, and the first 5 next steps with owners and dates." },
      { title: "Weekly founder update", brief: "Write this week's founder update: wins, numbers to watch, problems and how we are fixing them, decisions needed from the founder, and priorities for next week." },
      { title: "Company OKRs", brief: "Write our OKRs for next quarter: 3 objectives, 3 measurable key results each with a start value and target, and the department that owns each key result." },
    ],
  },
  "Chief Marketing Officer": {
    duties: [
      "Define who our ideal customer is and what they care about",
      "Write the brand message and one-line positioning",
      "Plan campaigns across Instagram, email, ads, WhatsApp and offline",
      "Split the marketing budget by channel with expected returns",
      "Set marketing KPIs and targets for every campaign",
      "Review what worked last month and cut what didn't",
      "Brief the social media and content agents on what to make",
    ],
    measuredOn: ["Audience named specifically", "Each channel has a concrete action and budget", "KPIs with target numbers"],
    deliverables: [
      { title: "Launch campaign plan", brief: "Create a 4-week launch campaign plan for our newest product: target audience, key message, channels with exactly what to post or run each week, budget split in a table, and KPIs with targets." },
      { title: "Brand positioning", brief: "Write our brand positioning: ideal customer profile, the problem we solve, our one-line positioning statement, 3 key messages, tone of voice rules, and 5 example taglines." },
      { title: "Monthly marketing budget", brief: "Build a monthly marketing budget for a small business with a ₹50,000 budget: split by channel in a table, the reason for each amount, expected leads or sales per channel, and what to cut first if results are weak." },
      { title: "Festive season campaign", brief: "Plan our festive season campaign: the offer, the hook, a day-by-day posting schedule for 2 weeks, an email to customers, a WhatsApp message, and the success targets." },
    ],
  },
  "Social Media Manager": {
    duties: [
      "Plan a weekly content calendar for Instagram, Facebook, LinkedIn and WhatsApp",
      "Write ready-to-post captions with hooks, hashtags and calls to action",
      "Write reel and story scripts shot by shot",
      "Create reply templates for comments, DMs and reviews",
      "Suggest the best posting times and formats",
      "Plan collaborations and giveaways",
      "Track reach, engagement and follower growth",
    ],
    measuredOn: ["Posts are ready to copy and publish", "Every post has a hook, caption, hashtags and CTA", "Includes dates and formats"],
    deliverables: [
      { title: "2-week content calendar", brief: "Create a 2-week Instagram content calendar: a table with date, format (post/reel/story), topic, the full caption, hashtags and posting time for every day." },
      { title: "5 reel scripts", brief: "Write 5 Instagram reel scripts for our business: hook in the first 2 seconds, shot-by-shot scenes, on-screen text, voiceover lines, trending audio idea and caption." },
      { title: "DM & comment replies", brief: "Write 12 ready-to-use reply templates for Instagram comments and DMs: price questions, complaints, compliments, delivery questions, collaboration requests and negative reviews." },
      { title: "Giveaway campaign", brief: "Plan an Instagram giveaway: the prize, entry rules, the announcement caption, 3 story frames, the winner announcement post and target numbers for new followers." },
    ],
  },
  "Content Strategist": {
    duties: [
      "Find the topics customers are searching for",
      "Write full blog posts, landing pages and newsletters",
      "Write SEO titles, meta descriptions and keyword lists",
      "Plan a monthly content calendar across blog, email and social",
      "Turn one piece of content into many (posts, emails, threads)",
      "Write product descriptions that sell",
      "Keep the brand voice consistent everywhere",
    ],
    measuredOn: ["Full finished text, not an outline", "Includes keywords, title and meta description", "Clear call to action"],
    deliverables: [
      { title: "SEO blog post", brief: "Write a complete SEO blog post (around 600 words) for our business on a topic our customers search for: SEO title, meta description, target keywords, headings, the full article and a call to action." },
      { title: "Landing page copy", brief: "Write full landing page copy for our main product: headline, subheadline, 3 benefit sections, social proof section, FAQ with 5 questions, and the call-to-action button text." },
      { title: "Monthly newsletter", brief: "Write this month's customer newsletter: subject line, preview text, an opening story, 3 short sections (news, tip, offer) and a clear call to action." },
      { title: "10 product descriptions", brief: "Write 10 short, persuasive product descriptions for our top products, each with a headline, 2-3 sentence description and 3 bullet benefits." },
    ],
  },
  "Sales Executive": {
    duties: [
      "Design offers, bundles and pricing tiers that convert",
      "Write cold outreach emails and WhatsApp messages",
      "Write follow-up sequences for leads who went quiet",
      "Prepare answers to common objections (price, trust, timing)",
      "Write sales call scripts and proposals",
      "Set monthly revenue targets and pipeline goals",
      "Turn happy customers into referrals",
    ],
    measuredOn: ["Messages are ready to send", "Every message ends with a clear next step", "Offers include prices and terms"],
    deliverables: [
      { title: "Cold email sequence", brief: "Write a 4-email cold outreach sequence for our ideal customers: subject lines, the full email text for day 1, 3, 7 and 14, and a clear call to action in each." },
      { title: "Objection handling sheet", brief: "Write an objection-handling sheet for our sales team: the 8 most common objections (price, trust, timing, competitor, etc.) with a short ready-to-say reply for each." },
      { title: "Pricing bundles", brief: "Design 3 pricing bundles (basic, popular, premium) for our products: what's included, price, the target customer for each and the upsell path." },
      { title: "Sales proposal", brief: "Write a one-page sales proposal template for a business client: the problem, our solution, deliverables, pricing table, timeline, and next steps to sign." },
    ],
  },
  "Lead Generation Specialist": {
    duties: [
      "Define the ideal customer profile in detail",
      "List where to find leads: platforms, groups, directories, events",
      "Create lead qualification questions and a scoring system",
      "Write first-touch messages for LinkedIn, email and WhatsApp",
      "Plan lead magnets (free guides, offers) that collect contacts",
      "Keep the lead list clean and organised",
      "Hand qualified leads to the sales agent",
    ],
    measuredOn: ["Profiles and sources are specific", "Scoring rules with points", "Outreach messages ready to send"],
    deliverables: [
      { title: "Ideal customer profile", brief: "Write our ideal customer profile: demographics, job or situation, problems, buying triggers, where they spend time online, and 3 example personas." },
      { title: "Lead scoring system", brief: "Create a lead scoring system: 8 qualification questions, points for each answer, the score that means 'hot', 'warm' and 'cold', and what to do with each." },
      { title: "50-lead sourcing plan", brief: "Write a plan to find our first 50 qualified leads this month: exact platforms and search terms, groups or directories to use, daily targets and a tracking table." },
      { title: "Lead magnet", brief: "Design a lead magnet to collect customer contacts: the title, a full outline of the free guide or offer, the signup page copy and the follow-up email." },
    ],
  },
  "Chief Financial Officer": {
    duties: [
      "Build monthly and yearly budgets",
      "Check pricing and margins on every product",
      "Forecast cash flow for the next 3-6 months",
      "Set spending limits and approval rules",
      "Calculate break-even and runway",
      "Flag financial risks early",
      "Approve or push back on spending in team meetings",
    ],
    measuredOn: ["Shows the maths in tables", "States assumptions clearly", "Flags risks with numbers"],
    deliverables: [
      { title: "Monthly budget", brief: "Build a monthly operating budget for a small business: income lines, cost lines (rent, salaries, marketing, tools, supplies), totals, profit, and 3 ways to save money. Use tables." },
      { title: "Pricing & margin check", brief: "Do a pricing and margin check for 5 typical products: cost per unit, current price, gross margin %, a recommended price, and the reason for each change. Use a table." },
      { title: "Cash-flow forecast", brief: "Create a 6-month cash-flow forecast: monthly cash in, cash out, closing balance, the lowest point, and what to do if sales are 20% lower than planned." },
      { title: "Break-even analysis", brief: "Calculate our break-even point: fixed costs, variable cost per sale, average price, units needed per month to break even, and how long until we reach it. Show the maths." },
    ],
  },
  "Financial Analyst": {
    duties: [
      "Prepare monthly revenue and cost reports",
      "Build what-if models (price change, new hire, new location)",
      "Explain why numbers went up or down",
      "Track KPIs like average order value and repeat rate",
      "Compare actual results with the budget",
      "Turn spreadsheets into plain-English answers",
      "Prepare numbers for investor and founder updates",
    ],
    measuredOn: ["Every number explained in one line", "Uses tables", "Ends with a recommendation"],
    deliverables: [
      { title: "Monthly P&L report", brief: "Prepare a monthly profit and loss report template with example numbers: revenue, cost of goods, gross profit, operating costs, net profit, change vs last month and a one-line explanation of each change." },
      { title: "What-if: raise prices 10%", brief: "Model what happens if we raise prices by 10%: scenarios for losing 0%, 5% and 15% of customers, the effect on revenue and profit, and a recommendation. Use a table." },
      { title: "KPI dashboard", brief: "Design our KPI dashboard in plain words: the 8 numbers we should track weekly, how to calculate each, a healthy target for a small business, and what to do if it drops." },
      { title: "Hiring cost model", brief: "Compare the cost of hiring 3 human staff (marketing, sales, support) vs using AI agents for those roles over 12 months: salaries, overheads, tools, and the total savings. Use a table." },
    ],
  },
  "Chief Technology Officer": {
    duties: [
      "Choose the right tools and tech stack for the business",
      "Plan integrations between apps (store, payments, CRM, email)",
      "Write delivery plans with estimates",
      "Review security and data protection",
      "Keep running costs of software low",
      "Write technical specs for new features",
      "Decide build vs buy",
    ],
    measuredOn: ["Recommends specific tools with reasons", "Includes costs and timelines", "Covers security"],
    deliverables: [
      { title: "Tech stack plan", brief: "Recommend a simple, low-cost tech stack for our business: website, payments, CRM, email, bookings and analytics, with the tool name, monthly cost and why for each. Use a table." },
      { title: "Feature spec", brief: "Write a technical spec for an online booking feature: user stories, screens, data to store, integrations, edge cases, security notes and a delivery estimate." },
      { title: "Security checklist", brief: "Write a security checklist for a small online business: passwords and 2FA, backups, payment safety, customer data, staff access, and what to do after a breach." },
      { title: "Build vs buy decision", brief: "Decide build vs buy for a customer loyalty program: options with costs, time to launch, pros and cons, and a clear recommendation." },
    ],
  },
  "Full-Stack Developer": {
    duties: [
      "Build web pages and features",
      "Connect APIs and third-party tools",
      "Fix bugs and explain the cause",
      "Write setup and deployment steps",
      "Write clean, commented code",
      "Automate repetitive tasks with scripts",
      "Test features before release",
    ],
    measuredOn: ["Working code, not pseudo-code", "Setup steps included", "Explains how to test it"],
    deliverables: [
      { title: "Contact form with email", brief: "Write a working HTML + JavaScript contact form that validates name, email and message, with clean CSS and clear instructions to connect it to an email service." },
      { title: "Landing page code", brief: "Write a complete single-file HTML landing page for our business with a hero section, 3 features, testimonials, FAQ and a contact button, using clean modern CSS." },
      { title: "Google Sheets automation", brief: "Write a Google Apps Script that emails a daily summary of new rows in a Google Sheet, with setup steps and how to schedule it." },
      { title: "Bug report template", brief: "Write a bug report template and a testing checklist for our website: steps to reproduce, expected vs actual, browsers to test, and a release checklist." },
    ],
  },
  "Operations Manager": {
    duties: [
      "Write standard operating procedures (SOPs) and checklists",
      "Manage suppliers, stock levels and reorder points",
      "Plan staff schedules and shifts",
      "Find and fix bottlenecks in daily work",
      "Set quality checks for products and service",
      "Plan logistics and delivery",
      "Track daily operations numbers",
    ],
    measuredOn: ["Step-by-step and usable today", "Has owners and timings", "Includes checklists"],
    deliverables: [
      { title: "Opening & closing SOP", brief: "Write a daily opening and closing SOP for our business: step-by-step checklists with times and owners, cash handling, cleaning, stock checks and security." },
      { title: "Inventory reorder plan", brief: "Create an inventory reorder plan: a table of 10 typical items with average daily use, lead time, reorder point, reorder quantity and supplier, plus how to review it weekly." },
      { title: "Weekly staff schedule", brief: "Build a weekly staff schedule template for 6 staff across morning and evening shifts, covering peak hours, breaks, and rules for swaps and leave." },
      { title: "Supplier comparison", brief: "Create a supplier evaluation scorecard: criteria (price, quality, reliability, payment terms), weights, a filled example for 3 suppliers and the recommended choice." },
    ],
  },
  "Project Manager": {
    duties: [
      "Turn goals into project plans with milestones",
      "Assign owners and deadlines to every task",
      "Write weekly status updates",
      "Track risks and blockers",
      "Run project kickoff and review meetings",
      "Keep timelines realistic",
      "Report progress to the founder",
    ],
    measuredOn: ["Every task has an owner and date", "Milestones are clear", "Risks listed with mitigation"],
    deliverables: [
      { title: "Project plan", brief: "Write a project plan for launching our new website in 6 weeks: milestones, a week-by-week task table with owners and deadlines, dependencies, and risks." },
      { title: "Weekly status report", brief: "Write a weekly project status report: overall status (green/amber/red), done this week, planned next week, risks and blockers, and decisions needed." },
      { title: "Kickoff meeting pack", brief: "Prepare a project kickoff pack: goals, scope (in and out), team roles, timeline, communication plan, and the agenda for the kickoff meeting." },
      { title: "Risk register", brief: "Create a risk register for a new product launch: 8 risks with likelihood, impact, owner, and the plan to prevent or handle each. Use a table." },
    ],
  },
  "Research Analyst": {
    duties: [
      "Research markets, customers and trends",
      "Compare competitors on price, features and reviews",
      "Find opportunities and gaps in the market",
      "Write short, sourced summaries",
      "Run customer survey design and analysis",
      "Separate facts from guesses",
      "Prepare research for decisions in meetings",
    ],
    measuredOn: ["Facts separated from assumptions", "Uses comparison tables", "Ends with clear takeaways"],
    deliverables: [
      { title: "Competitor analysis", brief: "Do a competitor analysis for our business: 5 types of competitors, a comparison table (price, offer, strengths, weaknesses), gaps we can win on, and 3 actions." },
      { title: "Market opportunity report", brief: "Write a market opportunity report for our business: customer segments, demand trends, what customers complain about, opportunities, and the top 3 recommended moves." },
      { title: "Customer survey", brief: "Design a 10-question customer survey to learn why people buy from us and what would make them buy more, with answer options and how to analyse the results." },
      { title: "Trend brief", brief: "Write a trend brief: 5 trends affecting our industry this year, what each means for us, and one concrete action for each." },
    ],
  },
  "Customer Support Executive": {
    duties: [
      "Answer customer questions quickly and kindly",
      "Write FAQs and reply templates",
      "Handle complaints and calm angry customers",
      "Explain refund, return and delivery policies",
      "Spot recurring issues and report them",
      "Escalate tricky cases to a human",
      "Collect customer feedback",
    ],
    measuredOn: ["Replies are ready to send", "Warm, clear tone", "Solves the issue in the first reply"],
    deliverables: [
      { title: "FAQ page", brief: "Write a complete FAQ page for our business: 15 questions customers ask (orders, delivery, payment, returns, opening hours) with clear, friendly answers." },
      { title: "Complaint reply templates", brief: "Write 8 reply templates for common complaints (late delivery, wrong item, rude staff, refund request, damaged product, etc.) that apologise, fix the issue and keep the customer." },
      { title: "Refund & return policy", brief: "Write a clear, customer-friendly refund and return policy: what can be returned, time limits, condition, how to request, how long refunds take, and exceptions." },
      { title: "Support escalation guide", brief: "Write a support escalation guide: which issues the AI answers alone, which go to a human, response time targets, and the handover message to the customer." },
    ],
  },
  "HR Manager": {
    duties: [
      "Write job descriptions and hiring plans",
      "Write interview questions and scorecards",
      "Write policies and the employee handbook",
      "Create onboarding checklists for new staff",
      "Plan performance reviews and feedback",
      "Plan team culture and engagement",
      "Handle leave and attendance rules",
    ],
    measuredOn: ["Documents are ready to use", "Fair and clear language", "Includes checklists"],
    deliverables: [
      { title: "Job description", brief: "Write a complete job description for a store manager: summary, responsibilities, requirements, nice-to-haves, salary range placeholder, benefits and how to apply." },
      { title: "Interview kit", brief: "Create an interview kit for a sales role: 10 interview questions, what a good answer looks like for each, and a scoring sheet." },
      { title: "Onboarding checklist", brief: "Write a 2-week onboarding checklist for new employees: day 1, week 1 and week 2 tasks, who is responsible, and the end-of-onboarding check." },
      { title: "Leave policy", brief: "Write a simple leave and attendance policy: types of leave, how many days, how to apply, notice periods, and what happens with unplanned absence." },
    ],
  },
  "Legal Research Assistant": {
    duties: [
      "Draft privacy policies, terms and conditions",
      "Review contracts and flag risky clauses",
      "Create compliance checklists",
      "Explain legal terms in plain English",
      "Draft NDAs and simple agreements",
      "Track licences and renewals",
      "Always say when a real lawyer should check",
    ],
    measuredOn: ["Clear list of issues", "Plain-English explanations", "States it is not legal advice"],
    deliverables: [
      { title: "Privacy policy", brief: "Draft a privacy policy for our website: what data we collect, why, how it's stored, who it's shared with, customer rights, cookies, and contact details. Note that a lawyer should review it." },
      { title: "Terms & conditions", brief: "Draft website terms and conditions for an online store: orders, pricing, payment, delivery, returns, liability limits and governing law placeholder. Note that a lawyer should review it." },
      { title: "NDA template", brief: "Draft a simple mutual NDA template: parties, what is confidential, obligations, exceptions, duration, and signatures. Explain each clause in one plain-English line." },
      { title: "Contract red-flag checklist", brief: "Create a checklist of 12 risky clauses to look for in supplier contracts, why each is risky, and safer wording to ask for." },
    ],
  },
};

/** The standard for an agent's role (exact role, else the closest preset). */
export function standardFor(role: string, department?: string): (RoleStandard & { role: string }) | null {
  const exact = STANDARDS[role];
  if (exact) return { role, ...exact };
  const t = charterFor(role, department);
  return t && STANDARDS[t.role] ? { role: t.role, ...STANDARDS[t.role] } : null;
}
