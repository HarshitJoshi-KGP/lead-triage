// npm test. No database, network or API key needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExtractSchema, cell, hashOf, isPrivate, normalize, route } from './lib.js';

const lead = (over = {}) => ({ intent: 'SALES', confidence_score: 0.9, email: 'neha@acme.com', company_name: 'Acme', contact_name: 'Neha', ...over });
const site = (over = {}) => ({ domain_valid: true, is_free_email: false, website_live: true, ...over });
const status = (x, e, failed = false) => route(x, e, failed)[0];

test('routing: a checked business lead is qualified', () => {
  assert.equal(status(lead(), site()), 'AUTO_QUALIFIED');
  assert.equal(status(lead({ intent: 'PARTNERSHIP' }), site()), 'AUTO_QUALIFIED');
  assert.equal(status(lead(), site({ website_live: false })), 'AUTO_QUALIFIED');
  assert.equal(status(lead(), site({ domain_valid: false })), 'AUTO_QUALIFIED');
});
test('routing: 0.75 is enough confidence, just below is not', () => {
  assert.equal(status(lead({ confidence_score: 0.75 }), site()), 'AUTO_QUALIFIED');
  assert.equal(status(lead({ confidence_score: 0.749 }), site()), 'NEEDS_REVIEW');
});
test('routing: anything unverified goes to a person, with the reason', () => {
  const nothing = site({ domain_valid: false, website_live: false });
  assert.match(route(lead(), nothing, false)[1], /DNS.*website not verified/);
  assert.equal(status(lead({ email: null }), site()), 'NEEDS_REVIEW');
  assert.equal(status(lead({ intent: 'SUPPORT' }), site()), 'NEEDS_REVIEW');
  assert.equal(status(lead(), site({ is_free_email: true, website_live: false })), 'NEEDS_REVIEW');
});
test('routing: spam is rejected, but a failed LLM never rejects a lead', () => {
  assert.equal(status(lead({ intent: 'SPAM' }), site()), 'REJECTED');
  assert.equal(status(lead({ intent: 'UNKNOWN', email: null, company_name: null, contact_name: null }), site()), 'REJECTED');
  assert.equal(status(lead({ intent: 'SPAM' }), site(), true), 'NEEDS_REVIEW');
});
test('private addresses are blocked, public ones are not', () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])
    assert.equal(isPrivate(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '192.169.0.1', '2606:4700::1111', '::ffff:8.8.8.8'])
    assert.equal(isPrivate(ip), false, ip);
});
test('an email the LLM made up is dropped', () => {
  assert.equal(normalize({ email: 'ceo@acme.com' }, 'call me').email, null);
  assert.equal(normalize({ email: 'Neha@Acme.com' }, 'write to neha@acme.com').email, 'neha@acme.com');
});
test('placeholder values count as missing', () => {
  const x = normalize({ company_name: 'N/A', budget: ' ', company_domain: 'https://www.Acme.com/about' }, '');
  assert.equal(x.company_domain, 'acme.com');
  assert.deepEqual(x.missing_fields, ['contact_name', 'email', 'company_name', 'budget']);
});
test('LLM output: numbers and nulls are repaired, nonsense is refused', () => {
  const base = { contact_name: null, email: null, company_name: null, company_domain: null, budget: 8000, intent: null, urgency: null, summary: null, confidence_score: null };
  const x = ExtractSchema.parse(base);
  assert.deepEqual([x.budget, x.intent, x.urgency, x.summary, x.confidence_score], ['8000', 'UNKNOWN', 'LOW', '', 0]);
  assert.throws(() => ExtractSchema.parse({ ...base, intent: 'BUY NOW' }));
  assert.throws(() => ExtractSchema.parse({ ...base, confidence_score: 7 }));
});
test('an edit only touches the fields that were sent', () => {
  assert.deepEqual(ExtractSchema.partial().strict().parse({ budget: '$9k' }), { budget: '$9k' });
  assert.equal(ExtractSchema.partial().strict().safeParse({ status: 'APPROVED' }).success, false);
});
test('duplicates ignore case and spacing; CSV cells cannot run formulas', () => {
  assert.equal(hashOf('Hello  World\n'), hashOf('hello world'));
  assert.notEqual(hashOf('hello world'), hashOf('hello world!'));
  assert.equal(cell('=1+1'), `"'=1+1"`);
  assert.equal(cell('say "hi"'), '"say ""hi"""');
});
