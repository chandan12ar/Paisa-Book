import fs from 'node:fs';
import path from 'node:path';

export interface Fixture {
  file: string;
  index: number;
  sender: string | null;
  text: string;
  expect: Record<string, unknown>;
}

export const FIXTURE_DIR = path.join(__dirname, '..', '..', 'fixtures', 'sms');
export const RECEIVED_AT = '2026-12-06T10:00:00+05:30';

export function loadFixtureFile(file: string): Fixture[] {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  let sender: string | null = null;
  return raw
    .split(/^---$/m)
    .map((block, index) => {
      const lines = block.split('\n');
      let expect: Record<string, unknown> = {};
      const body: string[] = [];
      for (const line of lines) {
        if (line.startsWith('# sender:')) sender = line.slice(9).trim() || null;
        else if (line.startsWith('# expect:')) expect = JSON.parse(line.slice(9));
        else if (!line.startsWith('#')) body.push(line);
      }
      return { file: path.basename(file), index, sender, text: body.join('\n').trim(), expect };
    })
    .filter((f) => f.text.length > 0);
}

export function loadAll(dir = FIXTURE_DIR): Fixture[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .sort()
    .flatMap((f) => loadFixtureFile(path.join(dir, f)));
}
