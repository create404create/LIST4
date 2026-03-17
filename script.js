// ===== CONFIGURATION =====
const CONFIG = {
    API: 'https://api.uspeoplesearch.site/tcpa/v1?x=',
    PROXIES: [
        'https://api.codetabs.com/v1/proxy?quest=',
        'https://corsproxy.io/?',
        'https://thingproxy.freeboard.io/fetch/',
        'https://cors-anywhere.herokuapp.com/'
    ],
    BATCH_SIZE: 50, // 50 parallel requests!
    TIMEOUT: 3000,
    MAX_RETRIES: 2
};

// ===== APP STATE =====
const state = {
    dnc: [],
    clean: [],
    processing: false,
    abortController: null,
    proxy: CONFIG.PROXIES[0],
    total: 0,
    processed: 0,
    startTime: 0
};

// ===== DOM ELEMENTS =====
const el = {
    phoneInput: document.getElementById('phoneInput'),
    uploadZone: document.getElementById('uploadZone'),
    fileInput: document.getElementById('fileInput'),
    fileInfo: document.getElementById('fileInfo'),
    startBtn: document.getElementById('startBtn'),
    stopBtn: document.getElementById('stopBtn'),
    proxyBar: document.getElementById('proxyBar'),
    proxyStatus: document.getElementById('proxyStatus'),
    progressWrap: document.getElementById('progressWrap'),
    progressFill: document.getElementById('progressFill'),
    progressText: document.getElementById('progressText'),
    progressSpeed: document.getElementById('progressSpeed'),
    progressTime: document.getElementById('progressTime'),
    statTotal: document.getElementById('statTotal'),
    statDnc: document.getElementById('statDnc'),
    statClean: document.getElementById('statClean'),
    dncList: document.getElementById('dncList'),
    cleanList: document.getElementById('cleanList'),
    resultsGrid: document.getElementById('resultsGrid'),
    downloadAllBtn: document.getElementById('downloadAllBtn'),
    inputCounter: document.getElementById('inputCounter'),
    speedMeter: document.getElementById('speedMeter')
};

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    findFastestProxy();
    updateCount();
});

function setupEventListeners() {
    // File upload
    el.uploadZone.addEventListener('click', () => el.fileInput.click());
    
    el.uploadZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        el.uploadZone.style.background = 'rgba(59, 130, 246, 0.2)';
    });

    el.uploadZone.addEventListener('dragleave', () => {
        el.uploadZone.style.background = 'rgba(0, 0, 0, 0.3)';
    });

    el.uploadZone.addEventListener('drop', (e) => {
        e.preventDefault();
        el.uploadZone.style.background = 'rgba(0, 0, 0, 0.3)';
        const file = e.dataTransfer.files[0];
        if (file) handleFile(file);
    });

    el.fileInput.addEventListener('change', (e) => {
        if (e.target.files[0]) handleFile(e.target.files[0]);
    });

    el.phoneInput.addEventListener('input', updateCount);
}

// ===== PROXY FINDER =====
async function findFastestProxy() {
    const testNum = '3034708896';
    let fastestProxy = CONFIG.PROXIES[0];
    let fastestTime = Infinity;

    for (const proxy of CONFIG.PROXIES) {
        const start = Date.now();
        try {
            await fetch(proxy + encodeURIComponent(CONFIG.API + testNum), {
                signal: AbortSignal.timeout(2000)
            });
            const time = Date.now() - start;
            if (time < fastestTime) {
                fastestTime = time;
                fastestProxy = proxy;
            }
        } catch (e) {
            continue;
        }
    }

    state.proxy = fastestProxy;
    el.proxyBar.innerHTML = `
        <i class="fas fa-check-circle" style="color:#22c55e"></i>
        <span>Connected to fastest proxy (${Math.round(fastestTime)}ms)</span>
    `;
}

// ===== FILE HANDLER =====
function handleFile(file) {
    if (!file.name.match(/\.(txt|csv)$/)) {
        alert('Only .txt or .csv files allowed!');
        return;
    }

    el.fileInfo.innerHTML = `<i class="fas fa-file"></i> ${file.name}`;
    
    const reader = new FileReader();
    reader.onload = (e) => {
        el.phoneInput.value = extractNumbers(e.target.result).join('\n');
        updateCount();
    };
    reader.readAsText(file);
}

function extractNumbers(text) {
    return text.split('\n')
        .map(l => l.trim())
        .filter(l => l)
        .map(n => n.replace(/\D/g, ''))
        .filter(n => n.length >= 10);
}

function updateCount() {
    const count = extractNumbers(el.phoneInput.value).length;
    el.inputCounter.textContent = count;
    el.statTotal.textContent = count;
}

// ===== MAIN CHECK FUNCTION =====
window.app = {
    start: async function() {
        const numbers = extractNumbers(el.phoneInput.value);
        
        if (numbers.length === 0) {
            alert('Please enter numbers or upload a file!');
            return;
        }

        // Reset state
        state.dnc = [];
        state.clean = [];
        state.total = numbers.length;
        state.processed = 0;
        state.processing = true;
        state.abortController = new AbortController();
        state.startTime = Date.now();

        // UI updates
        el.startBtn.disabled = true;
        el.stopBtn.style.display = 'flex';
        el.progressWrap.style.display = 'block';
        el.resultsGrid.style.display = 'none';
        el.downloadAllBtn.style.display = 'none';
        
        // Clear lists
        el.dncList.innerHTML = '<div class="empty-state">Checking...</div>';
        el.cleanList.innerHTML = '<div class="empty-state">Checking...</div>';

        // Process 50 at a time!
        for (let i = 0; i < numbers.length; i += CONFIG.BATCH_SIZE) {
            if (!state.processing) break;
            
            const batch = numbers.slice(i, i + CONFIG.BATCH_SIZE);
            const promises = batch.map(num => this.checkNumber(num));
            
            const results = await Promise.allSettled(promises);
            
            results.forEach((result, idx) => {
                if (result.status === 'fulfilled' && result.value) {
                    const { isDnc } = result.value;
                    if (isDnc) {
                        state.dnc.push(batch[idx]);
                    } else {
                        state.clean.push(batch[idx]);
                    }
                } else {
                    // Always clean on error
                    state.clean.push(batch[idx]);
                }
                
                state.processed++;
                this.updateProgress();
            });
        }

        this.finish();
    },

    checkNumber: async function(phone) {
        for (let attempt = 0; attempt < CONFIG.MAX_RETRIES; attempt++) {
            try {
                const url = state.proxy + encodeURIComponent(CONFIG.API + phone);
                const res = await fetch(url, {
                    signal: state.abortController.signal,
                    timeout: CONFIG.TIMEOUT
                });
                
                if (res.ok) {
                    const text = await res.text();
                    try {
                        const data = JSON.parse(text);
                        const isDnc = data.listed === 'Yes' || 
                                     data.ndnc === 'Yes' || 
                                     data.sdnc === 'Yes';
                        return { isDnc };
                    } catch {
                        return { isDnc: false };
                    }
                }
            } catch (e) {
                if (attempt === CONFIG.MAX_RETRIES - 1) {
                    return { isDnc: false };
                }
                await new Promise(r => setTimeout(r, 100));
            }
        }
        return { isDnc: false };
    },

    updateProgress: function() {
        const percent = (state.processed / state.total) * 100;
        el.progressFill.style.width = percent + '%';
        
        const elapsed = (Date.now() - state.startTime) / 1000;
        const speed = Math.round(state.processed / elapsed) || 0;
        const remaining = Math.round((state.total - state.processed) / speed) || 0;
        
        el.progressText.textContent = `${state.processed}/${state.total}`;
        el.progressSpeed.textContent = `${speed}/sec`;
        el.progressTime.textContent = `${remaining}s`;
        el.speedMeter.textContent = `${speed}/sec`;
        
        // Update stats
        el.statDnc.textContent = state.dnc.length;
        el.statClean.textContent = state.clean.length;
    },

    finish: function() {
        state.processing = false;
        el.startBtn.disabled = false;
        el.stopBtn.style.display = 'none';

        // Show DNC numbers
        if (state.dnc.length > 0) {
            el.dncList.innerHTML = state.dnc
                .map(n => `<div class="number-item dnc-item">${n}</div>`)
                .join('');
        } else {
            el.dncList.innerHTML = '<div class="empty-state">No DNC numbers found</div>';
        }

        // Show Clean numbers
        if (state.clean.length > 0) {
            el.cleanList.innerHTML = state.clean
                .map(n => `<div class="number-item clean-item">${n}</div>`)
                .join('');
        } else {
            el.cleanList.innerHTML = '<div class="empty-state">No clean numbers found</div>';
        }

        el.resultsGrid.style.display = 'grid';
        
        if (state.dnc.length > 0 || state.clean.length > 0) {
            el.downloadAllBtn.style.display = 'inline-flex';
        }
    },

    stop: function() {
        if (state.abortController) {
            state.abortController.abort();
            state.processing = false;
            this.finish();
        }
    },

    reset: function() {
        this.stop();
        state.dnc = [];
        state.clean = [];
        el.statDnc.textContent = '0';
        el.statClean.textContent = '0';
        el.resultsGrid.style.display = 'none';
        el.progressWrap.style.display = 'none';
        el.downloadAllBtn.style.display = 'none';
        el.speedMeter.textContent = '0/sec';
    },

    clearAll: function() {
        el.phoneInput.value = '';
        el.fileInfo.innerHTML = '<i class="fas fa-file"></i> No file selected';
        updateCount();
        this.reset();
    },

    copy: async function(type) {
        const numbers = type === 'dnc' ? state.dnc : state.clean;
        if (numbers.length === 0) {
            alert('No numbers to copy!');
            return;
        }
        await navigator.clipboard.writeText(numbers.join('\n'));
        alert(`✅ ${type.toUpperCase()} numbers copied!`);
    },

    download: function(type) {
        const numbers = type === 'dnc' ? state.dnc : state.clean;
        if (numbers.length === 0) {
            alert('No numbers to download!');
            return;
        }
        
        const blob = new Blob([numbers.join('\n')], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${type}_numbers.txt`;
        a.click();
        URL.revokeObjectURL(url);
    },

    downloadAll: function() {
        const content = `DNC NUMBERS (${state.dnc.length})\n${state.dnc.join('\n')}\n\nCLEAN NUMBERS (${state.clean.length})\n${state.clean.join('\n')}`;
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'all_results.txt';
        a.click();
        URL.revokeObjectURL(url);
    }
};
