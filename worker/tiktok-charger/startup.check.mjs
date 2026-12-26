import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

test('disabled worker remains idle without credentials or browser and stops cleanly', { timeout: 5000 }, async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./main.mjs', import.meta.url))], {
    env: { PATH: process.env.PATH, TIKTOK_BROWSER_ENABLED: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
      if (output.includes('worker_disabled_pending_configuration')) resolve();
    });
    child.once('exit', (code) => reject(new Error('worker exited before readiness: ' + code)));
  });
  try {
    await ready;
    assert.equal(child.exitCode, null);
    const stopped = once(child, 'exit');
    child.kill('SIGTERM');
    const [code] = await stopped;
    assert.equal(code, 0);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
  }
});

test('enabled worker without its secret fails before importing or launching a browser', { timeout: 5000 }, async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./main.mjs', import.meta.url))], {
    env: { PATH: process.env.PATH, TIKTOK_BROWSER_ENABLED: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let error = '';
  child.stderr.on('data', (chunk) => { error += chunk.toString(); });
  const [code] = await once(child, 'exit');
  assert.notEqual(code, 0);
  assert.match(error, /worker_token_required/);
  assert.doesNotMatch(error, /ERR_MODULE_NOT_FOUND|browserType.launch/);
});