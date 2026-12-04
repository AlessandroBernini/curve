const fs = require('fs');
const core = fs.readFileSync('core.js', 'utf8').replace(/if \(typeof module[\s\S]*$/, '');
const out = fs.readFileSync('template.html', 'utf8').replace('/*CORE*/', () => core);
fs.writeFileSync('../index.html', out);
console.log('index.html', out.length, 'bytes');
