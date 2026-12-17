/**
 * OPS-04 OTIF 准时交付追踪
 * ① 期间 OTIF 指标（准时率 / 足量率 / OTIF）② 近 12 期趋势 ③ 未达标订单与原因 ④ 承诺交期维护
 */
const OTIF_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] || zh);
const pc = (v) => `${(Number(v || 0) * 100).toFixed(1)}%`;

const OtifPage = {
    data: null,
    async load(period) {
        const bu = document.getElementById('otifBu').value;
        const p = period !== undefined ? period : document.getElementById('otifPeriod').value;
        if (!bu) return UI.toast(OTIF_L('请选择公司别', '請選擇公司別', 'Select BU'), 'error');
        try {
            const qs = [`bu_no=${encodeURIComponent(bu)}`];
            if (p) qs.push(`period=${encodeURIComponent(p)}`);
            const r = await API.get('/api/delivery/otif?' + qs.join('&'));
            this.data = r.data;
            if (!p) document.getElementById('otifPeriod').value = r.data.period || '';
            this.render();
        } catch (e) {
            document.getElementById('otifKpi').innerHTML = `<div style="color:#c0392b;padding:12px;">❌ ${e.message}</div>`;
        }
    },
    render() {
        const d = this.data;
        if (!d) return;
        const s = d.summary;
        document.getElementById('otifKpi').innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-label">${OTIF_L('期间', '期間', 'Period')}</div><div class="kpi-value" style="font-size:18px;">${d.period}</div></div>
                <div class="kpi-card"><div class="kpi-label">${OTIF_L('订单数', '訂單數', 'Orders')}</div><div class="kpi-value">${s.total_orders}</div></div>
                <div class="kpi-card"><div class="kpi-label">${OTIF_L('准时率', '準時率', 'On-time')}</div><div class="kpi-value">${pc(s.on_time_rate)}</div></div>
                <div class="kpi-card"><div class="kpi-label">${OTIF_L('足量率', '足量率', 'In-full')}</div><div class="kpi-value">${pc(s.in_full_rate)}</div></div>
                <div class="kpi-card ${s.otif_rate >= 0.9 ? 'green' : 'red'}"><div class="kpi-label">OTIF</div>
                    <div class="kpi-value ${s.otif_rate >= 0.9 ? 'positive' : 'negative'}">${pc(s.otif_rate)}</div>
                    <div style="font-size:12px;margin-top:4px;">${s.otif_cnt} / ${s.total_orders}</div></div>
            </div>`;

        document.getElementById('otifTrend').innerHTML = (d.trend || []).map(t => `
            <tr>
                <td>${t.period}</td><td class="num">${t.total_orders}</td>
                <td class="num">${pc(t.on_time_rate)}</td>
                <td class="num">${pc(t.in_full_rate)}</td>
                <td class="num"><b style="color:${t.otif_rate >= 0.9 ? '#16a34a' : '#c0392b'}">${pc(t.otif_rate)}</b></td>
                <td style="width:160px;"><div style="background:#e2e8f0;border-radius:4px;height:8px;">
                    <div style="width:${Math.min(100, t.otif_rate * 100)}%;background:${t.otif_rate >= 0.9 ? '#16a34a' : '#ef4444'};height:8px;border-radius:4px;"></div>
                </div></td>
            </tr>`).join('');

        const unmet = d.unmet || [];
        document.getElementById('otifUnmet').innerHTML = unmet.length ? unmet.map(o => `
            <tr>
                <td>${o.so_nbr}</td><td>${o.client_name || '-'}</td><td>${o.xitems || '-'}</td>
                <td class="num">${UI.fmt(o.so_qty, 2)}</td>
                <td class="num">${UI.fmt(o.dn_qty, 2)}</td>
                <td class="num ${o.short_qty > 0 ? 'negative' : ''}">${UI.fmt(o.short_qty, 2)}</td>
                <td>${o.promise_date}${o.promise_source === 'so_date+7' ? ` <span style="font-size:11px;color:#94a3b8;">(${OTIF_L('推算', '推算', 'derived')})</span>` : ''}</td>
                <td>${o.first_dn}</td>
                <td class="num ${o.days_late > 0 ? 'negative' : ''}">${o.days_late}</td>
                <td><span style="padding:2px 8px;border-radius:10px;background:#fee2e2;color:#991b1b;font-size:12px;">${o.reason}</span></td>
            </tr>`).join('')
            : `<tr><td colspan="10" style="text-align:center;color:#16a34a;padding:18px;">✅ ${OTIF_L('本期全部订单达成 OTIF', '本期全部訂單達成 OTIF', 'All orders achieved OTIF')}</td></tr>`;
    },
    async saveMetric() {
        const bu = document.getElementById('otifBu').value;
        const period = document.getElementById('otifPeriod').value;
        if (!period) return UI.toast(OTIF_L('请填写期间', '請填寫期間', 'Period required'), 'error');
        try {
            const r = await API.post('/api/delivery/otif/calc', { bu_no: bu, period });
            UI.toast(r.message, 'success');
        } catch (e) { UI.toast(e.message, 'error'); }
    },
    openPromise() {
        const bu = document.getElementById('otifBu').value;
        UI.modal(OTIF_L('维护承诺交期', '維護承諾交期', 'Maintain Promise Date'), `
            <div class="form-row">
                <div class="form-group"><label>${OTIF_L('订单号', '訂單號', 'SO No.')}</label><input id="otifSo"></div>
                <div class="form-group"><label>${OTIF_L('承诺交期', '承諾交期', 'Promise Date')}</label><input type="date" id="otifPd"></div>
            </div>
            <div style="font-size:12px;color:#94a3b8;">${OTIF_L('未维护时以 SO 下单日 + 7 天推算，无 SO 主档则以首个出货日视为准时', '未維護時以 SO 下單日 + 7 天推算', 'Defaults to SO date + 7 days')}</div>
        `, `<button class="btn" onclick="UI.closeModal()">${t('cancel')}</button>
            <button class="btn btn-primary" onclick="OtifPage.savePromise('${bu}')">${t('save')}</button>`);
    },
    async savePromise(bu) {
        const so_nbr = document.getElementById('otifSo').value.trim();
        const promise_date = document.getElementById('otifPd').value;
        if (!so_nbr || !promise_date) return UI.toast(OTIF_L('订单号与承诺交期必填', '訂單號與承諾交期必填', 'SO and date required'), 'error');
        try {
            const r = await API.post('/api/delivery/promise', { bu_no: bu, items: [{ so_nbr, promise_date }] });
            UI.toast(r.message, 'success');
            UI.closeModal();
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    }
};

registerPage('otif', async (c) => {
    const buOpts = await CodeHelper.buSel({ selected: State.bu_no });
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-size:20px;">🚚 ${OTIF_L('OTIF 准时交付追踪', 'OTIF 準時交付追蹤', 'OTIF Delivery Tracking')}
                <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${OTIF_L('On Time In Full：准时且足量的订单履约率', 'On Time In Full：準時且足量的訂單履約率', 'On Time In Full rate')}</small></h2>
        </div>
        <div class="card">
            <div class="toolbar">
                <select id="otifBu" onchange="OtifPage.load()" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;min-width:120px;">${buOpts}</select>
                <input id="otifPeriod" placeholder="YYYY-MM" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;width:110px;">
                <button class="btn" onclick="OtifPage.load()">🔄 ${t('refresh')}</button>
                <button class="btn" onclick="OtifPage.openPromise()">📅 ${OTIF_L('承诺交期', '承諾交期', 'Promise')}</button>
                <button class="btn btn-primary" onclick="OtifPage.saveMetric()">💾 ${OTIF_L('落库汇总', '落庫匯總', 'Save Metric')}</button>
            </div>
            <div id="otifKpi"></div>
        </div>
        <div class="card">
            <div class="card-title">${OTIF_L('近 12 期趋势', '近 12 期趨勢', '12-Period Trend')}</div>
            <table class="data-table">
                <thead><tr><th>${OTIF_L('期间', '期間', 'Period')}</th><th class="num">${OTIF_L('订单数', '訂單數', 'Orders')}</th>
                    <th class="num">${OTIF_L('准时率', '準時率', 'On-time')}</th><th class="num">${OTIF_L('足量率', '足量率', 'In-full')}</th>
                    <th class="num">OTIF</th><th></th></tr></thead>
                <tbody id="otifTrend"></tbody>
            </table>
        </div>
        <div class="card">
            <div class="card-title">${OTIF_L('未达标订单与原因', '未達標訂單與原因', 'Unmet Orders')}</div>
            <table class="data-table">
                <thead><tr>
                    <th>SO</th><th>${OTIF_L('客户', '客戶', 'Client')}</th><th>${OTIF_L('料号', '料號', 'Item')}</th>
                    <th class="num">${OTIF_L('订单量', '訂單量', 'SO Qty')}</th><th class="num">${OTIF_L('出货量', '出貨量', 'DN Qty')}</th>
                    <th class="num">${OTIF_L('短交量', '短交量', 'Short')}</th>
                    <th>${OTIF_L('承诺交期', '承諾交期', 'Promise')}</th><th>${OTIF_L('首个出货', '首個出貨', 'First DN')}</th>
                    <th class="num">${OTIF_L('延迟天数', '延遲天數', 'Days Late')}</th><th>${OTIF_L('原因', '原因', 'Reason')}</th>
                </tr></thead>
                <tbody id="otifUnmet"></tbody>
            </table>
        </div>`;
    await OtifPage.load();
});
