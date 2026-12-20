import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const testRoot = path.join(path.resolve(here, ".."), "test-output");

export async function makeTempDir(prefix: string): Promise<string> {
  await fs.mkdir(testRoot, { recursive: true });
  return fs.mkdtemp(path.join(testRoot, `${prefix}-`));
}

export async function writeFiles(root: string, files: Record<string, string | Uint8Array>): Promise<void> {
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, ...relative.split("/"));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, typeof content === "string" ? content : Buffer.from(content));
  }
}

export async function readText(root: string, relative: string): Promise<string> {
  return fs.readFile(path.join(root, ...relative.split("/")), "utf8");
}

export async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function listFilesRecursive(root: string, prefix = ""): Promise<string[]> {
  const result: string[] = [];
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) result.push(...(await listFilesRecursive(path.join(root, entry.name), relative)));
    else if (entry.isFile()) result.push(relative);
  }
  return result.sort();
}

export async function removeTempDir(directory: string): Promise<void> {
  await fs.rm(directory, { recursive: true, force: true });
}

export function binaryBytes(length: number, seed = 1): Uint8Array {
  const bytes = new Uint8Array(length);
  let value = seed;
  for (let i = 0; i < length; i += 1) {
    value = (value * 1103515245 + 12345) & 0x7fffffff;
    bytes[i] = value & 0xff;
  }
  return bytes;
}
