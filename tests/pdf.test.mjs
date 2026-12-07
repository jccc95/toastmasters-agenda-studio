import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf } from '../pdf.mjs';

test('builds A4 PDF with embedded JPEG and correct byte offsets', () => {
  const jpg = new Uint8Array([255,216,255,217]);
  const data = buildPdf([{bytes: jpg, width: 1785, height: 2526}]);
  const text = new TextDecoder('latin1').decode(data);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /\/MediaBox \[0 0 595.28 841.89\]/);
  assert.match(text, /\/Count 1/);
  assert.match(text, /\/DCTDecode/);
  const xrefOffset = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(new TextDecoder().decode(data.slice(xrefOffset, xrefOffset+4)), 'xref');
  const offsets = [...text.matchAll(/(\d{10}) 00000 n/g)].map(m=>Number(m[1]));
  offsets.forEach((n,i)=>assert.ok(new TextDecoder().decode(data.slice(n,n+20)).startsWith(`${i+1} 0 obj`)));
});
test('supports multiple pages', () => {
  const p = {bytes: new Uint8Array([255,216,255,217]),width:100,height:200};
  const text = new TextDecoder().decode(buildPdf([p,p,p]));
  assert.match(text,/\/Count 3/);
  assert.equal((text.match(/\/Type \/Page\b/g)||[]).length,3);
});
test('rejects empty or invalid pages', () => {
  assert.throws(()=>buildPdf([]));
  assert.throws(()=>buildPdf([{bytes:new Uint8Array(),width:0,height:0}]));
});
