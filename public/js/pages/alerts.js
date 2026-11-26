/**
 * 预警通知中心页面
 * M3：新增“日报告警规则”页签（主管）、通知列表网域筛选、立即扫描
 */
// 防 XSS：数据库字串拼入 HTML 前统一转义
function esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 安全转义：把任意字符串转成可直接嵌入 onclick="..." 中的 JS 单引号字符串
// onclick 属性本身用双引号括值，所以 JS 里用单引号 + 转义单引号/反斜杠
function jsStr(s) {
    return "'" + String(s == null ? '' : s)
        .replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

registerPage('alerts', async (c) => {
    const mgr = Auth.isManager();
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:8px;">
            <h2 style="margin:0;font-size:20px;">${t('alert.title')} <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${t('alert.subtitle')}</small></h2>
            <div id="alertTopActions">
                <button class="btn btn-outline" onclick="Alert.markAllRead()" style="margin-right:6px;">${t('alert.mark_all')}</button>
                <button class="btn btn-success" onclick="Alert.refresh()">🔄 ${t('refresh')}</button>
            </div>
        </div>
        <div class="tabs" style="margin-bottom:14px;">
            <button class="tab-btn active" id="atabLogs" onclick="Alert.switchTab('logs')">🔔 ${t('alert.tab_logs')}</button>
            ${mgr ? `<button class="tab-btn" id="atabRules" onclick="Alert.switchTab('rules')">📋 ${t('alert.tab_dr_rules')}</button>` : ''}
            ${mgr ? `<button class="tab-btn" id="atabFinRules" onclick="Alert.switchTab('finRules')">📈 ${t('alert.tab_fin_rules')}</button>` : ''}
        </div>
        <div id="alertLogsPane">
            <div class="filter-bar" style="margin-bottom:12px;display:flex;gap:6px;align-items:center;">
                <span style="font-size:13px;color:#7f8c8d;">${t('alert.domain_label')}：</span>
                <button class="btn btn-sm btn-primary" id="adomAll" onclick="Alert.setDomain('')">${t('alert.domain_all')}</button>
                <button class="btn btn-sm btn-outline" id="adomFinance" onclick="Alert.setDomain('FINANCE')">${t('alert.domain_finance')}</button>
                <button class="btn btn-sm btn-outline" id="adomDr" onclick="Alert.setDomain('DAILY_REPORT')">${t('alert.domain_dr')}</button>
            </div>
            <div class="card"><div class="card-title">${t('alert.log_list')}</div><div id="alertList">${t('loading')}</div></div>
        </div>
        <div id="alertRulesPane" style="display:none;">
            <div class="card">
                <div class="card-title" style="display:flex;justify-content:space-between;align-items:center;">
                    <span>📋 ${t('alert.dr_rules_title')}</span>
                    ${mgr ? `<button class="btn btn-sm btn-warning" onclick="Alert.runScan()">▶ ${t('alert.dr.scan_btn')}</button>` : ''}
                </div>
                <div id="drRuleList">${t('loading')}</div>
                <div id="drScanResult" style="margin-top:12px;"></div>
            </div>
        </div>
        <div id="alertFinRulesPane" style="display:none;">
            <div class="card">
                <div class="card-title" style="display:flex;justify-content:space-between;align-items:center;">
                    <span>📈 ${t('alert.fin.title')}</span>
                    ${mgr ? `<button class="btn btn-sm btn-warning" onclick="Alert.runFinanceScan()">▶ ${t('alert.fin.scan_btn')}</button>` : ''}
                </div>
                <div id="finRuleList">${t('loading')}</div>
                <div id="finScanResult" style="margin-top:12px;"></div>
            </div>
        </div>
    `;
    Alert.domain = '';
    Alert.tab = 'logs';
    await Alert.loadLogs();
});

const Alert = {
    tab: 'logs',
    domain: '',
    rules: [],

    async refresh() {
        if (this.tab === 'rules') await this.loadRules();
        else if (this.tab === 'finRules') await this.loadFinanceRules();
        else await this.loadLogs();
    },

    switchTab(tab) {
        this.tab = tab;
        document.getElementById('atabLogs').classList.toggle('active', tab === 'logs');
        const r = document.getElementById('atabRules');
        if (r) r.classList.toggle('active', tab === 'rules');
        const f = document.getElementById('atabFinRules');
        if (f) f.classList.toggle('active', tab === 'finRules');
        document.getElementById('alertLogsPane').style.display = tab === 'logs' ? '' : 'none';
        document.getElementById('alertRulesPane').style.display = tab === 'rules' ? '' : 'none';
        document.getElementById('alertFinRulesPane').style.display = tab === 'finRules' ? '' : 'none';
        document.getElementById('alertTopActions').style.display = tab === 'logs' ? '' : 'none';
        if (tab === 'rules') this.loadRules();
        if (tab === 'finRules') this.loadFinanceRules();
    },

    setDomain(d) {
        this.domain = d;
        for (const [k, v] of [['adomAll', ''], ['adomFinance', 'FINANCE'], ['adomDr', 'DAILY_REPORT']]) {
            const el = document.getElementById(k);
            if (el) el.className = `btn btn-sm ${d === v ? 'btn-primary' : 'btn-outline'}`;
        }
        this.loadLogs();
    },

    async loadLogs() {
        const el = document.getElementById('alertList');
        try {
            let url = `/api/alert/logs?bu_no=${State.bu_no}&limit=50`;
            if (this.domain) url += `&domain=${this.domain}`;
            const res = await API.get(url);
            const logs = res.data || [];
            if (logs.length === 0) { el.innerHTML = UI.empty('🔔', t('alert.empty')); return; }
            el.innerHTML = logs.map(l => {
                const ic = l.level === 'danger' ? '🔴' : l.level === 'warning' ? '🟡' : '🔵';
                const bg = l.is_read ? '' : 'background:#fffafa;border-left:4px solid #e74c3c;';
                const domainBadge = l.alert_domain === 'DAILY_REPORT'
                    ? `<span style="font-size:10px;background:#8e44ad;color:#fff;padding:1px 6px;border-radius:3px;margin-left:4px;">${t('alert.domain_dr')}</span>`
                    : `<span style="font-size:10px;background:#7f8c8d;color:#fff;padding:1px 6px;border-radius:3px;margin-left:4px;">${t('alert.domain_finance')}</span>`;
                const scope = (l.alert_domain === 'DAILY_REPORT' && l.scope_name)
                    ? `<div class="alert-meta">👤 ${esc(l.scope_name)}</div>` : '';
                return `<div class="alert-item" style="${bg}">
                    <div class="alert-ic">${ic}</div>
                    <div class="alert-bd">
                        <div class="alert-at">${esc(I18N.fixAlert(l.title || ''))}${domainBadge}${l.is_read ? '' : ' <span style="font-size:10px;background:#e74c3c;color:#fff;padding:1px 6px;border-radius:3px;">' + t('alert.unread') + '</span>'}</div>
                        <div class="alert-ad">${esc(I18N.fixAlert(l.message || ''))}</div>
                        ${l.suggestion ? `<div class="alert-sg">💡 ${t('alert.suggestion')}：${esc(I18N.fixAlert(l.suggestion))}</div>` : ''}
                        ${scope}
                        <div class="alert-meta">⏰ ${(l.created_at || '').substring(0, 16)} · ${t('alert.channel')}：${esc(I18N.fixAlert(l.channel || '-'))}</div>
                    </div>
                    <div class="alert-act">
                        ${!l.is_read ? `<button class="btn btn-sm btn-info" onclick="Alert.markRead(${l.uid})">${t('alert.mark_read')}</button>` : ''}
                        <button class="btn btn-sm btn-primary" onclick="navigate('actions')">${t('alert.create_action')}</button>
                    </div>
                </div>`;
            }).join('');
        } catch (e) { el.innerHTML = `<p style="color:#e74c3c">${esc(e.message)}</p>`; }
    },

    // ============ 日报规则 ============
    async loadRules() {
        const el = document.getElementById('drRuleList');
        el.innerHTML = t('loading');
        try {
            const res = await API.get('/api/alert/daily-rules');
            this.rules = res.data || [];
            if (this.rules.length === 0) { el.innerHTML = UI.empty('📋', t('alert.dr.rules_empty')); return; }
            el.innerHTML = `
                <div style="overflow-x:auto;">
                <table class="data-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                    <thead><tr style="background:#f8f9fa;">
                        <th style="padding:8px;border:1px solid #eee;text-align:left;">${t('alert.dr.rule_name')}</th>
                        <th style="padding:8px;border:1px solid #eee;text-align:left;">${t('alert.dr.rule_desc')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.dr.threshold')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.dr.cooldown')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.dr.status')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('common_op')}</th>
                    </tr></thead>
                    <tbody>
                        ${this.rules.map((r, i) => this.ruleRow(r, i)).join('')}
                    </tbody>
                </table>
                </div>`;
        } catch (e) { el.innerHTML = `<p style="color:#e74c3c">${esc(e.message)}</p>`; }
    },

    ruleDesc(r) {
        const c = r.rule_config || {};
        const f1 = v => Number(v).toFixed(1);
        switch (r.kpi_id) {
            case 'DR_MISSING_DAYS': return t('alert.dr.r1_desc', { days: f1(r.threshold), danger: f1(c.danger_days || 5) });
            case 'DR_DAILY_HOURS': return t('alert.dr.r2_desc', { min: f1(c.min_hours ?? 2), max: f1(c.max_hours ?? r.threshold) });
            case 'DR_MONTH_HOURS_DEV': return t('alert.dr.r3_desc', { pct: Math.round(Number(r.threshold) * 100), win: c.window_months || 6, day: c.min_eval_day || 10 });
            case 'DR_DELAY_OVER': return t('alert.dr.r4_desc');
            case 'DR_MONTH_UNLOCKED': return t('alert.dr.r5_desc', { hour: Math.round(Number(c.hour || r.threshold)) });
            default: return r.cond;
        }
    },

    ruleThresholdText(r) {
        const c = r.rule_config || {};
        const f1 = v => Number(v).toFixed(1);
        switch (r.kpi_id) {
            case 'DR_MISSING_DAYS': return `≥ ${f1(r.threshold)} / ${f1(c.danger_days || 5)} ${t('alert.dr.days_unit')}`;
            case 'DR_DAILY_HOURS': return `${f1(c.min_hours ?? 2)} ~ ${f1(c.max_hours ?? r.threshold)} h`;
            case 'DR_MONTH_HOURS_DEV': return `±${Math.round(Number(r.threshold) * 100)}%`;
            case 'DR_DELAY_OVER': return t('alert.dr.from_target');
            case 'DR_MONTH_UNLOCKED': return `${Math.round(Number(c.hour || r.threshold))}:00`;
            default: return String(r.threshold);
        }
    },

    ruleRow(r, i) {
        const on = Number(r.status) === 1;
        return `<tr>
            <td style="padding:8px;border:1px solid #eee;font-weight:600;white-space:nowrap;">${esc(I18N.fixAlert(r.rule_name))}</td>
            <td style="padding:8px;border:1px solid #eee;color:#555;">${this.ruleDesc(r)}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;white-space:nowrap;">${this.ruleThresholdText(r)}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;">${Math.round(Number(r.cooldown_hours))}${t('alert.dr.hours_unit')}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;">
                <label class="switch" style="display:inline-block;position:relative;width:38px;height:20px;">
                    <input type="checkbox" ${on ? 'checked' : ''} onchange="Alert.toggleRule(${i}, this.checked)" style="opacity:0;width:0;height:0;">
                    <span style="position:absolute;cursor:pointer;inset:0;background:${on ? '#27ae60' : '#ccc'};border-radius:20px;transition:.2s;">
                        <span style="position:absolute;height:16px;width:16px;left:${on ? '20px' : '2px'};top:2px;background:#fff;border-radius:50%;transition:.2s;"></span>
                    </span>
                </label>
            </td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;white-space:nowrap;">
                <button class="btn btn-sm btn-outline" onclick="Alert.editRule(${i})">${t('common_edit')}</button>
                <button class="btn btn-sm" style="margin-left:4px;background:#ecf0f1;border:1px solid #bdc3c7;border-radius:4px;padding:2px 8px;font-size:12px;cursor:pointer;" title="${t('alert.show_guide')} ❓" onclick="Alert.showGuide(${jsStr(r.kpi_id)}, ${jsStr(r.rule_name)})">❓</button>
            </td>
        </tr>`;
    },

    async toggleRule(i, on) {
        const r = this.rules[i];
        try {
            await API.put(`/api/alert/daily-rules/${r.uid}`, { status: on ? 1 : 0 });
            UI.toast(t('alert.dr.saved'), 'success');
            r.status = on ? 1 : 0;
        } catch (e) { UI.toast(e.message, 'error'); this.loadRules(); }
    },

    editRule(i) {
        const r = this.rules[i];
        const c = r.rule_config || {};
        let fields = '';
        const num = (key, label, val, step = 'any', min = 0) =>
            `<div style="margin-bottom:10px;"><label style="display:block;font-size:13px;color:#555;margin-bottom:4px;">${label}</label>
             <input id="rf_${key}" type="number" class="form-control" step="${step}" min="${min}" value="${val}"></div>`;

        const f1 = v => Number(v).toFixed(1);
        switch (r.kpi_id) {
            case 'DR_MISSING_DAYS':
                fields = num('threshold', t('alert.dr.f_warn_days'), f1(r.threshold), 1, 1)
                       + num('danger_days', t('alert.dr.f_danger_days'), f1(c.danger_days ?? 5), 1, 1)
                       + num('cooldown', t('alert.dr.f_cooldown'), Math.round(Number(r.cooldown_hours)), 1, 1);
                break;
            case 'DR_DAILY_HOURS':
                fields = num('min_hours', t('alert.dr.f_min_hours'), f1(c.min_hours ?? 2))
                       + num('max_hours', t('alert.dr.f_max_hours'), f1(c.max_hours ?? r.threshold))
                       + num('cooldown', t('alert.dr.f_cooldown'), Math.round(Number(r.cooldown_hours)), 1, 1);
                break;
            case 'DR_MONTH_HOURS_DEV':
                fields = num('threshold', t('alert.dr.f_dev_pct'), Math.round(Number(r.threshold) * 100), 1, 1)
                       + num('window_months', t('alert.dr.f_window'), c.window_months ?? 6, 1, 3)
                       + num('min_eval_day', t('alert.dr.f_min_day'), c.min_eval_day ?? 10, 1, 1)
                       + num('cooldown', t('alert.dr.f_cooldown'), Math.round(Number(r.cooldown_hours)), 1, 1);
                break;
            case 'DR_DELAY_OVER':
                fields = `<div class="alert alert-warning" style="background:#fff8e1;padding:10px;border-radius:6px;font-size:13px;margin-bottom:10px;">${t('alert.dr.r4_edit_tip')}</div>`
                       + num('cooldown', t('alert.dr.f_cooldown'), Math.round(Number(r.cooldown_hours)), 1, 1);
                break;
            case 'DR_MONTH_UNLOCKED':
                fields = num('hour', t('alert.dr.f_hour'), Math.round(Number(c.hour ?? 16)), 1, 0)
                       + num('cooldown', t('alert.dr.f_cooldown'), Math.round(Number(r.cooldown_hours)), 1, 1);
                break;
        }
        UI.modal(`⚙️ ${t('alert.dr.edit_title')}：${esc(I18N.fixAlert(r.rule_name))}`,
            `<div style="min-width:320px;">${fields}</div>`,
            `<button class="btn btn-outline" onclick="UI.closeModal()">${t('common_cancel')}</button>
             <button class="btn btn-primary" onclick="Alert.saveRule(${i})">${t('common_save')}</button>`);
    },

    async saveRule(i) {
        const r = this.rules[i];
        const get = (k) => { const el = document.getElementById(`rf_${k}`); return el ? Number(el.value) : undefined; };
        const body = {};
        const c = { ...(r.rule_config || {}) };
        switch (r.kpi_id) {
            case 'DR_MISSING_DAYS':
                body.threshold = get('threshold');
                c.danger_days = get('danger_days');
                body.cooldown_hours = get('cooldown');
                break;
            case 'DR_DAILY_HOURS':
                c.min_hours = get('min_hours');
                c.max_hours = get('max_hours');
                body.threshold = c.max_hours;
                body.cooldown_hours = get('cooldown');
                break;
            case 'DR_MONTH_HOURS_DEV':
                body.threshold = get('threshold') / 100;
                c.window_months = get('window_months');
                c.min_eval_day = get('min_eval_day');
                body.cooldown_hours = get('cooldown');
                break;
            case 'DR_DELAY_OVER':
                body.cooldown_hours = get('cooldown');
                break;
            case 'DR_MONTH_UNLOCKED':
                c.hour = get('hour');
                body.threshold = c.hour;
                body.cooldown_hours = get('cooldown');
                break;
        }
        body.rule_config = c;
        try {
            await API.put(`/api/alert/daily-rules/${r.uid}`, body);
            UI.closeModal();
            UI.toast(t('alert.dr.saved'), 'success');
            this.loadRules();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async runScan() {
        const box = document.getElementById('drScanResult');
        box.innerHTML = `<div style="padding:10px;color:#7f8c8d;">⏳ ${t('alert.dr.scanning')}</div>`;
        try {
            const res = await API.post('/api/alert/daily-scan/run', { bu_no: State.bu_no });
            const r = res.data || {};
            const created = r.created || [];
            box.innerHTML = `
                <div style="border:1px solid #d5f5e3;background:#eafaf1;border-radius:8px;padding:12px;font-size:13px;">
                    <div style="font-weight:700;color:#1e8449;margin-bottom:6px;">✅ ${t('alert.dr.scan_done')}（${r.bu_no} · ${(r.as_of || '').substring(0, 16).replace('T', ' ')}）</div>
                    <div>🆕 ${t('alert.dr.scan_created')}：<b>${created.length}</b>　
                         🔕 ${t('alert.dr.scan_suppressed')}：<b>${r.suppressed ?? 0}</b>　
                         🎯 ${t('alert.dr.scan_no_target')}：<b>${r.skipped_no_target ?? 0}</b>　
                         📊 ${t('alert.dr.scan_no_hist')}：<b>${r.insufficient_history ?? 0}</b></div>
                    <div>📧 ${t('alert.dr.scan_emailed')}：<b>${r.emailed ?? 0}</b>　❌ ${t('alert.dr.scan_email_fail')}：<b>${r.email_failed ?? 0}</b></div>
                    ${(r.errors || []).length ? `<div style="color:#c0392b;margin-top:6px;">⚠️ ${(r.errors || []).map(s => esc(I18N.fixAlert(s))).join('；')}</div>` : ''}
                    ${created.length ? `<div style="margin-top:8px;">${created.map(x => `<span style="display:inline-block;background:#fff;border:1px solid #ddd;border-radius:4px;padding:2px 8px;margin:2px;font-size:12px;">${x.level === 'danger' ? '🔴' : '🟡'} ${esc(x.scope_name || x.scope_id)}：${esc(I18N.fixAlert(x.title || x.kpi_id))}</span>`).join('')}</div>` : ''}
                </div>`;
            this.loadLogs();
        } catch (e) {
            box.innerHTML = `<div style="color:#e74c3c;font-size:13px;">❌ ${esc(e.message)}</div>`;
        }
    },

    // ============ 财务 KPI 自动预警规则 ============
    async loadFinanceRules() {
        const el = document.getElementById('finRuleList');
        el.innerHTML = t('loading');
        try {
            const res = await API.get(`/api/alert/finance-rules?bu_no=${State.bu_no}`);
            const d = res.data || {};
            this.finRules = d.rules || [];
            this.finMonth = d.YYYY_MM;
            if (this.finRules.length === 0) { el.innerHTML = UI.empty('📈', t('alert.fin.rules_empty')); return; }
            el.innerHTML = `
                <div style="font-size:12px;color:#7f8c8d;margin-bottom:8px;">📅 ${esc(d.bu_no || '')} · ${esc(d.YYYY_MM || '-')}　${t('alert.fin.tip')}</div>
                <div style="overflow-x:auto;">
                <table class="data-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                    <thead><tr style="background:#f8f9fa;">
                        <th style="padding:8px;border:1px solid #eee;text-align:left;">${t('alert.fin.rule')}</th>
                        <th style="padding:8px;border:1px solid #eee;text-align:left;">${t('alert.fin.kpi')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.fin.current')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.fin.cond')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.fin.threshold')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.dr.cooldown')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('alert.dr.status')}</th>
                        <th style="padding:8px;border:1px solid #eee;">${t('common_op')}</th>
                    </tr></thead>
                    <tbody>${this.finRules.map((r, i) => this.finRuleRow(r, i)).join('')}</tbody>
                </table>
                </div>`;
        } catch (e) { el.innerHTML = `<p style="color:#e74c3c">${esc(e.message)}</p>`; }
    },

    condLabel(cond) {
        const m = {
            lt: '<', lte: '≤', gt: '>', gte: '≥', eq: '=', ne: '≠',
            out_range: t('alert.fin.out_range')
        };
        return m[cond] || cond;
    },

    colorDot(color) {
        if (color === 'RED') return '🔴';
        if (color === 'YELLOW') return '🟡';
        if (color === 'GREEN') return '🟢';
        return '⚪';
    },

    finRuleRow(r, i) {
        const on = Number(r.status) === 1;
        const cur = (r.current_value === null || r.current_value === undefined)
            ? `<span style="color:#bbb;">${t('alert.fin.no_kpi')}</span>`
            : `${this.colorDot(r.color)} <b>${Number(r.current_value).toFixed(2)}</b>${esc(r.unit || '')}`;
        return `<tr>
            <td style="padding:8px;border:1px solid #eee;font-weight:600;white-space:nowrap;">${esc(I18N.fixAlert(r.rule_name))}</td>
            <td style="padding:8px;border:1px solid #eee;color:#555;">${esc(I18N.fixAlert(r.kpi_name || r.kpi_id))}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;white-space:nowrap;">${cur}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;white-space:nowrap;">${this.condLabel(r.cond)}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;white-space:nowrap;">${Number(r.threshold).toFixed(2)}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;">${Math.round(Number(r.cooldown_hours))}${t('alert.dr.hours_unit')}</td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;">
                <label class="switch" style="display:inline-block;position:relative;width:38px;height:20px;">
                    <input type="checkbox" ${on ? 'checked' : ''} onchange="Alert.toggleFinRule(${i}, this.checked)" style="opacity:0;width:0;height:0;">
                    <span style="position:absolute;cursor:pointer;inset:0;background:${on ? '#27ae60' : '#ccc'};border-radius:20px;transition:.2s;">
                        <span style="position:absolute;height:16px;width:16px;left:${on ? '20px' : '2px'};top:2px;background:#fff;border-radius:50%;transition:.2s;"></span>
                    </span>
                </label>
            </td>
            <td style="padding:8px;border:1px solid #eee;text-align:center;white-space:nowrap;">
                <button class="btn btn-sm btn-outline" onclick="Alert.editFinRule(${i})">${t('common_edit')}</button>
                <button class="btn btn-sm" style="margin-left:4px;background:#ecf0f1;border:1px solid #bdc3c7;border-radius:4px;padding:2px 8px;font-size:12px;cursor:pointer;" title="${t('alert.show_guide')} ❓" onclick="Alert.showGuide(${jsStr(r.kpi_id)}, ${jsStr(r.rule_name)})">❓</button>
            </td>
        </tr>`;
    },

    async toggleFinRule(i, on) {
        const r = this.finRules[i];
        try {
            await API.put(`/api/alert/finance-rules/${r.uid}`, { status: on ? 1 : 0 });
            UI.toast(t('alert.dr.saved'), 'success');
            r.status = on ? 1 : 0;
        } catch (e) { UI.toast(e.message, 'error'); this.loadFinanceRules(); }
    },

    editFinRule(i) {
        const r = this.finRules[i];
        UI.modal(`⚙️ ${t('alert.fin.edit_title')}：${esc(I18N.fixAlert(r.rule_name))}`,
            `<div style="min-width:320px;">
                <div style="margin-bottom:10px;"><label style="display:block;font-size:13px;color:#555;margin-bottom:4px;">${t('alert.fin.f_threshold')}</label>
                    <input id="frf_threshold" type="number" class="form-control" step="any" value="${Number(r.threshold)}"></div>
                <div style="margin-bottom:10px;"><label style="display:block;font-size:13px;color:#555;margin-bottom:4px;">${t('alert.fin.f_cooldown')}</label>
                    <input id="frf_cooldown" type="number" class="form-control" step="1" min="1" value="${Math.round(Number(r.cooldown_hours))}"></div>
                <div style="font-size:12px;color:#7f8c8d;">${esc(I18N.fixAlert(r.kpi_name || r.kpi_id))} · ${this.condLabel(r.cond)} ${Number(r.threshold).toFixed(2)}${esc(r.unit || '')}</div>
             </div>`,
            `<button class="btn btn-outline" onclick="UI.closeModal()">${t('common_cancel')}</button>
             <button class="btn btn-primary" onclick="Alert.saveFinRule(${i})">${t('common_save')}</button>`);
    },

    async saveFinRule(i) {
        const r = this.finRules[i];
        const th = document.getElementById('frf_threshold');
        const cd = document.getElementById('frf_cooldown');
        const body = { threshold: Number(th.value), cooldown_hours: Number(cd.value) };
        try {
            await API.put(`/api/alert/finance-rules/${r.uid}`, body);
            UI.closeModal();
            UI.toast(t('alert.dr.saved'), 'success');
            this.loadFinanceRules();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async runFinanceScan() {
        const box = document.getElementById('finScanResult');
        box.innerHTML = `<div style="padding:10px;color:#7f8c8d;">⏳ ${t('alert.fin.scanning')}</div>`;
        try {
            const res = await API.post('/api/alert/finance-scan/run', { bu_no: State.bu_no });
            const r = res.data || {};
            const created = r.created || [];
            box.innerHTML = `
                <div style="border:1px solid #d5f5e3;background:#eafaf1;border-radius:8px;padding:12px;font-size:13px;">
                    <div style="font-weight:700;color:#1e8449;margin-bottom:6px;">✅ ${t('alert.fin.scan_done')}（${esc(r.bu_no || '')} · ${esc(r.YYYY_MM || '-')}）</div>
                    <div>📊 ${t('alert.fin.scanned')}：<b>${r.scanned ?? 0}</b>　
                         🎯 ${t('alert.fin.triggered')}：<b>${r.triggered ?? 0}</b>　
                         🔕 ${t('alert.fin.suppressed')}：<b>${r.suppressed ?? 0}</b>　
                         🆕 ${t('alert.fin.created')}：<b>${created.length}</b></div>
                    ${(r.errors || []).length ? `<div style="color:#c0392b;margin-top:6px;">⚠️ ${(r.errors || []).map(s => esc(I18N.fixAlert(s))).join('；')}</div>` : ''}
                    ${created.length ? `<div style="margin-top:8px;">${created.map(x => `<span style="display:inline-block;background:#fff;border:1px solid #ddd;border-radius:4px;padding:2px 8px;margin:2px;font-size:12px;">${x.level === 'danger' ? '🔴' : '🟡'} ${esc(x.kpi_id || '')}：${esc(I18N.fixAlert(x.title || ''))}</span>`).join('')}</div>` : ''}
                </div>`;
            this.loadLogs();
        } catch (e) {
            box.innerHTML = `<div style="color:#e74c3c;font-size:13px;">❌ ${esc(e.message)}</div>`;
        }
    },

    async markRead(uid) {
        try {
            await API.put(`/api/alert/logs/${uid}/read`);
            UI.toast(t('alert.mark_read_ok'), 'success');
            this.loadLogs();
        } catch (e) { UI.toast(e.message, 'error'); }
    },
    async markAllRead() {
        try {
            await API.put('/api/alert/logs/read-all', { bu_no: State.bu_no });
            UI.toast(t('alert.mark_all_ok'), 'success');
            this.loadLogs();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    // ============ 規則操作說明 ============
    ruleGuides: {
        // —— DAILY_REPORT 域 ——
        DR_MISSING_DAYS: {
            zh: { 目的: '監控員工是否連續未繳交日報，確保每日工作紀錄完整。', 觸發: '員工連續未繳交天數 ≥ 門檻值時觸發。', 操作: '1. 提醒員工補交日報；2. 若為長期缺勤，需通知主管確認。', 修改: '進入 "日報規則" 頁籤 → Edit → 調整門檻值 / 開關。' },
            en: { Purpose: 'Tracks whether an employee has not submitted daily reports for consecutive days, ensuring daily work records are complete.', Trigger: 'Fires when consecutive unsubmitted days ≥ threshold.', Action: '1. Remind employee to submit missing reports; 2. If prolonged absence, notify supervisor.', Edit: 'Daily report rules tab → Edit → adjust threshold / toggle.' }
        },
        DR_DAILY_HOURS: {
            zh: { 目的: '檢查單日工時是否顯著偏離正常範圍，防止異常加班或未實報。', 觸發: '單日工時超出設定的合理區間（過低或過高）時觸發。', 操作: '核對員工的工時紀錄，確認是否有漏登或異常加班。', 修改: 'Edit → 調整合理工時區間的上下限。' },
            en: { Purpose: 'Detects whether daily working hours deviate from the normal range, flagging anomalies or unreported overtime.', Trigger: 'Fires when daily hours fall outside the configured min/max window.', Action: 'Cross-check the employee\'s time log; confirm missing entries or abnormal overtime.', Edit: 'Edit → adjust min/max hours window.' }
        },
        DR_MONTH_HOURS: {
            zh: { 目的: '確保月度工時不偏離時程進度，避免後續排程受影響。', 觸發: '當月實際累計工時低於時間進度 × 門檻時觸發。', 操作: '分析落後原因並調配資源或調整時程。', 修改: 'Edit → 調整時間進度門檻百分比。' },
            en: { Purpose: 'Keeps monthly hours on track relative to schedule progress.', Trigger: 'Fires when actual cumulative hours < time progress ratio × threshold.', Action: 'Analyze the cause of the gap and reallocate resources or adjust schedule.', Edit: 'Edit → adjust the time progress threshold %.' }
        },
        DR_DELAYED_RECORDS: {
            zh: { 目的: '監控員工是否有超時補錄工時或工作紀錄。', 觸發: '超過截止時間後才提交的工時/紀錄筆數 ≥ 門檻時觸發。', 操作: '確認補錄內容的真實性，並提醒按時提交。', 修改: 'Edit → 調整容許延誤筆數。' },
            en: { Purpose: 'Monitors records submitted past the deadline.', Trigger: 'Fires when the count of delayed submissions ≥ threshold.', Action: 'Verify delayed entries and remind on-time submission.', Edit: 'Edit → adjust the allowed delayed record count.' }
        },
        DR_MONTH_UNLOCKED: {
            zh: { 目的: '提醒主管在月末時鎖定當月日報，避免後續改動影響結算。', 觸發: '當月尚未鎖定且已進入下個月設定的提醒時間時觸發。', 操作: '確認所有員工的日報已齊全後，執行 "月末鎖定"。', 修改: 'Edit → 調整提醒時間點。' },
            en: { Purpose: 'Reminds supervisors to lock daily reports at month-end so that subsequent changes do not affect settlement.', Trigger: 'Fires when the month is not yet locked and the configured reminder time in the following month is reached.', Action: 'After confirming all reports are complete, run "Month-End Lock".', Edit: 'Edit → adjust the reminder time.' }
        },
        // —— FINANCE 域（KPI 預警）——
        gross_profit: {
            zh: { 目的: '監控銷售毛利率，毛利率持續偏低會直接侵蝕企業利潤。', 觸發: '毛利率（= 毛利 / 營收 × 100%）低於門檻值時觸發。', 操作: '檢查產品組合與定價策略，分析成本結構變化。', 修改: 'Edit → 調整毛利率門檻百分比。' },
            en: { Purpose: 'Tracks gross margin — a sustained low margin directly erodes profitability.', Trigger: 'Fires when Gross Margin = (Gross Profit / Revenue × 100%) falls below threshold.', Action: 'Review product mix, pricing, and cost structure.', Edit: 'Edit → adjust the Gross Margin threshold %.' }
        },
        net_profit_margin: {
            zh: { 目的: '監控淨利率，反映企業最終獲利能力的強弱。', 觸發: '淨利率（= 淨利 / 營收 × 100%）低於門檻值時觸發。', 操作: '檢查營業費用率、稅負率是否攀升，與毛利率變化聯動分析。', 修改: 'Edit → 調整淨利率門檻百分比。' },
            en: { Purpose: 'Tracks net profit margin — the ultimate profitability metric.', Trigger: 'Fires when Net Profit Margin = (Net Profit / Revenue × 100%) falls below threshold.', Action: 'Review expense ratio and tax burden changes; cross-check with Gross Margin.', Edit: 'Edit → adjust the Net Profit Margin threshold %.' }
        },
        current_ratio: {
            zh: { 目的: '監控短期償債能力，流動比率过低可能導致周轉困難。', 觸發: '流動比率（= 流動資產 / 流動負債）低於門檻值時觸發。', 操作: '分析應收帳款、存貨變化與短期借款需求，調度營運資金。', 修改: 'Edit → 調整流動比率門檻值。' },
            en: { Purpose: 'Monitors short-term solvency. A low Current Ratio may signal liquidity risk.', Trigger: 'Fires when Current Ratio = Current Assets / Current Liabilities falls below threshold.', Action: 'Review AR, inventory and short-term borrowing; arrange working capital.', Edit: 'Edit → adjust the Current Ratio threshold.' }
        },
        debt_ratio: {
            zh: { 目的: '監控整體槓桿水平，負債比率過高會提高財務風險。', 觸發: '負債比率（= 總負債 / 總資產 × 100%）高於門檻值時觸發。', 操作: '評估還款能力，安排股東權益補充或降低負債。', 修改: 'Edit → 調整負債比率上限。' },
            en: { Purpose: 'Monitors overall leverage. Excessive debt heightens financial risk.', Trigger: 'Fires when Debt Ratio = Total Liabilities / Total Assets × 100% exceeds threshold.', Action: 'Assess repayment capacity; plan equity injection or debt reduction.', Edit: 'Edit → adjust the Debt Ratio upper limit.' }
        },
        ar_turn: {
            zh: { 目的: '監控應收帳款回收效率，週轉率过低會佔用寶貴的營運資金。', 觸發: '應收帳款週轉率（= 營收 / 平均應收帳款）低於門檻值時觸發。', 操作: '檢查逾期帳齡分佈，加強催收或檢討信用政策。', 修改: 'Edit → 調整應收週轉率門檻。' },
            en: { Purpose: 'Tracks AR collection efficiency. A low turnover ties up working capital.', Trigger: 'Fires when AR Turnover = Revenue / Average AR falls below threshold.', Action: 'Review aging buckets; step up collections or revisit credit terms.', Edit: 'Edit → adjust the AR Turnover threshold.' }
        },
        sale_growth: {
            zh: { 目的: 'Top-line 動能指標，銷售成長率持續下滑可能預警市場份額流失。', 觸發: '當季銷售額相對去年同期（YoY）下滑超過門檻值時觸發。', 操作: '檢查產品線、客戶群與行銷活動的變化，評估競爭態勢。', 修改: 'Edit → 調整容許的銷售成長率下滑幅度。' },
            en: { Purpose: 'Top-line momentum. A continued decline may signal market-share loss.', Trigger: 'Fires when quarterly Revenue YoY drops by more than the threshold.', Action: 'Review product line, customer segments and marketing; assess competition.', Edit: 'Edit → adjust the allowed Revenue Growth decline.' }
        },
        profit_growth: {
            zh: { 目的: 'Bottom-line 成長動能，淨利成長率下滑需區分是營運成本还是非經常項目影響。', 觸發: '當季淨利相對去年同期（YoY）下滑超過門檻值時觸發。', 操作: '對照銷售成長率與費用率變化，排除非經常性損益影響。', 修改: 'Edit → 調整容許的淨利成長率下滑幅度。' },
            en: { Purpose: 'Bottom-line momentum. Declining profit growth requires separating operational vs. non-recurring impacts.', Trigger: 'Fires when quarterly Net Profit YoY drops by more than the threshold.', Action: 'Cross-check Revenue Growth and expense ratio; exclude non-recurring items.', Edit: 'Edit → adjust the allowed Profit Growth decline.' }
        },
        roe: {
            zh: { 目的: '股東回報率，ROE 持續偏低會影響股東信心與融資能力。', 觸發: 'ROE（= 淨利 / 股東權益 × 100%）低於門檻值時觸發。', 操作: '聯動淨利率與資產週轉率分析，找出 ROE 下降的驅動因子。', 修改: 'Edit → 調整 ROE 最低要求。' },
            en: { Purpose: 'Return on Equity — a sustained low ROE hurts shareholder confidence and financing.', Trigger: 'Fires when ROE = Net Profit / Equity × 100% falls below threshold.', Action: 'Cross-check Net Profit Margin and Asset Turnover to find ROE drivers.', Edit: 'Edit → adjust the ROE minimum requirement.' }
        },
        inventory_turn: {
            zh: { 目的: '監控存貨資金佔用效率，週轉率過低意味著存貨變慢、資金凍結。', 觸發: '存貨週轉率（= 營業成本 / 平均存貨）低於門檻值時觸發。', 操作: '分析庫齡分佈，評估是否有滯銷品或採購過量。', 修改: 'Edit → 調整存貨週轉率門檻。' },
            en: { Purpose: 'Measures inventory capital efficiency. A low turnover means slow-moving stock and frozen cash.', Trigger: 'Fires when Inventory Turnover = COGS / Average Inventory falls below threshold.', Action: 'Review aging buckets; identify slow-moving SKUs or over-purchases.', Edit: 'Edit → adjust the Inventory Turnover threshold.' }
        },
        interest_cov: {
            zh: { 目的: '債務安全邊界，利息保障倍數过低會讓企業面臨利息償還壓力。', 觸發: '利息保障倍數（= EBIT / 利息費用）低於門檻值時觸發。', 操作: '檢查財務費用率，評估再融資需求與償債能力。', 修改: 'Edit → 調整利息保障倍數最低門檻。' },
            en: { Purpose: 'Debt safety buffer. A low Interest Coverage signals difficulty meeting interest payments.', Trigger: 'Fires when Interest Coverage = EBIT / Interest Expense falls below threshold.', Action: 'Review finance cost ratio; assess refinancing and repayment capacity.', Edit: 'Edit → adjust the Interest Coverage minimum threshold.' }
        },
    },

    showGuide(kpi_id, rule_name) {
        const lang = I18N.lang === 'en' ? 'en' : 'zh';
        // 三重查找：kpi_id → rule_name 關鍵字 → 兜底
        let g = this.ruleGuides[kpi_id];
        if (!g && rule_name) {
            const name = String(rule_name);
            const kwMap = [
                ['毛利率', 'gross_profit'], ['淨利率', 'net_profit_margin'], ['净利率', 'net_profit_margin'],
                ['流動比率', 'current_ratio'], ['流动比率', 'current_ratio'],
                ['負債比率', 'debt_ratio'], ['负债比率', 'debt_ratio'], ['負債比', 'debt_ratio'],
                ['應收周轉率', 'ar_turn'], ['应收周转率', 'ar_turn'],
                ['銷售成長率', 'sale_growth'], ['销售成长率', 'sale_growth'],
                ['淨利成長率', 'profit_growth'], ['净利成长率', 'profit_growth'],
                ['ROE', 'roe'], ['roe', 'roe'],
                ['存貨周轉率', 'inventory_turn'], ['存货周转率', 'inventory_turn'],
                ['利息保障', 'interest_cov'], ['利息保障', 'interest_cov'],
                ['連續未交', 'DR_MISSING_DAYS'], ['连续未交', 'DR_MISSING_DAYS'],
                ['單日工時', 'DR_DAILY_HOURS'], ['单日工时', 'DR_DAILY_HOURS'],
                ['月度工時', 'DR_MONTH_HOURS'], ['月度工时', 'DR_MONTH_HOURS'],
                ['延誤筆數', 'DR_DELAYED_RECORDS'], ['延误笔数', 'DR_DELAYED_RECORDS'],
                ['月底未鎖', 'DR_MONTH_UNLOCKED'], ['月底未锁', 'DR_MONTH_UNLOCKED'],
            ];
            for (const [kw, key] of kwMap) {
                if (name.includes(kw)) { g = this.ruleGuides[key]; break; }
            }
        }
        const fallback = lang === 'en'
            ? { Purpose: 'Rule description unavailable.', Trigger: 'Refer to the threshold value in the table.', Action: 'Click Edit to modify rule parameters.', Edit: 'Threshold and cooldown can be adjusted via Edit.' }
            : { 目的: '暫無此規則的操作說明。', 觸發: '請參閱表格中的門檻值設定。', 操作: '點選 Edit 修改規則參數。', 修改: '可透過 Edit 調整門檻值與冷卻時間。' };
        const data = g ? g[lang] : fallback;
        const sections = lang === 'zh'
            ? [['🎯 功能目的', data.目的], ['⚡ 觸發條件', data.觸發], ['🛠️ 操作建議', data.操作], ['⚙️ 修改指引', data.修改]]
            : [['🎯 Purpose', data.Purpose], ['⚡ Trigger', data.Trigger], ['🛠️ Action', data.Action], ['⚙️ Edit Guide', data.Edit]];
        const body = sections.map(([h, v]) => `
            <div style="margin-bottom:12px;">
                <div style="font-weight:600;color:#2c3e50;margin-bottom:4px;font-size:14px;">${h}</div>
                <div style="color:#555;font-size:13px;line-height:1.7;padding:8px 12px;background:#f8f9fa;border-left:3px solid #3498db;border-radius:2px;">${v}</div>
            </div>`).join('');
        UI.modal(
            `📖 ${esc(I18N.fixAlert(rule_name || kpi_id))} — ${lang === 'zh' ? '操作與說明' : 'Operation & Guide'}`,
            `<div style="max-width:440px;min-width:300px;">${body}</div>`,
            `<button class="btn btn-outline" onclick="UI.closeModal()">${lang === 'zh' ? '關閉' : 'Close'}</button>`
        );
    }
};
