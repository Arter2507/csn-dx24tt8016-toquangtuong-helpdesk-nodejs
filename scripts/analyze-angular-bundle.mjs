import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

async function analyze(directory) {
  const [stats, index] = await Promise.all([
    readFile(join(directory, 'browser-stats.json'), 'utf8').then(JSON.parse),
    readFile(join(directory, 'browser', 'index.html'), 'utf8'),
  ]);
  const initial = new Set([...index.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
    .map(([, file]) => file).filter(file => stats.outputs[file]));
  for (const file of initial) {
    for (const entry of stats.outputs[file].imports) {
      if (entry.kind !== 'dynamic-import' && stats.outputs[entry.path] && /\.(js|css)$/.test(entry.path)) {
        initial.add(entry.path);
      }
    }
  }
  if (!initial.size) throw new Error('Không tìm thấy gói tải ban đầu trong index.html.');
  const sources = new Map();
  let bytes = 0;
  for (const file of initial) {
    bytes += stats.outputs[file].bytes;
    for (const [name, contribution] of Object.entries(stats.outputs[file].inputs)) {
      sources.set(name, (sources.get(name) ?? 0) + contribution.bytesInOutput);
    }
  }
  return { directory, bytes, files: [...initial].map(file => ({ file, bytes: stats.outputs[file].bytes })),
    largestInputs: [...sources].sort((a, b) => b[1] - a[1]).slice(0, 15)
      .map(([input, bytes]) => ({ input, bytes })) };
}

const directories = process.argv.slice(2);
if (!directories.length) throw new Error('Chỉ định thư mục output của ng build --stats-json.');
console.log(JSON.stringify(await Promise.all(directories.map(analyze)), null, 2));
