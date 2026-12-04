(function(root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./converters.js') : root.SAPXConverters);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SAPXScanOrder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(converters) {
  'use strict';
  // Reuse the legacy mapping one record at a time: its sorts cannot move a single row.
  // Do not modify the legacy converters or their default sorting behavior.
  function convertInOrder(records, type) {
    if (!['cod', 'nonCod'].includes(type)) throw new Error('Unknown shipment type');
    return records.map((record, index) => {
      const row = type === 'cod' ? converters.convertCod([record])[0] : converters.convertNonCod([record])[0];
      if (type === 'nonCod') row.connote_code = index + 1;
      return row;
    });
  }
  function createPlan(entries, date) {
    const groups = [], duplicates = [], seen = new Map(), names = new Set();
    entries.forEach((entry, fileIndex) => {
      if (!entry.parsed) return;
      const source = converters.sanitizeOutputText(entry.name.replace(/\.(xlsx|xls)$/i, '')).replace(/[. ]+$/g, '').slice(0, 90) || 'batch';
      entry.parsed.sheets.forEach(sheet => {
        for (const type of ['cod','nonCod']) {
          const records = sheet[type]?.records || [];
          if (!records.length) continue;
          const prefix = `${String(fileIndex + 1).padStart(2, '0')}_${source}_SCAN_`;
          const base = prefix + converters.createOutputFilename(type, date, sheet.sourceSheetName);
          let filename = base, suffix = 2;
          while (names.has(filename.toLowerCase())) filename = base.replace(/\.xlsx$/, `_${suffix++}.xlsx`);
          names.add(filename.toLowerCase());
          const group = { fileIndex, sourceName: entry.name, sourceSheetName: sheet.sourceSheetName, type, records, filename };
          groups.push(group);
          records.forEach(record => {
            const awb = converters.sanitizeOutputText(record.awb, { identifier: true });
            const key = awb.toLowerCase();
            const location = `${entry.name} / ${sheet.sourceSheetName} / baris ${record.sourceRow}`;
            if (!key) duplicates.push({ awb: record.awb, first: location, next: 'AWB kosong setelah sanitasi' });
            else if (seen.has(key)) duplicates.push({ awb, first: seen.get(key), next: location });
            else seen.set(key, location);
          });
        }
      });
    });
    return {groups, duplicates, total: groups.reduce((n,g) => n + g.records.length, 0)};
  }
  return { convertInOrder, createPlan };
});
