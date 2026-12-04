/**
 * Built-In Zero-Cost, Zero-Attribution MIT Vector Icon Registry
 *
 * All icons are crisp 24x24 Lucide-style MIT stroke vectors (`fill="none"`,
 * `stroke="currentColor"`, `stroke-width="2"`) so dynamic color bindings
 * (`color: activeColor`) tint every icon identically in the DOM, SVG, and HTML export.
 */

export interface SemanticIconEntry {
  id: string
  label: string
  keywords: string[]
  svg: string
}

const wrapIcon = (paths: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`

export const SEMANTIC_ICON_CATALOG: SemanticIconEntry[] = [
  {
    id: 'coins',
    label: 'Coins / Money',
    keywords: ['money', 'wealth', 'billionaire', 'billionaires', 'net worth', 'fund', 'capital', 'cash', 'coin', 'coins', 'budget'],
    svg: wrapIcon('<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>'),
  },
  {
    id: 'dollar',
    label: 'Dollar / Currency',
    keywords: ['dollar', 'currency', 'usd', 'price', 'cost', 'revenue', 'sales', 'income', 'salary', 'earnings'],
    svg: wrapIcon('<line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'),
  },
  {
    id: 'wallet',
    label: 'Wallet / Finance',
    keywords: ['wallet', 'spending', 'payment', 'payments', 'savings', 'valuation', 'portfolio'],
    svg: wrapIcon('<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>'),
  },
  {
    id: 'trending-up',
    label: 'Trending Up',
    keywords: ['growth', 'gain', 'increase', 'up', 'rise', 'surge', 'lead', 'bullish', 'momentum'],
    svg: wrapIcon('<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>'),
  },
  {
    id: 'trending-down',
    label: 'Trending Down',
    keywords: ['decline', 'drop', 'loss', 'down', 'decrease', 'fall', 'bearish', 'churn'],
    svg: wrapIcon('<polyline points="22 17 13.5 8.5 8.5 13.5 2 7"/><polyline points="16 17 22 17 22 11"/>'),
  },
  {
    id: 'bar-chart',
    label: 'Bar Chart',
    keywords: ['average', 'stats', 'metric', 'metrics', 'chart', 'bar', 'data', 'comparison', 'benchmark'],
    svg: wrapIcon('<line x1="12" x2="12" y1="20" y2="10"/><line x1="18" x2="18" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="16"/>'),
  },
  {
    id: 'pie-chart',
    label: 'Pie Chart / Share',
    keywords: ['share', 'distribution', 'pie', 'doughnut', 'portion', 'allocation', 'market share', 'composition'],
    svg: wrapIcon('<path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"/><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/>'),
  },
  {
    id: 'line-chart',
    label: 'Line Chart',
    keywords: ['trend', 'timeline', 'history', 'forecast', 'line', 'series', 'trajectory'],
    svg: wrapIcon('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>'),
  },
  {
    id: 'crown',
    label: 'Crown / Leader',
    keywords: ['leader', 'winner', 'rank', 'top', 'first', 'champion', 'king', 'monarch', 'kingmaker'],
    svg: wrapIcon('<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>'),
  },
  {
    id: 'trophy',
    label: 'Trophy',
    keywords: ['trophy', 'victory', 'championship', 'cup', 'sports', 'win', 'best'],
    svg: wrapIcon('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
  },
  {
    id: 'medal',
    label: 'Medal',
    keywords: ['medal', 'olympic', 'podium', 'silver', 'gold', 'bronze', 'athlete'],
    svg: wrapIcon('<path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15"/><path d="M11 12 5.12 2.2"/><path d="m13 12 5.88-9.8"/><path d="M8 7h8"/><circle cx="12" cy="17" r="5"/><path d="M12 18v-2h-.5"/>'),
  },
  {
    id: 'award',
    label: 'Award / Badge',
    keywords: ['award', 'prize', 'honor', 'certified', 'quality', 'achievement'],
    svg: wrapIcon('<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>'),
  },
  {
    id: 'sparkles',
    label: 'Sparkles / Insight',
    keywords: ['insight', 'takeaway', 'note', 'highlight', 'key', 'summary', 'magic', 'featured'],
    svg: wrapIcon('<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>'),
  },
  {
    id: 'zap',
    label: 'Zap / Energy',
    keywords: ['energy', 'power', 'speed', 'fast', 'electric', 'ev', 'efficiency', 'watt'],
    svg: wrapIcon('<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>'),
  },
  {
    id: 'flame',
    label: 'Flame / Hot',
    keywords: ['hot', 'viral', 'trending', 'heat', 'fire', 'temperature', 'popular', 'burn'],
    svg: wrapIcon('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'),
  },
  {
    id: 'star',
    label: 'Star / Rating',
    keywords: ['rating', 'favorite', 'top-rated', 'review', 'score', 'stars', 'celebrity'],
    svg: wrapIcon('<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>'),
  },
  {
    id: 'users',
    label: 'Users / Population',
    keywords: ['users', 'population', 'people', 'audience', 'team', 'headcount', 'customers', 'subscribers', 'crowd'],
    svg: wrapIcon('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
  },
  {
    id: 'user',
    label: 'User / Person',
    keywords: ['person', 'founder', 'ceo', 'individual', 'profile', 'creator', 'member'],
    svg: wrapIcon('<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
  },
  {
    id: 'building',
    label: 'Building / Company',
    keywords: ['company', 'brand', 'org', 'organization', 'enterprise', 'corporation', 'city', 'industry'],
    svg: wrapIcon('<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>'),
  },
  {
    id: 'globe',
    label: 'Globe / World',
    keywords: ['world', 'country', 'countries', 'global', 'international', 'region', 'gdp', 'planet', 'web'],
    svg: wrapIcon('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'),
  },
  {
    id: 'flag',
    label: 'Flag / Milestone',
    keywords: ['flag', 'nation', 'milestone', 'goal', 'state', 'checkpoint'],
    svg: wrapIcon('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>'),
  },
  {
    id: 'rocket',
    label: 'Rocket / Launch',
    keywords: ['launch', 'startup', 'space', 'unicorn', 'accelerate', 'boom', 'scale'],
    svg: wrapIcon('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>'),
  },
  {
    id: 'cpu',
    label: 'CPU / Tech & AI',
    keywords: ['tech', 'ai', 'model', 'software', 'chip', 'semiconductor', 'compute', 'hardware', 'llm'],
    svg: wrapIcon('<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>'),
  },
  {
    id: 'layers',
    label: 'Layers / Stack',
    keywords: ['total', 'combined', 'stack', 'volume', 'inventory', 'supply', 'count', 'units'],
    svg: wrapIcon('<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>'),
  },
  {
    id: 'percent',
    label: 'Percent / Rate',
    keywords: ['percent', 'percentage', 'margin', 'ratio', 'tax', 'interest', 'discount', 'apr'],
    svg: wrapIcon('<line x1="19" x2="5" y1="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>'),
  },
  {
    id: 'clock',
    label: 'Clock / Time',
    keywords: ['time', 'duration', 'speed', 'latency', 'hours', 'wait', 'uptime', 'realtime'],
    svg: wrapIcon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
  },
  {
    id: 'calendar',
    label: 'Calendar / Year',
    keywords: ['year', 'month', 'quarter', 'annual', 'schedule', 'period', 'date'],
    svg: wrapIcon('<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>'),
  },
  {
    id: 'check-circle',
    label: 'Check / Verified',
    keywords: ['verified', 'pass', 'complete', 'success', 'approved', 'accuracy', 'compliance'],
    svg: wrapIcon('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>'),
  },
  {
    id: 'alert-circle',
    label: 'Alert / Risk',
    keywords: ['risk', 'warning', 'issue', 'alert', 'volatility', 'caution', 'defect', 'gap'],
    svg: wrapIcon('<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>'),
  },
  {
    id: 'info',
    label: 'Info / Methodology',
    keywords: ['info', 'about', 'detail', 'context', 'source', 'reference'],
    svg: wrapIcon('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'),
  },
  {
    id: 'lightbulb',
    label: 'Lightbulb / Idea',
    keywords: ['idea', 'tip', 'strategy', 'innovation', 'discover', 'recommendation'],
    svg: wrapIcon('<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>'),
  },
  {
    id: 'target',
    label: 'Target / KPI Goal',
    keywords: ['goal', 'objective', 'benchmark', 'focus', 'conversion', 'ctr', 'kpi'],
    svg: wrapIcon('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'),
  },
  {
    id: 'shield',
    label: 'Shield / Security',
    keywords: ['security', 'trust', 'safety', 'defense', 'insurance', 'protection', 'privacy'],
    svg: wrapIcon('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>'),
  },
  {
    id: 'heart',
    label: 'Heart / Health',
    keywords: ['health', 'wellness', 'medical', 'happiness', 'engagement', 'loyalty', 'care', 'likes'],
    svg: wrapIcon('<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>'),
  },
  {
    id: 'leaf',
    label: 'Leaf / Sustainability',
    keywords: ['climate', 'sustainability', 'green', 'solar', 'renewable', 'carbon', 'esg', 'eco', 'environment', 'agriculture'],
    svg: wrapIcon('<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>'),
  },
  {
    id: 'briefcase',
    label: 'Briefcase / Business',
    keywords: ['business', 'workforce', 'jobs', 'career', 'employment', 'consulting', 'market', 'commerce'],
    svg: wrapIcon('<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>'),
  },
]

const ICON_BY_ID = new Map<string, SemanticIconEntry>(
  SEMANTIC_ICON_CATALOG.map((entry) => [entry.id, entry])
)

/**
 * Resolves a semantic icon keyword or ID (e.g. `"coins"`, `"lucide:trending-up"`, `"wealth"`)
 * into a built-in MIT `<svg>` string with zero network requests.
 * Returns `null` when input is empty/whitespace; falls back to `sparkles` for unknown non-empty keywords.
 */
export function resolveSemanticIconSvg(keywordOrId: string | null | undefined): string | null {
  if (!keywordOrId || typeof keywordOrId !== 'string') return null
  const normalized = keywordOrId
    .trim()
    .toLowerCase()
    .replace(/^lucide:/i, '')
    .replace(/[\s_]+/g, '-')
  if (!normalized) return null

  const direct = ICON_BY_ID.get(normalized)
  if (direct) return direct.svg

  // Keyword / token lookup across catalog entries
  const words = normalized.split('-').filter(Boolean)
  for (const entry of SEMANTIC_ICON_CATALOG) {
    if (
      entry.keywords.some((kw) => {
        const normKw = kw.replace(/\s+/g, '-')
        return normKw === normalized || words.includes(normKw)
      })
    ) {
      return entry.svg
    }
  }

  return ICON_BY_ID.get('sparkles')!.svg
}
