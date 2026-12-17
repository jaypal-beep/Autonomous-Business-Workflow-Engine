// Where the dev server (npm start) sends /api. Default: the API on this machine.
// To use the API on a teammate's machine instead, set FLOWFORGE_API before npm start, for example in PowerShell:
//   $env:FLOWFORGE_API = "http://172.20.18.22:8081"; npm start
// 127.0.0.1 rather than localhost: Node may resolve localhost to ::1, and the API may listen on IPv4 only.
const api = (process.env.FLOWFORGE_API || 'http://127.0.0.1:8081').replace(/\/+$/, '');

console.log(`[proxy] /api -> ${api}`);

module.exports = {
  '/api': { target: api, secure: false, changeOrigin: true, logLevel: 'warn' },
};
