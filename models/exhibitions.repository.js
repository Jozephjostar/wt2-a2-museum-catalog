import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.resolve(__dirname, '../data/exhibitions.json');

let writeQueue = Promise.resolve();

async function readAllRaw() {
  const raw = await readFile(DATA_FILE, 'utf8');
  return JSON.parse(raw);
}

function writeAllRaw(items) {
  const next = writeQueue.then(() =>
    writeFile(DATA_FILE, `${JSON.stringify(items, null, 2)}\n`, 'utf8')
  );
  writeQueue = next.catch(() => {});
  return next;
}

export async function findAll() {
  return readAllRaw();
}

export async function findById(id) {
  const items = await readAllRaw();
  return items.find((item) => item.id === id) || null;
}

export async function create(record) {
  const items = await readAllRaw();
  items.push(record);
  await writeAllRaw(items);
  return record;
}

export async function update(id, updatedRecord) {
  const items = await readAllRaw();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return null;
  items[index] = updatedRecord;
  await writeAllRaw(items);
  return updatedRecord;
}

export async function remove(id) {
  const items = await readAllRaw();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return false;
  items.splice(index, 1);
  await writeAllRaw(items);
  return true;
}
