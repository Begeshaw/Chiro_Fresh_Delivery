/**
 * Starts both Express backend (port 5000) and Vite frontend (port 5173) together.
 * Usage: npm run dev
 */
import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const serverProc = spawn(npmCmd, ['--prefix', 'server', 'run', 'dev'], {
  stdio: 'inherit',
  shell: isWin,
});

const clientProc = spawn(npmCmd, ['--prefix', 'client', 'run', 'dev', '--', '--port', '5173', '--strictPort'], {
  stdio: 'inherit',
  shell: isWin,
});

function shutdown() {
  serverProc.kill();
  clientProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
