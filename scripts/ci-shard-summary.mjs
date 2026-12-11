import fs from 'node:fs';
import path from 'node:path';

const [reportFile, label = 'tests'] = process.argv.slice(2);
if (!reportFile) {
  console.error('usage: node scripts/ci-shard-summary.mjs <vitest-json-report> [label]');
  process.exit(2);
}

const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
const root = process.cwd();
const files = report.testResults
  .map((result) => ({
    file: path.relative(root, result.name).split(path.sep).join('/'),
    seconds: (result.endTime - result.startTime) / 1000,
    tests: result.assertionResults.length,
  }))
  .sort((a, b) => b.seconds - a.seconds);

const total = files.reduce((sum, entry) => sum + entry.seconds, 0);
const lines = [
  `### ${label}`,
  '',
  `${files.length} files, ${report.numTotalTests} tests, ${total.toFixed(0)} s of test time summed over the workers`,
  '',
  '| Seconds | Tests | File |',
  '|---|---|---|',
  ...files.slice(0, 10).map((entry) => `| ${entry.seconds.toFixed(1)} | ${entry.tests} | ${entry.file} |`),
  '',
];

const text = lines.join('\n');
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
else console.log(text);
