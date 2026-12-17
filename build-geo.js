const fs = require('node:fs');
const path = require('node:path');
const yauzl = require('yauzl');
const { parse } = require('csv-parse');
const { pipeline } = require('node:stream/promises');

const ROOT = __dirname;
const SOURCES = [
  ['4', 'https://github.com/ipapi-is/ipapi/raw/main/databases/geolocationDatabaseIPv4.csv.zip'],
  ['6', 'https://github.com/ipapi-is/ipapi/raw/main/databases/geolocationDatabaseIPv6.csv.zip']
];
const OUTPUT = path.join(ROOT, 'region-ranges.json');
const tempDir = path.join(ROOT, '.geo-build');

function integerIp(text, version) {
  if (version === '4') {
    const octets = text.split('.');
    if (octets.length !== 4 || octets.some(n => !/^\d{1,3}$/.test(n) || Number(n) > 255)) return null;
    return octets.reduce((n, octet) => (n << 8n) | BigInt(octet), 0n);
  }
  let value = text.toLowerCase();
  if (value.includes('.')) {
    const split = value.lastIndexOf(':');
    const ipv4 = integerIp(value.slice(split + 1), '4');
    if (ipv4 === null) return null;
    value = `${value.slice(0, split)}:${Number((ipv4 >> 16n) & 65535n).toString(16)}:${Number(ipv4 & 65535n).toString(16)}`;
  }
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const parts = [...left, ...Array(missing).fill('0'), ...right];
  if (parts.some(part => !/^[0-9a-f]{1,4}$/.test(part))) return null;
  return parts.reduce((n, part) => (n << 16n) | BigInt(`0x${part}`), 0n);
}

function rangePrefixes(start, end, bits, state, output) {
  while (start <= end) {
    let alignment = 0;
    if (start === 0n) alignment = bits;
    else {
      let n = start;
      while ((n & 1n) === 0n) { alignment++; n >>= 1n; }
    }
    let capacity = 0;
    let size = end - start + 1n;
    while ((size >>= 1n) > 0n) capacity++;
    const prefix = bits - Math.min(alignment, capacity);
    output.push([bits === 32 ? 4 : 6, start.toString(), prefix, state]);
    start += 1n << BigInt(bits - prefix);
  }
}

async function download(url, destination) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`Could not download geolocation data (${response.status})`);
  await pipeline(response.body, fs.createWriteStream(destination));
}

function readArchive(archive, version, records) {
  return new Promise((resolve, reject) => {
    yauzl.open(archive, { lazyEntries: true, autoClose: false }, (openError, zip) => {
      if (openError) return reject(openError);
      let parser;
      let stream;
      let rowError;
      zip.on('error', reject);
      zip.on('entry', entry => {
        if (!entry.fileName.toLowerCase().endsWith('.csv')) { zip.readEntry(); return; }
        zip.openReadStream(entry, (streamError, input) => {
          if (streamError) { reject(streamError); return; }
          stream = input;
          parser = parse({ columns: true, skip_empty_lines: true, bom: true });
          parser.on('data', row => {
            if (row.country_code !== 'IN') return;
            const name = String(row.state || '').trim().toLowerCase();
            const state = name === 'andhra pradesh' ? 'AP' : name === 'telangana' ? 'TG' : null;
            if (!state) return;
            const start = integerIp(row.start_ip, version);
            const end = integerIp(row.end_ip, version);
            if (start === null || end === null || end < start) return;
            rangePrefixes(start, end, version === '4' ? 32 : 128, state, records);
          });
          parser.on('error', error => { rowError = error; });
          parser.on('end', () => {
            if (rowError) reject(rowError);
            else { zip.close(); resolve(); }
          });
          input.pipe(parser);
        });
      });
      zip.readEntry();
    });
  });
}

async function main() {
  if (fs.existsSync(OUTPUT) && process.env.REFRESH_GEO_DATA !== '1') {
    console.log('Using the checked-in AP/Telangana geolocation dataset. Set REFRESH_GEO_DATA=1 to update it.');
    return;
  }
  await fs.promises.mkdir(tempDir, { recursive: true });
  const records = [];
  try {
    for (const [version, url] of SOURCES) {
      const archive = path.join(tempDir, `ipapi-v${version}.zip`);
      console.log(`Downloading ipapi.is IPv${version} geolocation data…`);
      await download(url, archive);
      await readArchive(archive, version, records);
      await fs.promises.rm(archive, { force: true });
    }
    if (!records.length) throw new Error('No Andhra Pradesh or Telangana IP ranges were found in the downloaded data.');
    await fs.promises.writeFile(OUTPUT, JSON.stringify({ source: 'ipapi.is', license: 'CC BY-SA 4.0', records }));
    console.log(`Wrote ${records.length} local AP/Telangana network prefixes to ${OUTPUT}`);
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
