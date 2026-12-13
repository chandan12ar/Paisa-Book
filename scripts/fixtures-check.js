#!/usr/bin/env node
/**
 * Privacy guard for test fixtures (CLAUDE.md §8.7): fails if a fixture holds a 10+ digit number that
 * doesn't start with TEST, or something that looks like a real Indian mobile number.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'tests', 'fixtures');
const problems = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'real') continue; // gitignored, owner's redacted samples
      walk(p);
    } else if (/\.(txt|json|csv)$/.test(entry.name)) {
      const text = fs.readFileSync(p, 'utf8');
      text.split(/\r?\n/).forEach((line, i) => {
        if (line.startsWith('# expect')) return;
        for (const m of line.matchAll(/(?<![A-Za-z0-9])([A-Za-z]*)(\d{10,})/g)) {
          if (!/TEST$/i.test(m[1])) problems.push(`${path.relative(root, p)}:${i + 1} long number "${m[0]}"`);
        }
        for (const m of line.matchAll(/(?<!\d)(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g)) {
          problems.push(`${path.relative(root, p)}:${i + 1} phone-like "${m[0]}"`);
        }
      });
    }
  }
}

walk(root);
if (problems.length) {
  console.error('fixtures:check failed:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('fixtures:check ok');
