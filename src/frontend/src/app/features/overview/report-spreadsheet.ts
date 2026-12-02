const encoder = new TextEncoder();
const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function storedZip(files: Record<string, string>) {
  const entries = Object.entries(files).map(([path, text]) => ({
    name: encoder.encode(path),
    data: encoder.encode(text),
  }));
  const localSize = entries.reduce(
    (size, entry) => size + 30 + entry.name.length + entry.data.length,
    0,
  );
  const directorySize = entries.reduce((size, entry) => size + 46 + entry.name.length, 0);
  const output = new Uint8Array(localSize + directorySize + 22);
  const view = new DataView(output.buffer);
  const word = (offset: number, value: number) => view.setUint16(offset, value, true);
  const long = (offset: number, value: number) => view.setUint32(offset, value, true);
  let local = 0;
  let directory = localSize;
  for (const { name, data } of entries) {
    let crc = 0xffffffff;
    for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    crc ^= 0xffffffff;
    long(local, 0x04034b50);
    word(local + 4, 20);
    word(local + 12, 33);
    long(local + 14, crc);
    long(local + 18, data.length);
    long(local + 22, data.length);
    word(local + 26, name.length);
    output.set(name, local + 30);
    output.set(data, local + 30 + name.length);
    long(directory, 0x02014b50);
    word(directory + 4, 20);
    word(directory + 6, 20);
    word(directory + 14, 33);
    long(directory + 16, crc);
    long(directory + 20, data.length);
    long(directory + 24, data.length);
    word(directory + 28, name.length);
    long(directory + 42, local);
    output.set(name, directory + 46);
    directory += 46 + name.length;
    local += 30 + name.length + data.length;
  }
  long(directory, 0x06054b50);
  word(directory + 8, entries.length);
  word(directory + 10, entries.length);
  long(directory + 12, directorySize);
  long(directory + 16, localSize);
  return output;
}

const escape = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

export type ExportRows = (string | number)[][];

export function spreadsheet(rows: ExportRows) {
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const documentRelationship =
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relations = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const content = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const cells = rows
    .map(
      (row) =>
        '<row>' +
        row
          .map((value) =>
            typeof value === 'number'
              ? '<c><v>' + value + '</v></c>'
              : '<c t="inlineStr"><is><t xml:space="preserve">' + escape(value) + '</t></is></c>',
          )
          .join('') +
        '</row>',
    )
    .join('');
  const files = {
    '[Content_Types].xml':
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
      content +
      '.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' +
      content +
      '.worksheet+xml"/></Types>',
    '_rels/.rels':
      '<Relationships xmlns="' +
      relations +
      '"><Relationship Id="rId1" Type="' +
      documentRelationship +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':
      '<workbook xmlns="' +
      main +
      '" xmlns:r="' +
      documentRelationship +
      '"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<Relationships xmlns="' +
      relations +
      '"><Relationship Id="rId1" Type="' +
      documentRelationship +
      '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':
      '<worksheet xmlns="' + main + '"><sheetData>' + cells + '</sheetData></worksheet>',
  };
  return new Blob(
    [
      storedZip(
        Object.fromEntries(
          Object.entries(files).map(([path, value]) => [path, declaration + value]),
        ),
      ),
    ],
    {
      type: content + '.sheet',
    },
  );
}

export function csv(rows: ExportRows) {
  const cell = (value: string | number) =>
    typeof value === 'number'
      ? value
      : '"' + (/^\s*[=+@-]|^[\t\r\n]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
  return new Blob(['\uFEFF', rows.map((row) => row.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
}
