/**
 * Sandboxed expression & callback interpreter for chart label formatters,
 * conditional formatting rules, and Chart.js tick callbacks.
 *
 * Replaces dynamic `new Function(...)` execution (`C4`) while preserving support
 * for saved callback strings (`function(value) { ... }`, `(v) => ...`, or
 * inline statements referencing `value` / `text`).
 */

type TokenType =
  | 'number'
  | 'string'
  | 'ident'
  | 'op'
  | 'punct'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

const MAX_CODE_LENGTH = 2000;
const MAX_EXECUTION_STEPS = 500;
const MAX_AST_DEPTH = 16;

const BLOCKED_PROPS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', '&&', '||', '??', '=>', '+=', '-=', '*=', '/=']);
const THREE_CHAR_OPS = new Set(['===', '!==']);

function tokenizeCallback(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Comments
    if (ch === '/' && input[i + 1] === '/') {
      while (i < input.length && input[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && input[i + 1] === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] || ''))) {
      const start = i;
      while (i < input.length && /[0-9._eE+-]/.test(input[i])) {
        if ((input[i] === '+' || input[i] === '-') && input[i - 1] !== 'e' && input[i - 1] !== 'E') {
          break;
        }
        i++;
      }
      tokens.push({ type: 'number', value: input.slice(start, i) });
      continue;
    }

    // Strings & simple template literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      i++;
      let out = '';
      if (quote === '`') {
        // Expand simple `${expr}` segments cleanly by rewriting into binary `+` expressions
        const parts: Token[] = [];
        let seg = '';
        while (i < input.length && input[i] !== '`') {
          if (input[i] === '\\' && i + 1 < input.length) {
            const esc = input[i + 1];
            seg += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
            i += 2;
            continue;
          }
          if (input[i] === '$' && input[i + 1] === '{') {
            parts.push({ type: 'string', value: seg });
            seg = '';
            i += 2;
            let depth = 1;
            const exprStart = i;
            while (i < input.length && depth > 0) {
              if (input[i] === '{') depth++;
              else if (input[i] === '}') depth--;
              if (depth > 0) i++;
            }
            const inner = input.slice(exprStart, i);
            i++; // consume closing '}'
            parts.push({ type: 'punct', value: '(' });
            parts.push(...tokenizeCallback(inner).slice(0, -1));
            parts.push({ type: 'punct', value: ')' });
            continue;
          }
          seg += input[i++];
        }
        if (input[i] !== '`') throw new Error('Unterminated template literal');
        i++;
        parts.push({ type: 'string', value: seg });
        tokens.push({ type: 'punct', value: '(' });
        // Join alternating string / paren chunks cleanly with '+'
        const joined: Token[] = [];
        let chunkIdx = 0;
        let k = 0;
        while (k < parts.length) {
          if (chunkIdx > 0) joined.push({ type: 'op', value: '+' });
          if (parts[k].type === 'punct' && parts[k].value === '(') {
            let d = 0;
            while (k < parts.length) {
              if (parts[k].type === 'punct' && parts[k].value === '(') d++;
              else if (parts[k].type === 'punct' && parts[k].value === ')') d--;
              joined.push(parts[k]);
              k++;
              if (d === 0) break;
            }
          } else {
            joined.push(parts[k]);
            k++;
          }
          chunkIdx++;
        }
        tokens.push(...joined, { type: 'punct', value: ')' });
        continue;
      }

      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          const esc = input[i + 1];
          out += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          i += 2;
        } else {
          out += input[i++];
        }
      }
      if (input[i] !== quote) throw new Error('Unterminated string literal');
      i++;
      tokens.push({ type: 'string', value: out });
      continue;
    }

    // Identifiers & keywords
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z0-9_$]/.test(input[i])) i++;
      tokens.push({ type: 'ident', value: input.slice(start, i) });
      continue;
    }

    // Three / two / one char operators
    const three = input.slice(i, i + 3);
    if (THREE_CHAR_OPS.has(three)) {
      tokens.push({ type: 'op', value: three });
      i += 3;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    if ('+-*/%<>!?:='.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if ('(){}[];,.'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unsupported token '${ch}'`);
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

class ReturnSignal {
  constructor(public readonly value: any) {}
}

class SafeInterpreter {
  private pos = 0;
  private steps = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly scope: Record<string, any>
  ) {}

  private tick() {
    if (++this.steps > MAX_EXECUTION_STEPS) {
      throw new Error('Callback execution limit exceeded');
    }
  }

  private peek(): Token {
    return this.tokens[this.pos] || { type: 'eof', value: '' };
  }

  private next(): Token {
    const t = this.peek();
    if (t.type !== 'eof') this.pos++;
    return t;
  }

  private match(type: TokenType, value?: string): boolean {
    const t = this.peek();
    if (t.type === type && (value === undefined || t.value === value)) {
      this.pos++;
      return true;
    }
    return false;
  }

  private expect(type: TokenType, value?: string): Token {
    const t = this.peek();
    if (t.type === type && (value === undefined || t.value === value)) {
      this.pos++;
      return t;
    }
    throw new Error(`Expected ${value || type}, got '${t.value}'`);
  }

  runStatements(): { returned: boolean; value: any } {
    try {
      while (this.peek().type !== 'eof') {
        this.execStatement(0);
      }
      return { returned: false, value: undefined };
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        return { returned: true, value: sig.value };
      }
      throw sig;
    }
  }

  private execBlock(depth: number) {
    if (depth > MAX_AST_DEPTH) throw new Error('Nesting depth exceeded');
    this.expect('punct', '{');
    while (this.peek().type !== 'eof' && !(this.peek().type === 'punct' && this.peek().value === '}')) {
      this.execStatement(depth + 1);
    }
    this.expect('punct', '}');
  }

  private execStatement(depth: number) {
    if (depth > MAX_AST_DEPTH) throw new Error('Nesting depth exceeded');
    this.tick();

    while (this.match('punct', ';')) {
      // skip empty statements
    }
    const t = this.peek();
    if (t.type === 'eof' || (t.type === 'punct' && t.value === '}')) return;

    if (t.type === 'string' && t.value === 'use strict') {
      this.next();
      this.match('punct', ';');
      return;
    }

    if (t.type === 'punct' && t.value === '{') {
      this.execBlock(depth + 1);
      return;
    }

    if (t.type === 'ident' && t.value === 'return') {
      this.next();
      if (this.peek().type === 'punct' && (this.peek().value === ';' || this.peek().value === '}')) {
        this.match('punct', ';');
        throw new ReturnSignal(undefined);
      }
      const val = this.evalExpression(depth + 1);
      this.match('punct', ';');
      throw new ReturnSignal(val);
    }

    if (t.type === 'ident' && (t.value === 'const' || t.value === 'let' || t.value === 'var')) {
      this.next();
      const name = this.expect('ident').value;
      if (BLOCKED_PROPS.has(name)) throw new Error('Disallowed identifier');
      let val: any = undefined;
      if (this.match('op', '=')) {
        val = this.evalExpression(depth + 1);
      }
      this.scope[name] = val;
      this.match('punct', ';');
      return;
    }

    if (t.type === 'ident' && t.value === 'if') {
      this.next();
      this.expect('punct', '(');
      const cond = this.evalExpression(depth + 1);
      this.expect('punct', ')');
      if (cond) {
        this.execStatement(depth + 1);
        if (this.peek().type === 'ident' && this.peek().value === 'else') {
          this.next();
          this.skipStatement();
        }
      } else {
        this.skipStatement();
        if (this.peek().type === 'ident' && this.peek().value === 'else') {
          this.next();
          this.execStatement(depth + 1);
        }
      }
      return;
    }

    // Expression statement (e.g., assignment `text = value + '%';`)
    this.evalExpression(depth + 1);
    this.match('punct', ';');
  }

  private skipStatement() {
    this.tick();
    while (this.match('punct', ';')) {}
    if (this.peek().type === 'eof') return;
    if (this.peek().type === 'punct' && this.peek().value === '{') {
      this.next();
      let depth = 1;
      while (this.peek().type !== 'eof' && depth > 0) {
        const cur = this.next();
        if (cur.type === 'punct' && cur.value === '{') depth++;
        else if (cur.type === 'punct' && cur.value === '}') depth--;
      }
      return;
    }
    if (this.peek().type === 'ident' && this.peek().value === 'if') {
      this.next();
      if (this.match('punct', '(')) {
        let p = 1;
        while (this.peek().type !== 'eof' && p > 0) {
          const c = this.next();
          if (c.type === 'punct' && c.value === '(') p++;
          else if (c.type === 'punct' && c.value === ')') p--;
        }
      }
      this.skipStatement();
      if (this.peek().type === 'ident' && this.peek().value === 'else') {
        this.next();
        this.skipStatement();
      }
      return;
    }
    let parens = 0;
    let braces = 0;
    let brackets = 0;
    while (this.peek().type !== 'eof') {
      const c = this.peek();
      if (parens === 0 && braces === 0 && brackets === 0 && c.type === 'punct' && (c.value === ';' || c.value === '}')) {
        if (c.value === ';') this.next();
        break;
      }
      this.next();
      if (c.type === 'punct' && c.value === '(') parens++;
      else if (c.type === 'punct' && c.value === ')') parens--;
      else if (c.type === 'punct' && c.value === '{') braces++;
      else if (c.type === 'punct' && c.value === '}') braces--;
      else if (c.type === 'punct' && c.value === '[') brackets++;
      else if (c.type === 'punct' && c.value === ']') brackets--;
    }
  }

  private evalExpression(depth: number): any {
    if (depth > MAX_AST_DEPTH) throw new Error('Expression depth exceeded');
    return this.evalAssignment(depth);
  }

  private evalAssignment(depth: number): any {
    // Check simple variable assignment `ident (=|+=|-=|*=|/=) expr`
    const cur = this.peek();
    const nxt = this.tokens[this.pos + 1];
    if (cur.type === 'ident' && !BLOCKED_PROPS.has(cur.value) && nxt && nxt.type === 'op' && ['=', '+=', '-=', '*=', '/='].includes(nxt.value)) {
      this.next();
      const op = this.next().value;
      const rhs = this.evalAssignment(depth + 1);
      if (op === '=') this.scope[cur.value] = rhs;
      else if (op === '+=') this.scope[cur.value] = this.scope[cur.value] + rhs;
      else if (op === '-=') this.scope[cur.value] = Number(this.scope[cur.value]) - Number(rhs);
      else if (op === '*=') this.scope[cur.value] = Number(this.scope[cur.value]) * Number(rhs);
      else if (op === '/=') this.scope[cur.value] = Number(this.scope[cur.value]) / Number(rhs);
      return this.scope[cur.value];
    }
    return this.evalTernary(depth);
  }

  private evalTernary(depth: number): any {
    const cond = this.evalNullish(depth);
    if (this.match('op', '?')) {
      if (cond) {
        const yes = this.evalExpression(depth + 1);
        this.expect('op', ':');
        this.skipExprUntil(new Set([';', ',', ')', '}', ']']));
        return yes;
      } else {
        this.skipExprUntil(new Set([':']));
        this.expect('op', ':');
        return this.evalExpression(depth + 1);
      }
    }
    return cond;
  }

  private skipExprUntil(stops: Set<string>) {
    let p = 0;
    let b = 0;
    let k = 0;
    while (this.peek().type !== 'eof') {
      const c = this.peek();
      if (p === 0 && b === 0 && k === 0 && (stops.has(c.value))) break;
      this.next();
      if (c.type === 'punct' && c.value === '(') p++;
      else if (c.type === 'punct' && c.value === ')') p--;
      else if (c.type === 'punct' && c.value === '{') b++;
      else if (c.type === 'punct' && c.value === '}') b--;
      else if (c.type === 'punct' && c.value === '[') k++;
      else if (c.type === 'punct' && c.value === ']') k--;
    }
  }

  private evalNullish(depth: number): any {
    let left = this.evalOr(depth);
    while (this.match('op', '??')) {
      const right = this.evalOr(depth);
      left = left !== null && left !== undefined ? left : right;
    }
    return left;
  }

  private evalOr(depth: number): any {
    let left = this.evalAnd(depth);
    while (this.match('op', '||')) {
      if (left) {
        this.skipExprUntil(new Set([';', ',', ')', '}', ']', ':', '??']));
      } else {
        left = this.evalAnd(depth);
      }
    }
    return left;
  }

  private evalAnd(depth: number): any {
    let left = this.evalEquality(depth);
    while (this.match('op', '&&')) {
      if (!left) {
        this.skipExprUntil(new Set([';', ',', ')', '}', ']', ':', '||', '??']));
      } else {
        left = this.evalEquality(depth);
      }
    }
    return left;
  }

  private evalEquality(depth: number): any {
    let left = this.evalComparison(depth);
    while (this.peek().type === 'op' && ['===', '!==', '==', '!='].includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.evalComparison(depth);
      if (op === '===') left = left === right;
      else if (op === '!==') left = left !== right;
      else if (op === '==') left = left == right; // eslint-disable-line eqeqeq
      else left = left != right; // eslint-disable-line eqeqeq
    }
    return left;
  }

  private evalComparison(depth: number): any {
    let left = this.evalAdditive(depth);
    while (this.peek().type === 'op' && ['<', '<=', '>', '>='].includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.evalAdditive(depth);
      if (op === '<') left = left < right;
      else if (op === '<=') left = left <= right;
      else if (op === '>') left = left > right;
      else left = left >= right;
    }
    return left;
  }

  private evalAdditive(depth: number): any {
    let left = this.evalMultiplicative(depth);
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      const right = this.evalMultiplicative(depth);
      left = op === '+' ? left + right : Number(left) - Number(right);
    }
    return left;
  }

  private evalMultiplicative(depth: number): any {
    let left = this.evalUnary(depth);
    while (this.peek().type === 'op' && ['*', '/', '%'].includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.evalUnary(depth);
      if (op === '*') left = Number(left) * Number(right);
      else if (op === '/') left = Number(left) / Number(right);
      else left = Number(left) % Number(right);
    }
    return left;
  }

  private evalUnary(depth: number): any {
    if (this.match('op', '!')) return !this.evalUnary(depth);
    if (this.match('op', '-')) return -Number(this.evalUnary(depth));
    if (this.match('op', '+')) return +Number(this.evalUnary(depth));
    if (this.peek().type === 'ident' && this.peek().value === 'typeof') {
      this.next();
      return typeof this.evalUnary(depth);
    }
    return this.evalPostfix(depth);
  }

  private evalPostfix(depth: number): any {
    let cur = this.evalPrimary(depth);

    while (true) {
      this.tick();
      if (this.match('punct', '.')) {
        const prop = this.expect('ident').value;
        if (BLOCKED_PROPS.has(prop)) {
          cur = undefined;
          continue;
        }
        if (this.match('punct', '(')) {
          const args = this.readArgs(depth + 1);
          cur = callSafeMethod(cur, prop, args);
        } else {
          cur = readSafeProperty(cur, prop);
        }
        continue;
      }

      if (this.match('punct', '[')) {
        const idx = this.evalExpression(depth + 1);
        this.expect('punct', ']');
        if (typeof idx === 'string' && BLOCKED_PROPS.has(idx)) {
          cur = undefined;
          continue;
        }
        if (this.match('punct', '(')) {
          const args = this.readArgs(depth + 1);
          cur = callSafeMethod(cur, String(idx), args);
        } else if (cur !== null && cur !== undefined && (Array.isArray(cur) || typeof cur === 'object' || typeof cur === 'string')) {
          if (typeof idx === 'number' || Object.prototype.hasOwnProperty.call(cur, String(idx))) {
            cur = (cur as any)[idx];
          } else if (idx === 'length' && (typeof cur === 'string' || Array.isArray(cur))) {
            cur = cur.length;
          } else {
            cur = undefined;
          }
        } else {
          cur = undefined;
        }
        continue;
      }

      if (this.match('punct', '(')) {
        const args = this.readArgs(depth + 1);
        cur = typeof cur === 'function' ? cur(...args) : undefined;
        continue;
      }

      break;
    }

    return cur;
  }

  private readArgs(depth: number): any[] {
    const args: any[] = [];
    while (this.peek().type !== 'eof' && !(this.peek().type === 'punct' && this.peek().value === ')')) {
      args.push(this.evalExpression(depth + 1));
      if (!this.match('punct', ',')) break;
    }
    this.expect('punct', ')');
    return args;
  }

  private evalPrimary(depth: number): any {
    const t = this.peek();

    if (t.type === 'number') {
      this.next();
      return Number(t.value.replace(/_/g, ''));
    }
    if (t.type === 'string') {
      this.next();
      return t.value;
    }
    if (t.type === 'punct' && t.value === '(') {
      this.next();
      const val = this.evalExpression(depth + 1);
      this.expect('punct', ')');
      return val;
    }
    if (t.type === 'punct' && t.value === '[') {
      this.next();
      const arr: any[] = [];
      while (this.peek().type !== 'eof' && !(this.peek().type === 'punct' && this.peek().value === ']')) {
        arr.push(this.evalExpression(depth + 1));
        if (!this.match('punct', ',')) break;
      }
      this.expect('punct', ']');
      return arr;
    }
    if (t.type === 'punct' && t.value === '{') {
      this.next();
      const obj: Record<string, any> = {};
      while (this.peek().type !== 'eof' && !(this.peek().type === 'punct' && this.peek().value === '}')) {
        let key: string;
        if (this.peek().type === 'string' || this.peek().type === 'ident' || this.peek().type === 'number') {
          key = this.next().value;
        } else {
          throw new Error(`Invalid object key '${this.peek().value}'`);
        }
        if (BLOCKED_PROPS.has(key)) throw new Error('Disallowed property key');
        if (this.match('op', ':')) {
          obj[key] = this.evalExpression(depth + 1);
        } else {
          obj[key] = Object.prototype.hasOwnProperty.call(this.scope, key) ? this.scope[key] : undefined;
        }
        if (!this.match('punct', ',')) break;
      }
      this.expect('punct', '}');
      return obj;
    }
    if (t.type === 'ident') {
      this.next();
      switch (t.value) {
        case 'true': return true;
        case 'false': return false;
        case 'null': return null;
        case 'undefined': return undefined;
        case 'NaN': return NaN;
        case 'Infinity': return Infinity;
        case 'Math': return SAFE_MATH;
        case 'Number': return (v: any) => Number(v);
        case 'String': return (v: any) => String(v);
        case 'Boolean': return (v: any) => Boolean(v);
        case 'parseInt': return (v: any, r?: any) => parseInt(String(v), r ?? 10);
        case 'parseFloat': return (v: any) => parseFloat(String(v));
        case 'isNaN': return (v: any) => Number.isNaN(Number(v));
        case 'isFinite': return (v: any) => Number.isFinite(Number(v));
        default:
          if (BLOCKED_PROPS.has(t.value)) return undefined;
          return Object.prototype.hasOwnProperty.call(this.scope, t.value) ? this.scope[t.value] : undefined;
      }
    }

    throw new Error(`Unexpected token '${t.value}'`);
  }
}

const SAFE_MATH = Object.freeze({
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  sqrt: Math.sqrt,
  trunc: Math.trunc,
  PI: Math.PI,
});

function readSafeProperty(target: any, prop: string): any {
  if (target === null || target === undefined || BLOCKED_PROPS.has(prop)) return undefined;
  if (typeof target === 'string' && prop === 'length') return target.length;
  if (Array.isArray(target) && prop === 'length') return target.length;
  if (typeof target === 'object' && Object.prototype.hasOwnProperty.call(target, prop)) {
    return target[prop];
  }
  return undefined;
}

function callSafeMethod(target: any, method: string, args: any[]): any {
  if (target === null || target === undefined || BLOCKED_PROPS.has(method)) return undefined;

  if (target === SAFE_MATH && Object.prototype.hasOwnProperty.call(SAFE_MATH, method)) {
    const fn = (SAFE_MATH as any)[method];
    return typeof fn === 'function' ? fn(...args) : undefined;
  }

  if (typeof target === 'number') {
    switch (method) {
      case 'toFixed': return target.toFixed(Math.min(20, Math.max(0, Number(args[0]) || 0)));
      case 'toLocaleString': return target.toLocaleString(typeof args[0] === 'string' ? args[0] : undefined);
      case 'toString': return target.toString();
      case 'toPrecision': return args[0] !== undefined ? target.toPrecision(Math.min(21, Math.max(1, Number(args[0]) || 1))) : target.toPrecision();
      case 'toExponential': return args[0] !== undefined ? target.toExponential(Math.min(20, Math.max(0, Number(args[0]) || 0))) : target.toExponential();
      default: return undefined;
    }
  }

  if (typeof target === 'string') {
    switch (method) {
      case 'toString': return target;
      case 'trim': return target.trim();
      case 'toUpperCase': return target.toUpperCase();
      case 'toLowerCase': return target.toLowerCase();
      case 'slice': return target.slice(args[0], args[1]);
      case 'substring': return target.substring(args[0], args[1]);
      case 'includes': return target.includes(String(args[0] ?? ''));
      case 'startsWith': return target.startsWith(String(args[0] ?? ''));
      case 'endsWith': return target.endsWith(String(args[0] ?? ''));
      case 'split': return target.split(String(args[0] ?? ''));
      case 'padStart': return target.padStart(Math.min(100, Number(args[0]) || 0), args[1] !== undefined ? String(args[1]) : ' ');
      case 'padEnd': return target.padEnd(Math.min(100, Number(args[0]) || 0), args[1] !== undefined ? String(args[1]) : ' ');
      case 'replace':
        if (typeof args[0] === 'string') {
          return target.replace(args[0], String(args[1] ?? ''));
        }
        return target;
      default: return undefined;
    }
  }

  if (Array.isArray(target)) {
    switch (method) {
      case 'join': return target.join(args[0] !== undefined ? String(args[0]) : ',');
      case 'includes': return target.includes(args[0]);
      case 'slice': return target.slice(args[0], args[1]);
      case 'indexOf': return target.indexOf(args[0]);
      default: return undefined;
    }
  }

  return undefined;
}

function unwrapFunctionSyntax(code: string): { params: string[]; body: string; isArrowExpr: boolean } {
  const trimmed = code.trim();

  // `function(a, b) { ... }` or `function name(a, b) { ... }`
  const fnMatch = trimmed.match(/^function(?:\s+[a-zA-Z_$][a-zA-Z0-9_$]*)?\s*\(([^)]*)\)\s*\{([\s\S]*)\}\s*;?$/);
  if (fnMatch) {
    const params = fnMatch[1]
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    return { params, body: fnMatch[2], isArrowExpr: false };
  }

  // `(a, b) => { ... }` or `a => { ... }` or `(a) => expr`
  const arrowMatch = trimmed.match(/^(?:\(([^)]*)\)|([a-zA-Z_$][a-zA-Z0-9_$]*))\s*=>\s*([\s\S]+)$/);
  if (arrowMatch) {
    const rawParams = arrowMatch[1] !== undefined ? arrowMatch[1] : arrowMatch[2] || '';
    const params = rawParams
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const rhs = arrowMatch[3].trim();
    if (rhs.startsWith('{') && rhs.endsWith('}')) {
      return { params, body: rhs.slice(1, -1), isArrowExpr: false };
    }
    return { params, body: `return (${rhs});`, isArrowExpr: true };
  }

  return { params: [], body: trimmed, isArrowExpr: false };
}

export function evaluateSandboxedFormatter(
  code: string,
  value: any,
  text: string
): any {
  if (!code || typeof code !== 'string' || code.length > MAX_CODE_LENGTH) return undefined;
  const trimmed = code.trim();
  if (!trimmed) return undefined;

  try {
    const { params, body } = unwrapFunctionSyntax(trimmed);
    const scope: Record<string, any> = {
      value,
      text,
      val: value,
      v: value,
    };
    if (params[0] && !BLOCKED_PROPS.has(params[0])) scope[params[0]] = value;
    if (params[1] && !BLOCKED_PROPS.has(params[1])) scope[params[1]] = text;

    const tokens = tokenizeCallback(body);
    const res = new SafeInterpreter(tokens, scope).runStatements();
    return res.returned ? res.value : scope.text;
  } catch {
    return undefined;
  }
}

export function compileSandboxedChartCallback(code: string): ((...args: any[]) => any) | undefined {
  if (!code || typeof code !== 'string' || code.length > MAX_CODE_LENGTH) return undefined;
  const trimmed = code.trim();
  if (!trimmed) return undefined;

  try {
    const { params, body } = unwrapFunctionSyntax(trimmed);
    const tokens = tokenizeCallback(body);
    return (...args: any[]) => {
      try {
        const scope: Record<string, any> = {
          value: args[0],
          val: args[0],
          v: args[0],
          index: args[1],
          values: args[2],
          context: args[0],
        };
        params.forEach((p, idx) => {
          if (p && !BLOCKED_PROPS.has(p)) scope[p] = args[idx];
        });
        const res = new SafeInterpreter(tokens, scope).runStatements();
        return res.value;
      } catch {
        return undefined;
      }
    };
  } catch {
    return undefined;
  }
}
