/**
 * Builds the site and puts it on the `gh-pages` branch, from which GitHub Pages serves it:
 *
 *   npm run publish:pages
 *
 * That branch only ever holds the latest build, so it is replaced as a whole each time.
 */
import { execFileSync, execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const remote = git(root, 'remote', 'get-url', 'origin');
if (git(root, 'status', '--porcelain')) throw new Error('Commit your changes first, so that the published site matches the source.');
const revision = git(root, 'rev-parse', '--short', 'HEAD');
// The build credits the same people as the source it was made from.
const credits = git(root, 'log', '-1', '--format=%(trailers)');

execSync('npm run build', { cwd: root, stdio: 'inherit' });
rmSync(`${dist}/.git`, { recursive: true, force: true });
git(dist, 'init', '--quiet', '--initial-branch=gh-pages');
git(dist, 'config', 'core.autocrlf', 'false');
git(dist, 'add', '--all');
git(dist, 'commit', '--quiet', '-m', `chore: publish ${revision}`, '-m', credits);
git(dist, 'push', '--force', remote, 'gh-pages');
rmSync(`${dist}/.git`, { recursive: true, force: true });
