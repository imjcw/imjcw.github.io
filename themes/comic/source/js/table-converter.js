/*
 * 表格格式转换：CSV <-> Markdown <-> XLSX
 * 中间表示：rows = string[][]（首行视为表头，但不强制区分）
 */
(function () {
  'use strict';

  var DEFAULT_CODE = [
    '| 姓名 | 年龄 | 城市 |',
    '| --- | --- | --- |',
    '| 张三 | 28 | 北京 |',
    '| 李四 | 32 | 上海 |',
    '| 王五 | 25 | 深圳 |'
  ].join('\n');

  var input = document.getElementById('tool-input');
  var fileInput = document.getElementById('tool-file');
  var formatSel = document.getElementById('tc-format');
  var detectEl = document.getElementById('tc-detect');
  var output = document.getElementById('tool-output');
  var errorEl = document.getElementById('tool-error');
  var placeholder = document.getElementById('tool-placeholder');
  var tableWrap = document.getElementById('tc-table-wrap');

  var currentRows = null;   // string[][] | null
  var currentTab = 'paste'; // 'paste' | 'file'
  var currentFile = null;

  // ---------- 工具函数 ----------

  function showError(msg) {
    if (!msg) { errorEl.style.display = 'none'; return; }
    errorEl.textContent = msg;
    errorEl.style.display = 'block';
  }

  function showTable(rows) {
    if (!rows || !rows.length) {
      placeholder.style.display = 'block';
      tableWrap.style.display = 'none';
      tableWrap.innerHTML = '';
      return;
    }
    placeholder.style.display = 'none';
    var html = [];
    html.push('<table>');
    rows.forEach(function (row, ri) {
      html.push('<tr>');
      var tag = ri === 0 ? 'th' : 'td';
      row.forEach(function (cell) {
        html.push('<' + tag + '>' + renderInline(escapeHtml(cell)) + '</' + tag + '>');
      });
      html.push('</tr>');
    });
    html.push('</table>');
    tableWrap.innerHTML = html.join('');
    tableWrap.style.display = 'block';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // 行内 Markdown：在已转义的文本上渲染 **粗体**、*斜体*、`代码`
  function renderInline(s) {
    return s
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>');
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---------- CSV 解析/序列化 ----------

  function parseCSV(text) {
    var rows = [];
    var row = [];
    var field = '';
    var i = 0;
    var n = text.length;
    var inQuotes = false;

    function endField() { row.push(field); field = ''; }
    function endRow() { endField(); rows.push(row); row = []; }

    while (i < n) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; }
          else { inQuotes = false; i++; }
        } else { field += c; i++; }
      } else {
        if (c === '"') { inQuotes = true; i++; }
        else if (c === ',') { endField(); i++; }
        else if (c === '\r') { i++; } // 忽略，由 \n 处理
        else if (c === '\n') { endRow(); i++; }
        else { field += c; i++; }
      }
    }
    // 末尾
    if (field.length > 0 || row.length > 0) endRow();
    // 丢弃末尾完全空行
    while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
      rows.pop();
    }
    return rows;
  }

  function toCSV(rows) {
    return rows.map(function (row) {
      return row.map(function (cell) {
        var s = String(cell == null ? '' : cell);
        if (/[",\n]/.test(s)) {
          return '"' + s.replace(/"/g, '""') + '"';
        }
        return s;
      }).join(',');
    }).join('\n');
  }

  // ---------- Markdown 表格 解析/序列化 ----------

  function isMdAlignRow(cells) {
    return cells.every(function (c) {
      return /^:?-+:?$/.test(c);
    });
  }

  function parseMD(text) {
    var rawLines = text.split('\n');
    var rows = [];
    for (var li = 0; li < rawLines.length; li++) {
      var line = rawLines[li];
      // 必须包含 | 才视为表格行
      if (line.indexOf('|') === -1) continue;
      var trimmed = line.trim();
      // 去掉首尾 |
      if (trimmed.charAt(0) === '|') trimmed = trimmed.slice(1);
      if (trimmed.charAt(trimmed.length - 1) === '|') trimmed = trimmed.slice(0, -1);
      if (!trimmed) continue;
      var cells = trimmed.split('|').map(function (c) {
        return c.replace(/\\\|/g, '|').trim();
      });
      rows.push(cells);
    }
    // 丢弃对齐行（紧跟首行之后、且全部为 --- 的行）
    if (rows.length >= 2 && isMdAlignRow(rows[1])) {
      rows.splice(1, 1);
    }
    return rows;
  }

  function toMD(rows) {
    if (!rows.length) return '';
    var maxCols = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    var lines = rows.map(function (row) {
      var cells = [];
      for (var c = 0; c < maxCols; c++) {
        var v = String((row[c] == null ? '' : row[c])).replace(/\|/g, '\\|');
        cells.push(v);
      }
      return '| ' + cells.join(' | ') + ' |';
    });
    // 插入对齐行
    var sep = '| ' + rows[0].map(function () { return '---'; }).join(' | ') + ' |';
    lines.splice(1, 0, sep);
    return lines.join('\n');
  }

  // ---------- XLSX 读写（SheetJS） ----------

  function parseXLSX(data) {
    var type = (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) ? 'array' : 'binary';
    var wb = XLSX.read(data, { type: type });
    var first = wb.SheetNames[0];
    if (!first) throw new Error('工作簿中无工作表');
    var ws = wb.Sheets[first];
    var rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
    // 确保每行都是字符串数组
    return rows.map(function (r) {
      return (Array.isArray(r) ? r : []).map(function (c) { return String(c == null ? '' : c); });
    });
  }

  function toXLSX(rows) {
    var ws = XLSX.utils.aoa_to_sheet(rows);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    var out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ---------- 格式识别 ----------

  function detectFormat(text, fileName) {
    var name = (fileName || '').toLowerCase();
    if (name.endsWith('.csv')) return 'csv';
    if (name.endsWith('.md') || name.endsWith('.markdown')) return 'md';
    if (name.endsWith('.xlsx')) return 'xlsx';
    // 内容嗅探
    if (/<table/i.test(text)) return 'md'; // 含 HTML 表格，按 Markdown 处理（简化）
    var lines = text.split('\n').filter(function (l) { return l.trim(); });
    var pipeLines = lines.filter(function (l) { return l.indexOf('|') !== -1; });
    if (pipeLines.length >= 2 && pipeLines.length / lines.length > 0.5) return 'md';
    return 'csv';
  }

  // ---------- 解析入口 ----------

  function parseText(text, fmt) {
    if (fmt === 'csv') return parseCSV(text);
    if (fmt === 'md') return parseMD(text);
    throw new Error('文本输入不支持 XLSX 格式，请上传文件');
  }

  function renderDetect(fmt) {
    var label = { csv: 'CSV', md: 'Markdown', xlsx: 'XLSX' }[fmt] || fmt;
    detectEl.textContent = '已识别：' + label;
  }

  function doRender() {
    if (!currentRows || !currentRows.length) {
      placeholder.style.display = 'block';
      tableWrap.style.display = 'none';
      return;
    }
    showTable(currentRows);
  }

  function parseFromCurrent() {
    showError(null);
    var fmt = formatSel.value;
    try {
      if (currentTab === 'paste') {
        var text = input.value;
        if (!text.trim()) { currentRows = null; doRender(); detectEl.textContent = ''; return; }
        var f = fmt === 'auto' ? detectFormat(text, '') : fmt;
        currentRows = parseText(text, f);
        if (fmt === 'auto') renderDetect(f);
      } else {
        if (!currentFile) { currentRows = null; doRender(); detectEl.textContent = ''; return; }
        var name = currentFile.name || '';
        var detected = fmt === 'auto' ? detectFormat('', name) : fmt;
        if (detected === 'xlsx') {
          var reader = new FileReader();
          reader.onload = function () {
            try {
              currentRows = parseXLSX(reader.result);
              if (fmt === 'auto') renderDetect(detected);
              doRender();
            } catch (e) {
              currentRows = null;
              showError('XLSX 解析失败：' + (e && e.message ? e.message : e));
              doRender();
            }
          };
          reader.onerror = function () { showError('文件读取失败'); };
          reader.readAsArrayBuffer(currentFile);
          return; // 异步
        } else {
          var tr = new FileReader();
          tr.onload = function () {
            try {
              currentRows = parseText(tr.result, detected);
              if (fmt === 'auto') renderDetect(detected);
              doRender();
            } catch (e) {
              currentRows = null;
              showError('解析失败：' + (e && e.message ? e.message : e));
              doRender();
            }
          };
          tr.onerror = function () { showError('文件读取失败'); };
          tr.readAsText(currentFile);
          return; // 异步
        }
      }
    } catch (e) {
      currentRows = null;
      showError('解析失败：' + (e && e.message ? e.message : e));
    }
    doRender();
  }

  // ---------- 导出 ----------

  function exportAs(fmt) {
    if (!currentRows || !currentRows.length) { showError('暂无可导出的数据'); return; }
    try {
      if (fmt === 'csv') {
        downloadBlob(new Blob([toCSV(currentRows)], { type: 'text/csv;charset=utf-8' }), 'table.csv');
      } else if (fmt === 'md') {
        downloadBlob(new Blob([toMD(currentRows)], { type: 'text/markdown;charset=utf-8' }), 'table.md');
      } else if (fmt === 'xlsx') {
        downloadBlob(toXLSX(currentRows), 'table.xlsx');
      }
    } catch (e) {
      showError('导出失败：' + (e && e.message ? e.message : e));
    }
  }

  // ---------- 事件绑定 ----------

  var renderTimer = null;
  function debouncedParse() {
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = setTimeout(parseFromCurrent, 400);
  }

  input.addEventListener('input', debouncedParse);

  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) {
      currentFile = fileInput.files[0];
      parseFromCurrent();
    }
  });

  formatSel.addEventListener('change', function () {
    if (formatSel.value !== 'auto') {
      detectEl.textContent = '';
    }
    parseFromCurrent();
  });

  // segmented control -> drives hidden native select
  function initSeg(segEl) {
    var inputEl = document.getElementById(segEl.getAttribute('data-target'));
    function activate(btn) {
      segEl.querySelectorAll('.fav-seg-btn').forEach(function (b) { b.classList.remove('is-active'); });
      if (btn) btn.classList.add('is-active');
    }
    segEl.querySelectorAll('.fav-seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activate(btn);
        inputEl.value = btn.getAttribute('data-val');
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    var init = null;
    segEl.querySelectorAll('.fav-seg-btn').forEach(function (b) { if (b.getAttribute('data-val') === inputEl.value) init = b; });
    activate(init);
  }
  document.querySelectorAll('.fav-seg').forEach(initSeg);

  // 标签页切换
  var tabButtons = document.querySelectorAll('#tc-tabs .fav-tab');
  tabButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchTab(btn.getAttribute('data-tab'));
    });
  });

  function switchTab(tab) {
    currentTab = tab;
    tabButtons.forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('#tc-tabs ~ .fav-panel').forEach(function (p) {
      p.classList.toggle('is-active', p.getAttribute('data-panel') === tab);
    });
    parseFromCurrent();
  }

  document.getElementById('tool-clear').addEventListener('click', function () {
    if (currentTab === 'paste') { input.value = ''; input.focus(); }
    else { currentFile = null; fileInput.value = ''; }
    currentRows = null;
    detectEl.textContent = '';
    showError(null);
    doRender();
  });

  document.getElementById('tool-example').addEventListener('click', function () {
    switchTab('paste');
    input.value = DEFAULT_CODE;
    parseFromCurrent();
    input.focus();
  });

  document.getElementById('tool-export-csv').addEventListener('click', function () { exportAs('csv'); });
  document.getElementById('tool-export-md').addEventListener('click', function () { exportAs('md'); });
  document.getElementById('tool-export-xlsx').addEventListener('click', function () { exportAs('xlsx'); });

  // 初始渲染
  if (input.value && input.value.trim()) {
    parseFromCurrent();
  }
})();
