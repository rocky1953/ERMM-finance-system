/**
 * ERMM 前端核心框架
 */

// ===== 登入验证模组 =====
const TOKEN_KEY = 'ermm_token';
const USER_KEY = 'ermm_user';
const PERM_KEY = 'ermm_permissions';  // 登录时注入的模块权限列表
const Auth = {
    getToken() { return localStorage.getItem(TOKEN_KEY) || ''; },
    isLoggedIn() { return !!this.getToken(); },

    // 读取登入 session（user_id / user_name / admin）
    getUser() {
        try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); }
        catch (e) { return null; }
    },
    // 权限列表（模块码数组）
    getPermissions() {
        try { return JSON.parse(localStorage.getItem(PERM_KEY) || '[]'); }
        catch (e) { return []; }
    },
    // 当前角色 (admin / operator / general)
    getRole() {
        return localStorage.getItem('ermm_role') || 'general';
    },
    // 是否有权访问指定模块（校验顺序：管理员 → 权限快取 → 角色兜底）
    canAccess(moduleCode) {
        if (!moduleCode) return false;
        if (this.isAdmin()) return true;            // 管理员硬编码全权限
        const raw = localStorage.getItem(PERM_KEY);
        // 无权限快取时不得默认放行（fail-closed），由 refreshPermissions() 补齐
        if (raw === null) return false;
        let perms = [];
        try { perms = JSON.parse(raw) || []; } catch (e) { perms = []; }
        if (!Array.isArray(perms)) return false;
        return perms.includes(moduleCode);
    },
    // 使用者類別归一化：繁/简/历史错别字统一为简体，供权限判断使用
    _normRole(s) {
        return String(s || '')
            .replace(/部門|部门/g, '部门')
            .replace(/經理|经理/g, '经理')
            .replace(/高階|高阶|高价/g, '高阶')
            .replace(/員工|员工/g, '员工')
            .trim();
    },
    // 是否为管理员（cams_xuser.admin === 'Yes'，migration 012 起統一 Yes/No）
    isAdmin() {
        const u = this.getUser();
        return !!(u && String(u.admin || '').trim() === 'Yes');
    },
    // 是否为部门主管／部门经理／高阶主管（可操作 CRUD 功能模组）
    isManager() {
        const u = this.getUser();
        const t = this._normRole(u && u.user_type);
        return !!(u && (t === '部门主管' || t === '部门经理' || t === '高阶主管'));
    },

    showLogin() {
        document.body.classList.add('locked');
        const err = document.getElementById('loginError');
        if (err) err.textContent = '';
        const uid = document.getElementById('loginUserId');
        if (uid) uid.focus();
    },

    enterApp(user) {
        if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
        document.body.classList.remove('locked');
        this.renderUser();
        const target = this.resolveStartPage(typeof currentPage === 'undefined' ? null : currentPage);
        currentPage = target;
        navigate(target);
        this._bindFocusRefresh();
        refreshApprovalBadge();
    },

    renderUser(enforceCurrent = false) {
        const el = document.getElementById('currentUser');
        if (el) {
            try {
                const u = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
                el.textContent = u ? (u.user_name || u.user_id || '') : '';
            } catch (e) { el.textContent = ''; }
        }
        this.applyNavPermissions(enforceCurrent);
    },

    // 根据权限矩阵自动隐藏 nav-item，并对整组隐藏空分组标题
    applyNavPermissions(enforceCurrent = false) {
        const can = (code) => this.canAccess(code);
        const show = (el, visible) => { if (el) el.style.display = visible ? '' : 'none'; };

        // 1. 遍历所有 nav-item[data-page] —— 自动隐藏
        const items = document.querySelectorAll('#sidebar .nav-item[data-page]');
        items.forEach(el => {
            const code = el.dataset.page;
            show(el, can(code));
        });

        // 2. 整组隐藏：nav-group-title 紧跟其后的 nav-item 全部被隐藏则标题也隐藏
        const groups = document.querySelectorAll('#sidebar .nav-group-title');
        groups.forEach((g, gi) => {
            // 该分组下所有 nav-item = 下一个 group 之前的 nav-item
            const nextGroup = groups[gi + 1];
            const range = document.createRange();
            range.setStartAfter(g);
            if (nextGroup) range.setEndBefore(nextGroup);
            else {
                // 最后一个 group —— 到 sidebar 末尾
                const sidebar = document.getElementById('sidebar');
                range.setEndAfter(sidebar.lastElementChild);
            }
            const nodes = Array.from(range.cloneContents().querySelectorAll('.nav-item[data-page]'));
            const visible = nodes.filter(n => n.style.display !== 'none');
            show(g, visible.length > 0);
        });

        // 3. 当前停留页面若已无权限（例如管理员刚调整矩阵），强制跳到有权限的首个页面
        const curEl = document.querySelector('#sidebar .nav-item.active[data-page]');
        if (curEl && !can(curEl.dataset.page)) {
            const denied = curEl.dataset.page;
            const fallback = this.resolveStartPage(null);
            if (enforceCurrent && fallback && fallback !== denied && Auth.isLoggedIn()) {
                console.warn(`当前页面 ${denied} 无权限，跳转到 ${fallback}`);
                if (typeof currentPage !== 'undefined') currentPage = fallback;
                navigate(fallback);
            }
        }
    },

    // 从服务端重新拉取当前使用者权限（登入角色/权限矩阵可能已被管理员调整）
    async refreshPermissions(force = false) {
        if (!this.isLoggedIn()) return;
        const now = Date.now();
        if (!force && now - (this._lastPermSync || 0) < 30000) return;  // 30 秒节流
        this._lastPermSync = now;
        try {
            const res = await fetch('/api/auth/me');
            if (!res.ok) return;
            const j = await res.json();
            if (!j || !j.success || !j.data) return;
            localStorage.setItem(USER_KEY, JSON.stringify(j.data));
            if (j.data.role) localStorage.setItem('ermm_role', j.data.role);
            if (Array.isArray(j.data.permissions)) {
                localStorage.setItem(PERM_KEY, JSON.stringify(j.data.permissions));
            }
            this.renderUser(true);   // 重新套用导航显隐，必要时强制离开无权限页面
        } catch (e) { /* 网络异常时保留既有权限，不阻断操作 */ }
    },

    // 视窗重新获得焦点时同步权限（避免管理员改完矩阵后需重新登入）
    _bindFocusRefresh() {
        if (this._focusBound) return;
        this._focusBound = true;
        window.addEventListener('focus', () => { this.refreshPermissions(); });
    },

    // 首页选择：优先保留当前页，否则仪表板，再否则侧栏第一个有权限的模块
    resolveStartPage(pref) {
        const ok = (p) => !!(p && this.canAccess(p) && typeof pages !== 'undefined' && pages[p]);
        if (ok(pref)) return pref;
        if (ok('dashboard')) return 'dashboard';
        const el = [...document.querySelectorAll('#sidebar .nav-item[data-page]')]
            .find(e => this.canAccess(e.dataset.page) && typeof pages !== 'undefined' && pages[e.dataset.page]);
        return el ? el.dataset.page : 'dashboard';
    },

    // 登录时并行查询权限矩阵
    async login(user_id, password) {
        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id, password })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            throw new Error(data.message || '登入失败');
        }
        localStorage.setItem(TOKEN_KEY, data.data.token);
        localStorage.setItem(USER_KEY, JSON.stringify(data.data.user));
        localStorage.setItem('ermm_role', data.data.role || 'general');
        localStorage.setItem(PERM_KEY, JSON.stringify(data.data.permissions || []));
        this.enterApp(data.data.user);
    },

    // 收到 401 时呼叫：清除过期 token 并回到登入画面
    handle401() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem(PERM_KEY);
        localStorage.removeItem('ermm_role');
        this.showLogin();
    },

    async logout() {
        try {
            await fetch('/api/auth/logout', { method: 'POST' });
        } catch (e) { /* 无状态登出，失败也照样清除本地状态 */ }
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem(PERM_KEY);
        localStorage.removeItem('ermm_role');
        const badge = document.getElementById('approvalBadge');
        if (badge) badge.style.display = 'none';
        this.showLogin();
    },

    // 启动时检查既有 token 是否仍有效
    async init() {
        this.renderUser();
        if (!this.getToken()) { this.showLogin(); return; }
        try {
            const res = await fetch('/api/auth/me');
            if (!res.ok) throw new Error('token invalid');
            // 以数据库最新资料同步本地 session（含 admin 身份）
            const j = await res.json();
            if (j && j.success && j.data) {
                localStorage.setItem(USER_KEY, JSON.stringify(j.data));
                if (j.data.role) localStorage.setItem('ermm_role', j.data.role);
                if (Array.isArray(j.data.permissions)) {
                    localStorage.setItem(PERM_KEY, JSON.stringify(j.data.permissions));
                }
                this.renderUser();
            }
            document.body.classList.remove('locked');
            navigate(this.resolveStartPage(currentPage || 'dashboard'));
            refreshApprovalBadge();
            this._bindFocusRefresh();
        } catch (e) {
            this.handle401();
        }
    }
};

// ===== 全域 fetch 注入 JWT（涵盖所有页面直接呼叫 fetch 的场景）=====
(function () {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init = {}) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const isApi = url.indexOf('/api/') === 0;
        if (isApi) {
            init.headers = new Headers(init.headers || {});
            const token = Auth.getToken();
            if (token && !init.headers.has('Authorization')) {
                init.headers.set('Authorization', 'Bearer ' + token);
            }
        }
        return origFetch(input, init).then(res => {
            // 登入请求本身的 401 交给表单处理，其余 401 → 登入逾时
            if (res.status === 401 && isApi && url.indexOf('/api/auth/login') === -1) {
                Auth.handle401();
            }
            return res;
        });
    };
})();

const API = (() => {
    const base = '';
    async function req(method, url, body) {
        const opts = { method, headers: { 'Content-Type': 'application/json' } };
        if (body) opts.body = JSON.stringify(body);
        const res = await fetch(base + url, opts);
        const data = await res.json();
        if (!res.ok && !data.success) throw new Error(data.message || `HTTP ${res.status}`);
        return data;
    }
    return {
        get: (u) => req('GET', u),
        post: (u, b) => req('POST', u, b),
        put: (u, b) => req('PUT', u, b),
        del: (u) => req('DELETE', u),
        download: async (u) => {
            // 带 JWT 的档案下载（fetch blob），避免 window.open 无法带 Authorization
            const res = await fetch(u);
            if (res.status === 401) { Auth.handle401(); throw new Error('未登入或登入已过期'); }
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            let filename = u.split('/').pop() || 'download';
            const cd = res.headers.get('Content-Disposition') || '';
            const m = /filename\*?=(?:UTF-8'')?["']?([^;"']+)/i.exec(cd);
            if (m) filename = decodeURIComponent(m[1]);
            const blob = await res.blob();
            const objUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = objUrl; a.download = filename;
            document.body.appendChild(a); a.click(); a.remove();
            URL.revokeObjectURL(objUrl);
        }
    };
})();

// ===== 审批待办角标（左侧「审批中心」） =====
async function refreshApprovalBadge() {
    const el = document.getElementById('approvalBadge');
    if (!el) return;
    if (!Auth.isLoggedIn()) { el.style.display = 'none'; return; }
    try {
        const res = await API.get('/api/workflow/summary');
        const total = Number((res.data && res.data.total) || 0);
        el.textContent = total > 99 ? '99+' : String(total);
        el.style.display = total > 0 ? '' : 'none';
    } catch (e) {
        el.style.display = 'none';
    }
}

// ===== 码表通用读取器（带内存缓存，失败时回退到 fallback） =====
const CodeHelper = {
    _cache: {},           // { code_type: [{code_value, value_description, ...}] }
    _pending: {},         // 正在加载中的 Promise（防并发）

    /** 返回指定 code_type 的 active 码值数组，失败则返回 fallback */
    async list(codeType, fallback = []) {
        if (this._cache[codeType]) return this._cache[codeType];
        if (this._pending[codeType]) return this._pending[codeType];
        this._pending[codeType] = API.get(`/api/codes/active-values?code_type=${encodeURIComponent(codeType)}`)
            .then(res => {
                const arr = res.data || [];
                if (arr.length) this._cache[codeType] = arr;
                return arr.length ? arr : fallback;
            })
            .catch(() => fallback)
            .finally(() => { delete this._pending[codeType]; });
        return this._pending[codeType];
    },

    /** 直接返回字符串数组（仅 code_value），方便拼下拉 */
    async values(codeType, fallback = []) {
        const arr = await this.list(codeType, fallback);
        return arr.map(r => typeof r === 'string' ? r : r.code_value);
    },

    /** 刷新全部缓存（码表管理新增/删除后调用） */
    invalidate(codeType) {
        if (codeType) delete this._cache[codeType];
        else this._cache = {};
    },

    /**
     * 统一生成公司下拉 <option> HTML（BUSINESS_ID 码表）
     * options: { includeAll, allValue, allLabel, selected, fallback }
     *   includeAll=true → 首项追加「全部」（value=""）
     *   selected → 预先选中的值
     *   fallback → 码表加载失败时的硬编码兜底（默认 ['HM','HN','SZ']）
     * 返回 HTML 字符串，可直接放进模板字面量里 ${CodeHelper.buSel(...)}
     */
    async buSel({ includeAll = false, allValue = '', allLabel, selected = '', fallback = ['HM','HN','SZ'] } = {}) {
        const buList = await this.values('BUSINESS_ID', fallback);
        let html = buList.map(v =>
            `<option value="${v}" ${selected && v === selected ? 'selected' : ''}>${v}</option>`
        ).join('');
        if (includeAll) {
            const label = allLabel || (typeof t !== 'undefined' ? t('sys.all') : '全部');
            html = `<option value="${allValue}" ${selected === allValue ? 'selected' : ''}>${label}</option>` + html;
        }
        return html;
    }
};

const UI = {
    toast(msg, type = 'info') {
        const el = document.createElement('div');
        el.className = `toast-msg ${type}`;
        el.textContent = msg;
        document.getElementById('toast').appendChild(el);
        setTimeout(() => el.remove(), 3000);
    },
    modal(title, bodyHtml, footerHtml = '') {
        const ov = document.getElementById('modalOverlay');
        ov.innerHTML = `<div class="modal"><h3>${title}</h3>${bodyHtml}<div class="modal-footer">${footerHtml}</div></div>`;
        ov.classList.add('show');
        ov.onclick = (e) => { if (e.target === ov) ov.classList.remove('show'); };
    },
    closeModal() { document.getElementById('modalOverlay').classList.remove('show'); },
    fmt(n, dec = 2) {
        if (n == null || n === '') return '-';
        const v = Number(n);
        if (isNaN(v)) return n;
        return v.toLocaleString('zh-TW', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    },
    fmtDate(d) {
        if (!d) return '-';
        return String(d).substring(0, 10);
    },
    light(color) { return `<span class="light ${color || 'green'}"></span>`; },
    empty(icon = '📋', text = null) {
        return `<div class="empty-state"><div class="icon">${icon}</div><div>${text || t('no_data')}</div></div>`;
    }
};

// ===== 异常诊断（点击 KPI 红灯展开 Top3 原因）=====
const Diagnosis = {
    async open(kpi_id, autoAI = false) {
        UI.modal(t('diag.loading_title'), `<div style="text-align:center;padding:30px;">${t('diag.analyzing')}</div>`, '');
        try {
            const res = await API.get(`/api/diagnosis/kpi?bu_no=${State.bu_no}&YYYY_MM=${State.YYYY_MM}&kpi_id=${kpi_id}&lang=${I18N.lang}`);
            const d = res.data;
            const lvlColor = d.level === 'danger' ? '#e74c3c' : d.level === 'warning' ? '#f39c12' : '#27ae60';
            const reasonsHtml = (d.top_reasons || []).map(r => `
                <div style="display:flex;gap:12px;padding:12px;border:1px solid #eee;border-radius:8px;margin-bottom:10px;background:#fafafa;">
                    <div style="width:30px;height:30px;border-radius:50%;background:${r.rank===1?'#e74c3c':r.rank===2?'#f39c12':'#3498db'};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0;">${r.rank}</div>
                    <div style="flex:1;">
                        <div style="font-weight:700;font-size:13px;margin-bottom:4px;">${r.dim}：${r.desc}</div>
                        <div style="font-size:12px;color:#555;margin-bottom:4px;">📊 ${t('diag.impact')}：${r.impact}</div>
                        <div style="font-size:12px;color:#2980b9;background:#eaf2f8;padding:5px 8px;border-radius:5px;">💡 ${r.suggestion}</div>
                    </div>
                </div>
            `).join('');
            UI.modal(`🔍 ${d.kpi_name} ${t('diag.anomaly_diag')}`, `
                <div style="margin-bottom:16px;">
                    <div style="font-size:12px;color:#7f8c8d;">${t('diag.current_value')}</div>
                    <div style="font-size:28px;font-weight:800;color:${lvlColor};">${d.current_value}${d.unit} 
                        <span style="font-size:14px;color:#95a5a6;">／ ${t('diag.threshold')} ${d.threshold}${d.unit}</span>
                    </div>
                    ${d.change !== null ? `<div style="font-size:13px;color:${d.change>=0?'#27ae60':'#e74c3c'};">${t('diag.vs_prev')} ${d.change>=0?'▲':'▼'} ${Math.abs(d.change)}${d.unit}</div>` : ''}
                </div>
                <div style="font-weight:700;margin-bottom:10px;">${t('diag.top3_reasons')}</div>
                ${reasonsHtml}
                ${autoAI ? `<div id="diagAiBox" style="margin-top:16px;border-top:1px dashed #ddd;padding-top:14px;text-align:center;">${t('diag.ai_analyzing')}</div>` : ''}
            `, `<button class="btn btn-ghost" onclick="UI.closeModal()">${t('diag.close')}</button>
                <button class="btn" onclick="Diagnosis.aiAttribution('${kpi_id}')" style="background:#6c5ce7;color:#fff;border-color:#6c5ce7;">🤖 ${t('diag.ai_attribution')}</button>
                <button class="btn btn-primary" onclick="UI.closeModal();navigate('actions')">${t('diag.create_action')}</button>`);
            if (autoAI) this.aiAttribution(kpi_id, true);
        } catch (e) {
            UI.modal(t('diag.diag_failed'), `<p style="color:#e74c3c">${e.message}</p>`, `<button class="btn btn-ghost" onclick="UI.closeModal()">${t('diag.close')}</button>`);
        }
    },

    // 红色指标一键诊断：打开异常诊断并自动执行 AI 智能归因
    async openWithAI(kpi_id) {
        return this.open(kpi_id, true);
    },

    async aiAttribution(kpi_id, inline = false) {
        const box = inline ? document.getElementById('diagAiBox') : null;
        if (inline) {
            if (box) box.innerHTML = `<div style="text-align:center;padding:16px;">${t('diag.ai_analyzing')}</div>`;
        } else {
            UI.modal(`🤖 ${kpi_id} ${t('diag.ai_attribution')}`, `<div style="text-align:center;padding:40px;">${t('diag.ai_analyzing')}</div>`, '');
        }
        try {
            const res = await API.post('/api/diagnosis/ai-attribution', {
                bu_no: State.bu_no, YYYY_MM: State.YYYY_MM, kpi_id, lang: I18N.lang
            });
            const d = res.data;
            const sugLabel = t('diag.suggestions');
            const sugHtml = (d.suggestions && d.suggestions.length)
                ? d.suggestions.map((s, i) => `<div style="background:#eaf2f8;padding:10px 12px;border-radius:6px;margin-bottom:8px;font-size:13px;"><b>${sugLabel} ${i + 1}：</b>${s}</div>`).join('')
                : `<div style="color:#999;font-size:13px;">${t('diag.no_suggestions')}</div>`;
            const body = `
                <div style="max-height:50vh;overflow-y:auto;">
                    <div style="background:#f8f9fa;padding:12px;border-radius:8px;margin-bottom:14px;border-left:4px solid #6c5ce7;">
                        <div style="white-space:pre-wrap;font-size:14px;line-height:1.7;color:#2c3e50;">${d.explanation}</div>
                    </div>
                    <div style="font-weight:700;margin-bottom:8px;">${t('diag.suggestions')}</div>
                    ${sugHtml}
                </div>
                <div style="font-size:11px;color:#95a5a6;margin-top:10px;">${t('diag.generated_by', { provider: d.provider, model: d.model })}</div>`;
            if (inline) {
                if (box) box.innerHTML = body;
            } else {
                UI.modal(`🤖 ${t('diag.ai_attribution')}`, body, `<button class="btn btn-ghost" onclick="UI.closeModal()">${t('diag.close')}</button>`);
            }
        } catch (e) {
            if (inline) {
                if (box) box.innerHTML = `<p style="color:#e74c3c;font-size:13px;">${t('diag.ai_failed')}：${e.message}</p>`;
            } else {
                UI.modal(t('diag.ai_failed'), `<p style="color:#e74c3c">${e.message}</p>`, `<button class="btn btn-ghost" onclick="UI.closeModal()">${t('diag.close')}</button>`);
            }
        }
    }
};

// ===== 模組操作與說明 =====
const ModuleGuide = {
    guides: {
        dashboard: {
            zh: { 功能: '財務營運一頁總覽：企業概況卡、KPI 即時水準與趨勢、現金水位、存貨與應收天數、關鍵告警。', 操作: '1. 切換 Business Unit / 月份篩選區間；2. 點擊 KPI 卡片右上角診斷按鈕可進入異常診斷與 AI 歸因；3. 底部告警列表可一鍵進入對應模組處理。', 輸出: '每日首選決策總覽，快速掌握企業財務健康度。' },
            en: { Purpose: 'One-page financial ops dashboard: business overview cards, KPI levels & trends, cash position, inventory/AR days, key alerts.', Operation: '1. Switch Business Unit and month filters; 2. Click the diagnostic button on any KPI card for anomaly diagnosis & AI attribution; 3. Alert list at bottom links directly to action modules.', Output: 'Daily decision cockpit — quick health check of the enterprise.' }
        },
        kpiQuery: {
            zh: { 功能: '企業全部 KPI 的即時運算與查詢：獲利能力、償債能力、營運能力、成長能力四大構面，及 Z1/Z2/BZ 風險評級。', 操作: '1. 選定 Business Unit 與月份後自動重新計算；2. 點擊單一 KPI 值可進入診斷與 AI 歸因；3. 頂部切換構面或 KPI 類別。', 輸出: '30+ 財務 KPI 即時數值 + 跨期趨勢 + 風險評級。' },
            en: { Purpose: 'Real-time computation of all enterprise KPIs: profitability, solvency, operations, growth — plus Z1/Z2/BZ risk scores.', Operation: '1. Auto-recalculation after selecting BU & month; 2. Click any KPI value to open diagnosis + AI attribution; 3. Switch sections at the top.', Output: '30+ financial KPIs with period trends and risk scores.' }
        },
        cashForecast: {
            zh: { 功能: '未來 13 週現金流預測：點估計 + Monte Carlo 概率分佈 + 壓力測試（Revenue Drop / Cost Rise）。', 操作: '1. 拉動頂部壓力測試滑桿調整情境；2. Overall Risk Level 顯示 Monte Carlo 綜合風險等級；3. 13-Week Cash Balance Trend 顯示點估計與 Monte Carlo 區間。', 輸出: '未來 13 週現金平衡水位與風險預測，最差狀況下的現金缺口金額。' },
            en: { Purpose: '13-week cash-flow forecast: point estimate + Monte Carlo probability + stress test (Revenue Drop / Cost Rise).', Operation: '1. Drag stress-test sliders at the top for scenario adjustment; 2. Overall Risk Level shows Monte Carlo composite risk grade; 3. 13-Week Cash Balance Trend visualizes point estimate vs. Monte Carlo bands.', Output: '13-week cash position forecast + worst-case gap amount.' }
        },
        cashLiquidity: {
            zh: { 功能: '企業流動性結構分析：流動比率 / 速動比率 / 現金比率三層防線，搭配應收與存貨週轉天數。', 操作: '1. 切換 Business Unit 與月份；2. 查看比率柱狀圖與警戒線；3. 可下鑽應收帳齡與存貨庫齡細節。', 輸出: '流動性三層指標 + 應收/存貨天數 + 歷史趨勢。' },
            en: { Purpose: 'Liquidity structure analysis: Current / Quick / Cash Ratio — three lines of defense, with AR and inventory days.', Operation: '1. Switch BU & month; 2. Review ratio bars and warning lines; 3. Drill down to AR aging and inventory aging details.', Output: 'Three-tier liquidity ratios + AR/inventory days + historical trends.' }
        },
        alerts: {
            zh: { 功能: '預警通知中心：實時告警列表、日報規則管理、財務 KPI 規則管理。每條規則右側 ❓ 按鈕可查看操作說明。', 操作: '1. 🔔 告警列表：按網域篩選、標記已讀、建立行動；2. 📋 日報規則：主管維護門檻與開關；3. 📈 財務 KPI 規則：財務維護門檻與預警對象。', 輸出: '告警通知、規則管理入口、一鍵進入行動追蹤。' },
            en: { Purpose: 'Alert Center: real-time alerts, daily-report rules management, financial KPI rules management. The ❓ button on each rule row shows a step-by-step guide.', Operation: '1. 🔔 Alert list: domain filter, mark read, create action; 2. 📋 Daily report rules (manager): thresholds and toggles; 3. 📈 Financial KPI rules: thresholds and recipients.', Output: 'Alert notifications + rule management + one-click action tracker.' }
        },
        approvals: {
            zh: { 功能: '內部審批流程中心：付款請求、採購請求、合約變更、預算調整等審批單據的待辦與歷史。', 操作: '1. 待辦頁籤顯示需自己審批的單據；2. 可按單據類型、金額、申請人篩選；3. 點選單據進入詳情頁審批。', 輸出: '審批單據處理與歷史追溯。' },
            en: { Purpose: 'Approval workflow hub: pending and historical approvals for payment requests, PR, contract changes, budget adjustments, etc.', Operation: '1. Pending tab shows items awaiting your approval; 2. Filter by document type, amount, requester; 3. Click a document to review and act.', Output: 'Approval processing and traceable audit trail.' }
        },
        dailyReport: {
            zh: { 功能: '員工每日工時與工作紀錄上傳與檢視。', 操作: '1. 選擇當日或補錄日期；2. 逐筆填寫工作項目、工時、進度；3. 主管版本可檢視團隊成員的日報與工時異常。', 輸出: '每日工時紀錄 + 團隊工時匯總 + 異常標示。' },
            en: { Purpose: 'Daily work-report and hours submission / review.', Operation: '1. Select today or a past make-up date; 2. Log work item, hours, progress; 3. Manager view: review team reports and flag anomalies.', Output: 'Daily hours records + team summary + anomaly flags.' }
        },
        budget: {
            zh: { 功能: '年度預算編製、滾動預算調整、部門間分配與實際 vs 預算差異分析。', 操作: '1. 頂部選定預算年度與 Business Unit；2. 部門別預算編製與審批；3. 滾動預算按季更新；4. 與實際財務數自動對比。', 輸出: '預算編製入口 + 實際 vs 預算差異報表。' },
            en: { Purpose: 'Annual budget preparation, rolling budget, department allocation, and actual vs. budget variance analysis.', Operation: '1. Select budget year and BU; 2. Department-level preparation & approval; 3. Quarterly rolling updates; 4. Auto-matching with actuals.', Output: 'Budget workspace + variance reports.' }
        },
        actions: {
            zh: { 功能: '行動追蹤中心：從告警、診斷、風險評估衍生出的改善行動，含負責人、截止日、進度。', 操作: '1. 新增 / 編輯行動卡；2. 進度狀態標記與截止日倒數；3. 連結原始告警與診斷報告。', 輸出: '問題追蹤閉環：告警 → 行動 → 驗收。' },
            en: { Purpose: 'Action tracker: improvement actions derived from alerts, diagnosis, and risk assessments — with owner, due date, and progress.', Operation: '1. Create/edit action cards; 2. Mark progress and countdown due dates; 3. Link back to the originating alert or diagnosis.', Output: 'Problem-closure loop: Alert → Action → Acceptance.' }
        },
        profitAnalysis: {
            zh: { 功能: '獲利結構多維分析：按產品、客戶、業務單位、期間拆解毛利與淨利貢獻。', 操作: '1. 選定 Business Unit 與期間；2. 切換分析維度（產品 / 客戶 / 部門）；3. 檢視利潤貢獻排名與結構變化。', 輸出: '毛利 / 淨利貢獻分解 + 結構趨勢。' },
            en: { Purpose: 'Profit structure analysis: gross margin and net profit contribution by product, customer, BU, and period.', Operation: '1. Select BU and period; 2. Switch dimension tabs (product / customer / dept); 3. Review contribution ranking and structural shifts.', Output: 'Gross / net profit breakdown + structural trends.' }
        },
        so: {
            zh: { 功能: '銷售訂單管理與信用檢查：新單自動檢查客戶信用額度、逾期應收、超期付款紀錄。', 操作: '1. 建立銷售訂單時自動彈出信用審查結果；2. 若觸及信用閾值可走特批流程；3. 批量匯入 SO 並自動風險標示。', 輸出: '訂單風險標記 + 信用額度即時檢查 + 特批審批入口。' },
            en: { Purpose: 'Sales Order management with automated credit check: customer limit, overdue AR, and payment history.', Operation: '1. Auto credit-check on SO creation; 2. Escalation workflow if threshold hit; 3. Batch import with auto risk tagging.', Output: 'SO risk flags + real-time credit check + escalation entry.' }
        },
        arSmart: {
            zh: { 功能: '智慧催收中心：應收帳齡分級 + 自動催收行動建議 + 催收進度追蹤。', 操作: '1. 檢視客戶帳齡與催收優先級分數；2. 系統建議最佳催收策略（電話 / 郵件 / 拜訪）；3. 記錄每次催收互動與回復。', 輸出: '催收行動建議 + 催收率追蹤 + 高風險客戶預警。' },
            en: { Purpose: 'Smart AR collection: aging tiers + suggested collection actions + progress tracking.', Operation: '1. Review customer aging and collection priority scores; 2. System recommends best strategy (phone / email / visit); 3. Log each interaction and response.', Output: 'Collection plan suggestion + collection rate tracking + high-risk customer alert.' }
        },
        expense: {
            zh: { 功能: '費用報銷與預算控管：員工費用單上傳、審批流程、與部門預算扣減即時同步。', 操作: '1. 上傳費用單據與金額；2. 系統自動檢查預算餘額；3. 超預算需額外審批；4. 主管可檢視團隊費用分布。', 輸出: '費用單據 + 預算控管 + 部門費用分析。' },
            en: { Purpose: 'Expense reimbursement with budget control: upload, approval workflow, real-time budget deduction.', Operation: '1. Upload receipts and amounts; 2. Auto budget check; 3. Over-budget items need extra approval; 4. Manager view: team expense breakdown.', Output: 'Expense records + budget control + department expense analysis.' }
        },
        tax: {
            zh: { 功能: '稅務合規與籌劃：當期稅金計算、稅務風險掃描、跨區稅負優化建議。', 操作: '1. 選定稅務別（營業稅 / 所得稅 / 加值稅）；2. 系統自動檢查稅率與申報閾值；3. 高風險稅項自動觸發合規審批。', 輸出: '稅額計算 + 風險提示 + 合規審批入口。' },
            en: { Purpose: 'Tax compliance & planning: current-period tax calculation, risk scan, and cross-jurisdiction optimization suggestions.', Operation: '1. Select tax type (VAT / income / local levy); 2. Auto-check rates and filing thresholds; 3. High-risk items trigger compliance approval.', Output: 'Tax amount + risk hints + compliance entry.' }
        },
        risk: {
            zh: { 功能: '企業風險管理總覽：Z1/Z2/BZ 破產風險、信用風險矩陣、供應商集中度、外匯敞口。', 操作: '1. 頂部顯示企業綜合風險等級；2. 切換風險類別卡片（信用 / 市場 / 營運 / 財務）；3. 點擊風險因子可查看驅動力與改善建議。', 輸出: '企業風險地圖 + 風險驅動因子 + 改善行動建議。' },
            en: { Purpose: 'Enterprise risk management overview: Z1/Z2/BZ bankruptcy risk, credit risk matrix, supplier concentration, FX exposure.', Operation: '1. Top card shows composite risk level; 2. Switch risk category cards (credit / market / ops / financial); 3. Click any risk factor for drivers and remediation suggestions.', Output: 'Risk map + drivers + remediation suggestions.' }
        },
    },

    inject(pageId, container) {
        // 找到頁面的第一個標題（h2/h3）或 flex space-between 容器
        const hdr = container.querySelector('h2, h3, [style*="justify-content:space-between"], [style*="justify-content: space-between"]');
        if (!hdr) return;
        // 檢查是否已注入（避免重複）
        if (hdr.querySelector('#__module_guide_btn')) return;
        const btn = document.createElement('button');
        btn.id = '__module_guide_btn';
        btn.type = 'button';
        const title = I18N.lang === 'en' ? 'Module guide & operations' : (I18N.lang === 'zh-TW' ? '模組功能與操作說明' : '模块功能与操作说明');
        btn.title = title;
        btn.textContent = '📖';
        Object.assign(btn.style, {
            marginLeft: '8px', padding: '4px 10px', background: '#3498db', color: '#fff',
            border: 'none', borderRadius: '4px', fontSize: '14px', cursor: 'pointer',
            boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
        });
        btn.onclick = () => ModuleGuide.show(pageId);
        // 找到適合的插入點：優先插到 hdr 最後面
        // 如果 hdr 本身就是標題，則插到其父 flex 容器的最後
        if (/^H[23]$/.test(hdr.tagName)) {
            const parent = hdr.parentElement;
            if (parent && parent.style && parent.style.display === 'flex') {
                parent.appendChild(btn);
            } else {
                hdr.parentNode.insertBefore(btn, hdr.nextSibling);
            }
        } else {
            hdr.appendChild(btn);
        }
    },

    show(pageId) {
        const lang = I18N.lang === 'en' ? 'en' : (I18N.lang === 'zh-TW' ? 'zh' : 'zh');
        const g = this.guides[pageId];
        const fallback = lang === 'en'
            ? { Purpose: 'This module\'s operation guide is being drafted. Please refer to the page elements or contact the admin.', Operation: 'Explore the page controls — most inputs have tooltips, and key actions are at the top.', Output: 'For specific questions, check the Alert Center or the Module owner.' }
            : { 功能: '此模組的操作說明仍在編撰中，請參考頁面上的控件或聯絡系統管理員。', 操作: '點擊頁面上的按鈕與輸入控件，大多數有提示；告警可進入 Alert Center 追蹤。', 輸出: '若有疑問，可透過系統留言聯絡模組負責人。' };
        const data = g ? g[lang] : fallback;
        const sections = lang === 'en'
            ? [['🎯 Purpose', data.Purpose], ['🛠️ How to use', data.Operation], ['📤 Output', data.Output]]
            : [['🎯 功能目的', data.功能], ['🛠️ 操作指引', data.操作], ['📤 產出結果', data.輸出]];
        const body = sections.map(([h, v]) => `
            <div style="margin-bottom:12px;">
                <div style="font-weight:600;color:#2c3e50;margin-bottom:4px;font-size:14px;">${h}</div>
                <div style="color:#555;font-size:13px;line-height:1.7;padding:8px 12px;background:#f8f9fa;border-left:3px solid #27ae60;border-radius:2px;">${v}</div>
            </div>`).join('');
        UI.modal(
            `📖 ${this._pageTitle(pageId, lang)}`,
            `<div style="max-width:480px;min-width:320px;">${body}</div>`,
            `<button class="btn btn-outline" onclick="UI.closeModal()">${lang === 'en' ? 'Close' : '關閉'}</button>`
        );
    },

    _pageTitle(id, lang) {
        const map = {
            zh: { dashboard: '儀表板總覽', kpiQuery: 'KPI 即時分析', cashForecast: '現金流預測', cashLiquidity: '流動性分析',
                  alerts: '預警通知中心', approvals: '審批中心', dailyReport: '日報管理', budget: '預算管理',
                  actions: '行動追蹤', profitAnalysis: '獲利分析', so: '銷售訂單', arSmart: '智慧催收',
                  expense: '費用報銷', tax: '稅務中心', risk: '風險管理' },
            en: { dashboard: 'Dashboard', kpiQuery: 'KPI Analytics', cashForecast: 'Cash Forecast', cashLiquidity: 'Liquidity Analysis',
                  alerts: 'Alert Center', approvals: 'Approvals', dailyReport: 'Daily Report', budget: 'Budget',
                  actions: 'Action Tracker', profitAnalysis: 'Profit Analysis', so: 'Sales Orders', arSmart: 'Smart AR',
                  expense: 'Expense', tax: 'Tax Center', risk: 'Risk Management' }
        };
        return (map[lang] || {})[id] || id;
    }
};

// ===== 页面管理 =====
const pages = {};
function registerPage(id, fn) { pages[id] = fn; }

async function navigate(pageId, params = {}) {
    const fn = pages[pageId];
    if (!fn) return;
    // 权限拦截：无权限时改跳有权限的首页
    if (typeof Auth !== 'undefined' && !Auth.canAccess(pageId)) {
        const fallback = Auth.resolveStartPage(null);
        UI.toast(I18N.lang === 'en' ? 'No permission to access this module'
            : (I18N.lang === 'zh-TW' ? '無權限存取此功能模組' : '无权限访问此功能模块'), 'error');
        if (fallback && fallback !== pageId) return navigate(fallback, params);
        return;
    }
    document.querySelectorAll('#sidebar .nav-item').forEach(el => el.classList.remove('active'));
    const navEl = document.querySelector(`#sidebar .nav-item[data-page="${pageId}"]`);
    if (navEl) navEl.classList.add('active');
    const container = document.getElementById('pageContent');
    container.innerHTML = `<div style="text-align:center;padding:40px;color:#999">${t('loading')}</div>`;
    try {
        await fn(container, params);
        ModuleGuide.inject(pageId, container);
    } catch (err) {
        container.innerHTML = `<div class="card"><p style="color:#e74c3c">❌ ${t('load_failed')}: ${err.message}</p></div>`;
    }
}

// ===== 系统文件（仅管理员可打开）=====
function openDocPage(url) {
    if (!Auth.isLoggedIn()) return false;
    if (!Auth.isAdmin()) {
        UI.toast(t('docs.noPermission'), 'error');
        return false;
    }
    const sep = url.includes('?') ? '&' : '?';
    window.open(url + sep + 'lang=' + encodeURIComponent(I18N.lang), '_blank', 'noopener');
    return false;
}

// ===== 全局状态 =====
const State = {
    bu_no: 'HM',
    YYYY_MM: new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0'),
    // 畫面最上方的全域年度（YYYY_MM 前 4 碼）；各頁面初次載入一律以此為準
    year() {
        const y = parseInt(String(this.YYYY_MM || '').slice(0, 4), 10);
        return isNaN(y) ? new Date().getFullYear() : y;
    },
    // 全域月份（YYYY_MM 後 2 碼，補零）
    mm() {
        const m = parseInt(String(this.YYYY_MM || '').slice(5, 7), 10);
        return isNaN(m) ? String(new Date().getMonth() + 1).padStart(2, '0') : String(m).padStart(2, '0');
    }
};

// ===== 語言感知日期格式化 + 原生日期輸入框顯示覆蓋 =====
// 原生 <input type="month/date"> 的顯示格式由瀏覽器/系統本地化決定，不隨頁面語言變化；
// 英文語系下以覆蓋層顯示英文格式（如 Nov 2026），中文語系維持原生顯示。
const DateLocale = {
    _lang() { return (typeof I18N !== 'undefined' && I18N.lang) || 'zh-CN'; },
    _intlLang() {
        const l = this._lang();
        return l === 'en' ? 'en-US' : (l === 'zh-TW' ? 'zh-TW' : 'zh-CN');
    },
    parseDate(v) {
        if (v == null || v === '') return null;
        if (v instanceof Date) return isNaN(v) ? null : v;
        const s = String(v);
        const m = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/);
        if (m) return new Date(+m[1], +m[2] - 1, m[3] ? +m[3] : 1);
        const d = new Date(s);
        return isNaN(d) ? null : d;
    },
    // 年月：zh → 2026年11月，en → Nov 2026
    fmtYM(v) {
        const d = this.parseDate(v);
        if (!d) return '';
        try { return new Intl.DateTimeFormat(this._intlLang(), { year: 'numeric', month: 'short' }).format(d); }
        catch (e) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
    },
    // 日期：zh → 2026年11月19日，en → Nov 19, 2026
    fmtDate(v) {
        const d = this.parseDate(v);
        if (!d) return '-';
        try { return new Intl.DateTimeFormat(this._intlLang(), { year: 'numeric', month: 'short', day: 'numeric' }).format(d); }
        catch (e) { return String(v).substring(0, 10); }
    },
    // 日期時間
    fmtDateTime(v) {
        const d = this.parseDate(v);
        if (!d) return '-';
        try { return new Intl.DateTimeFormat(this._intlLang(), { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d); }
        catch (e) { return String(v); }
    },
    // 時間
    fmtTime(v) {
        const d = this.parseDate(v) || new Date();
        try { return new Intl.DateTimeFormat(this._intlLang(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d); }
        catch (e) { return d.toLocaleTimeString(); }
    },
    _needOverlay() { return this._lang() === 'en'; },

    _ensureWrap(input) {
        if (input.parentElement && input.parentElement.classList.contains('di-wrap')) return input.parentElement;
        const wrap = document.createElement('span');
        wrap.className = 'di-wrap';
        const cs = getComputedStyle(input);
        wrap.style.cssText = 'position:relative;display:' + (cs.display === 'block' ? 'block' : 'inline-block') + ';';
        // 複製輸入框寬度，避免包一層後跑版
        const w = input.style.width || cs.width;
        if (w && w !== 'auto') wrap.style.width = w;
        else if (input.offsetWidth) wrap.style.width = input.offsetWidth + 'px';
        input.parentNode.insertBefore(wrap, input);
        wrap.appendChild(input);
        const overlay = document.createElement('span');
        overlay.className = 'di-overlay';
        wrap.appendChild(overlay);
        return wrap;
    },
    _updateOne(input) {
        const wrap = this._ensureWrap(input);
        const overlay = wrap.querySelector('.di-overlay');
        if (!overlay) return;
        const type = input.type;
        const val = input.value;
        const cs = getComputedStyle(input);
        overlay.style.cssText = 'position:absolute;left:' + cs.paddingLeft + ';top:0;bottom:0;display:flex;align-items:center;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:' + cs.fontSize + ';font-family:' + cs.fontFamily + ';font-weight:' + cs.fontWeight + ';';
        if (val) {
            // 注意：英文模式 input 已被設為 color:transparent，覆蓋層不能繼承該透明色，否則文字看不見
            overlay.style.color = '#333';
            overlay.textContent = type === 'month' ? this.fmtYM(val) : this.fmtDate(val);
        } else {
            overlay.style.color = '#999';
            overlay.textContent = type === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD';
        }
    },
    _removeOverlay(input) {
        const wrap = input.parentElement;
        if (wrap && wrap.classList.contains('di-wrap')) {
            const parent = wrap.parentNode;
            while (wrap.firstChild) parent.insertBefore(wrap.firstChild, wrap);
            parent.removeChild(wrap);
        }
    },
    refreshAll() {
        const inputs = document.querySelectorAll('input[type="month"], input[type="date"]');
        inputs.forEach(input => {
            if (this._needOverlay()) {
                input.classList.add('di-en');
                try { this._updateOne(input); } catch (e) { /* ignore layout edge cases */ }
            } else {
                input.classList.remove('di-en');
                this._removeOverlay(input);
            }
        });
    },

    // ===== 自訂英文日期/月份彈層（取代瀏覽器原生中文彈出）=====
    _monthsShort: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],
    _daysShort: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],
    _btnStyle: 'border:none;background:#f5f5f5;color:#333;padding:8px 6px;border-radius:4px;cursor:pointer;font-size:13px;',
    _navBtnStyle: 'border:none;background:none;color:#2980b9;cursor:pointer;font-size:18px;padding:0 8px;font-weight:bold;',
    _getPopup() {
        let p = document.getElementById('di-popup');
        if (!p) {
            p = document.createElement('div');
            p.id = 'di-popup';
            document.body.appendChild(p);
            const self = this;
            p.addEventListener('click', (e) => self._onPopupClick(e));
        }
        return p;
    },
    _closePopup() {
        const p = document.getElementById('di-popup');
        if (p) { p.style.display = 'none'; p._input = null; }
    },
    _positionPopup(input) {
        const p = this._getPopup();
        if (p.style.display === 'none') return;
        const r = input.getBoundingClientRect();
        const sx = window.scrollX, sy = window.scrollY;
        let top = r.bottom + sy + 4;
        const left = Math.max(8, Math.min(r.left + sx, sx + window.innerWidth - p.offsetWidth - 8));
        if (top + p.offsetHeight > sy + window.innerHeight - 8 && r.top + sy - p.offsetHeight - 4 > 0) {
            top = r.top + sy - p.offsetHeight - 4;
        }
        p.style.top = top + 'px';
        p.style.left = left + 'px';
    },
    _openPopup(input) {
        const p = this._getPopup();
        p._input = input;
        p.style.display = 'block';
        const cur = this.parseDate(input.value) || new Date();
        if (input.type === 'month') {
            p._year = cur.getFullYear();
            this._renderMonth(input);
        } else {
            p._year = cur.getFullYear(); p._month = cur.getMonth();
            this._renderDate(input);
        }
        this._positionPopup(input);
    },
    _renderMonth(input) {
        const p = this._getPopup();
        const cur = this.parseDate(input.value);
        const selY = cur ? cur.getFullYear() : null, selM = cur ? cur.getMonth() : null;
        let html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">'
            + '<button data-act="prev" style="' + this._navBtnStyle + '">‹</button>'
            + '<span style="font-weight:bold;font-size:14px;">' + p._year + '</span>'
            + '<button data-act="next" style="' + this._navBtnStyle + '">›</button>'
            + '</div>'
            + '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;width:230px;">';
        for (let i = 0; i < 12; i++) {
            const sel = (selY === p._year && selM === i) ? 'background:#2980b9;color:#fff;' : '';
            html += '<button data-month="' + i + '" style="' + this._btnStyle + sel + '">' + this._monthsShort[i] + '</button>';
        }
        html += '</div><div style="display:flex;justify-content:space-between;margin-top:8px;border-top:1px solid #eee;padding-top:6px;">'
            + '<button data-act="clear" style="border:none;background:none;color:#2980b9;cursor:pointer;font-size:12px;">Clear</button>'
            + '<button data-act="today" style="border:none;background:none;color:#2980b9;cursor:pointer;font-size:12px;">This Month</button>'
            + '</div>';
        p.innerHTML = html;
        this._positionPopup(input);
    },
    _renderDate(input) {
        const p = this._getPopup();
        const y = p._year, m = p._month;
        const first = new Date(y, m, 1).getDay();
        const days = new Date(y, m + 1, 0).getDate();
        const cur = this.parseDate(input.value);
        const selY = cur ? cur.getFullYear() : null, selM = cur ? cur.getMonth() : null, selD = cur ? cur.getDate() : null;
        let html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">'
            + '<button data-act="prev" style="' + this._navBtnStyle + '">‹</button>'
            + '<span style="font-weight:bold;font-size:14px;">' + this._monthsShort[m] + ' ' + y + '</span>'
            + '<button data-act="next" style="' + this._navBtnStyle + '">›</button>'
            + '</div>'
            + '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;width:230px;">';
        this._daysShort.forEach(d => { html += '<div style="text-align:center;font-size:11px;color:#888;padding:4px 0;">' + d + '</div>'; });
        for (let i = 0; i < first; i++) html += '<div></div>';
        for (let d = 1; d <= days; d++) {
            const sel = (selY === y && selM === m && selD === d) ? 'background:#2980b9;color:#fff;' : '';
            html += '<button data-day="' + d + '" style="border:none;background:#f5f5f5;color:#333;padding:6px 0;border-radius:4px;cursor:pointer;font-size:12px;' + sel + '">' + d + '</button>';
        }
        html += '</div><div style="display:flex;justify-content:space-between;margin-top:6px;border-top:1px solid #eee;padding-top:6px;">'
            + '<button data-act="clear" style="border:none;background:none;color:#2980b9;cursor:pointer;font-size:12px;">Clear</button>'
            + '<button data-act="today" style="border:none;background:none;color:#2980b9;cursor:pointer;font-size:12px;">Today</button>'
            + '</div>';
        p.innerHTML = html;
        this._positionPopup(input);
    },
    _onPopupClick(e) {
        const btn = e.target.closest ? e.target.closest('button') : null;
        if (!btn) return;
        e.stopPropagation();
        const p = this._getPopup();
        const input = p._input;
        if (!input) return;
        const act = btn.getAttribute('data-act');
        if (act === 'prev') {
            if (input.type === 'month') { p._year--; this._renderMonth(input); }
            else { if (--p._month < 0) { p._month = 11; p._year--; } this._renderDate(input); }
            return;
        }
        if (act === 'next') {
            if (input.type === 'month') { p._year++; this._renderMonth(input); }
            else { if (++p._month > 11) { p._month = 0; p._year++; } this._renderDate(input); }
            return;
        }
        if (act === 'clear') { input.value = ''; input.dispatchEvent(new Event('change', { bubbles: true })); this._updateOne(input); this._closePopup(); return; }
        if (act === 'today') {
            const n = new Date();
            if (input.type === 'month') input.value = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0');
            else input.value = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
            input.dispatchEvent(new Event('change', { bubbles: true })); this._updateOne(input); this._closePopup(); return;
        }
        if (btn.hasAttribute('data-month')) {
            const m = +btn.getAttribute('data-month');
            input.value = p._year + '-' + String(m + 1).padStart(2, '0');
            input.dispatchEvent(new Event('change', { bubbles: true })); this._updateOne(input); this._closePopup(); return;
        }
        if (btn.hasAttribute('data-day')) {
            const d = +btn.getAttribute('data-day');
            input.value = p._year + '-' + String(p._month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
            input.dispatchEvent(new Event('change', { bubbles: true })); this._updateOne(input); this._closePopup(); return;
        }
    }
};

// 注入覆蓋層與彈層所需樣式（隱藏英文模式下原生輸入框的中文渲染值，保留日曆圖標；彈層全英文）
(function () {
    if (document.getElementById('di-en-style')) return;
    const style = document.createElement('style');
    style.id = 'di-en-style';
    style.textContent = [
        'input.di-en { color: transparent !important; caret-color: #333; }',
        'input.di-en::-webkit-datetime-edit, input.di-en::-webkit-datetime-edit-fields-wrapper { color: transparent !important; }',
        'input.di-en::-webkit-calendar-picker-indicator { cursor: pointer; opacity: 1; }',
        '.di-wrap { position: relative; }',
        '.di-overlay { position: absolute; pointer-events: none; }',
        '#di-popup { position: absolute; z-index: 99999; background: #fff; border: 1px solid #ccc; border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.2); padding: 10px; display: none; font-family: Arial, sans-serif; color: #333; }',
        '#di-popup button:hover { filter: brightness(0.95); }'
    ].join('\n');
    document.head.appendChild(style);
})();

// 監聽頁面動態渲染（切頁、開彈窗）與使用者選取日期，即時更新覆蓋層；
// 英文模式下以自訂彈層取代瀏覽器原生中文日期彈出。
(function () {
    let timer = null;
    const schedule = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => DateLocale.refreshAll(), 60);
    };
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('change', (e) => {
        const t = e.target;
        if (t && (t.type === 'month' || t.type === 'date')) DateLocale.refreshAll();
    }, true);
    document.addEventListener('input', (e) => {
        const t = e.target;
        if (t && (t.type === 'month' || t.type === 'date')) { try { DateLocale._updateOne(t); } catch (err) {} }
    }, true);
    window.addEventListener('resize', schedule);

    // 點擊英文日期輸入框 → 阻止原生彈出、開啟自訂英文彈層
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (t && t.tagName === 'INPUT' && (t.type === 'month' || t.type === 'date') && t.classList.contains('di-en')) {
            e.preventDefault();
            e.stopPropagation();
            DateLocale._openPopup(t);
        }
    }, true);
    // 點彈層外部 / 按 Esc / 滾動 → 關閉彈層
    document.addEventListener('click', (e) => {
        const p = document.getElementById('di-popup');
        if (!p || p.style.display === 'none') return;
        if (p.contains(e.target)) return;
        if (e.target.classList && e.target.classList.contains('di-en')) return;
        DateLocale._closePopup();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') DateLocale._closePopup(); });
    window.addEventListener('scroll', () => DateLocale._closePopup(), true);
})();
