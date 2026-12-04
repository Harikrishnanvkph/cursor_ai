/**
 * Dynamic Data Binding Engine — Safe Expression Parser & Serializer
 *
 * Zero-eval, deterministic tokenizer & recursive-descent parser for
 * `{{ [dataset(k|"Name").]Selector.Property [| Filter(args...)] }}`.
 *
 * Includes:
 * - Safe HTML entity decoding inside `{{ ... }}` (resilient to Tiptap/contentEditable)
 * - Bounded LRU AST cache (500 entries)
 * - Bi-directional conversion between `DataBindingConfig` and `{{ ... }}`
 */

import type {
  BindingFilter,
  BindingFilterName,
  BindingFormatOptions,
  BindingSelector,
  BindingValidationResult,
  CustomAiOutputType,
  DataBindingConfig,
  DatasetScope,
  ParsedBindingExpression,
} from './binding-types'

const VALID_CUSTOM_AI_OUTPUT_TYPES = new Set<CustomAiOutputType>(['auto', 'text', 'html', 'data'])

/**
 * Computes a deterministic, position-independent slot key (`slot_<hex>`)
 * from a custom AI prompt string so frontend extraction, backend LLM output,
 * and runtime binding resolution always match even across zone copies/shapes.
 */
export function computeCustomAiSlotKey(promptText: string): string {
  const normalized = String(promptText || '').trim().replace(/\s+/g, ' ')
  let hash = 0x811c9dc5
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `slot_${(hash >>> 0).toString(16).padStart(8, '0')}`
}

// ============================================================================
// CONSTANTS & LRU CACHE
// ============================================================================

const VALID_FILTERS = new Set<BindingFilterName>([
  'prefix',
  'suffix',
  'number',
  'compact',
  'currency',
  'percent',
  'round',
  'abs',
  'upper',
  'lower',
  'title',
  'truncate',
  'fallback',
  'autoUnit',
  'smartScale',
  'smartScaleLong',
  'alpha',
  'contrastText',
  'signed',
  'clamp',
])

const MAX_AST_CACHE_SIZE = 500
const astCache = new Map<string, BindingValidationResult>()

function getCachedValidation(key: string): BindingValidationResult | undefined {
  const hit = astCache.get(key)
  if (!hit) return undefined
  // Refresh LRU order
  astCache.delete(key)
  astCache.set(key, hit)
  return hit
}

function setCachedValidation(key: string, result: BindingValidationResult): void {
  if (astCache.size >= MAX_AST_CACHE_SIZE) {
    const oldest = astCache.keys().next().value
    if (oldest !== undefined) astCache.delete(oldest)
  }
  astCache.set(key, result)
}

export function clearBindingParserCache(): void {
  astCache.clear()
}

// ============================================================================
// TOKEN EXTRACTION & HTML ENTITY NORMALIZATION
// ============================================================================

/** Matches `{{ ... }}` tokens without allowing nested braces */
export const BINDING_TOKEN_REGEX = /\{\{([^{}]+)\}\}/g

export function hasBindingTokens(text: string | null | undefined): boolean {
  if (!text || typeof text !== 'string') return false
  return text.includes('{{') && text.includes('}}') && /\{\{[^{}]+\}\}/.test(text)
}

export interface ExtractedToken {
  fullMatch: string
  inner: string
  start: number
  end: number
}

export function extractBindingTokens(text: string): ExtractedToken[] {
  if (!text || !text.includes('{{')) return []
  const tokens: ExtractedToken[] = []
  const regex = new RegExp(BINDING_TOKEN_REGEX.source, 'g')
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      fullMatch: match[0],
      inner: match[1],
      start: match.index,
      end: match.index + match[0].length,
    })
  }
  return tokens
}

/**
 * Decodes only safe punctuation HTML entities that rich-text editors
 * (Tiptap, contentEditable) insert when serializing quotes or ampersands.
 */
function decodeSafeEntities(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
}

// ============================================================================
// TOKENIZER
// ============================================================================

type TokenType = 'IDENT' | 'NUMBER' | 'STRING' | 'DOT' | 'LPAREN' | 'RPAREN' | 'COMMA' | 'PIPE' | 'EOF'

interface Token {
  type: TokenType
  value: string
  pos: number
}

function tokenize(input: string): { tokens: Token[]; error?: string } {
  const tokens: Token[] = []
  let i = 0
  const len = input.length

  while (i < len) {
    const ch = input[i]

    if (/\s/.test(ch)) {
      i++
      continue
    }

    if (ch === '.') {
      tokens.push({ type: 'DOT', value: '.', pos: i++ })
      continue
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', pos: i++ })
      continue
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', pos: i++ })
      continue
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ',', pos: i++ })
      continue
    }
    if (ch === '|') {
      tokens.push({ type: 'PIPE', value: '|', pos: i++ })
      continue
    }

    // String literal ('...' or "...")
    if (ch === '"' || ch === "'") {
      const quote = ch
      const start = i
      i++
      let str = ''
      let closed = false
      while (i < len) {
        const c = input[i]
        if (c === '\\' && i + 1 < len) {
          const nextCh = input[i + 1]
          if (nextCh === 'n') str += '\n'
          else if (nextCh === 'r') str += '\r'
          else if (nextCh === 't') str += '\t'
          else str += nextCh
          i += 2
          continue
        }
        if (c === quote) {
          closed = true
          i++
          break
        }
        str += c
        i++
      }
      if (!closed) {
        return { tokens: [], error: `Unterminated string literal at position ${start}` }
      }
      tokens.push({ type: 'STRING', value: str, pos: start })
      continue
    }

    // Number literal (integer or decimal, optional leading minus)
    if (/[0-9]/.test(ch) || (ch === '-' && i + 1 < len && /[0-9]/.test(input[i + 1]))) {
      const start = i
      if (ch === '-') i++
      let hasDot = false
      while (i < len) {
        if (/[0-9]/.test(input[i])) {
          i++
        } else if (input[i] === '.' && !hasDot && i + 1 < len && /[0-9]/.test(input[i + 1])) {
          hasDot = true
          i++
        } else {
          break
        }
      }
      tokens.push({ type: 'NUMBER', value: input.slice(start, i), pos: start })
      continue
    }

    // Identifier: letters, digits, underscore, hyphen (not leading hyphen)
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i
      while (i < len && /[a-zA-Z0-9_-]/.test(input[i])) {
        i++
      }
      tokens.push({ type: 'IDENT', value: input.slice(start, i), pos: start })
      continue
    }

    return { tokens: [], error: `Unexpected character "${ch}" at position ${i}` }
  }

  tokens.push({ type: 'EOF', value: '', pos: len })
  return { tokens }
}

// ============================================================================
// RECURSIVE-DESCENT PARSER
// ============================================================================

/**
 * Parses either a bare expression (`rank(1).name`) or a wrapped expression (`{{rank(1).name}}`).
 */
export function parseBindingExpression(input: string): BindingValidationResult {
  if (!input || typeof input !== 'string') {
    return { valid: false, error: 'Expression cannot be empty' }
  }

  const trimmedOuter = input.trim()
  const innerRaw =
    trimmedOuter.startsWith('{{') && trimmedOuter.endsWith('}}')
      ? trimmedOuter.slice(2, -2).trim()
      : trimmedOuter

  if (!innerRaw) {
    return { valid: false, error: 'Expression cannot be empty' }
  }

  const normalized = decodeSafeEntities(innerRaw)
  const cached = getCachedValidation(normalized)
  if (cached) return cached

  const result = parseNormalizedExpression(normalized)
  setCachedValidation(normalized, result)
  return result
}

function parseNormalizedExpression(normalized: string): BindingValidationResult {
  const { tokens, error: tokErr } = tokenize(normalized)
  if (tokErr) return { valid: false, error: tokErr }

  let cursor = 0
  const peek = (): Token => tokens[cursor]
  const consume = (): Token => tokens[cursor++]

  const expect = (type: TokenType, label?: string): Token | null => {
    const tok = peek()
    if (tok.type !== type) return null
    return consume()
  }

  const parseArgs = (): { args: Array<string | number>; error?: string } => {
    if (!expect('LPAREN')) return { args: [], error: 'Expected "("' }
    const args: Array<string | number> = []
    if (peek().type !== 'RPAREN') {
      while (true) {
        const tok = peek()
        if (tok.type === 'STRING') {
          args.push(consume().value)
        } else if (tok.type === 'NUMBER') {
          const num = Number(consume().value)
          if (!Number.isFinite(num)) return { args: [], error: 'Invalid numeric argument' }
          args.push(num)
        } else if (tok.type === 'IDENT') {
          // Allow bare identifier as string arg (e.g. currency(USD))
          args.push(consume().value)
        } else {
          return { args: [], error: `Invalid argument token "${tok.value}"` }
        }
        if (peek().type === 'COMMA') {
          consume()
        } else {
          break
        }
      }
    }
    if (!expect('RPAREN')) return { args: [], error: 'Expected closing ")"' }
    return { args }
  }

  // 1. Optional leading dataset(...) scope
  let datasetScope: DatasetScope = { type: 'active' }
  const firstIdent = expect('IDENT')
  if (!firstIdent) {
    return { valid: false, error: 'Expression must start with a selector (e.g., rank(1), stats, chart)' }
  }

  let headIdent = firstIdent.value

  if (headIdent === 'dataset' && peek().type === 'LPAREN') {
    const parsedArgs = parseArgs()
    if (parsedArgs.error) return { valid: false, error: parsedArgs.error }
    if (parsedArgs.args.length !== 1) {
      return { valid: false, error: 'dataset(...) requires exactly 1 argument (1-based number or series name)' }
    }
    const dsArg = parsedArgs.args[0]
    if (typeof dsArg === 'number') {
      if (!Number.isInteger(dsArg) || dsArg < 1) {
        return { valid: false, error: 'dataset(k) requires a positive integer (1-based)' }
      }
      datasetScope = { type: 'number', value: dsArg }
    } else {
      datasetScope = { type: 'name', value: dsArg }
    }

    if (!expect('DOT')) {
      return { valid: false, error: 'Expected "." after dataset(...)' }
    }
    const nextIdent = expect('IDENT')
    if (!nextIdent) {
      return { valid: false, error: 'Expected selector or property after dataset(...).' }
    }
    headIdent = nextIdent.value

    // Allow dataset-level properties directly: dataset(1).label, dataset(1).unit, dataset(1).chartType
    if (
      peek().type !== 'LPAREN' &&
      headIdent !== 'stats' &&
      headIdent !== 'item'
    ) {
      const property = parsePropertyChain(headIdent)
      if (property.error) return { valid: false, error: property.error }
      const filters = parseFilters()
      if (filters.error) return { valid: false, error: filters.error }
      if (peek().type !== 'EOF') {
        return { valid: false, error: `Unexpected token "${peek().value}"` }
      }
      return {
        valid: true,
        ast: {
          raw: normalized,
          dataset: datasetScope,
          selector: { domain: 'dataset' },
          property: property.path,
          filters: filters.list,
        },
      }
    }
  }

  // Helper to parse remaining dot-separated property chain (e.g. `meta.subtitle`)
  function parsePropertyChain(initial?: string): { path: string; error?: string } {
    const parts: string[] = []
    if (initial) {
      parts.push(initial)
    } else {
      const p = expect('IDENT')
      if (!p) return { path: '', error: 'Expected property name after "."' }
      parts.push(p.value)
    }
    while (peek().type === 'DOT') {
      consume()
      const seg = expect('IDENT')
      if (!seg) return { path: '', error: 'Expected property segment after "."' }
      parts.push(seg.value)
    }
    if (parts.length > 4) {
      return { path: '', error: 'Property path depth exceeds maximum allowed (4 segments)' }
    }
    return { path: parts.join('.') }
  }

  function parseFilters(): { list: BindingFilter[]; error?: string } {
    const list: BindingFilter[] = []
    while (peek().type === 'PIPE') {
      consume()
      const fname = expect('IDENT')
      if (!fname) return { list: [], error: 'Expected filter name after "|"' }
      if (!VALID_FILTERS.has(fname.value as BindingFilterName)) {
        return { list: [], error: `Unknown filter "${fname.value}"` }
      }
      let args: Array<string | number> = []
      if (peek().type === 'LPAREN') {
        const parsed = parseArgs()
        if (parsed.error) return { list: [], error: parsed.error }
        args = parsed.args
      }
      list.push({ name: fname.value as BindingFilterName, args })
    }
    return { list }
  }

  // 2. Parse primary selector
  let selector: BindingSelector
  let propertyPath = ''

  if (headIdent === 'rank' || headIdent === 'rankAsc' || headIdent === 'display' || headIdent === 'point') {
    const parsed = parseArgs()
    if (parsed.error) return { valid: false, error: parsed.error }
    if (parsed.args.length !== 1 || typeof parsed.args[0] !== 'number' || !Number.isInteger(parsed.args[0]) || parsed.args[0] < 1) {
      return { valid: false, error: `${headIdent}(k) requires a positive integer (1-based)` }
    }
    selector = { domain: 'record', mode: headIdent, position: parsed.args[0] }
    if (!expect('DOT')) return { valid: false, error: `Expected "." and property after ${headIdent}(${parsed.args[0]})` }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'index') {
    const parsed = parseArgs()
    if (parsed.error) return { valid: false, error: parsed.error }
    if (parsed.args.length !== 1 || typeof parsed.args[0] !== 'number' || !Number.isInteger(parsed.args[0]) || parsed.args[0] < 0) {
      return { valid: false, error: 'index(i) requires a non-negative integer (0-based)' }
    }
    selector = { domain: 'record', mode: 'index', position: parsed.args[0] }
    if (!expect('DOT')) return { valid: false, error: `Expected "." and property after index(${parsed.args[0]})` }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'id') {
    const parsed = parseArgs()
    if (parsed.error) return { valid: false, error: parsed.error }
    if (parsed.args.length !== 1 || typeof parsed.args[0] !== 'string' || !parsed.args[0].trim()) {
      return { valid: false, error: 'id("...") requires a non-empty string ID' }
    }
    selector = { domain: 'record', mode: 'id', id: parsed.args[0].trim() }
    if (!expect('DOT')) return { valid: false, error: 'Expected "." and property after id(...)' }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'entity') {
    const parsed = parseArgs()
    if (parsed.error) return { valid: false, error: parsed.error }
    if (parsed.args.length !== 1 || typeof parsed.args[0] !== 'string' || !parsed.args[0].trim()) {
      return { valid: false, error: 'entity("...") requires a non-empty entity name' }
    }
    selector = { domain: 'record', mode: 'entity', name: parsed.args[0].trim() }
    if (!expect('DOT')) return { valid: false, error: 'Expected "." and property after entity(...)' }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'item') {
    selector = { domain: 'record', mode: 'item' }
    if (!expect('DOT')) return { valid: false, error: 'Expected "." and property after item' }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'stats') {
    selector = { domain: 'stats' }
    if (!expect('DOT')) return { valid: false, error: 'Expected "." and stat name after stats (e.g., stats.sum)' }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'chart') {
    selector = { domain: 'chart' }
    if (!expect('DOT')) return { valid: false, error: 'Expected "." and property after chart (e.g., chart.title)' }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'theme') {
    selector = { domain: 'theme' }
    if (!expect('DOT')) return { valid: false, error: 'Expected "." and token after theme (e.g., theme.primary)' }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'dataset') {
    selector = { domain: 'dataset' }
    if (!expect('DOT')) return { valid: false, error: 'Expected "." and property after dataset (e.g., dataset.label)' }
    const prop = parsePropertyChain()
    if (prop.error) return { valid: false, error: prop.error }
    propertyPath = prop.path
  } else if (headIdent === 'ai') {
    if (!expect('DOT')) return { valid: false, error: 'Expected "." after ai (e.g., ai.summary or ai.stat(1).value)' }
    const aiSub = expect('IDENT')
    if (!aiSub) return { valid: false, error: 'Expected property after ai.' }

    if (aiSub.value === 'stat' && peek().type === 'LPAREN') {
      const parsed = parseArgs()
      if (parsed.error) return { valid: false, error: parsed.error }
      if (parsed.args.length !== 1 || typeof parsed.args[0] !== 'number' || !Number.isInteger(parsed.args[0]) || parsed.args[0] < 1) {
        return { valid: false, error: 'ai.stat(k) requires a positive integer (1-based)' }
      }
      selector = { domain: 'ai', statPosition: parsed.args[0] }
      if (!expect('DOT')) return { valid: false, error: 'Expected "." and property after ai.stat(k) (e.g., .value or .label)' }
      const prop = parsePropertyChain()
      if (prop.error) return { valid: false, error: prop.error }
      propertyPath = prop.path
    } else if (aiSub.value === 'prompt' && peek().type === 'LPAREN') {
      const parsed = parseArgs()
      if (parsed.error) return { valid: false, error: parsed.error }
      if (parsed.args.length < 1 || parsed.args.length > 2) {
        return { valid: false, error: 'ai.prompt(...) accepts 1 or 2 arguments (prompt text, optional output type)' }
      }
      const promptArg = parsed.args[0]
      if (typeof promptArg !== 'string' || !promptArg.trim()) {
        return { valid: false, error: 'ai.prompt("...") requires a non-empty prompt string' }
      }
      let outputType: CustomAiOutputType | undefined
      if (parsed.args.length === 2) {
        const typeArg = String(parsed.args[1]).trim() as CustomAiOutputType
        if (!VALID_CUSTOM_AI_OUTPUT_TYPES.has(typeArg)) {
          return { valid: false, error: `Invalid ai.prompt output type "${typeArg}". Expected auto, text, html, or data` }
        }
        if (typeArg !== 'auto') {
          outputType = typeArg
        }
      }
      selector = {
        domain: 'ai',
        promptText: promptArg.trim(),
        ...(outputType ? { outputType } : {}),
      }
      // Allow optional trailing .text for ergonomics, otherwise no property required
      if (peek().type === 'DOT') {
        consume()
        const prop = parsePropertyChain()
        if (prop.error) return { valid: false, error: prop.error }
        propertyPath = prop.path
      } else {
        propertyPath = ''
      }
    } else {
      selector = { domain: 'ai' }
      const prop = parsePropertyChain(aiSub.value)
      if (prop.error) return { valid: false, error: prop.error }
      propertyPath = prop.path
    }
  } else {
    return {
      valid: false,
      error: `Unknown selector "${headIdent}". Supported: rank, rankAsc, display, point, index, id, entity, item, stats, chart, dataset, ai, theme`,
    }
  }

  // 3. Parse optional pipe filters
  const filters = parseFilters()
  if (filters.error) return { valid: false, error: filters.error }

  if (peek().type !== 'EOF') {
    return { valid: false, error: `Unexpected token "${peek().value}" at position ${peek().pos}` }
  }

  return {
    valid: true,
    ast: {
      raw: normalized,
      dataset: datasetScope,
      selector,
      property: propertyPath,
      filters: filters.list,
    },
  }
}

export function validateBindingExpression(expr: string): BindingValidationResult {
  return parseBindingExpression(expr)
}

// ============================================================================
// BI-DIRECTIONAL SERIALIZATION: DataBindingConfig <-> {{ ... }}
// ============================================================================

function quoteArg(val: string): string {
  const escaped = val
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
  return `"${escaped}"`
}

/** Converts `BindingFormatOptions` into ordered pipe filter clauses */
export function formatOptionsToFilters(format?: BindingFormatOptions): BindingFilter[] {
  if (!format) return []
  const filters: BindingFilter[] = []

  if (format.numberFormat && format.numberFormat !== 'auto' && format.numberFormat !== 'raw') {
    if (format.numberFormat === 'currency') {
      const args: Array<string | number> = [format.currency || 'USD']
      if (typeof format.decimals === 'number') args.push(format.decimals)
      filters.push({ name: 'currency', args })
    } else if (format.numberFormat === 'compact') {
      filters.push({
        name: 'compact',
        args: typeof format.decimals === 'number' ? [format.decimals] : [],
      })
    } else if (format.numberFormat === 'number') {
      filters.push({
        name: 'number',
        args: typeof format.decimals === 'number' ? [format.decimals] : [],
      })
    } else if (format.numberFormat === 'percent') {
      filters.push({
        name: 'percent',
        args: typeof format.decimals === 'number' ? [format.decimals] : [],
      })
    } else if (format.numberFormat === 'autoUnit') {
      filters.push({
        name: 'autoUnit',
        args: typeof format.decimals === 'number' ? [format.decimals] : [],
      })
    } else if (format.numberFormat === 'smartScale') {
      filters.push({
        name: 'smartScale',
        args: typeof format.decimals === 'number' ? [format.decimals] : [],
      })
    } else if (format.numberFormat === 'smartScaleLong') {
      filters.push({
        name: 'smartScaleLong',
        args: typeof format.decimals === 'number' ? [format.decimals] : [],
      })
    } else if (format.numberFormat === 'signed') {
      filters.push({
        name: 'signed',
        args: typeof format.decimals === 'number' ? [format.decimals] : [],
      })
    }
  } else if (typeof format.decimals === 'number') {
    filters.push({ name: 'number', args: [format.decimals] })
  }

  if (Array.isArray(format.clamp) && format.clamp.length === 2) {
    filters.push({ name: 'clamp', args: [format.clamp[0], format.clamp[1]] })
  }

  if (typeof format.alpha === 'number' && Number.isFinite(format.alpha)) {
    filters.push({ name: 'alpha', args: [format.alpha] })
  }

  if (format.contrastText) {
    filters.push({ name: 'contrastText', args: [] })
  }

  if (format.textTransform && format.textTransform !== 'none') {
    filters.push({ name: format.textTransform, args: [] })
  }

  if (typeof format.truncate === 'number' && format.truncate > 0) {
    filters.push({ name: 'truncate', args: [format.truncate] })
  }

  if (format.prefix) {
    filters.push({ name: 'prefix', args: [format.prefix] })
  }

  if (format.suffix) {
    filters.push({ name: 'suffix', args: [format.suffix] })
  }

  if (format.fallback !== undefined && format.fallback !== '') {
    filters.push({ name: 'fallback', args: [format.fallback] })
  }

  return filters
}

/** Serialize an AST (dataset scope + selector + property + filters) back into canonical `{{ ... }}` syntax */
export function astToExpression(ast: Pick<ParsedBindingExpression, 'dataset' | 'selector' | 'property' | 'filters'>): string {
  let prefix = ''
  if (ast.dataset && ast.dataset.type !== 'active') {
    if (ast.dataset.type === 'number') {
      prefix = `dataset(${ast.dataset.value}).`
    } else {
      prefix = `dataset(${quoteArg(ast.dataset.value)}).`
    }
  }

  let selectorStr = ''
  const sel = ast.selector
  if (sel.domain === 'record') {
    switch (sel.mode) {
      case 'rank':
      case 'rankAsc':
      case 'display':
      case 'point':
      case 'index':
        selectorStr = `${sel.mode}(${sel.position})`
        break
      case 'id':
        selectorStr = `id(${quoteArg(sel.id)})`
        break
      case 'entity':
        selectorStr = `entity(${quoteArg(sel.name)})`
        break
      case 'item':
        selectorStr = 'item'
        break
    }
  } else if (sel.domain === 'stats') {
    selectorStr = 'stats'
  } else if (sel.domain === 'chart') {
    selectorStr = 'chart'
    prefix = '' // chart is global
  } else if (sel.domain === 'theme') {
    selectorStr = 'theme'
    prefix = '' // theme is global
  } else if (sel.domain === 'dataset') {
    selectorStr = prefix ? '' : 'dataset'
  } else if (sel.domain === 'ai') {
    prefix = '' // ai is global
    if (sel.promptText !== undefined) {
      const args =
        sel.outputType && sel.outputType !== 'auto'
          ? `${quoteArg(sel.promptText)}, ${quoteArg(sel.outputType)}`
          : quoteArg(sel.promptText)
      selectorStr = `ai.prompt(${args})`
    } else {
      selectorStr = sel.statPosition ? `ai.stat(${sel.statPosition})` : 'ai'
    }
  }

  const base = ast.property
    ? (selectorStr ? `${prefix}${selectorStr}.${ast.property}` : `${prefix}${ast.property}`)
    : `${prefix}${selectorStr}`

  if (!ast.filters || ast.filters.length === 0) {
    return `{{${base}}}`
  }

  const filterStr = ast.filters
    .map((f) => {
      if (f.args.length === 0) return f.name
      const argsStr = f.args.map((a) => (typeof a === 'string' ? quoteArg(a) : String(a))).join(', ')
      return `${f.name}(${argsStr})`
    })
    .join(' | ')

  return `{{${base} | ${filterStr}}}`
}

/** Converts a structured `DataBindingConfig` into its canonical `{{ ... }}` expression */
export function configToExpression(config: DataBindingConfig): string {
  return astToExpression({
    dataset: config.dataset || { type: 'active' },
    selector: config.selector,
    property: config.property,
    filters: formatOptionsToFilters(config.format),
  })
}

/** Converts a `{{ ... }}` expression back into a structured `DataBindingConfig` */
export function expressionToConfig(expr: string): DataBindingConfig | null {
  const parsed = parseBindingExpression(expr)
  if (!parsed.valid || !parsed.ast) return null

  const { dataset, selector, property, filters } = parsed.ast
  const format: BindingFormatOptions = {}

  for (const f of filters) {
    switch (f.name) {
      case 'prefix':
        if (typeof f.args[0] === 'string') format.prefix = f.args[0]
        break
      case 'suffix':
        if (typeof f.args[0] === 'string') format.suffix = f.args[0]
        break
      case 'fallback':
        if (f.args[0] !== undefined) format.fallback = String(f.args[0])
        break
      case 'number':
        format.numberFormat = 'number'
        if (typeof f.args[0] === 'number') format.decimals = f.args[0]
        break
      case 'compact':
        format.numberFormat = 'compact'
        if (typeof f.args[0] === 'number') format.decimals = f.args[0]
        break
      case 'currency':
        format.numberFormat = 'currency'
        if (typeof f.args[0] === 'string') format.currency = f.args[0]
        if (typeof f.args[1] === 'number') format.decimals = f.args[1]
        break
      case 'percent':
        format.numberFormat = 'percent'
        if (typeof f.args[0] === 'number') format.decimals = f.args[0]
        break
      case 'autoUnit':
        format.numberFormat = 'autoUnit'
        if (typeof f.args[0] === 'number') format.decimals = f.args[0]
        break
      case 'smartScale':
        format.numberFormat = 'smartScale'
        if (typeof f.args[0] === 'number') format.decimals = f.args[0]
        break
      case 'smartScaleLong':
        format.numberFormat = 'smartScaleLong'
        if (typeof f.args[0] === 'number') format.decimals = f.args[0]
        break
      case 'signed':
        format.numberFormat = 'signed'
        if (typeof f.args[0] === 'number') format.decimals = f.args[0]
        break
      case 'alpha':
        format.alpha = typeof f.args[0] === 'number' ? f.args[0] : 0.12
        break
      case 'contrastText':
        format.contrastText = true
        break
      case 'clamp':
        if (typeof f.args[0] === 'number' && typeof f.args[1] === 'number') {
          format.clamp = [f.args[0], f.args[1]]
        }
        break
      case 'upper':
      case 'lower':
      case 'title':
        format.textTransform = f.name
        break
      case 'truncate':
        if (typeof f.args[0] === 'number') format.truncate = f.args[0]
        break
    }
  }

  return {
    version: 1,
    dataset,
    selector,
    property,
    ...(Object.keys(format).length > 0 ? { format } : {}),
  }
}

/**
 * Utility for "Duplicate & Increment Rank / Position":
 * Shifts any 1-based positional selector (`rank(k)`, `rankAsc(k)`, `display(k)`, `point(k)`)
 * by `delta` inside a template string, serializing directly from the parsed AST so
 * arbitrary chained filters (like `| alpha(0.12)` or `| autoUnit`) stay 100% lossless.
 */
export function incrementBindingPositionInText(text: string, delta: number): string {
  if (!hasBindingTokens(text) || delta === 0) return text
  return text.replace(new RegExp(BINDING_TOKEN_REGEX.source, 'g'), (full, inner) => {
    const parsed = parseBindingExpression(inner)
    if (!parsed.valid || !parsed.ast) return full
    const sel = parsed.ast.selector
    if (sel.domain === 'record' && (sel.mode === 'rank' || sel.mode === 'rankAsc' || sel.mode === 'display' || sel.mode === 'point')) {
      const nextPos = Math.max(1, sel.position + delta)
      return astToExpression({
        dataset: parsed.ast.dataset,
        selector: { domain: 'record', mode: sel.mode, position: nextPos },
        property: parsed.ast.property,
        filters: parsed.ast.filters,
      })
    }
    return full
  })
}

export function incrementBindingConfigPosition(config: DataBindingConfig, delta: number): DataBindingConfig {
  const sel = config.selector
  if (sel.domain === 'record' && (sel.mode === 'rank' || sel.mode === 'rankAsc' || sel.mode === 'display' || sel.mode === 'point')) {
    return {
      ...config,
      selector: {
        ...sel,
        position: Math.max(1, sel.position + delta),
      },
    }
  }
  return { ...config }
}
