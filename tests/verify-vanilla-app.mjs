import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

const failures = [];
let htmlCount = 0;
let jsCount = 0;
let inlineScriptCount = 0;
let refCount = 0;

// Load .env secret strings if present to verify zero leakage into frontend assets
const leakedStrings = ['SUPABASE_SERVICE_ROLE_KEY', 'CHAPA_SECRET_KEY', 'CHASECK_'];
try {
  const envRaw = await fs.readFile(path.join(ROOT, '.env'), 'utf8');
  for (const line of envRaw.split(/\r?\n/)) {
    const m = line.match(/^(SUPABASE_SERVICE_ROLE_KEY|CHAPA_SECRET_KEY)\s*=\s*(.+)$/);
    if (m && m[2].trim().length > 10) leakedStrings.push(m[2].trim());
    if (line.trim().startsWith('secret =')) {
      const sVal = line.split('=').slice(1).join('=').trim();
      if (sVal.length > 10) leakedStrings.push(sVal);
    }
  }
} catch {
  // .env optional
}

const forbiddenFrameworkTokens = ["from 'react'", 'from "react"', "from 'express'", 'from "express"', 'vite'];

// 1. Check JS modules
const jsFiles = [
  ...(await walk(path.join(ROOT, 'js'))),
  ...(await walk(path.join(ROOT, 'scripts'))),
  ...(await walk(path.join(ROOT, 'tests'))),
].filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));

for (const file of jsFiles) {
  jsCount++;
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failures.push(`JS syntax error in ${path.relative(ROOT, file)}: ${err.stderr?.toString() || err.message}`);
  }
  const text = await fs.readFile(file, 'utf8');
  if (file.startsWith(path.join(ROOT, 'js'))) {
    for (const secret of leakedStrings) {
      if (text.includes(secret)) {
        failures.push(`Potential secret "${secret.slice(0, 16)}..." found in ${path.relative(ROOT, file)}`);
      }
    }
    if (!file.startsWith(path.join(ROOT, 'js', 'vendor'))) {
      for (const fw of forbiddenFrameworkTokens) {
        const re = new RegExp(`\\b${fw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        if (re.test(text)) {
          failures.push(`Forbidden framework token "${fw}" found in ${path.relative(ROOT, file)}`);
        }
      }
    }
  }
}

// 2. Check HTML files, local refs, inline module scripts, and static ES imports
const htmlFiles = [path.join(ROOT, 'index.html'), ...(await walk(path.join(ROOT, 'pages'))).filter((f) => f.endsWith('.html'))];
const staticImportRe = /\bimport\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
const attrRefRe = /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;
const inlineModuleRe = /<script\s+type=["']module["']>([\s\S]*?)<\/script>/gi;

for (const file of htmlFiles) {
  htmlCount++;
  const relFile = path.relative(ROOT, file);
  const dir = path.dirname(file);
  const html = await fs.readFile(file, 'utf8');

  for (const secret of leakedStrings) {
    if (html.includes(secret)) {
      failures.push(`Potential secret found in HTML ${relFile}`);
    }
  }

  for (const match of html.matchAll(attrRefRe)) {
    const rawRef = match[1].trim();
    if (
      !rawRef ||
      rawRef.startsWith('http://') ||
      rawRef.startsWith('https://') ||
      rawRef.startsWith('mailto:') ||
      rawRef.startsWith('tel:') ||
      rawRef.startsWith('#') ||
      rawRef.startsWith('${')
    ) {
      continue;
    }
    refCount++;
    const cleanPath = rawRef.split('?')[0].split('#')[0];
    const target = cleanPath.startsWith('/') ? path.join(ROOT, cleanPath.slice(1)) : path.resolve(dir, cleanPath);
    const exists = await fs.stat(target).then((s) => s.isFile()).catch(() => false);
    if (!exists) {
      failures.push(`Broken HTML reference "${rawRef}" in ${relFile}`);
    }
  }

  for (const match of html.matchAll(inlineModuleRe)) {
    inlineScriptCount++;
    const code = match[1];
    try {
      execFileSync(process.execPath, ['--input-type=module', '--check'], { input: code, stdio: 'pipe' });
    } catch (err) {
      failures.push(`Inline <script type="module"> syntax error in ${relFile}: ${err.stderr?.toString() || err.message}`);
    }
    for (const imp of code.matchAll(staticImportRe)) {
      refCount++;
      const target = path.resolve(dir, imp[1]);
      const exists = await fs.stat(target).then((s) => s.isFile()).catch(() => false);
      if (!exists) {
        failures.push(`Broken inline ES import "${imp[1]}" in ${relFile}`);
      }
    }
  }
}

// Check static ES imports inside js/ files too
for (const file of jsFiles.filter((f) => f.startsWith(path.join(ROOT, 'js')))) {
  const relFile = path.relative(ROOT, file);
  const dir = path.dirname(file);
  const text = await fs.readFile(file, 'utf8');
  for (const imp of text.matchAll(staticImportRe)) {
    refCount++;
    const target = path.resolve(dir, imp[1]);
    const exists = await fs.stat(target).then((s) => s.isFile()).catch(() => false);
    if (!exists) {
      failures.push(`Broken JS ES import "${imp[1]}" in ${relFile}`);
    }
  }
}

// 3. Check required SQL migrations, Edge Functions, and Netlify config
const requiredFiles = [
  'netlify.toml',
  'supabase/ALL_IN_ONE_SETUP.sql',
  'supabase/seed.sql',
  'supabase/migrations/0001_initial_schema.sql',
  'supabase/migrations/0002_business_rules_and_functions.sql',
  'supabase/migrations/0003_rls_policies.sql',
  'supabase/migrations/0004_storage_policies.sql',
  'supabase/migrations/0005_prompt_extensions.sql',
  'supabase/functions/_shared/cors.ts',
  'supabase/functions/_shared/supabase.ts',
  'supabase/functions/auth-register/index.ts',
  'supabase/functions/orders/index.ts',
  'supabase/functions/deliveries/index.ts',
  'supabase/functions/payments/index.ts',
  'supabase/functions/admin-ops/index.ts',
  'assets/images/hero-produce.jpg',
];

for (const rf of requiredFiles) {
  const exists = await fs.stat(path.join(ROOT, rf)).then((s) => s.isFile()).catch(() => false);
  if (!exists) failures.push(`Missing required file: ${rf}`);
}

console.log(
  JSON.stringify(
    {
      htmlFilesChecked: htmlCount,
      jsFilesChecked: jsCount,
      inlineModulesChecked: inlineScriptCount,
      linksAndImportsChecked: refCount,
      failuresCount: failures.length,
      failures,
    },
    null,
    2
  )
);

if (failures.length > 0) process.exit(1);
