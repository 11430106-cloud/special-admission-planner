import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url&no-inline';
import { layout, type Page } from './pages';

// 沒有內嵌文字對照表的中文 PDF 要用
const CMAPS = import.meta.glob<string>('/node_modules/pdfjs-dist/cmaps/*.bcmap', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
});
class CMaps {
  async fetch({ filename }: { filename: string }) {
    const url = CMAPS[`/node_modules/pdfjs-dist/cmaps/${filename}`];
    if (!url) throw Error(`沒有 ${filename}`);
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
}

export async function readPdf(file: Blob): Promise<Page[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    BinaryDataFactory: CMaps,
    useWorkerFetch: false,
  });
  try {
    const pdf = await task.promise;
    const pages: Page[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      const text = items.filter((i): i is TextItem => 'str' in i);
      pages.push({
        n,
        text: layout(text),
        raw: text.map((i) => i.str + (i.hasEOL ? '\n' : '')).join(''),
      });
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
