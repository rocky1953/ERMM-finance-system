/**
 * CFO-08 汇率敞口与对冲页面
 * 基础币别 RMB：原币金额 × 折算汇率 = 折合 RMB
 */
function fxEsc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 三语标签：依当前界面语言取字（zh-CN / zh-TW / en）
const FX_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] ?? zh);

const FX_TYPE_LABELS = {
    AR: ['应收', '應收', 'Receivable'],
    AP: ['应付', '應付', 'Payable'],
    LOAN: ['借款', '借款', 'Loan'],
    CASH: ['现金', '現金', 'Cash'],
    OTHER: ['其他', '其他', 'Other']
};
const FX_SOURCE_LABELS = {
    MANUAL: ['手工', '手工', 'Manual'],
    PAYABLE: ['应付同步', '應付同步', 'Payable sync'],
    LOAN: ['贷款同步', '貸款同步', 'Loan sync']
};
const HEDGE_TYPE_LABELS = {
    FORWARD: ['远期', '遠期', 'Forward'],
    SWAP: ['互换', '互換', 'Swap'],
    OPTION: ['期权', '期權', 'Option'],
    OTHER: ['其他', '其他', 'Other']
};
const HEDGE_STATUS_LABELS = {
    ACTIVE: ['有效', '有效', 'Active'],
    SETTLED: ['已交割', '已交割', 'Settled'],
    CANCELLED: ['已取消', '已取消', 'Cancelled']
};

function fxLabel(map, key) {
    const v = map[key];
    if (!v) return key || '-';
    return FX_L(v[0], v[1], v[2]);
}

function fxOptions(map, current) {
    return Object.entries(map).map(([k, v]) =>
        `<option value="${k}" ${current === k ? 'selected' : ''}>${FX_L(v[0], v[1], v[2])}</option>`).join('');
}
const FX_CCYS = ['RMB', 'USD', 'EUR', 'JPY', 'HKD', 'TWD'];

registerPage('fxExposure', async (c) => {
    const bu = ['HM', 'HN', 'SZ'].includes(State.bu_no) ? State.bu_no : 'HM';
    Fx.bu = bu;
    // 初次載入依「畫面最上方」全域年月
    Fx.month = (State.YYYY_MM && /^\d{4}-\d{2}$/.test(State.YYYY_MM)) ? State.YYYY_MM : '';
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:8px;">
            <h2 style="margin:0;font-size:20px;">${FX_L('汇率敞口/对冲', '匯率敞口/對沖', 'FX Exposure & Hedging')} <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">： ${FX_L('基础币别 RMB', '基礎幣別 RMB', 'Base currency RMB')}</small></h2>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <select id="fxBu" class="form-control" style="width:90px;" onchange="Fx.reload()">
                    <option value="HM">HM</option><option value="HN">HN</option><option value="SZ">SZ</option>
                </select>
                <input id="fxMonth" type="month" class="form-control" style="width:150px;" onchange="Fx.reload()">
                <button class="btn btn-outline" onclick="Fx.sync()">🔄 ${FX_L('同步敞口', '同步敞口', 'Sync Exposure')}</button>
                <button class="btn btn-warning" onclick="Fx.scan()">⚠️ ${FX_L('生成风险预警', '產生風險預警', 'Generate Risk Alerts')}</button>
                <button class="btn btn-outline" onclick="Fx.showHelp()">📖 ${FX_L('操作说明', '操作說明', 'How to Use')}</button>
                <button class="btn btn-success" onclick="Fx.load()">${FX_L('刷新', '重新整理', 'Refresh')}</button>
            </div>
        </div>
        <div id="fxKpi" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:14px;"></div>
        <div id="fxRisk"></div>
        <div class="card" style="margin-bottom:14px;">
            <div class="card-title">${FX_L('币别敞口汇总', '幣別敞口彙總', 'Exposure by Currency')}</div>
            <div id="fxCcyTable">${t('loading')}</div>
        </div>
        <div class="card" style="margin-bottom:14px;">
            <div class="card-title" style="display:flex;justify-content:space-between;align-items:center;">
                <span>${FX_L('敞口明细', '敞口明細', 'Exposure Details')}</span>
                <button class="btn btn-sm btn-primary" onclick="Fx.editItem()">+ ${FX_L('新增敞口', '新增敞口', 'New Exposure')}</button>
            </div>
            <div id="fxItemTable">${t('loading')}</div>
        </div>
        <div class="card">
            <div class="card-title" style="display:flex;justify-content:space-between;align-items:center;">
                <span>${FX_L('对冲合约', '對沖合約', 'Hedge Contracts')}</span>
                <button class="btn btn-sm btn-primary" onclick="Fx.editHedge()">+ ${FX_L('新增对冲', '新增對沖', 'New Hedge')}</button>
            </div>
            <div id="fxHedgeTable">${t('loading')}</div>
        </div>
    `;
    document.getElementById('fxBu').value = bu;
    if (Fx.month) document.getElementById('fxMonth').value = Fx.month;
    await Fx.load();
});

const Fx = {
    bu: 'HM',
    month: '',
    data: null,

    async reload() {
        this.bu = document.getElementById('fxBu').value;
        const m = document.getElementById('fxMonth').value;
        this.month = m || '';
        await this.load();
    },

    async load() {
        const box = document.getElementById('fxCcyTable');
        if (box) box.innerHTML = t('loading');
        try {
            let url = `/api/fx/overview?bu_no=${encodeURIComponent(this.bu)}`;
            if (this.month) url += `&YYYY_MM=${encodeURIComponent(this.month)}`;
            const res = await API.get(url);
            this.data = res.data;
            this.month = res.data.YYYY_MM;
            const mi = document.getElementById('fxMonth');
            if (mi && !mi.value) mi.value = this.month;
            this.render();
        } catch (e) {
            if (box) box.innerHTML = `<p style="color:#e74c3c">${fxEsc(e.message)}</p>`;
        }
    },

    render() {
        const d = this.data;
        const tot = d.totals || {};
        const cards = [
            [FX_L('敞口总额', '敞口總額', 'Gross Exposure'), `¥ ${UI.fmt(tot.gross_exposure)}`, '#2c3e50'],
            [FX_L('净敞口', '淨敞口', 'Net Exposure'), `¥ ${UI.fmt(tot.net_exposure)}`, Number(tot.net_exposure) >= 0 ? '#e67e22' : '#2980b9'],
            [FX_L('已对冲', '已對沖', 'Hedged'), `¥ ${UI.fmt(tot.hedged_amount)}`, '#8e44ad'],
            [FX_L('覆盖率', '覆蓋率', 'Coverage'), `${UI.fmt(tot.coverage)} %`, Number(tot.coverage) >= d.limits.min_coverage ? '#27ae60' : '#e74c3c'],
            [FX_L('风险提示', '風險提示', 'Risk Alerts'),
                I18N.lang === 'en' ? `${(d.risks || []).length}` : `${(d.risks || []).length} ${FX_L('项', '項', '')}`,
                (d.risks || []).length ? '#e74c3c' : '#27ae60']
        ];
        document.getElementById('fxKpi').innerHTML = cards.map(([label, val, color]) => `
            <div class="card" style="margin:0;padding:14px;">
                <div style="font-size:12px;color:#7f8c8d;">${label}</div>
                <div style="font-size:22px;font-weight:700;color:${color};margin-top:4px;">${val}</div>
            </div>`).join('');

        const riskHtml = [];
        if ((d.risks || []).length) {
            riskHtml.push((d.risks || []).map(r => `
                <div style="background:${r.level === 'danger' ? '#fdecea' : '#fff8e1'};border-left:4px solid ${r.level === 'danger' ? '#e74c3c' : '#f39c12'};padding:10px 12px;border-radius:6px;margin-bottom:8px;font-size:13px;">
                    ${r.level === 'danger' ? '🔴' : '🟡'} ${fxEsc(I18N.fixAlert(r.message))}
                </div>`).join(''));
        }
        if ((d.warnings || []).length) {
            riskHtml.push(`<div style="background:#f4f6f8;padding:10px 12px;border-radius:6px;font-size:12px;color:#7f8c8d;">
                ⓘ ${(d.warnings || []).map(w => fxEsc(I18N.fixAlert(w))).join(I18N.lang === 'en' ? '; ' : '；')}</div>`);
        }
        document.getElementById('fxRisk').innerHTML = riskHtml.join('');

        this.renderCurrencies();
        this.renderItems();
        this.renderHedges();
    },

    renderCurrencies() {
        const d = this.data;
        const rows = d.currencies || [];
        const el = document.getElementById('fxCcyTable');
        if (!rows.length) { el.innerHTML = UI.empty('🌐', FX_L('尚无敞口数据，可点击「同步敞口」或「新增敞口」', '尚無敞口資料，可點擊「同步敞口」或「新增敞口」', 'No exposure data. Use "Sync Exposure" or "New Exposure".')); return; }
        el.innerHTML = `
            <div style="overflow-x:auto;">
            <table class="data-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead><tr style="background:#f8f9fa;">
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('币别', '幣別', 'Currency')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('折算汇率', '折算匯率', 'Rate')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('应收', '應收', 'Receivable')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('应付', '應付', 'Payable')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('借款', '借款', 'Loan')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('现金', '現金', 'Cash')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('其他', '其他', 'Other')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('净敞口', '淨敞口', 'Net')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('已对冲', '已對沖', 'Hedged')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('对冲后净敞口', '對沖後淨敞口', 'Net after Hedge')}</th>
                </tr></thead>
                <tbody>
                    ${rows.map(r => {
                        const rate = d.rate_source && d.rate_source[r.currency];
                        return `<tr>
                            <td style="padding:8px;border:1px solid #eee;font-weight:600;">${fxEsc(r.currency)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;color:#7f8c8d;">${rate ? UI.fmt(rate.rate, 6) : '-'}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.AR)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.AP)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.LOAN)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.CASH)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.OTHER)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;font-weight:600;color:${r.net >= 0 ? '#e67e22' : '#2980b9'};">${UI.fmt(r.net)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.hedge)}</td>
                            <td style="padding:8px;border:1px solid #eee;text-align:right;font-weight:600;">${UI.fmt(r.net_after_hedge)}</td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>
            </div>`;
    },

    renderItems() {
        const rows = this.data.items || [];
        const el = document.getElementById('fxItemTable');
        if (!rows.length) { el.innerHTML = UI.empty('📄', FX_L('尚无敞口明细', '尚無敞口明細', 'No exposure details')); return; }
        el.innerHTML = `
            <div style="overflow-x:auto;">
            <table class="data-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead><tr style="background:#f8f9fa;">
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('类型', '類型', 'Type')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('币别', '幣別', 'Currency')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('原币金额', '原幣金額', 'Amount (FX)')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('汇率', '匯率', 'Rate')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('折合 RMB', '折合 RMB', 'Amount (RMB)')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('交易对手', '交易對手', 'Counterparty')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('到期日', '到期日', 'Due Date')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('来源', '來源', 'Source')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('备注', '備註', 'Remark')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('操作', '操作', 'Actions')}</th>
                </tr></thead>
                <tbody>
                    ${rows.map(r => `<tr>
                        <td style="padding:8px;border:1px solid #eee;">${fxLabel(FX_TYPE_LABELS, r.exposure_type)}</td>
                        <td style="padding:8px;border:1px solid #eee;">${fxEsc(r.currency)}</td>
                        <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.amount_fx)}</td>
                        <td style="padding:8px;border:1px solid #eee;text-align:right;color:#7f8c8d;">${UI.fmt(r.rate_to_rmb, 6)}</td>
                        <td style="padding:8px;border:1px solid #eee;text-align:right;font-weight:600;">${UI.fmt(r.amount_rmb)}</td>
                        <td style="padding:8px;border:1px solid #eee;">${fxEsc(r.counterparty || '-')}</td>
                        <td style="padding:8px;border:1px solid #eee;">${UI.fmtDate(r.due_date)}</td>
                        <td style="padding:8px;border:1px solid #eee;">${fxLabel(FX_SOURCE_LABELS, r.source)}</td>
                        <td style="padding:8px;border:1px solid #eee;color:#7f8c8d;">${fxEsc(r.remark || '')}</td>
                        <td style="padding:8px;border:1px solid #eee;white-space:nowrap;">
                            <button class="btn btn-sm btn-outline" onclick="Fx.editItem(${r.uid})">${FX_L('编辑', '編輯', 'Edit')}</button>
                            <button class="btn btn-sm btn-danger" onclick="Fx.delItem(${r.uid})">${FX_L('删除', '刪除', 'Delete')}</button>
                        </td>
                    </tr>`).join('')}
                </tbody>
            </table>
            </div>`;
    },

    renderHedges() {
        const rows = this.data.hedges || [];
        const el = document.getElementById('fxHedgeTable');
        if (!rows.length) { el.innerHTML = UI.empty('🛡️', FX_L('尚无对冲合约', '尚無對沖合約', 'No hedge contracts')); return; }
        el.innerHTML = `
            <div style="overflow-x:auto;">
            <table class="data-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead><tr style="background:#f8f9fa;">
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('类型', '類型', 'Type')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('币别', '幣別', 'Currency')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('名义本金', '名義本金', 'Notional')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('折合 RMB', '折合 RMB', 'Amount (RMB)')}</th>
                    <th style="padding:8px;border:1px solid #eee;text-align:right;">${FX_L('锁定汇率', '鎖定匯率', 'Hedge Rate')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('到期日', '到期日', 'Maturity')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('状态', '狀態', 'Status')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('对手', '對手', 'Counterparty')}</th>
                    <th style="padding:8px;border:1px solid #eee;">${FX_L('操作', '操作', 'Actions')}</th>
                </tr></thead>
                <tbody>
                    ${rows.map(r => `<tr>
                        <td style="padding:8px;border:1px solid #eee;">${fxLabel(HEDGE_TYPE_LABELS, r.hedge_type)}</td>
                        <td style="padding:8px;border:1px solid #eee;">${fxEsc(r.currency)}</td>
                        <td style="padding:8px;border:1px solid #eee;text-align:right;">${UI.fmt(r.notional_fx)}</td>
                        <td style="padding:8px;border:1px solid #eee;text-align:right;font-weight:600;">${UI.fmt(r.amount_rmb)}</td>
                        <td style="padding:8px;border:1px solid #eee;text-align:right;">${r.hedge_rate == null ? '-' : UI.fmt(r.hedge_rate, 6)}</td>
                        <td style="padding:8px;border:1px solid #eee;">${UI.fmtDate(r.maturity_date)}</td>
                        <td style="padding:8px;border:1px solid #eee;">${fxLabel(HEDGE_STATUS_LABELS, r.status)}</td>
                        <td style="padding:8px;border:1px solid #eee;">${fxEsc(r.counterparty || '-')}</td>
                        <td style="padding:8px;border:1px solid #eee;white-space:nowrap;">
                            <button class="btn btn-sm btn-outline" onclick="Fx.editHedge(${r.uid})">${FX_L('编辑', '編輯', 'Edit')}</button>
                            <button class="btn btn-sm btn-danger" onclick="Fx.delHedge(${r.uid})">${FX_L('删除', '刪除', 'Delete')}</button>
                        </td>
                    </tr>`).join('')}
                </tbody>
            </table>
            </div>`;
    },

    editItem(uid) {
        const it = uid ? (this.data.items || []).find(x => x.uid === uid) : null;
        const v = (k, dft = '') => it && it[k] != null ? it[k] : dft;
        const ccyOpts = FX_CCYS.map(c => `<option value="${c}" ${v('currency', 'USD') === c ? 'selected' : ''}>${c}</option>`).join('');
        UI.modal(it ? FX_L('编辑敞口明细', '編輯敞口明細', 'Edit Exposure') : FX_L('新增敞口明细', '新增敞口明細', 'New Exposure'), `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;min-width:480px;">
                <div><label class="form-label">${FX_L('类型', '類型', 'Type')}</label><select id="fx_type" class="form-control">${fxOptions(FX_TYPE_LABELS, v('exposure_type', 'AP'))}</select></div>
                <div><label class="form-label">${FX_L('币别', '幣別', 'Currency')}</label><select id="fx_ccy" class="form-control">${ccyOpts}</select></div>
                <div><label class="form-label">${FX_L('原币金额', '原幣金額', 'Amount (FX)')}</label><input id="fx_amt" type="number" step="0.01" class="form-control" value="${v('amount_fx', '')}"></div>
                <div><label class="form-label">${FX_L('折算汇率（留空自动）', '折算匯率（留空自動）', 'Rate (blank = auto)')}</label><input id="fx_rate" type="number" step="0.000001" class="form-control" value="${v('rate_to_rmb', '')}"></div>
                <div><label class="form-label">${FX_L('交易对手', '交易對手', 'Counterparty')}</label><input id="fx_cp" class="form-control" value="${fxEsc(v('counterparty'))}"></div>
                <div><label class="form-label">${FX_L('到期日', '到期日', 'Due Date')}</label><input id="fx_due" type="date" class="form-control" value="${v('due_date') ? String(v('due_date')).substring(0, 10) : ''}"></div>
                <div style="grid-column:1 / span 2;"><label class="form-label">${FX_L('备注', '備註', 'Remark')}</label><input id="fx_rmk" class="form-control" value="${fxEsc(v('remark'))}"></div>
            </div>`,
            `<button class="btn btn-outline" onclick="UI.closeModal()">${FX_L('取消', '取消', 'Cancel')}</button>
             <button class="btn btn-primary" onclick="Fx.saveItem(${uid || 0})">${FX_L('保存', '儲存', 'Save')}</button>`);
    },

    async saveItem(uid) {
        const body = {
            bu_no: this.bu, YYYY_MM: this.month,
            exposure_type: document.getElementById('fx_type').value,
            currency: document.getElementById('fx_ccy').value,
            amount_fx: document.getElementById('fx_amt').value,
            rate_to_rmb: document.getElementById('fx_rate').value,
            counterparty: document.getElementById('fx_cp').value,
            due_date: document.getElementById('fx_due').value,
            remark: document.getElementById('fx_rmk').value
        };
        try {
            if (uid) await API.put(`/api/fx/items/${uid}`, body);
            else await API.post('/api/fx/items', body);
            UI.closeModal(); UI.toast(FX_L('已保存', '已儲存', 'Saved'), 'success');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async delItem(uid) {
        if (!confirm(FX_L('确认删除该敞口明细？', '確認刪除該敞口明細？', 'Delete this exposure detail?'))) return;
        try {
            await API.del(`/api/fx/items/${uid}`);
            UI.toast(FX_L('已删除', '已刪除', 'Deleted'), 'success');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    editHedge(uid) {
        const it = uid ? (this.data.hedges || []).find(x => x.uid === uid) : null;
        const v = (k, dft = '') => it && it[k] != null ? it[k] : dft;
        const ccyOpts = FX_CCYS.map(c => `<option value="${c}" ${v('currency', 'USD') === c ? 'selected' : ''}>${c}</option>`).join('');
        UI.modal(it ? FX_L('编辑对冲合约', '編輯對沖合約', 'Edit Hedge') : FX_L('新增对冲合约', '新增對沖合約', 'New Hedge'), `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;min-width:480px;">
                <div><label class="form-label">${FX_L('类型', '類型', 'Type')}</label><select id="fh_type" class="form-control">${fxOptions(HEDGE_TYPE_LABELS, v('hedge_type', 'FORWARD'))}</select></div>
                <div><label class="form-label">${FX_L('币别', '幣別', 'Currency')}</label><select id="fh_ccy" class="form-control">${ccyOpts}</select></div>
                <div><label class="form-label">${FX_L('名义本金', '名義本金', 'Notional')}</label><input id="fh_amt" type="number" step="0.01" class="form-control" value="${v('notional_fx', '')}"></div>
                <div><label class="form-label">${FX_L('折算汇率（留空自动）', '折算匯率（留空自動）', 'Rate (blank = auto)')}</label><input id="fh_rate" type="number" step="0.000001" class="form-control" value="${v('rate_to_rmb', '')}"></div>
                <div><label class="form-label">${FX_L('锁定汇率', '鎖定匯率', 'Hedge Rate')}</label><input id="fh_hrate" type="number" step="0.000001" class="form-control" value="${v('hedge_rate', '')}"></div>
                <div><label class="form-label">${FX_L('到期日', '到期日', 'Maturity')}</label><input id="fh_due" type="date" class="form-control" value="${v('maturity_date') ? String(v('maturity_date')).substring(0, 10) : ''}"></div>
                <div><label class="form-label">${FX_L('交易对手', '交易對手', 'Counterparty')}</label><input id="fh_cp" class="form-control" value="${fxEsc(v('counterparty'))}"></div>
                <div><label class="form-label">${FX_L('状态', '狀態', 'Status')}</label><select id="fh_status" class="form-control">${fxOptions(HEDGE_STATUS_LABELS, v('status', 'ACTIVE'))}</select></div>
                <div style="grid-column:1 / span 2;"><label class="form-label">${FX_L('备注', '備註', 'Remark')}</label><input id="fh_rmk" class="form-control" value="${fxEsc(v('remark'))}"></div>
            </div>`,
            `<button class="btn btn-outline" onclick="UI.closeModal()">${FX_L('取消', '取消', 'Cancel')}</button>
             <button class="btn btn-primary" onclick="Fx.saveHedge(${uid || 0})">${FX_L('保存', '儲存', 'Save')}</button>`);
    },

    async saveHedge(uid) {
        const body = {
            bu_no: this.bu, YYYY_MM: this.month,
            hedge_type: document.getElementById('fh_type').value,
            currency: document.getElementById('fh_ccy').value,
            notional_fx: document.getElementById('fh_amt').value,
            rate_to_rmb: document.getElementById('fh_rate').value,
            hedge_rate: document.getElementById('fh_hrate').value,
            maturity_date: document.getElementById('fh_due').value,
            counterparty: document.getElementById('fh_cp').value,
            status: document.getElementById('fh_status').value,
            remark: document.getElementById('fh_rmk').value
        };
        try {
            if (uid) await API.put(`/api/fx/hedges/${uid}`, body);
            else await API.post('/api/fx/hedges', body);
            UI.closeModal(); UI.toast(FX_L('已保存', '已儲存', 'Saved'), 'success');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async delHedge(uid) {
        if (!confirm(FX_L('确认删除该对冲合约？', '確認刪除該對沖合約？', 'Delete this hedge contract?'))) return;
        try {
            await API.del(`/api/fx/hedges/${uid}`);
            UI.toast(FX_L('已删除', '已刪除', 'Deleted'), 'success');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async sync() {
        try {
            const res = await API.post('/api/fx/sync', { bu_no: this.bu, YYYY_MM: this.month });
            const d = res.data || {};
            UI.toast(I18N.lang === 'en'
                ? `Sync done: ${d.created || 0} created (payable ${d.payable || 0} / loan ${d.loan || 0})`
                : FX_L(`同步完成：新增 ${d.created || 0} 条（应付 ${d.payable || 0} / 贷款 ${d.loan || 0}）`,
                    `同步完成：新增 ${d.created || 0} 條（應付 ${d.payable || 0} / 貸款 ${d.loan || 0}）`, ''), 'success');
            if ((d.warnings || []).length) UI.toast(d.warnings.map(w => I18N.fixAlert(w)).join(I18N.lang === 'en' ? '; ' : '；'), 'info');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async scan() {
        try {
            const res = await API.post('/api/fx/scan', { bu_no: this.bu, YYYY_MM: this.month });
            const d = res.data || {};
            UI.toast(d.created
                ? (I18N.lang === 'en' ? `${d.created} FX risk alert(s) generated`
                    : FX_L(`已生成 ${d.created} 条汇率风险预警`, `已產生 ${d.created} 條匯率風險預警`, ''))
                : (I18N.fixAlert(d.message) || FX_L('当前无风险项', '目前無風險項', 'No risk items')), d.created ? 'warning' : 'info');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    showHelp() {
        const L = FX_L;
        const sec = (icon, title, items) => `
            <div style="margin-bottom:16px;">
                <div style="font-size:15px;font-weight:700;color:#1f2d3d;margin-bottom:6px;">${icon} ${title}</div>
                <ul style="margin:0 0 0 18px;padding:0;color:#334e68;font-size:13px;line-height:1.85;">${items.map(x => `<li style="margin:3px 0;">${x}</li>`).join('')}</ul>
            </div>`;
        const intro = L(
            '本页用于管理外币敞口与对冲：先把各币别的应收、应付、借款、现金折算为人民币，再评估净敞口与对冲覆盖率，并对超限情况生成预警。',
            '本頁用於管理外幣敞口與對沖：先把各幣別的應收、應付、借款、現金折算為人民幣，再評估淨敞口與對沖覆蓋率，並對超限情況產生預警。',
            'This page manages FX exposure and hedging: convert foreign-currency AR/AP/loans/cash into RMB, evaluate net exposure and hedge coverage, and raise alerts when limits are breached.');

        const body = `
        <div style="max-height:64vh;overflow:auto;padding-right:6px;line-height:1.7;">
            <p style="margin-top:0;color:#52606d;font-size:13px;">${intro}</p>
            ${sec('📌', L('核心概念', '核心概念', 'Key Concepts'), [
                L('汇率敞口：以外币计价的资产或负债，因汇率变动可能产生的损益，页面统一折算为 RMB。',
                  '匯率敞口：以外幣計價的資產或負債，因匯率變動可能產生的損益，頁面統一折算為 RMB。',
                  'FX exposure: foreign-currency assets or liabilities whose value may change with exchange rates; all amounts are converted to RMB.'),
                L('净敞口 = 应收 + 现金 + 其他 − 应付 − 借款。正数为净多头（RMB 贬值受益），负数为净空头。',
                  '淨敞口 = 應收 + 現金 + 其他 − 應付 − 借款。正數為淨多頭（RMB 貶值受益），負數為淨空頭。',
                  'Net exposure = AR + Cash + Other − AP − Loans. Positive means net long (benefits when RMB weakens); negative means net short.'),
                L('对冲：用远期、互换或期权锁定未来汇率；覆盖率 = 已对冲金额 ÷ 敞口总额。',
                  '對沖：用遠期、互換或期權鎖定未來匯率；覆蓋率 = 已對沖金額 ÷ 敞口總額。',
                  'Hedging: lock future rates with forwards, swaps or options; coverage = hedged amount ÷ gross exposure.'),
                L('预警条件：|净敞口| 超过 5,000,000 RMB，或对冲覆盖率低于 80%。',
                  '預警條件：|淨敞口| 超過 5,000,000 RMB，或對沖覆蓋率低於 80%。',
                  'Alert when |net exposure| exceeds RMB 5,000,000, or hedge coverage falls below 80%.')
            ])}
            ${sec('🧭', L('操作步骤', '操作步驟', 'Steps'), [
                L('选择公司别与月份（默认带出最新有数据的月份）。',
                  '選擇公司別與月份（預設帶出最新有資料的月份）。',
                  'Choose the company and month (defaults to the latest month with data).'),
                L('点「🔄 同步敞口」：从「应付明细」与「银行贷款」自动生成敞口；手工录入的敞口不会被覆盖。',
                  '點「🔄 同步敞口」：從「應付明細」與「銀行貸款」自動產生敞口；手工錄入的敞口不會被覆蓋。',
                  'Click Sync Exposure: generate exposure from open payables and active bank loans. Manually entered items are preserved.'),
                L('点「+ 新增敞口」补充外币应收 / 现金 / 其他：类型、币别、原币金额、折算汇率、交易对手、到期日。',
                  '點「+ 新增敞口」補充外幣應收 / 現金 / 其他：類型、幣別、原幣金額、折算匯率、交易對手、到期日。',
                  'Click New Exposure to add foreign-currency AR / cash / other: type, currency, original amount, rate, counterparty, due date.'),
                L('点「+ 新增对冲」登记合约：工具（远期 / 互换 / 期权）、金额、汇率、到期日、状态。',
                  '點「+ 新增對沖」登記合約：工具（遠期 / 互換 / 期權）、金額、匯率、到期日、狀態。',
                  'Click New Hedge to register a contract: instrument (forward / swap / option), amount, rate, maturity, status.'),
                L('点「⚠️ 生成风险预警」：净敞口或覆盖率超限时生成预警，并进入预警中心。',
                  '點「⚠️ 產生風險預警」：淨敞口或覆蓋率超限時產生預警，並進入預警中心。',
                  'Click Generate Risk Alerts: creates alerts when net exposure or coverage breaches the limits.'),
                L('在「币别敞口汇总」核对各币别净敞口、已对冲与对冲后净敞口。',
                  '在「幣別敞口彙總」核對各幣別淨敞口、已對沖與對沖後淨敞口。',
                  'Review exposure by currency: net exposure, hedged amount and net after hedge.'),
                L('在「敞口明细」「对冲合约」中编辑或删除；合约到期后把状态改为「已交割」。',
                  '在「敞口明細」「對沖合約」中編輯或刪除；合約到期後把狀態改為「已交割」。',
                  'Edit or delete items and contracts; mark settled contracts as Settled after maturity.'),
                L('点「刷新」重新取数；若某币别缺当月汇率，顶部会提示实际采用的月份。',
                  '點「重新整理」重新取數；若某幣別缺當月匯率，頂部會提示實際採用的月份。',
                  'Click Refresh to reload; if a monthly rate is missing, a notice shows which month was used instead.')
            ])}
            ${sec('📊', L('指标与阈值', '指標與閾值', 'Metrics & Thresholds'), [
                L('敞口总额：所有敞口折合 RMB 的合计。',
                  '敞口總額：所有敞口折合 RMB 的合計。',
                  'Gross exposure: total of all exposure items in RMB.'),
                L('已对冲：状态为「有效」的对冲合约金额合计。',
                  '已對沖：狀態為「有效」的對沖合約金額合計。',
                  'Hedged: sum of hedge contracts in Active status.'),
                L('覆盖率：已对冲 ÷ 敞口总额 × 100%，达到 80% 显示绿色。',
                  '覆蓋率：已對沖 ÷ 敞口總額 × 100%，達到 80% 顯示綠色。',
                  'Coverage: hedged ÷ gross exposure × 100%; green when ≥ 80%.'),
                L('对冲后净敞口：净敞口 − 已对冲，越接近 0 表示汇率风险越低。',
                  '對沖後淨敞口：淨敞口 − 已對沖，越接近 0 表示匯率風險越低。',
                  'Net after hedge: net exposure − hedged; closer to 0 means lower FX risk.'),
                L('风险提示：当前触发的预警条数，点击「生成风险预警」时写入预警中心。',
                  '風險提示：目前觸發的預警條數，點「產生風險預警」時寫入預警中心。',
                  'Risk alerts: number of triggered alerts, written to the alert center when you generate them.')
            ])}
            ${sec('❓', L('常见问题', '常見問題', 'FAQ'), [
                L('覆盖率为 0：尚未登记状态为「有效」的对冲合约。',
                  '覆蓋率為 0：尚未登記狀態為「有效」的對沖合約。',
                  'Coverage is 0: no Active hedge contract has been registered.'),
                L('净敞口为负：以外币应付或借款为主，属净空头，RMB 升值时受益、贬值时受损。',
                  '淨敞口為負：以外幣應付或借款為主，屬淨空頭，RMB 升值時受益、貶值時受損。',
                  'Negative net exposure: mainly foreign-currency payables or loans (net short); benefits when RMB strengthens.'),
                L('重复点「同步敞口」不会重复：同步会先清除该公司该月的自动来源数据再重建，手工数据保留。',
                  '重複點「同步敞口」不會重複：同步會先清除該公司該月的自動來源資料再重建，手工資料保留。',
                  'Clicking Sync repeatedly is safe: auto-sourced rows for that company/month are rebuilt; manual rows are kept.'),
                L('汇率不正确：检查汇率主档或该月汇率；缺失时系统沿用最近月份并提示。',
                  '匯率不正確：檢查匯率主檔或該月匯率；缺失時系統沿用最近月份並提示。',
                  'Wrong rate: check the rate master or that month; if missing, the latest month is used with a notice.'),
                L('应收敞口为何要手工：发票明细没有币别栏，系统无法自动折算，需手动登记。',
                  '應收敞口為何要手工：發票明細沒有幣別欄，系統無法自動折算，需手動登記。',
                  'Why manual AR: invoice lines have no currency field, so AR exposure is entered manually.')
            ])}
        </div>`;

        UI.modal(
            `📖 ${L('操作说明', '操作說明', 'How to Use')} · ${L('汇率敞口/对冲', '匯率敞口/對沖', 'FX Exposure & Hedging')}`,
            body,
            `<button class="btn" onclick="UI.closeModal()">${L('关闭', '關閉', 'Close')}</button>`
        );
    }
};
