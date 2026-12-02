export function downloadFile(content: Blob, name: string) {
  const url = URL.createObjectURL(content);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printDocument(title: string, populate: (document: Document) => void) {
  const frame = document.createElement('iframe');
  frame.title = title;
  frame.style.cssText = 'position:fixed;width:1px;height:1px;bottom:0;right:0;border:0';
  document.body.append(frame);
  const view = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!view || !doc) {
    frame.remove();
    return;
  }
  doc.title = title;
  const style = doc.createElement('style');
  style.textContent =
    'body{font:12px Arial,sans-serif;color:#192d44} h1{font-size:20px} table{width:100%;border-collapse:collapse} th,td{border:1px solid #b9c8d6;padding:7px;text-align:left;overflow-wrap:anywhere} th{background:#e6eef7} thead{display:table-header-group} tr{break-inside:avoid} img{max-width:100%;height:auto}@page{size:landscape;margin:12mm}';
  doc.head.append(style);
  const heading = doc.createElement('h1');
  heading.textContent = title;
  doc.body.append(heading);
  populate(doc);
  view.addEventListener('afterprint', () => frame.remove(), { once: true });
  void Promise.all([...doc.images].map((image) => image.decode().catch(() => undefined))).then(
    () => {
      view.focus();
      view.print();
      setTimeout(() => frame.remove(), 60000);
    },
  );
}
