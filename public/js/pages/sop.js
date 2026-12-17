/**
 * OPS-02 S&OP 产销协同
 * ① 供需平衡表（需求 / 供给 / 库存 / 缺口）② 缺口预警 ③ 需求 / 供给计划维护
 */
const SOP_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] || zh);

const SopPage = {
    data: null,
    async load() {
        const bu = document.getElementById('sopBu').value;
        const period = document.getElementById('sopPeriod').value;
        const el = document.getElementById('sopBody');
        if (!bu || !period) { el.innerHTML = ''; return; }
        el.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#94a3b8;padding:16px;">⏳ ${SOP_L('加载中…', '載入中…', 'Loading…')}</td></tr>`;
        try {
            const r = await API.get(`/api/sop/balance?bu_no=${encodeURIComponent(bu)}&period=${encodeURIComponent(period)}`);
            this.data = r.data;
            this.render();
        } catch (e) {
            el.innerHTML = `<tr><td colspan="9" style="color:#c0392b;padding:16px;">❌ ${e.message}</td></tr>`;
        }
    },
    render() {
        const d = this.data;
        const el = document.getElementById('sopBody');
        const stat = document.getElementById('sopStat');
        if (!d || !d.rows.length) {
            el.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#94a3b8;padding:18px;">${SOP_L('该期间无需求 / 供给 / 库存数据', '該期間無需求 / 供給 / 庫存資料', 'No data for this period')}</td></tr>`;
            stat.innerHTML = '';
            return;
        }
        const s = d.summary;
        stat.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-label">${SOP_L('料号数', '料號數', 'Items')}</div><div class="kpi-value">${s.item_cnt}</div></div>
                <div class="kpi-card red"><div class="kpi-label">${SOP_L('缺口料号', '缺口料號', 'Shortage')}</div><div class="kpi-value negative">${s.shortage_cnt}</div></div>
                <div class="kpi-card"><div class="kpi-label">${SOP_L('积压料号', '積壓料號', 'Excess')}</div><div class="kpi-value">${s.excess_cnt}</div></div>
                <div class="kpi-card"><div class="kpi-label">${SOP_L('需求合计', '需求合計', 'Demand')}</div><div class="kpi-value">${UI.fmt(s.demand_total, 0)}</div></div>
                <div class="kpi-card green"><div class="kpi-label">${SOP_L('可用合计', '可用合計', 'Available')}</div><div class="kpi-value positive">${UI.fmt(s.available_total, 0)}</div></div>
                <div class="kpi-card ${s.gap_total > 0 ? 'red' : 'green'}"><div class="kpi-label">${SOP_L('缺口合计', '缺口合計', 'Gap')}</div><div class="kpi-value">${UI.fmt(s.gap_total, 0)}</div></div>
            </div>`;
        const st = {
            shortage: `<span style="color:#c0392b;font-weight:600;">⚠️ ${SOP_L('缺料', '缺料', 'Shortage')}</span>`,
            excess: `<span style="color:#b45309;">${SOP_L('积压', '積壓', 'Excess')}</span>`,
            balanced: `<span style="color:#16a34a;">✅ ${SOP_L('平衡', '平衡', 'Balanced')}</span>`
        };
        const srcTag = (x) => x === 'plan' ? `<span style="font-size:11px;color:#0ea5e9;">plan</span>`
            : x === 'so' ? `<span style="font-size:11px;color:#94a3b8;">SO</span>`
            : x === 'dn' ? `<span style="font-size:11px;color:#94a3b8;">DN</span>` : '';
        el.innerHTML = d.rows.map(r => `
            <tr>
                <td><b>${r.xitems}</b></td>
                <td class="num">${UI.fmt(r.demand_qty, 0)} ${srcTag(r.demand_source)}</td>
                <td class="num">${UI.fmt(r.planned_qty, 0)} ${srcTag(r.supply_source)}</td>
                <td class="num">${r.capacity_qty ? UI.fmt(r.capacity_qty, 0) : '-'}</td>
                <td class="num">${UI.fmt(r.stock_qty, 0)}</td>
                <td class="num">${UI.fmt(r.available_qty, 0)}</td>
                <td class="num ${r.gap_qty > 0 ? 'negative' : r.gap_qty < 0 ? 'positive' : ''}">${UI.fmt(r.gap_qty, 0)}</td>
                <td>${st[r.status] || r.status}</td>
                <td><button class="btn btn-sm" onclick="SopPage.openPlan('demand','${r.xitems}')">${SOP_L('需求', '需求', 'Demand')}</button>
                    <button class="btn btn-sm" onclick="SopPage.openPlan('supply','${r.xitems}')">${SOP_L('供给', '供給', 'Supply')}</button></td>
            </tr>`).join('');
    },
    openPlan(type, xitems) {
        const bu = document.getElementById('sopBu').value;
        const period = document.getElementById('sopPeriod').value;
        const isDemand = type === 'demand';
        const title = isDemand ? SOP_L('维护需求计划', '維護需求計劃', 'Demand Plan') : SOP_L('维护供给计划', '維護供給計劃', 'Supply Plan');
        UI.modal(`${title} · ${xitems || ''} · ${period}`, `
            <div class="form-row">
                <div class="form-group"><label>${SOP_L('料号', '料號', 'Item')}</label>
                    <input id="sopItem" value="${xitems || ''}"></div>
                <div class="form-group"><label>${SOP_L('期间', '期間', 'Period')}</label>
                    <input id="sopPeriodIn" value="${period}"></div>
                ${isDemand ? `
                <div class="form-group"><label>${SOP_L('需求预测量', '需求預測量', 'Forecast Qty')}</label>
                    <input type="number" id="sopQty" value="0" step="0.0001"></div>` : `
                <div class="form-group"><label>${SOP_L('计划生产/供给量', '計劃生產/供給量', 'Planned Qty')}</label>
                    <input type="number" id="sopQty" value="0" step="0.0001"></div>
                <div class="form-group"><label>${SOP_L('产能上限', '產能上限', 'Capacity')}</label>
                    <input type="number" id="sopCap" value="0" step="0.0001"></div>`}
            </div>`, `
            <button class="btn" onclick="UI.closeModal()">${t('cancel')}</button>
            <button class="btn btn-primary" onclick="SopPage.savePlan('${type}','${bu}')">${t('save')}</button>`);
    },
    async savePlan(type, bu) {
        const xitems = document.getElementById('sopItem').value.trim();
        const period = document.getElementById('sopPeriodIn').value.trim();
        const qty = Number(document.getElementById('sopQty').value || 0);
        if (!xitems) return UI.toast(SOP_L('请填写料号', '請填寫料號', 'Item required'), 'error');
        if (!period) return UI.toast(SOP_L('请填写期间', '請填寫期間', 'Period required'), 'error');
        const body = { type, bu_no: bu, xitems, period };
        if (type === 'demand') body.forecast_qty = qty;
        else {
            body.planned_qty = qty;
            body.capacity_qty = Number(document.getElementById('sopCap').value || 0);
        }
        try {
            await API.post('/api/sop/plan', body);
            UI.toast(SOP_L('计划已保存', '計劃已保存', 'Plan saved'), 'success');
            UI.closeModal();
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    }
};

registerPage('sop', async (c) => {
    const buOpts = await CodeHelper.buSel({ selected: State.bu_no });
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-size:20px;">🔁 ${SOP_L('S&OP 产销协同', 'S&OP 產銷協同', 'S&OP Planning')}
                <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${SOP_L('需求 vs 供给 / 产能 vs 库存，缺口自动预警', '需求 vs 供給 / 產能 vs 庫存，缺口自動預警', 'Demand vs supply vs inventory gap alert')}</small></h2>
        </div>
        <div class="card">
            <div class="toolbar">
                <select id="sopBu" onchange="SopPage.load()" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;min-width:120px;">${buOpts}</select>
                <input id="sopPeriod" value="${State.YYYY_MM || ''}" placeholder="YYYY-MM" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;width:110px;">
                <button class="btn" onclick="SopPage.load()">🔄 ${t('refresh')}</button>
                <button class="btn btn-primary" onclick="SopPage.openPlan('demand','')">➕ ${SOP_L('需求计划', '需求計劃', 'Demand Plan')}</button>
                <button class="btn btn-primary" onclick="SopPage.openPlan('supply','')">➕ ${SOP_L('供给计划', '供給計劃', 'Supply Plan')}</button>
                <span style="font-size:12px;color:#94a3b8;margin-left:6px;">${SOP_L('未维护计划时，以实际 SO 订单量 / DN 出货量替代', '未維護計劃時，以實際 SO 訂單量 / DN 出貨量替代', 'Falls back to actual SO/DN when no plan')}</span>
            </div>
            <div id="sopStat"></div>
            <table class="data-table">
                <thead><tr>
                    <th>${SOP_L('料号', '料號', 'Item')}</th>
                    <th class="num">${SOP_L('需求', '需求', 'Demand')}</th>
                    <th class="num">${SOP_L('计划供给', '計劃供給', 'Planned')}</th>
                    <th class="num">${SOP_L('产能', '產能', 'Capacity')}</th>
                    <th class="num">${SOP_L('期末库存', '期末庫存', 'Stock')}</th>
                    <th class="num">${SOP_L('可用', '可用', 'Available')}</th>
                    <th class="num">${SOP_L('缺口', '缺口', 'Gap')}</th>
                    <th>${SOP_L('状态', '狀態', 'Status')}</th>
                    <th>${SOP_L('操作', '操作', 'Action')}</th>
                </tr></thead>
                <tbody id="sopBody"></tbody>
            </table>
        </div>`;
    await SopPage.load();
});
