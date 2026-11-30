import { spawn } from 'node:child_process';

const children = [];

function start(name, command, args) {
  const proc = spawn(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  });
  proc.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  children.push(proc);
  return proc;
}

start('backend', 'npm', ['--workspace=@aws-gamify/backend', 'run', 'dev']);
start('frontend', 'npm', ['--workspace=@aws-gamify/frontend', 'run', 'dev']);

const shutdown = () => {
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
