const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.split('<span className="w-11 text-[10px] text-[var(--text-secondary)] shrink-0">').join('<span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">');
code = code.split('<span className="w-auto text-[10px] text-[var(--text-secondary)] shrink-0">').join('<span className="w-14 text-[10px] text-[var(--text-secondary)] shrink-0">');

code = code.split('className="w-11 bg-[var(--input-bg)]').join('className="w-14 bg-[var(--input-bg)]');
code = code.split('className="w-12 bg-[var(--input-bg)]').join('className="w-14 bg-[var(--input-bg)]');

fs.writeFileSync('src/App.tsx', code);
