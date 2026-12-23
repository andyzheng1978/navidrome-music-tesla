const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(__dirname, 'media-session.js'), 'utf8').trimEnd();
const file = path.join(root, 'index.html');
const start = '/* BEGIN SHARED MEDIA SESSION */';
const end = '/* END SHARED MEDIA SESSION */';
let html = fs.readFileSync(file, 'utf8');

if (!html.includes(start)) {
  html = html.replace('<script id="libraryTools">',
    '<script id="libraryTools">\n' + start + '\n' + end);
}
html = html.replace(
  /\/\* BEGIN SHARED MEDIA SESSION \*\/[\s\S]*?\/\* END SHARED MEDIA SESSION \*\//,
  start + '\n' + source + '\n' + end,
);
fs.writeFileSync(file, html);
