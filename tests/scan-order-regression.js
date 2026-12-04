'use strict';
const assert = require('node:assert/strict');
const converters = require('../assets/js/converters.js');
const scan = require('../assets/js/scan-order-core.js');
const records = [
  {awb:'000003',recipientName:'Zara',codAmount:9000,sourceRow:2,phone:'081234567890'},
  {awb:'000001',recipientName:'Ana',codAmount:1000,sourceRow:3,phone:'081234567891'},
  {awb:'000002',recipientName:'Budi',codAmount:5000,sourceRow:5,phone:'081234567892'}
];
for (const type of ['cod','nonCod']) {
  const data=scan.convertInOrder(records,type);
  assert.deepEqual(data.map(r=>r.ref_no),records.map(r=>r.awb));
  assert.deepEqual((type==='cod'?converters.convertCod(records):converters.convertNonCod(records)).map(r=>r.ref_no),['000001','000002','000003']);
  if(type==='nonCod') assert.deepEqual(data.map(r=>r.connote_code),[1,2,3]);
  else assert.deepEqual(data.map(r=>r.harga_barang),[9000,1000,5000]);
  for(let i=0;i<data.length;i++) {
    const expected=(type==='cod'?converters.convertCod([records[i]]):converters.convertNonCod([records[i]]))[0];
    if(type==='nonCod')expected.connote_code=i+1;
    assert.deepEqual(data[i],expected);
  }
}
const group=(name,type,records)=>({sourceSheetName:name,[type]:{records}});
const batch=(name,sheets)=>({name,parsed:{sheets}});
const batches=[batch('Hasil Scan 1.xlsx',[group('COD','cod',records.slice(0,2))]),batch('Hasil Scan 2.xlsx',[group('NON COD','nonCod',records.slice(2))])];
let plan=scan.createPlan(batches,new Date(2026,11,4));
assert.equal(plan.total,3);assert.equal(plan.duplicates.length,0);assert.equal(plan.groups.length,2);
assert.match(plan.groups[0].filename,/^01_Hasil Scan 1_SCAN_template_cod_/);assert.match(plan.groups[1].filename,/^02_Hasil Scan 2_SCAN_template_noncod_/);
assert.equal(scan.createPlan(batches.slice().reverse(),new Date()).groups[0].sourceName,'Hasil Scan 2.xlsx');
assert.equal(scan.createPlan([...batches,batch('duplicate.xlsx',[group('COD','cod',[records[0]])])],new Date()).duplicates.length,1);
assert.equal(scan.createPlan([batch('collision.xlsx',[group('COD','cod',[{...records[0],awb:'AB/1'},{...records[1],awb:'AB1'}])])],new Date()).duplicates.length,1);
const mixed=batch('Mixed.xlsx',[{sourceSheetName:'Karung A',cod:{records:records.slice(0,1)},nonCod:{records:records.slice(1)}}]);
assert.equal(scan.createPlan([mixed],new Date()).groups.length,2);
console.log('Scan-order regression passed: source order, legacy sort, mapping, batch names, mixed types and duplicate detection.');
