(function() {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (cls) node.className = cls; return node; };
  const entries = []; let plan = {groups:[],duplicates:[],total:0}, outputs = [], busy = false, page = 0, note = '';
  const PAGE_SIZE = 25, MAX_FILE = 50 * 1024 * 1024;
  const input = $('scanInput'), drop = $('scanDrop'), select = $('scanGroup'), ack = $('scanAck');
  const money = new Intl.NumberFormat('id-ID');
  function button(text, label, click, disabled = false) { const b=el('button',text,'button button--ghost'); b.type='button'; b.title=label; b.setAttribute('aria-label',label); b.disabled=disabled; b.addEventListener('click',click); return b; }
  function clearOutputs() { outputs.forEach(SAPXExport.revokeFile); outputs=[]; $('scanOutputs').replaceChildren(el('p','Belum ada hasil konversi.','scan-note')); }
  function reset() { clearOutputs(); ack.checked=false; note=''; page=0; render(); }
  function setStatus(text, cls='') { $('scanStatus').textContent=text; $('scanStatus').className='scan-status'+(cls?' '+cls:''); }
  function details(parent, title, lines) { const d=el('details'), list=el('ul'); d.append(el('summary',title)); lines.forEach(line=>list.append(el('li',line))); d.append(list); parent.append(d); }
  function warnings(entry) { return entry.validation?.issues.filter(issue => !issue.id.endsWith('-empty')) || []; }
  function blocked() { return busy || !window.XLSX || !entries.length || entries.some(e=>e.error || !e.parsed || !e.parsed.supportedSheetCount || !(e.parsed.cod?.records.length || e.parsed.nonCod?.records.length)) || plan.duplicates.length > 0 || plan.total === 0; }
  function needsAck() { return entries.some(e=>warnings(e).length || e.parsed?.additionalSheets.length); }
  function updateGenerate() { $('scanGenerate').disabled=Boolean(blocked() || (needsAck() && !ack.checked)); }
  function renderPreview() {
    const group=plan.groups[Number(select.value)]; const rows=$('scanRows'); rows.replaceChildren();
    if (!group) { const tr=el('tr'), td=el('td','Belum ada data.'); td.colSpan=5; tr.append(td); rows.append(tr); $('scanPage').textContent='0 baris'; $('scanPrev').disabled=$('scanNext').disabled=true; return; }
    const first=page*PAGE_SIZE, end=Math.min(first+PAGE_SIZE,group.records.length);
    group.records.slice(first,end).forEach((record,i)=>{ const tr=el('tr'); [first+i+1,record.sourceRow,SAPXConverters.sanitizeOutputText(record.awb,{identifier:true}),record.recipientName,group.type==='cod'?'Rp '+money.format(SAPXConverters.cleanCurrency(record.codAmount).value):'–'].forEach(v=>tr.append(el('td',v))); rows.append(tr); });
    $('scanPage').textContent=`${first+1}–${end} dari ${group.records.length} baris`;
    $('scanPrev').disabled=page===0; $('scanNext').disabled=end>=group.records.length;
  }
  function render() {
    plan=SAPXScanOrder.createPlan(entries,new Date());
    $('mFiles').textContent=entries.length; $('mCod').textContent=plan.groups.filter(g=>g.type==='cod').reduce((n,g)=>n+g.records.length,0); $('mNon').textContent=plan.groups.filter(g=>g.type==='nonCod').reduce((n,g)=>n+g.records.length,0); $('mOut').textContent=plan.groups.length;
    if (drop) { drop.disabled=busy; input.disabled=busy; $('scanClear').disabled=busy||!entries.length; }
    const files=$('scanFiles'); files.replaceChildren();
    entries.forEach((entry,i)=>{
      const row=el('div',null,'scan-file'), copy=el('div',null,'scan-file-copy'), controls=el('div',null,'scan-file-controls');
      const count=(entry.parsed?.cod?.records.length||0)+(entry.parsed?.nonCod?.records.length||0);
      copy.append(el('strong',`${i+1}. ${entry.name}`),el('small',entry.error||(!entry.parsed?'Membaca Excel…':`${count} kiriman · ${entry.parsed.supportedSheetCount} sheet · ${entry.validation.skippedCount} baris dilewati`)));
      controls.append(button('↑','Naikkan '+entry.name,()=>{[entries[i-1],entries[i]]=[entries[i],entries[i-1]];reset();},busy||i===0),button('↓','Turunkan '+entry.name,()=>{[entries[i+1],entries[i]]=[entries[i],entries[i+1]];reset();},busy||i===entries.length-1),button('×','Hapus '+entry.name,()=>{entries.splice(i,1);reset();},busy)); row.append(copy); if(drop) row.append(controls); files.append(row);
    });
    const issues=$('scanIssues'); issues.replaceChildren();
    entries.forEach(entry=>{
      if (entry.error) details(issues,entry.name+': gagal dibaca',[entry.error]);
      else if (entry.parsed) {
        const lines=warnings(entry).map(issue=>`${issue.title} — ${issue.explanation}`);
        warnings(entry).forEach(issue=>{ if (issue.status==='skipped'||issue.status==='invalid') (issue.details||[]).forEach(d=>lines.push(`${d.sourceSheetName||''} baris ${d.sourceRow||'–'} / ${d.awb||'tanpa AWB'}: ${d.reason||''}`)); });
        if (entry.parsed.additionalSheets.length) lines.push('Sheet diabaikan: '+entry.parsed.additionalSheets.join(', '));
        if (lines.length) details(issues,`${entry.name} · ${warnings(entry).length} peringatan / isu`,lines);
      }
    });
    if (plan.duplicates.length) details(issues,`${plan.duplicates.length} AWB duplikat atau kosong setelah sanitasi — perbaiki sebelum ekspor`,plan.duplicates.map(d=>`${d.awb}: ${d.first} ↔ ${d.next}`));
    $('scanAckWrap').hidden=!needsAck()||Boolean(blocked());
    if (!window.XLSX) setStatus('SheetJS tidak tersedia. Muat ulang halaman dan pastikan CDN SheetJS dapat diakses.','is-error');
    else if (busy) setStatus('Memproses file Excel…');
    else if (!entries.length) setStatus(note||'Pilih file Excel untuk memulai.');
    else if (blocked()) setStatus('Ada file tanpa kiriman valid atau AWB duplikat. Perbaiki atau keluarkan file terkait sebelum konversi.','is-error');
    else setStatus(`${plan.total} kiriman siap dikonversi, ${plan.groups.length} output terpisah. ${note}${needsAck()?' Tinjau peringatan sebelum melanjutkan.':''}`,'is-ready');
    select.replaceChildren(); plan.groups.forEach((g,i)=>select.append(new Option(`${g.fileIndex+1}. ${g.sourceName} · ${g.sourceSheetName} · ${g.type==='cod'?'COD':'NON COD'} (${g.records.length})`,String(i))));
    if(!plan.groups.length) select.append(new Option('Belum ada data','-1')); select.disabled=!plan.groups.length; page=0; renderPreview(); updateGenerate();
  }
  async function addFiles(files) {
    if(busy||!window.XLSX||!files.length)return;
    busy=true; clearOutputs(); ack.checked=false; note=''; render();
    try {
      for(const file of files) {
        const entry={name:file.name}; entries.push(entry);
        try {
          if(!/\.(xlsx|xls)$/i.test(file.name)||!file.size||file.size>MAX_FILE) throw new Error('Gunakan XLSX atau XLS berisi data, maksimal 50 MB.');
          entry.parsed=SAPXParser.parseWorkbook(await file.arrayBuffer(),window.XLSX);
          entry.validation=SAPXValidation.validateWorkbook(entry.parsed);
          if(!entry.parsed.supportedSheetCount) throw new Error('Tidak ada sheet kiriman yang dikenali.');
          if(!(entry.parsed.cod?.records.length||entry.parsed.nonCod?.records.length)) throw new Error('Tidak ada kiriman yang dapat dikonversi.');
        } catch(err) {entry.error=err.message||'Excel tidak dapat dibaca.'; entry.parsed=null;}
        render();
      }
    } finally {busy=false; input.value=''; render();}
  }
  function generate() {
    if(blocked()||(needsAck()&&!ack.checked))return;
    clearOutputs(); const generated=[];
    try {
      for(const group of plan.groups) {
        const isCod=group.type==='cod', data=SAPXScanOrder.convertInOrder(group.records,group.type);
        const file=SAPXExport.createWorkbookFile({xlsx:window.XLSX,data,columns:isCod?SAPXConverters.COD_COLUMNS:SAPXConverters.NON_COD_COLUMNS,filename:group.filename,type:group.type,sourceSheetName:group.sourceSheetName,textColumns:isCod?['telp_penerima','instruksi_pengiriman','ref_no']:['origin_data_customer_phone','destination_data_customer_phone','ref_no']});
        generated.push(file);
      }
      outputs=generated; const container=$('scanOutputs'); container.replaceChildren();
      outputs.forEach((file,i)=>{ const group=plan.groups[i], row=el('div',null,'scan-file'), copy=el('div',null,'scan-file-copy'); copy.append(el('strong',file.filename),el('small',`${group.sourceName} · ${file.records} kiriman · ${group.type==='cod'?'COD':'NON COD'} · urutan sumber`)); const download=button('Download','Download '+file.filename,()=>SAPXExport.downloadFile(file)); download.className='button button--primary'; row.append(copy,download); container.append(row); });
      setStatus(`${outputs.length} file MILE berhasil dibuat. ${plan.total} kiriman mengikuti urutan sumber.`,'is-ready');
      $('scanOutputs').scrollIntoView({block:'nearest',behavior:'smooth'});
    } catch(err) {generated.forEach(SAPXExport.revokeFile);clearOutputs();setStatus('Gagal membuat Excel: '+err.message,'is-error');}
  }
  if (drop) {
  drop.addEventListener('click',()=>input.click()); input.addEventListener('change',()=>addFiles(Array.from(input.files)));
  drop.addEventListener('dragover',e=>{e.preventDefault();if(!busy)drop.classList.add('is-over');}); drop.addEventListener('dragleave',()=>drop.classList.remove('is-over')); drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('is-over');addFiles(Array.from(e.dataTransfer.files));});
  $('scanClear').addEventListener('click',()=>{entries.length=0;reset();});
  } else {
    SAPXSortir.init(batch => {
      if (batch) {
        batch.validation = SAPXValidation.validateWorkbook(batch.parsed);
        entries.push(batch);
      } else entries.length = 0;
      $('mile').hidden = !entries.length;
      reset();
      if (batch) $('mile').scrollIntoView({block:'start'});
    });
  }
  ack.addEventListener('change',updateGenerate); select.addEventListener('change',()=>{page=0;renderPreview();}); $('scanPrev').addEventListener('click',()=>{if(page>0){page--;renderPreview();}}); $('scanNext').addEventListener('click',()=>{page++;renderPreview();}); $('scanGenerate').addEventListener('click',generate);
  window.addEventListener('beforeunload',()=>outputs.forEach(SAPXExport.revokeFile)); render();
})();
