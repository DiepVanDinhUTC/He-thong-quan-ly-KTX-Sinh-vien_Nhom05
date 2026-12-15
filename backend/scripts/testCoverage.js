const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const reportDirectory = path.join(root, 'coverage');
fs.mkdirSync(reportDirectory, { recursive: true });
const lcovFile = path.join(reportDirectory, 'lcov.info');
const result = spawnSync(process.execPath, [
    '--test', '--experimental-test-coverage',
    '--test-coverage-include=src/**/*.js', '--test-coverage-include=server.js',
    // 91% enforces the requested strictly-greater-than-90% line target.
    '--test-coverage-lines=91',
    '--test-reporter=spec', '--test-reporter-destination=stdout',
    '--test-reporter=lcov', `--test-reporter-destination=${lcovFile}`
], { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);

// Node reports only loaded files. Fail if any runtime source is absent, so a
// future untested module cannot silently disappear from the denominator.
function sources(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const filename = path.join(directory, entry.name);
        return entry.isDirectory() ? sources(filename) : filename.endsWith('.js') ? [filename] : [];
    });
}
const covered = new Set([...fs.readFileSync(lcovFile, 'utf8').matchAll(/^SF:(.+)\r?$/gm)]
    .map(match => path.resolve(root, match[1].trim()).toLowerCase()));
const expected = [path.join(root, 'server.js'), ...sources(path.join(root, 'src'))];
const missing = expected.filter(filename => !covered.has(filename.toLowerCase()));
if (missing.length) {
    console.error('Coverage report is missing runtime sources:', missing.map(filename => path.relative(root, filename)).join(', '));
    process.exit(1);
}
console.log(`Coverage inventory: ${expected.length}/${expected.length} runtime source files. LCOV: backend/coverage/lcov.info`);
