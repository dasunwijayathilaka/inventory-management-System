import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..'
);

const isWindows = process.platform === 'win32';
const npmCommand = isWindows ? 'npm.cmd' : 'npm';

const processes = [];
let stopping = false;

function stop(exitCode = 0) {
  if (stopping) return;

  stopping = true;
  process.exitCode = exitCode;

  for (const child of processes) {
    if (!child.pid || child.exitCode !== null) {
      continue;
    }

    if (isWindows) {
      const killer = spawn(
        'taskkill.exe',
        ['/PID', String(child.pid), '/T', '/F'],
        { stdio: 'ignore', windowsHide: true }
      );

      killer.on('error', () => {});
    } else {
      child.kill('SIGTERM');
    }
  }
}

function start(scriptName) {
  const child = spawn(
    npmCommand,
    ['run', scriptName],
    {
      cwd: projectRoot,
      stdio: 'inherit',
      shell: isWindows,
      windowsHide: false
    }
  );

  processes.push(child);

  child.on('error', (error) => {
    console.error(
      `Failed to start ${scriptName}: ${error.message}`
    );

    stop(1);
  });

  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(
        `${scriptName} stopped (code: ${code}, signal: ${signal})`
      );

      stop(code && code !== 0 ? code : 1);
    }
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

console.log('Starting Inventory Management System...');
console.log('Backend: Express');
console.log('Frontend: React + Vite');

start('dev:server');
start('dev:client');