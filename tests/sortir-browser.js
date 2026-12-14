const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const xlsx = require(process.env.SHEET);
const parser = require('../assets/js/workbook-parser');
const parse = bytes => parser.parseWorkbook(bytes,xlsx);
const keys = parsed => parsed.sheets.flatMap(sh => sh.records.map(row => row.awb));

(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', err => console.error(err));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'cdn.sheetjs.com') return route.fulfill({path:process.env.SHEET});
      const file = path.join(__dirname,'..',url.pathname);
      return fs.existsSync(file) ? route.fulfill({path:file}) : route.abort();
    });
    await page.goto('http://localhost/sortir.html');
    const all = keys(parse(fs.readFileSync(process.env.SOURCE)));
    const [a,b,c] = all;
    const count = async (id,n) => assert.equal(await page.textContent('#'+id), String(n));
    const scan = async key => {
      await page.fill('#scan-input',key);
      await page.press('#scan-input','Enter');
    };
    const download = async selector => {
      const promise = page.waitForEvent('download');
      await page.click(selector);
      return fs.readFileSync(await (await promise).path());
    };
    await page.setInputFiles('#source',process.env.SOURCE);
    await page.waitForSelector('#scan-input:enabled');
    await count('total',all.length);
    await scan(b);
    await scan(b);
    await scan('UNKNOWN-TEST');
    await count('dup-count',1);
    await count('bad-count',1);
    await page.click('#undo');
    await count('scanned',0);
    await page.click('.bulk summary');
    await page.fill('#bulk-input',[b,a].join('\n'));
    await page.click('#bulk-add');
    await page.click('#finish');
    await count('mFiles',1);
    await scan(a);
    await count('dup-count',2);
    await scan(c);
    await page.click('#finish');
    await count('mFiles',2);
    if (await page.isVisible('#scanAck')) await page.check('#scanAck');
    await page.click('#scanGenerate');
    const result = xlsx.read(await download('#scanOutputs .scan-file:first-child button'));
    const rows = xlsx.utils.sheet_to_json(result.Sheets[result.SheetNames[0]]);
    assert.deepEqual(rows.map(row=>row.ref_no),[b,a]);
    assert.deepEqual(keys(parse(await download('#batches .batch-card:first-child button'))),[b,a]);
    assert.deepEqual(keys(parse(await download('#download-remaining'))),all.slice(3));
    await page.setViewportSize({width:375,height:812});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    page.on('dialog',dialog=>dialog.accept());
    await page.click('#reset');
    await count('mFiles',0);
    await page.setInputFiles('#source',process.env.SOURCE);
    await page.click('.bulk summary');
    const reversed = all.slice().reverse();
    await page.fill('#bulk-input',reversed.join('\n'));
    await page.click('#bulk-add');
    await count('remaining',0);
    await page.click('#finish');
    if (await page.isVisible('#scanAck')) await page.check('#scanAck');
    await page.click('#scanGenerate');
    const full = xlsx.read(await download('#scanOutputs button'));
    assert.deepEqual(xlsx.utils.sheet_to_json(full.Sheets[full.SheetNames[0]]).map(r=>r.ref_no),reversed);
    await page.click('#reset');
    const mixed = xlsx.utils.book_new();
    for (const [name,awb,amount] of [['COD','000111222333',20000],['NON COD (SPESIAL HANDLING)','000444555666',0]]) {
      const table = [['No','No. AWB','Penerima','Alamat Penerima','Tlp1','Keterangan Barang','Nilai COD','Berat','Pengirim'],
        [1,awb,'Test','Test','08123456789','Test',amount,1,'Test']];
      xlsx.utils.book_append_sheet(mixed,xlsx.utils.aoa_to_sheet(table),name);
    }
    await page.setInputFiles('#source',{name:'mixed.xlsx',mimeType:'application/octet-stream',
      buffer:Buffer.from(xlsx.write(mixed,{bookType:'xlsx',type:'array'}))});
    await scan('000444555666');
    await scan('000111222333');
    await page.click('#finish');
    await count('mCod',1);
    await count('mNon',1);
    await count('mOut',2);
    await page.goto('http://localhost/scan-order.html');
    await page.setInputFiles('#scanInput',process.env.SOURCE);
    await page.waitForSelector('#scanGroup:enabled');
    await count('mFiles',1);
    console.log('Passed scanner and scan-order with',all.length,'AWBs');
  } finally { await browser.close(); }
})();
