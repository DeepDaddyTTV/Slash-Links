import fs from 'node:fs';

// Write to a temporary file first, so a crash never leaves a half-written file behind.
export function writeFile(file, content) {
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    const handle = fs.openSync(temporary, 'w', 0o600);
    try { fs.writeFileSync(handle, content); fs.fsyncSync(handle); }
    finally { fs.closeSync(handle); }
    fs.renameSync(temporary, file);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    // A single file mounted into a container cannot be replaced, only rewritten.
    if (error.code !== 'EBUSY') throw error;
    fs.writeFileSync(file, content);
  }
}

export const writeJson = (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);

export function readJson(file, fallback) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
  return JSON.parse(text);
}
