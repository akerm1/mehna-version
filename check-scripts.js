const asar = require('@electron/asar');
const html = asar.extractFile('C:\\Users\\aker\\AppData\\Local\\Temp\\pos-release_1797948448748\\win-unpacked\\resources\\app.asar', 'index.html').toString('utf8');
const m = [...html.matchAll(/<script src="([^"]+)">/g)].map(x => x[1]);
console.log(m.slice(0,10).join('\n'));
console.log('---');
console.log(m.slice(0,10).map(x => x.replace(/\//g, '\\')).join('\n'));