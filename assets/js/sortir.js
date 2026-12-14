// SAPX scanner adapted from the Clean PosNew batch workflow.
window.SAPXSortir = { init(onBatch) {
  'use strict';
  const $ = id => document.getElementById(id);
  const fmt = n => n.toLocaleString('id-ID');
  const canon = value => String(value).trim().toUpperCase();

  function loadWorkbook(bytes) {
    if (!window.XLSX) throw Error('SheetJS tidak tersedia. Muat ulang halaman.');
    const parsed = SAPXParser.parseWorkbook(bytes, XLSX);
    const records = [], index = new Map();
    let skipped = 0;
    for (const sh of parsed.sheets) {
      skipped += sh.skippedRows.length;
      for (const row of sh.records) {
        const key = canon(row.awb);
        const rec = { key, raw:row.awb, name:row.recipientName, sh, row };
        records.push(rec);
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(rec);
      }
    }
    if (!records.length) throw Error('Tidak ada AWB valid. Periksa kolom No. AWB pada Excel SAPX.');
    return {records, index, sheets:parsed.sheets, workbook:parsed.workbook, skipped, ignored:parsed.additionalSheets};
  }

  // Only copy the selected values. Preserve identifier text even for formatted numeric cells.
  function exportWorkbook(source, ordered) {
    const out = XLSX.utils.book_new();
    for (const sh of source.sheets) {
      const selected = ordered.filter(rec => rec.sh === sh);
      if (!selected.length) continue;
      const sheet = source.workbook.Sheets[sh.name];
      const range = XLSX.utils.decode_range(sheet['!ref']);
      const seq = sh.headers.findIndex(h => /^no[.]?$|^nomor$/i.test(h));
      const rows = [sh.headers];
      for (const {row} of selected) {
        const values = sh.headers.map((_, i) => {
          const c = i + range.s.c;
          if (i === seq) return rows.length;
          if (c === sh.fieldColumns.awb.index) return row.awb;
          if (c === sh.fieldColumns.recipientPhone?.index) return row.phone;
          return sheet[XLSX.utils.encode_cell({r:row.sourceRow-1,c})]?.v ?? null;
        });
        rows.push(values);
      }
      XLSX.utils.book_append_sheet(out, XLSX.utils.aoa_to_sheet(rows), sh.name);
    }
    return XLSX.write(out, {bookType:'xlsx', type:'array'});
  }
  let source=null, batches=[], active=[], assigned=new Map(), logs=[], start=1, busy=false, dirty=false, dup=0, bad=0;
  const number=()=>start+batches.length;
  function feedback(text,kind=''){ $('feedback').textContent=text;$('feedback').dataset.kind=kind; }
  function event(text,kind){logs.unshift({text,kind});if(logs.length>500)logs.pop();}
  function addAWB(raw){
    const key=canon(raw);if(!key)return 'empty'; const found=source.index.get(key);
    if(!found||found.length!==1){
    bad++;
    const text=found?`${key} • AWB ambigu (${found.length} baris sumber).`:`${key} • Tidak ditemukan.`;
    event(text,'error');
    return 'bad';
  }
    if(assigned.has(key)){dup++;event(`${key} • Sudah di Hasil Scan ${assigned.get(key)}.`,'warn');return 'dup';}
    const rec=found[0];active.push(rec);assigned.set(key,number());dirty=true;event(`${key} • Masuk Hasil Scan ${number()}.`,'ok');return 'ok';
  }
  function removeRec(rec){
    active=active.filter(r=>r!==rec);
    assigned.delete(rec.key);
    dirty=true;
    event(`${rec.key} • Dikeluarkan dari batch aktif.`,'warn');
    feedback(`${rec.key} dibatalkan. Kiriman kembali ke data belum scan.`,'warn');
    render();
    $('scan-input').focus();
  }
  function button(text,cls,action){
    const b=document.createElement('button');
    b.type='button';
    b.className=cls;
    b.textContent=text;
    b.disabled=busy;
    b.addEventListener('click',action);
    return b;
  }
  function elem(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
  function render(){
    const total=source?.records.length||0, scanned=assigned.size, remain=total-scanned,pct=total?scanned/total*100:0;
    for(const [id,n] of [['total',total],['scanned',scanned],['remaining',remain],['active-count',active.length],['dup-count',dup],['bad-count',bad]])$(id).textContent=fmt(n);
    $('active-label').textContent=$('batch-title').textContent=`Hasil Scan ${number()}`;
    $('percent').textContent=pct.toLocaleString('id-ID',{maximumFractionDigits:2})+'%';
    $('progress').value=pct;
    $('progress-detail').textContent=source?`${fmt(scanned)} dari ${fmt(total)} kiriman dipindahkan • ${batches.length} batch selesai`:'Upload Excel untuk memulai.';
    $('scanned-info').textContent=`${batches.length} batch selesai + batch aktif`;
    $('remain-info').textContent=source?source.sheets.map(s=>`${s.name}: ${fmt(s.records.filter(r=>!assigned.has(r.key)).length)}`).join(' • '):'Belum dipindahkan';
    $('table-count').textContent=`${fmt(active.length)} kiriman`;
    for(const id of ['scan-input','add','bulk-input','bulk-add','download-remaining','reset'])$(id).disabled=!source||busy;
    $('download-remaining').disabled=busy||!remain; $('source').disabled=busy;$('start-number').disabled=busy||assigned.size>0||batches.length>0;
    $('undo').disabled=$('finish').disabled=!active.length||busy;$('clear-log').disabled=!logs.length||busy;
    const tbody=$('scan-rows');
    tbody.replaceChildren();
    if(!active.length){
    const tr=elem('tr');
    const td=elem('td','Belum ada hasil scan.');
    td.colSpan=4;
    tr.append(td);
    tbody.append(tr);
  }
    active.forEach((rec,i)=>{
    const tr=elem('tr');
    const td=elem('td');
    td.append(elem('strong',rec.raw),elem('small',rec.name));
    const action=elem('td');
    action.append(button('Hapus','',()=>removeRec(rec)));
    tr.append(elem('td',fmt(i+1)),td,elem('td',rec.sh.name),action);
    tbody.append(tr);
  });
    const list=$('batches');list.replaceChildren();
    for(const batch of [...batches,{num:number(),rows:active,current:true}]){
    const card=elem('div',undefined,'batch-card');
    const info=elem('div');
    info.append(elem('strong',`Hasil Scan ${batch.num}.xlsx`),elem('small',`${fmt(batch.rows.length)} kiriman • ${batch.current?'Aktif':'Selesai'}`));
    const dl=button('Unduh','secondary-button',()=>download(batch.rows,`Hasil Scan ${batch.num}.xlsx`));
    dl.disabled=busy||!batch.rows.length;
    card.append(info,dl);
    list.append(card);
  }
    const log=$('log');
    log.replaceChildren();
    if(!logs.length)log.append(elem('li','Belum ada aktivitas.'));
    for(const e of logs.slice(0,100)){
    const li=elem('li',e.text);
    li.dataset.kind=e.kind;
    log.append(li);
  }
  }
  function download(rows,name){
    if(!source||busy)return;
    busy=true;
    render();
    try{
    const blob=new Blob([exportWorkbook(source,rows)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    feedback(`File ${name} dibuat (${fmt(rows.length)} kiriman). Periksa unduhan browser.`,'ok');
  }catch(e){
    feedback('Gagal membuat Excel: '+e.message,'error');
  }finally{
    busy=false;
    render();
  }}
  function clearSession(){
    onBatch(null);
    document.querySelector('.bulk').open = false;
    source=null;
    batches=[];
    active=[];
    assigned=new Map();
    logs=[];
    dup=bad=0;
    dirty=false;
    $('filename').textContent='Belum ada file dipilih';
    $('source-detail').textContent='Kolom No. AWB terdeteksi otomatis. Sumber tidak ditimpa.';
    $('load-status').textContent='';
    $('scan-input').value=$('bulk-input').value='';
    feedback('Upload Excel untuk mengaktifkan pemindaian.');
    render();
  }
  $('source').addEventListener('change',async e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(!file||busy)return;
    if(dirty&&!confirm('Ganti file? Semua batch sesi ini akan hilang. Pastikan hasil sudah diunduh.'))return;
    busy=true;
    render();
    $('load-status').textContent='Memeriksa struktur workbook…';
    $('load-status').dataset.kind='';
    try{
    if(!/\.xlsx$/i.test(file.name)||file.size>30*1024*1024)throw Error('Gunakan file .xlsx maksimal 30 MB.');
    const parsed=loadWorkbook(await file.arrayBuffer());
    clearSession();
    source=parsed;
    $('filename').textContent=file.name;
    $('source-detail').textContent=source.sheets.map(s=>`${s.name}: ${fmt(s.records.length)} kiriman`).join(' • ');
    const ambiguous=[...source.index.values()].filter(v=>v.length>1).length;
    $('load-status').textContent=[
      'Siap. '+fmt(source.skipped)+' baris tanpa AWB valid atau tidak dapat diklasifikasikan dilewati.',
      ambiguous ? ambiguous+' AWB ambigu diblokir.' : '',
      source.ignored.length ? 'Sheet diabaikan: '+source.ignored.join(', ') : ''
    ].join(' ');
    feedback('Siap scan. Arahkan scanner ke barcode, lalu Enter.','ok');
  }catch(err){
    $('load-status').textContent=err.message+(source?' File sebelumnya tetap aktif.':'');
    $('load-status').dataset.kind='error';
  }finally{
    busy=false;
    render();
    if(source && $('load-status').dataset.kind!=='error')$('scan-input').focus();
  }});
  function submit(){
    if(!source||busy)return;
    const raw=$('scan-input').value.trim();
    if(!raw)return;
    const result=addAWB(raw);
    feedback(logs[0].text,result==='ok'?'ok':result==='dup'?'warn':'error');
    $('scan-input').value='';
    render();
    $('scan-input').focus();
  }
  $('scan-input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit();}});$('add').addEventListener('click',submit);
  $('bulk-add').addEventListener('click',()=>{
    if(!source||busy)return;
    const lines=$('bulk-input').value.split(/\r?\n|\t/).map(s=>s.trim()).filter(Boolean);
    const counts={ok:0,dup:0,bad:0};
    for(const line of lines)counts[addAWB(line)]++;
    feedback(`${counts.ok} masuk batch • ${counts.dup} duplikat • ${counts.bad} tidak cocok.`,counts.bad?'error':counts.dup?'warn':'ok');
    $('bulk-input').value='';
    render();
    $('scan-input').focus();
  });
  $('undo').addEventListener('click',()=>{if(active.length&&!busy)removeRec(active[active.length-1]);});
  $('finish').addEventListener('click', () => {
    if (!active.length || busy) return;
    const num = number();
    try {
      const parsed = SAPXParser.parseWorkbook(exportWorkbook(source, active), XLSX);
      const keys = parsed.sheets.flatMap(sh => sh.records.map(row => canon(row.awb)));
      const expected = source.sheets.flatMap(sh => active.filter(rec => rec.sh === sh).map(rec => rec.key));
      if (keys.length !== expected.length || keys.some((key,i) => key !== expected[i])) {
        throw Error('Urutan atau jumlah AWB berubah. Periksa file sumber.');
      }
      onBatch({name:'Hasil Scan '+num+'.xlsx', parsed});
      batches.push({num, rows:active});
      active = [];
      feedback('Hasil Scan '+num+' selesai. Siap untuk batch berikutnya.', 'ok');
      render();
    } catch (err) {
      feedback('Gagal menyelesaikan batch: '+err.message, 'error');
    }
  });
  $('download-remaining').addEventListener('click',()=>{if(source)download(source.records.filter(r=>!assigned.has(r.key)),'Belum di Scan.xlsx');});
  $('reset').addEventListener('click',()=>{if(!dirty||confirm('Hapus sesi dan seluruh batch? Pastikan hasil sudah diunduh.'))clearSession();});
  $('clear-log').addEventListener('click',()=>{logs=[];dup=bad=0;render();});
  $('start-number').addEventListener('change',()=>{
    const n=Number($('start-number').value);
    start=Number.isInteger(n)&&n>=1&&n<=9999?n:1;
    $('start-number').value=start;
    render();
  });
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  render();
}};
