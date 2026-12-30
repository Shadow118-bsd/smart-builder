import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '../src');
const MODULES_DIR = path.join(SRC_DIR, 'modules');

const IMPORT_EXPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;

function collectSourceFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.d.ts')
    ) {
      results.push(full);
    }
  }
  return results;
}

function getModuleName(filePath) {
  const rel = path.relative(MODULES_DIR, filePath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const parts = rel.split(path.sep);
  return parts.length > 0 ? parts[0] : null;
}

function getLineNumber(content, index) {
  return content.slice(0, index).split('\n').length;
}

function isAllowedModuleEntry(subPath) {
  const normalized = subPath.replace(/\\/g, '/');
  return (
    normalized === 'index.js' ||
    normalized === 'index.ts' ||
    normalized === 'contracts/index.js' ||
    normalized === 'contracts/index.ts'
  );
}

const files = [
  ...collectSourceFiles(MODULES_DIR),
  ...[path.join(SRC_DIR, 'app.ts'), path.join(SRC_DIR, 'main.ts')].filter((f) => fs.existsSync(f)),
];

const violations = [];

for (const file of files) {
  const sourceModule = getModuleName(file);
  const content = fs.readFileSync(file, 'utf8');
  IMPORT_EXPORT_RE.lastIndex = 0;

  let match;
  while ((match = IMPORT_EXPORT_RE.exec(content)) !== null) {
    const specifier = match[1];
    const resolved = path.resolve(path.dirname(file), specifier);
    const targetModule = getModuleName(resolved);

    if (!targetModule) continue;
    if (sourceModule && sourceModule === targetModule) continue;

    const targetRelToModule = path.relative(path.join(MODULES_DIR, targetModule), resolved);
    if (!isAllowedModuleEntry(targetRelToModule)) {
      violations.push({
        file: path.relative(SRC_DIR, file).replace(/\\/g, '/'),
        line: getLineNumber(content, match.index),
        specifier,
        sourceModule: sourceModule ?? 'root',
        targetModule,
        targetSubpath: targetRelToModule.replace(/\\/g, '/'),
      });
    }
  }
}

if (violations.length > 0) {
  console.error(`Architecture boundary check FAILED (${violations.length} violation(s)):`);
  for (const v of violations) {
    console.error(
      `  - ${v.file}:${v.line} -> "${v.specifier}" (${v.sourceModule} -> ${v.targetModule}/${v.targetSubpath})`,
    );
  }
  console.error(
    'Cross-module imports may only target <module>/index.js or <module>/contracts/index.js.',
  );
  process.exit(1);
}

console.log(`Architecture boundary check PASSED (${files.length} files scanned, 0 violations).`);
