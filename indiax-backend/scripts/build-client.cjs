const {execFileSync} = require('node:child_process');
const path = require('node:path');
if (process.env.SERVE_CLIENT === 'true') {
  const options = {
    cwd: path.resolve(__dirname, '../../frontend'),
    env: {...process.env, VITE_API_URL: '/api/v1'},
    stdio: 'inherit',
  };
  for (const args of [['ci', '--include=dev'], ['run', 'build']]) {
    execFileSync(process.execPath, [process.env.npm_execpath, ...args], options);
  }
}
