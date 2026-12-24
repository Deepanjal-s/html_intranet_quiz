// js/auth.js

const DEFAULT_NAMESERVER_URL = 'https://expressjs-api-intranet-nameserver.onrender.com';

// report.html?demo=1 shows a built-in sample report with made-up data. On that page only: no sign-in redirect,
// no Supabase client, no student SSO calls and no DB Config button. Every other page behaves as before.
window.LEVELUP_REPORT_DEMO = /(^|\/)report(\.html)?$/.test(location.pathname)
  && new URLSearchParams(location.search).get('demo') === '1';

// Global HTML Escape Utility
window.escapeHtml = function(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

window.formatQuestionText = function(str) {
  if (!str) return '';

  const formatInline = function(text) {
    if (!text) return '';
    return window.escapeHtml(text)
      .replace(/`([^`\n]+)`/g, '<code class="formatted-inline-code">$1</code>')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '<span class="formatted-frac"><span>$1</span><span>$2</span></span>')
      .replace(/\\overline\{([^{}]+)\}/g, '<span class="formatted-overline">$1</span>')
      .replace(/\*\*([^\*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^\*\n]+)\*/g, '<em>$1</em>');
  };

  const rawLines = String(str).split(/\r?\n/);
  const processedSegments = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (trimmed.includes('|') && i + 1 < rawLines.length) {
      const nextTrimmed = rawLines[i + 1].trim();
      const isDelimiter = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(nextTrimmed);

      if (isDelimiter) {
        const cleanRow = function(r) {
          let s = r.trim();
          if (s.startsWith('|')) s = s.slice(1);
          if (s.endsWith('|')) s = s.slice(0, -1);
          return s.split('|').map(function(c) { return c.trim(); });
        };

        const headers = cleanRow(trimmed);
        const delims = cleanRow(nextTrimmed);
        const alignments = delims.map(function(d) {
          const l = d.startsWith(':');
          const r = d.endsWith(':');
          if (l && r) return 'center';
          if (r) return 'right';
          return 'left';
        });

        const rows = [];
        i += 2; // skip header and delimiter

        while (i < rawLines.length && rawLines[i].trim().includes('|') && rawLines[i].trim().length > 0) {
          rows.push(cleanRow(rawLines[i]));
          i++;
        }

        const tableJson = JSON.stringify({ headers: headers, rows: rows });
        const escapedTableJson = tableJson.replace(/"/g, '&quot;');

        let tableHtml = '<div class="my-4 overflow-x-auto rounded-xl border border-slate-200 shadow-sm bg-white question-markdown-table-wrap" data-table="' + escapedTableJson + '">';
        tableHtml += '<table class="min-w-full divide-y divide-slate-200 text-sm border-collapse">';
        tableHtml += '<thead class="bg-slate-100/90 text-slate-800 font-bold"><tr>';

        headers.forEach(function(h, idx) {
          const align = alignments[idx] || 'left';
          const alignClass = align === 'center' ? 'text-center' : (align === 'right' ? 'text-right' : 'text-left');
          tableHtml += '<th class="px-4 py-2.5 ' + alignClass + ' font-bold text-slate-800 border-r last:border-r-0 border-slate-200">' + formatInline(h) + '</th>';
        });

        tableHtml += '</tr></thead>';
        tableHtml += '<tbody class="divide-y divide-slate-100 bg-white">';

        rows.forEach(function(row, rIdx) {
          const zebra = rIdx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white';
          tableHtml += '<tr class="' + zebra + ' hover:bg-slate-50 transition">';
          row.forEach(function(cell, idx) {
            const align = alignments[idx] || 'left';
            const alignClass = align === 'center' ? 'text-center' : (align === 'right' ? 'text-right' : 'text-left');
            const isNumeric = /^-?\d+(\.\d+)?%?$/.test(cell);
            const numClass = isNumeric ? ' font-mono font-medium' : '';
            tableHtml += '<td class="px-4 py-2 ' + alignClass + numClass + ' text-slate-700 border-r last:border-r-0 border-slate-100">' + formatInline(cell) + '</td>';
          });
          tableHtml += '</tr>';
        });

        tableHtml += '</tbody></table>';

        tableHtml += '<div class="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">';
        tableHtml += '  <span class="flex items-center gap-1.5 font-semibold text-slate-700">';
        tableHtml += '    <i data-lucide="table" class="w-3.5 h-3.5 text-emerald-600"></i> Table Data (' + rows.length + ' rows)';
        tableHtml += '  </span>';
        tableHtml += '  <div class="flex items-center gap-2">';
        tableHtml += '    <button type="button" onclick="window.copyQuestionTableData(this)" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold text-[11px] transition shadow-xs cursor-pointer">';
        tableHtml += '      <i data-lucide="copy" class="w-3 h-3 text-slate-500"></i> Copy Data';
        tableHtml += '    </button>';
        tableHtml += '    <button type="button" onclick="window.loadTableDataToEditor(this)" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition shadow-xs cursor-pointer">';
        tableHtml += '      <i data-lucide="arrow-down-to-line" class="w-3 h-3"></i> Load into Table Editor';
        tableHtml += '    </button>';
        tableHtml += '  </div>';
        tableHtml += '</div>';
        tableHtml += '</div>';

        processedSegments.push(tableHtml);
        continue;
      }
    }

    processedSegments.push(formatInline(line));
    i++;
  }

  return processedSegments.join('<br>');
};
var formatQuestionText = window.formatQuestionText;

// Initialize Supabase Client from localStorage or window variables
window.initSupabaseFromStorage = function() {
  const storedUrl = localStorage.getItem('SUPABASE_URL');
  const storedKey = localStorage.getItem('SUPABASE_ANON_KEY');

  let url = (storedUrl || window.SUPABASE_URL || '').trim();
  url = url.replace(/\/rest\/v1\/?$/i, '').replace(/\/auth\/v1\/?$/i, '').replace(/\/+$/, '');
  const key = (storedKey || window.SUPABASE_ANON_KEY || '').trim();

  if (url && key && window.supabase && typeof window.supabase.createClient === 'function') {
    window.SUPABASE_URL = url;
    window.SUPABASE_ANON_KEY = key;
    localStorage.setItem('SUPABASE_URL', url);
    window.supabaseClient = window.supabase.createClient(url, key);
    return window.supabaseClient;
  }
  return null;
};

// Parent view: report.html opened from a parent share link (#share=...). It reads one report through the SSO and
// must not touch Supabase or the student session, so the client and the student check below are skipped. It only
// turns things off, and only on report.html with #share, so every other page and mode works as before.
window.LEVELUP_PARENT_VIEW = /(^|\/)report(\.html)?$/.test(location.pathname)
  && new URLSearchParams(location.hash.replace(/^#/, '')).has('share');

// Initialize client immediately
if (!window.LEVELUP_REPORT_DEMO && !window.LEVELUP_PARENT_VIEW) window.initSupabaseFromStorage();

// Auto-fetch default configuration if not yet configured in localStorage
window.__autoInitPromise = (async function autoInitConfig() {
  if (window.LEVELUP_REPORT_DEMO || window.LEVELUP_PARENT_VIEW) return null;
  if (window.supabaseClient) return window.supabaseClient;
  if (!localStorage.getItem('SUPABASE_URL') || !localStorage.getItem('SUPABASE_ANON_KEY')) {
    if (window.DEFAULT_SUPABASE_URL && window.DEFAULT_SUPABASE_ANON_KEY) {
      window.SUPABASE_URL = window.DEFAULT_SUPABASE_URL;
      window.SUPABASE_ANON_KEY = window.DEFAULT_SUPABASE_ANON_KEY;
      localStorage.setItem('SUPABASE_URL', window.DEFAULT_SUPABASE_URL);
      localStorage.setItem('SUPABASE_ANON_KEY', window.DEFAULT_SUPABASE_ANON_KEY);
      return window.initSupabaseFromStorage();
    }
    try {
      const defaultPin = localStorage.getItem('SUPABASE_CONFIG_PIN') || '012345';
      if (typeof window.fetchSupabaseConfig === 'function') {
        await window.fetchSupabaseConfig(defaultPin);
      }
    } catch (e) {
      try {
        if (typeof window.fetchSupabaseConfig === 'function') {
          await window.fetchSupabaseConfig('123456');
        }
      } catch (e2) {
        console.warn('Auto config init skipped:', e2);
      }
    }
  }
  return window.initSupabaseFromStorage();
})();

window.ensureSupabaseClient = async function() {
  if (window.LEVELUP_REPORT_DEMO || window.LEVELUP_PARENT_VIEW) return null;
  if (window.supabaseClient) return window.supabaseClient;
  window.initSupabaseFromStorage();
  if (window.supabaseClient) return window.supabaseClient;
  if (window.__autoInitPromise) {
    try { await window.__autoInitPromise; } catch (e) {}
  }
  return window.initSupabaseFromStorage();
};

// The PIN record's "sso" setting: only true, or {"levelup": true}, turns the shared sign-in on (js/studentSso.js reads
// the same setting for students). Parent report links are served by the shared sign-in server, so they need it on.
function levelupSsoOn(config) {
  const setting = config && config.sso;
  return setting === true || Boolean(setting && typeof setting === 'object' && setting.levelup === true);
}
// For this device's saved school connection: 'on', 'off', or nothing when it was saved without reading the setting
// (by an older version, or without the PIN service). Then parentLinksOffForPin looks it up before a link is made.
window.parentLinksOff = () => localStorage.getItem('SUPABASE_CONFIG_SSO') === 'off';
window.parentLinksOffForPin = async function(pin) {
  const isSaved = localStorage.getItem('SUPABASE_CONFIG_PIN') === pin;
  const known = isSaved && localStorage.getItem('SUPABASE_CONFIG_SSO');
  if (known === 'on' || known === 'off') return known === 'off';
  let data = null;
  try {
    const response = await fetch(`${DEFAULT_NAMESERVER_URL.replace(/\/$/, '')}/api/config/get`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid: '', pin }), signal: AbortSignal.timeout(60000),
    });
    if (response.status < 500 && response.status !== 429 && response.status !== 408) data = await response.json();
  } catch (e) { /* no answer */ }
  if (!data || typeof data !== 'object') throw new Error('The school PIN service is not answering, so the link was not made. Try again in a minute.');
  if (!data.success || !data.config) throw new Error('That school PIN did not work. Check it and try again.');
  const on = levelupSsoOn(data.config);
  if (isSaved) localStorage.setItem('SUPABASE_CONFIG_SSO', on ? 'on' : 'off');
  return !on;
};

// Supabase Config Fetch & Management Logic
window.fetchSupabaseConfig = async function(pin) {
  const cleanPin = (pin || '').trim();
  if (!cleanPin) {
    throw new Error("PIN is required");
  }

  const candidateHosts = [DEFAULT_NAMESERVER_URL];

  // Unique list of hosts
  const uniqueHosts = Array.from(new Set(candidateHosts));
  let result = null;
  let fromRecord = true;
  let lastError = null;

  for (const host of uniqueHosts) {
    const endpoint = `${host.replace(/\/$/, '')}/api/config/get`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid: '', pin: cleanPin }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        if (data && data.success && data.config) {
          result = data;
          break;
        } else if (data && data.error) {
          lastError = new Error(data.error);
        }
      } else {
        const errData = await response.json().catch(() => ({}));
        lastError = new Error(errData.error || `Server error (${response.status})`);
      }
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err;
    }
  }

  if (!result) {
    const isDefaultPin = cleanPin === '012345' || cleanPin === '123456' || cleanPin === 'default';
    const hasDefaultConfig = !!(window.DEFAULT_SUPABASE_URL && window.DEFAULT_SUPABASE_ANON_KEY);

    if (hasDefaultConfig && isDefaultPin) {
      fromRecord = false;
      result = {
        success: true,
        config: {
          url: window.DEFAULT_SUPABASE_URL,
          anonKey: window.DEFAULT_SUPABASE_ANON_KEY
        },
        name: 'Default Quiz Platform Config'
      };
    } else {
      throw lastError || new Error('Could not connect to the intranet nameserver for this PIN.');
    }
  }

  if (!result || !result.config) {
    throw new Error('Invalid configuration structure received from server.');
  }

  let url = result.config?.url || result.config?.projectUrl || result.config?.supabaseUrl || result.config?.project_url || window.DEFAULT_SUPABASE_URL;
  url = String(url || '').trim().replace(/\/rest\/v1\/?$/i, '').replace(/\/auth\/v1\/?$/i, '').replace(/\/+$/, '');
  const anonKey = result.config?.anonKey || result.config?.apiKey || result.config?.supabaseAnonKey || result.config?.anon_key || window.DEFAULT_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error('No valid Supabase URL or Anon Key found in configuration for this PIN.');
  }

  const configName = result.name || 'School database';

  // Persist to localStorage
  localStorage.setItem('SUPABASE_URL', url);
  localStorage.setItem('SUPABASE_ANON_KEY', anonKey);
  localStorage.setItem('SUPABASE_CONFIG_NAME', configName);
  localStorage.setItem('SUPABASE_CONFIG_PIN', cleanPin);
  if (fromRecord) localStorage.setItem('SUPABASE_CONFIG_SSO', levelupSsoOn(result.config) ? 'on' : 'off');
  else localStorage.removeItem('SUPABASE_CONFIG_SSO');

  // Update in-memory window variables & re-initialize client
  window.SUPABASE_URL = url;
  window.SUPABASE_ANON_KEY = anonKey;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    window.supabaseClient = window.supabase.createClient(url, anonKey);
  }

  return {
    url,
    anonKey,
    name: configName,
    pin: cleanPin
  };
};

window.resetSupabaseConfig = function() {
  localStorage.removeItem('SUPABASE_URL');
  localStorage.removeItem('SUPABASE_ANON_KEY');
  localStorage.removeItem('SUPABASE_CONFIG_NAME');
  localStorage.removeItem('SUPABASE_CONFIG_PIN');
  localStorage.removeItem('SUPABASE_CONFIG_SSO');
  localStorage.removeItem('SUPABASE_CONFIG_UUID');

  if (window.DEFAULT_SUPABASE_URL && window.DEFAULT_SUPABASE_ANON_KEY) {
    localStorage.setItem('SUPABASE_URL', window.DEFAULT_SUPABASE_URL);
    localStorage.setItem('SUPABASE_ANON_KEY', window.DEFAULT_SUPABASE_ANON_KEY);
  }

  window.SUPABASE_URL = window.DEFAULT_SUPABASE_URL || "";
  window.SUPABASE_ANON_KEY = window.DEFAULT_SUPABASE_ANON_KEY || "";
  if (window.SUPABASE_URL && window.SUPABASE_ANON_KEY && window.supabase && typeof window.supabase.createClient === 'function') {
    window.supabaseClient = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  }
};

// Modal Handler
window.openSupabaseConfigModal = function() {
  let modal = document.getElementById('supabase-config-modal');
  
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'supabase-config-modal';
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-md w-full p-6 space-y-5 animate-slide-up relative">
        <button id="modal-close-icon" class="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition-colors p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
          <i data-lucide="x" class="w-5 h-5"></i>
        </button>

        <div class="flex items-center gap-3">
          <span class="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
            <i data-lucide="database" class="w-6 h-6"></i>
          </span>
          <div>
            <h3 class="text-lg font-bold text-slate-900">Fetch Supabase Config</h3>
            <p class="text-xs text-slate-500">Enter PIN / OTP to retrieve configuration</p>
          </div>
        </div>

        <div id="modal-status-card" class="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs flex justify-between items-center">
          <div>
            <span class="text-slate-500 font-medium">Status:</span>
            <span id="modal-status-text" class="font-semibold text-slate-800 ml-1">Loading...</span>
          </div>
          <span id="modal-status-badge" class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"></span>
        </div>

        <div id="modal-alert" class="hidden p-3.5 rounded-xl text-xs font-medium"></div>

        <form id="modal-config-form" class="space-y-4" autocomplete="off">
          <div>
            <label for="modal-pin" class="block text-xs font-semibold text-slate-700 mb-1">Enter PIN / OTP <span class="text-rose-500">*</span></label>
            <input
              id="modal-pin"
              type="password"
              inputmode="numeric"
              autocomplete="off"
              required
              placeholder="e.g. 888349"
              class="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base font-mono text-center font-bold tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900"
            />
          </div>

          <div class="flex items-center gap-3 pt-2">
            <button
              type="submit"
              id="modal-fetch-btn"
              class="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <i data-lucide="download" class="w-4 h-4"></i>
              <span id="modal-fetch-btn-text">Fetch Config</span>
            </button>
            <button
              type="button"
              id="modal-reset-btn"
              class="py-2.5 px-4 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold text-sm rounded-xl transition cursor-pointer"
            >
              Reset Default
            </button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    if (window.lucide) window.lucide.createIcons();

    // Event handlers
    const closeBtn = document.getElementById('modal-close-icon');
    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));

    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    const resetBtn = document.getElementById('modal-reset-btn');
    resetBtn.addEventListener('click', () => {
      window.resetSupabaseConfig();
      window.showToast('Reset to default Supabase configuration.', 'info');
      updateModalStatus();
      window.renderHeader(window.currentUser);
    });

    const form = document.getElementById('modal-config-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = document.getElementById('modal-pin').value;
      const fetchBtn = document.getElementById('modal-fetch-btn');
      const fetchBtnText = document.getElementById('modal-fetch-btn-text');
      const alertBox = document.getElementById('modal-alert');

      alertBox.className = 'hidden';
      fetchBtn.disabled = true;
      fetchBtnText.textContent = 'Fetching...';

      try {
        const res = await window.fetchSupabaseConfig(pin);
        window.showToast(`Connected to: ${res.name}`, 'success');
        updateModalStatus();
        window.renderHeader(window.currentUser);
        setTimeout(() => modal.classList.add('hidden'), 800);
      } catch (err) {
        alertBox.className = 'p-3.5 rounded-xl text-xs font-medium bg-rose-50 border border-rose-200 text-rose-800 block';
        alertBox.textContent = err.message;
        window.showToast(err.message, 'error');
      } finally {
        fetchBtn.disabled = false;
        fetchBtnText.textContent = 'Fetch Config';
      }
    });
  }

  function updateModalStatus() {
    const statusText = document.getElementById('modal-status-text');
    const statusBadge = document.getElementById('modal-status-badge');
    const pinInput = document.getElementById('modal-pin');
    const savedPin = localStorage.getItem('SUPABASE_CONFIG_PIN');
    const savedName = displayConfigName('');

    if (savedPin || localStorage.getItem('SUPABASE_CONFIG_NAME')) {
      statusText.textContent = savedName || 'School PIN saved';
      statusBadge.textContent = 'Custom PIN Config';
      statusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200';
      if (pinInput && savedPin) pinInput.value = savedPin;
    } else {
      statusText.textContent = 'Default Project Config';
      statusBadge.textContent = 'Default';
      statusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-200 text-slate-700';
      if (pinInput) pinInput.value = '';
    }
  }

  updateModalStatus();
  modal.classList.remove('hidden');
};


// Universal Clipboard Utility (works across HTTP, HTTPS, Intranet, and WebView)
window.copyToClipboard = async function(text) {
  if (text === undefined || text === null) return false;
  const str = String(text);

  // 1. Try modern navigator.clipboard API if available
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch (err) {
      console.warn('navigator.clipboard.writeText failed, using textarea fallback:', err);
    }
  }

  // 2. Robust fallback using hidden textarea and execCommand('copy')
  try {
    const textarea = document.createElement('textarea');
    textarea.value = str;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);

    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, str.length);

    const success = document.execCommand('copy');
    document.body.removeChild(textarea);
    if (success) return true;
  } catch (err) {
    console.warn('execCommand copy failed:', err);
  }

  // 3. Fallback prompt for environments where clipboard is completely disabled
  try {
    window.prompt('Copy to clipboard (Ctrl+C / Cmd+C):', str);
    return true;
  } catch (e) {
    return false;
  }
};

// Custom Toast notification system
window.showToast = function(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md w-full sm:w-auto px-4 sm:px-0';
    document.body.appendChild(container);
  }

  const toastId = 'toast-' + Math.random().toString(36).substring(2, 9);
  
  let borderBgClass = 'border-slate-200 bg-slate-50 text-slate-900';
  let iconHtml = '<i data-lucide="info" class="w-5 h-5 text-blue-600"></i>';
  if (type === 'success') {
    borderBgClass = 'border-emerald-100 bg-emerald-50 text-emerald-900';
    iconHtml = '<i data-lucide="check-circle" class="w-5 h-5 text-emerald-600"></i>';
  } else if (type === 'error') {
    borderBgClass = 'border-rose-100 bg-rose-50 text-rose-900';
    iconHtml = '<i data-lucide="alert-circle" class="w-5 h-5 text-rose-600"></i>';
  }

  const toastEl = document.createElement('div');
  toastEl.id = toastId;
  toastEl.className = `flex items-start gap-3 p-4 rounded-xl shadow-lg border animate-slide-up bg-white ${borderBgClass}`;
  toastEl.innerHTML = `
    <span class="mt-0.5">${iconHtml}</span>
    <div class="flex-1 text-sm font-medium pr-2">${message}</div>
    <button onclick="document.getElementById('${toastId}').remove()" class="text-slate-400 hover:text-slate-600 transition-colors p-0.5 rounded-lg hover:bg-slate-100">
      <i data-lucide="x" class="w-4 h-4"></i>
    </button>
  `;
  container.appendChild(toastEl);
  if (window.lucide) {
    window.lucide.createIcons();
  }

  setTimeout(() => {
    const el = document.getElementById(toastId);
    if (el) el.remove();
  }, 4000);
};

// Check Auth State on DOMContentLoaded
window.checkAuth = async function(requiredRole = 'teacher') {
  // The sample report needs nobody signed in and must not call Supabase.
  if (window.LEVELUP_REPORT_DEMO) {
    window.currentUser = null;
    return null;
  }
  const path = window.location.pathname;
  const isLoginPage = path.includes('login');
  const isTeacherPage = path.includes('dashboard') || 
                        path.includes('questions') || 
                        path.includes('create') || 
                        path.includes('reports'); // reports.html only. report.html is shared: teachers and
                                                  // students (own results); js/report.js decides and redirects.

  // Ensure supabase client is ready before checking auth
  if (typeof window.ensureSupabaseClient === 'function') {
    await window.ensureSupabaseClient();
  }

  if (!window.supabaseClient || !window.supabaseClient.auth) {
    window.currentUser = null;
    if (isTeacherPage) {
      window.location.href = 'login.html';
    }
    return null;
  }

  let user = null;
  try {
    const { data: { session } } = await window.supabaseClient.auth.getSession();
    user = session ? session.user : null;
  } catch (err) {
    console.warn('Auth session check skipped/failed:', err);
  }
  window.currentUser = user;

  if (isTeacherPage) {
    if (!user) {
      window.location.href = 'login.html';
      return null;
    }

    try {
      await window.ensureTeacherProfile(user);
    } catch (err) {
      console.error('Failed to ensure teacher profile:', err);
      window.showToast('Could not prepare your teacher account. Please sign in again.', 'error');
      return null;
    }
  }

  if (isLoginPage) {
    if (user) {
      try {
        await window.ensureTeacherProfile(user);
      } catch (err) {
        console.error('Failed to ensure teacher profile:', err);
      }
      window.location.href = 'dashboard.html';
      return null;
    }
  }

  return user;
};

window.ensureTeacherProfile = async function(user) {
  if (!user || !user.id) return;

  const fullName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    (user.email ? user.email.split('@')[0] : 'Teacher');

  const { error } = await window.supabaseClient
    .from('profiles')
    .upsert({
      id: user.id,
      email: user.email || '',
      full_name: fullName,
    }, { onConflict: 'id' });

  if (error) throw error;
};

// ==========================================
// Student sign-in through the one TechNikh student SSO
// ==========================================
// Students sign in at the SSO server (window.LEVELUP_SSO_URL) with their school PIN and admission number, plus
// either class PIN + phone or their own password. Schools without class PINs need only the phone.
// The SSO is used only if the school's PIN record turns it on for LevelUp; otherwise js/studentSso.js signs in directly to
// the school's Supabase, for this browser tab only. With it on, the SSO keeps the session in an HttpOnly cookie shared by Slide
// Studio, HTML Studio and LevelUp, so a student already signed in there is signed in here. The browser stores no phone and no student record:
// the profile below lives in memory and is fetched again on every load and window focus.
// Every student read and write goes through window.levelupAction (student_sso_private.levelup_student_action).
const LEVELUP_AUTH_SCRIPT = document.currentScript ? document.currentScript.src : location.href;
const LEVELUP_PIN_KEY = 'levelup-school-pin';
let levelupSsoPromise = null;
let levelupStudent = null;
let levelupSignIns = 0; // counts sign-ins, so a slow check that started before one cannot undo it
let levelupSession = null; // {passwords, mustSetPassword, ...}: set only by schools with class PINs and passwords

// Old builds kept the student record (with phone) in browser storage. Remove it.
try {
  ['studentSession', 'studentName', 'studentAdmissionNo'].forEach((key) => {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  });
} catch (e) {}

function levelupSso() {
  if (!levelupSsoPromise) {
    levelupSsoPromise = import(new URL('studentSso.js', LEVELUP_AUTH_SCRIPT).href)
      .then((m) => m.createStudentSso({ baseUrl: window.LEVELUP_SSO_URL || 'https://sso.technikh.com', appId: 'levelup' }));
    levelupSsoPromise.catch(() => { levelupSsoPromise = null; });
  }
  return levelupSsoPromise;
}

function toStudentProfile(profile) {
  if (!profile || !profile.admission_number) return null;
  const name = String(profile.name || 'Student').trim();
  const adm = String(profile.admission_number).trim();
  return {
    name, student_name: name, admission_number: adm, admission_no: adm,
    grade_or_class: [profile.class, profile.section].filter(Boolean).join(' '),
  };
}

// Synchronous read of the signed-in student (null when signed out or not yet restored).
// A config name saved by older versions could contain the PIN; never display that.
function displayConfigName(fallback) {
  const name = localStorage.getItem('SUPABASE_CONFIG_NAME');
  const pin = localStorage.getItem('SUPABASE_CONFIG_PIN');
  if (!name || (pin && name.includes(pin))) return fallback;
  return name;
}

window.getStudentSession = function() { return levelupStudent; };

window.levelupAction = async function(action, payload = {}) {
  const sso = await levelupSso();
  try {
    return await sso.action(action, payload);
  } catch (err) {
    if (err.status === 401 && levelupStudent) {
      levelupStudent = null;
      window.dispatchEvent(new CustomEvent('levelup-student-change'));
    }
    throw err;
  }
};
// Older code calls this name for choice quizzes; it is the same server action now.
window.choiceStudentAction = window.levelupAction;

// Ask the SSO who is signed in. Resolves to the student or null; never throws for "signed out".
window.restoreStudentSession = async function() {
  const before = levelupStudent ? levelupStudent.admission_number : null;
  const signIns = levelupSignIns;
  try {
    const sso = await levelupSso();
    const session = await sso.restore();
    const student = toStudentProfile(await sso.action('profile'));
    if (signIns !== levelupSignIns) return levelupStudent;
    levelupSession = session;
    levelupStudent = student;
  } catch (err) {
    if (signIns !== levelupSignIns) return levelupStudent;
    if (err.status === 401 || err.status === 403 || err.code === 'SIGN_IN_REQUIRED') levelupStudent = null;
    else console.warn('Student sign-in check failed:', err.message);
  }
  if ((levelupStudent ? levelupStudent.admission_number : null) !== before) {
    window.dispatchEvent(new CustomEvent('levelup-student-change'));
  }
  return levelupStudent;
};
window.studentReady = (window.LEVELUP_REPORT_DEMO || window.LEVELUP_PARENT_VIEW)
  ? Promise.resolve(null)
  : window.restoreStudentSession();
window.whenStudentReady = () => window.studentReady;

let levelupFocusCheck = 0;
window.addEventListener('focus', () => {
  if (window.LEVELUP_REPORT_DEMO || window.LEVELUP_PARENT_VIEW) return;
  if (Date.now() - levelupFocusCheck < 2000) return;
  levelupFocusCheck = Date.now();
  window.studentReady = window.restoreStudentSession();
});

window.getRememberedSchoolPin = function() {
  try { return localStorage.getItem(LEVELUP_PIN_KEY) || ''; } catch (e) { return ''; }
};

async function finishStudentSignIn(session, pin) {
  levelupSignIns++;
  levelupSession = session;
  try { localStorage.setItem(LEVELUP_PIN_KEY, pin); } catch (e) {}
  levelupStudent = toStudentProfile(await (await levelupSso()).action('profile'));
  window.dispatchEvent(new CustomEvent('levelup-student-change'));
  return levelupStudent;
}

// Opens the shared "Set or change my password" dialog. onSignedIn gets the student; saving also signs in.
window.openStudentPassword = async function({ pin = '', admission = '', onSignedIn = () => {} } = {}) {
  const [sso, module] = await Promise.all([levelupSso(), import(new URL('studentPassword.js', LEVELUP_AUTH_SCRIPT).href)]);
  module.openPasswordDialog({
    sso, pin: pin || window.getRememberedSchoolPin(), admission,
    onSignedIn: async (session, schoolPin) => onSignedIn(await finishStudentSignIn(session, schoolPin)),
  });
};

// Method switch, values and password link for the two student sign-in forms (login.html and index.html).
window.studentSignInForm = function({ section, methodName, pin, admission, phone, classPin, password, setPasswordButton, onSignedIn }) {
  const radios = [...section.querySelectorAll(`input[name="${methodName}"]`)];
  const method = () => radios.find((radio) => radio.checked)?.value || 'class_pin';
  const show = () => {
    section.querySelectorAll('.student-class-pin-field').forEach((el) => el.classList.toggle('hidden', method() === 'password'));
    section.querySelectorAll('.student-password-field').forEach((el) => el.classList.toggle('hidden', method() !== 'password'));
  };
  radios.forEach((radio) => radio.addEventListener('change', show));
  show();
  setPasswordButton.addEventListener('click', () => {
    window.openStudentPassword({ pin: pin.value.trim(), admission: admission.value.trim(), onSignedIn })
      .catch((err) => window.showToast(err.message || 'Could not open the password form.', 'error'));
  });
  return {
    values: () => ({ method: method(), pin: pin.value, admission: admission.value, phone: phone.value, classPin: classPin.value, password: password.value }),
    clearSecrets: () => { phone.value = ''; classPin.value = ''; password.value = ''; },
  };
};

// pin: the school PIN; the SSO uses it to find the school. Returns the student or throws with a message.
window.studentSignIn = async function({ method = 'class_pin', pin, admission, phone, classPin, password }) {
  const cleanPin = String(pin || '').trim();
  const cleanAdm = String(admission || '').trim();
  const cleanPhone = String(phone || '').trim();
  if (!cleanPin) throw new Error('Enter your school PIN.');
  if (!cleanAdm) throw new Error('Enter your admission number.');
  if (method === 'password' && !password) throw new Error('Enter your password.');
  if (method !== 'password' && !cleanPhone) throw new Error('Enter your registered phone number.');
  const sso = await levelupSso();
  return finishStudentSignIn(method === 'password'
    ? await sso.loginWithPassword({ admission: cleanAdm, password, pin: cleanPin })
    : await sso.loginWithClassPin({ admission: cleanAdm, phone: cleanPhone, classPin: String(classPin || '').trim(), pin: cleanPin }), cleanPin);
};

// Signs out of the SSO: Slide Studio, HTML Studio and LevelUp all see the student signed out.
window.studentSignOut = async function() {
  try {
    const sso = await levelupSso();
    await sso.logout();
  } finally {
    levelupSession = null;
    levelupStudent = null;
    window.dispatchEvent(new CustomEvent('levelup-student-change'));
  }
};
// "My sign-ins" on student-history.html. Hidden for schools that do not use class PINs and passwords.
window.renderStudentSignIns = async function() {
  const section = document.getElementById('student-sign-ins');
  if (!section) return;
  const student = await window.whenStudentReady();
  section.hidden = !(student && levelupSession && levelupSession.passwords);
  if (section.hidden) return;
  document.getElementById('student-password-state').textContent = levelupSession.mustSetPassword
    ? 'You have no password yet. Set one to sign in without a class PIN.' : 'You can sign in with your own password.';
  document.getElementById('student-change-password').onclick = () => window.openStudentPassword({ admission: student.admission_number })
    .catch((err) => window.showToast(err.message || 'Could not open the password form.', 'error'));
  const list = document.getElementById('student-sign-in-list');
  try {
    const rows = await (await levelupSso()).history();
    list.replaceChildren(...rows.map((row) => {
      const item = document.createElement('li');
      item.className = 'py-2 text-sm text-slate-700';
      item.textContent = [new Date(row.at).toLocaleString(), row.event === 'password_change' ? 'Password changed' : 'Signed in',
        row.method === 'password' ? 'with your password' : 'with a class PIN', [row.class, row.section].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
      return item;
    }));
  } catch (err) { list.textContent = err.message || 'Your sign-ins could not be loaded.'; }
};
document.addEventListener('DOMContentLoaded', window.renderStudentSignIns);
window.addEventListener('levelup-student-change', window.renderStudentSignIns);

// Kept for older callers.
window.clearStudentSession = function() { return window.studentSignOut(); };

// Expose standard Header render logic
window.renderHeader = function(user) {
  window.currentUser = user;
  window.__headerRendered = true;
  const student = (typeof window.getStudentSession === 'function') ? window.getStudentSession() : null;
  const headerContainer = document.getElementById('header-container');
  if (!headerContainer) return;

  const userEmail = user ? user.email : '';
  const configName = displayConfigName('DB Config');
  // DB Config picks the teacher's Supabase project. Students never need it: the SSO finds their school from the PIN.
  const path = window.location.pathname;
  const studentPage = /(^|\/)(index\.html|quiz\.html|result\.html|student-history\.html|report(?:\.html)?)?$/.test(path) || path.endsWith('/');
  const showDbConfig = !window.LEVELUP_REPORT_DEMO
    && (Boolean(user) || (!student && !studentPage && !/role=student/.test(location.search)));

  let authSectionHtml = '';
  if (user) {
    // Teacher is authenticated
    authSectionHtml = `
      <div class="flex items-center gap-3">
        <span class="text-sm font-medium text-slate-600 hidden md:inline-block truncate max-w-[180px]">
          ${escapeHtml(userEmail)}
        </span>
        <a
          href="dashboard.html"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-all duration-200"
        >
          <i data-lucide="layout-dashboard" class="w-4 h-4 text-slate-500"></i>
          Dashboard
        </a>
        <button
          id="logout-btn"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-all duration-200 cursor-pointer"
        >
          <i data-lucide="log-out" class="w-4 h-4 text-slate-500"></i>
          Logout
        </button>
      </div>
    `;
  } else if (student) {
    // Student is authenticated
    authSectionHtml = `
      <div class="flex items-center gap-2 sm:gap-3">
        <span class="hidden sm:inline"><span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 border border-blue-100 text-xs font-semibold max-w-[200px] truncate" title="Admission: ${escapeHtml(student.admission_number)}">
          <i data-lucide="graduation-cap" class="w-4 h-4 text-blue-600 shrink-0"></i>
          <span class="truncate">${escapeHtml(student.name)}</span>
          <span class="text-blue-500 font-mono text-[11px]">(${escapeHtml(student.admission_number)})</span>
        </span></span>
        <a
          href="index.html"
          class="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-all duration-200"
        >
          <i data-lucide="play" class="w-3.5 h-3.5 text-blue-600"></i>
          <span class="hidden sm:inline">Lobby</span>
        </a>
        <a href="student-history.html" class="px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50">
          Submissions
        </a>
        <button
          id="student-logout-btn"
          class="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-all duration-200 cursor-pointer"
          title="Sign out of student account"
        >
          <i data-lucide="log-out" class="w-3.5 h-3.5 text-slate-500"></i>
          <span class="hidden sm:inline">Logout</span>
        </button>
      </div>
    `;
  } else {
    // Neither teacher nor student is signed in
    authSectionHtml = `
      <div class="flex items-center gap-2">
        <a
          href="login.html?role=student"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 border border-blue-200 rounded-xl text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-all duration-200"
        >
          <i data-lucide="graduation-cap" class="w-4 h-4 text-blue-600"></i>
          Student Login
        </a>
        <a
          href="login.html?role=teacher"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-all duration-200"
        >
          <i data-lucide="school" class="w-4 h-4 text-slate-500"></i>
          Teacher Login
        </a>
      </div>
    `;
  }

  headerContainer.innerHTML = `
    <header class="bg-white border-b border-slate-200 sticky top-0 z-40">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div class="flex justify-between items-center h-16">
          <div class="flex items-center">
            <a href="index.html" class="flex items-center gap-2">
              <span class="p-2 bg-blue-50 rounded-xl text-blue-600">
                <i data-lucide="book-open" class="w-6 h-6"></i>
              </span>
              <span class="text-xl font-bold text-blue-600 tracking-tight">
                Quiz Platform
              </span>
            </a>
          </div>

          <div class="flex items-center gap-3" id="header-auth-section">
            ${showDbConfig ? `<button
              id="db-config-header-btn"
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-all duration-200 cursor-pointer"
              title="Configure Database Connection PIN"
            >
              <i data-lucide="database" class="w-4 h-4 text-blue-600"></i>
              <span class="hidden sm:inline">${escapeHtml(configName)}</span>
            </button>` : ''}
            ${authSectionHtml}
          </div>
        </div>
      </div>
    </header>
  `;

  if (window.lucide) {
    window.lucide.createIcons();
  }

  // Bind DB Config modal opener
  const dbConfigBtn = document.getElementById('db-config-header-btn');
  if (dbConfigBtn) {
    dbConfigBtn.addEventListener('click', () => {
      if (typeof window.openSupabaseConfigModal === 'function') {
        window.openSupabaseConfigModal();
      }
    });
  }

  // Bind teacher logout action
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (window.supabaseClient && window.supabaseClient.auth) {
        await window.supabaseClient.auth.signOut();
      }
      window.location.href = 'login.html?role=teacher';
    });
  }

  // Bind student logout action
  const studentLogoutBtn = document.getElementById('student-logout-btn');
  if (studentLogoutBtn) {
    studentLogoutBtn.addEventListener('click', async () => {
      studentLogoutBtn.disabled = true;
      try {
        await window.studentSignOut();
        window.showToast('You have signed out of all school apps.', 'info');
      } catch (err) {
        window.showToast(err.message || 'Could not sign out. Try again.', 'error');
        studentLogoutBtn.disabled = false;
        return;
      }
      setTimeout(() => {
        window.location.href = 'login.html?role=student';
      }, 500);
    });
  }
};

// Re-render the header when the student signs in or out here or in another app (seen on focus).
window.addEventListener('levelup-student-change', () => {
  if (window.__headerRendered) window.renderHeader(window.currentUser);
});
