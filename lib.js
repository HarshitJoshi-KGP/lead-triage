// Rules with no database, network or clock, so test.js can check them directly.
import crypto from 'node:crypto';
import net from 'node:net';
import { z } from 'zod';

export const FREE = new Set(['gmail.com','googlemail.com','yahoo.com','yahoo.in','outlook.com','hotmail.com','live.com','icloud.com','aol.com','proton.me','protonmail.com','rediffmail.com','gmx.com','zoho.com','mail.com','yandex.com']);

// SSRF guard: addresses the server must never call
export function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const l = ip.toLowerCase();
  if (l.startsWith('::ffff:')) { // IPv4 inside IPv6, written as 127.0.0.1 or as 7f00:1
    const v4 = l.slice(7);
    if (net.isIPv4(v4)) return isPrivate(v4);
    const [hi, lo] = v4.split(':').map(h => parseInt(h, 16));
    return isPrivate([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
  }
  return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
}

// What the LLM must return
export const nn = z.union([z.string(), z.number()]).nullable().transform(v => (v == null ? null : String(v)));
export const ExtractSchema = z.object({
  contact_name: nn, email: nn, company_name: nn, company_domain: nn,
  intent: z.enum(['SALES', 'PARTNERSHIP', 'SUPPORT', 'SPAM', 'UNKNOWN']).nullish().transform(v => v ?? 'UNKNOWN'),
  urgency: z.enum(['HIGH', 'MEDIUM', 'LOW']).nullish().transform(v => v ?? 'LOW'),
  budget: nn,
  summary: z.string().nullish().transform(v => v ?? ''),
  confidence_score: z.number().min(0).max(1).nullish().transform(v => v ?? 0),
});

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const clean = v => (typeof v === 'string' && v.trim() && !/^(null|n\/a|none|unknown)$/i.test(v.trim()) ? v.trim() : null);
export function normalize(x, raw) {
  const o = { ...x };
  for (const k of ['contact_name', 'email', 'company_name', 'company_domain', 'budget']) o[k] = clean(o[k]);
  if (o.email && (!EMAIL_RE.test(o.email) || !raw.toLowerCase().includes(o.email.toLowerCase()))) o.email = null; // anti-hallucination
  if (o.email) o.email = o.email.toLowerCase();
  if (o.company_domain) o.company_domain = o.company_domain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  o.missing_fields = ['contact_name', 'email', 'company_name', 'company_domain', 'budget'].filter(k => !o[k]);
  return o;
}

// The LLM never sets the status: this does
export function route(x, e, llmFailed) {
  if (llmFailed) return ['NEEDS_REVIEW', 'LLM extraction failed after retries; routed to human review'];
  if (x.intent === 'SPAM') return ['REJECTED', 'Intent classified as SPAM'];
  if (x.intent === 'UNKNOWN' && !x.email && !x.company_name && !x.contact_name) return ['REJECTED', 'No actionable business request or contact info'];
  if (['SALES', 'PARTNERSHIP'].includes(x.intent) && x.confidence_score >= 0.75 && x.email) {
    if (!e.is_free_email && e.domain_valid) return ['AUTO_QUALIFIED', 'Qualified intent, confidence >= 0.75, valid business email domain'];
    if (e.website_live) return ['AUTO_QUALIFIED', 'Qualified intent, confidence >= 0.75, company website verified live'];
  }
  const why = [];
  if (x.intent === 'SUPPORT') why.push('support request');
  if (!['SALES', 'PARTNERSHIP', 'SUPPORT'].includes(x.intent)) why.push(`intent ${x.intent}`);
  if (x.confidence_score < 0.75) why.push(`confidence ${x.confidence_score} < 0.75`);
  if (!x.email) why.push('no contact email');
  else if (e.is_free_email) why.push('free email provider');
  if (x.email && !e.is_free_email && !e.domain_valid) why.push('email domain failed DNS');
  if (!e.website_live) why.push('website not verified');
  return ['NEEDS_REVIEW', 'Needs review: ' + why.join('; ')];
}

// Same text, whatever its case or spacing, is the same lead
export const hashOf = t => crypto.createHash('sha256').update(t.toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex');

// CSV cell, with spreadsheet formulas disarmed
export const cell = v => { let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
