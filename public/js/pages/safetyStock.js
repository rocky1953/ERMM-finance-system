/**
 * OPS-03 安全库存自动计算
 * ① 参数设定（提前期 / 服务水平）② 试算安全库存与补货点 ③ 补货建议清单
 * 需求来源：ermm_erp_so_dn 近 12 个月出货；库存来源：e2_xitems_daily_status
 */
const SS_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] || zh);

const SafetyPage = {
    list: [],
    async load() {
        const bu = document.getElementById('ssBu').value;
        const el = document.getElementById('ssBody');
        el.innerHTML = `<tr><td colspan="11" style="text-align:center;color:#94a3b8;padding:16px;">⏳ ${SS_L('加载中…', '載入中…', 'Loading…')}</td></tr>`;
        try {
            const [r, adv] = await Promise.all([
                API.get(`/api/inv/params${bu ? '?bu_no=' + encodeURIComponent(bu) : ''}`),
                API.get(`/api/inv/reorder-advice${bu ? '?bu_no=' + encodeURIComponent(bu) : ''}`)
            ]);
            this.list = r.data || [];
            this.advice = adv.data || [];
            this.render();
        } catch (e) {
            el.innerHTML = `<tr><td colspan="11" style="color:#c0392b;padding:16px;">❌ ${e.message}</td></tr>`;
        }
    },
    render() {
        const el = document.getElementById('ssBody');
        const stat = document.getElementById('ssStat');
        if (!this.list.length) {
            el.innerHTML = `<tr><td colspan="11" style="text-align:center;color:#94a3b8;padding:18px;">${SS_L('暂无数据，请点击「重算安全库存」', '暫無資料，請點擊「重算安全庫存」', 'No data, click Recalculate')}</td></tr>`;
            stat.innerHTML = '';
            return;
        }
        const urgent = this.list.filter(x => x.advice_status === 'urgent').length;
        const watch = this.list.filter(x => x.advice_status === 'watch').length;
        stat.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-label">${SS_L('料号数', '料號數', 'Items')}</div><div class="kpi-value">${this.list.length}</div></div>
                <div class="kpi-card red"><div class="kpi-label">${SS_L('低于安全库存', '低於安全庫存', 'Below Safety')}</div><div class="kpi-value negative">${urgent}</div></div>
                <div class="kpi-card"><div class="kpi-label">${SS_L('低于补货点', '低於補貨點', 'Below ROP')}</div><div class="kpi-value">${watch}</div></div>
                <div class="kpi-card green"><div class="kpi-label">${SS_L('库存充足', '庫存充足', 'Sufficient')}</div><div class="kpi-value positive">${this.list.length - urgent - watch}</div></div>
            </div>`;
        const badge = {
            urgent: `<span style="padding:2px 8px;border-radius:10px;background:#fee2e2;color:#991b1b;font-size:12px;">${SS_L('立即补货', '立即補貨', 'Urgent')}</span>`,
            watch: `<span style="padding:2px 8px;border-radius:10px;background:#fef3c7;color:#92400e;font-size:12px;">${SS_L('关注', '關注', 'Watch')}</span>`,
            ok: `<span style="padding:2px 8px;border-radius:10px;background:#dcfce7;color:#166534;font-size:12px;">${SS_L('充足', '充足', 'OK')}</span>`,
            unknown: `<span style="font-size:12px;color:#94a3b8;">${SS_L('无库存记录', '無庫存記錄', 'No stock')}</span>`
        };
        el.innerHTML = this.list.map(x => `
            <tr>
                <td><b>${x.xitems}</b></td>
                <td class="num">${UI.fmt(x.avg_demand, 2)}</td>
                <td class="num">${UI.fmt(x.demand_std, 2)}</td>
                <td class="num"><input type="number" min="1" max="365" data-uid="${x.uid}" data-f="lead_time_days" class="ss-in"
                    value="${x.lead_time_days}" style="width:64px;padding:2px 4px;border:1px solid #cbd5e1;border-radius:4px;"></td>
                <td class="num"><input type="number" min="50" max="99.9" step="0.1" data-uid="${x.uid}" data-f="service_level" class="ss-in"
                    value="${(Number(x.service_level) * 100).toFixed(1)}" style="width:64px;padding:2px 4px;border:1px solid #cbd5e1;border-radius:4px;">%</td>
                <td class="num">${UI.fmt(x.safety_qty, 2)}</td>
                <td class="num">${UI.fmt(x.reorder_point, 2)}</td>
                <td class="num">${UI.fmt(x.stock_qty, 2)}</td>
                <td class="num ${Number(x.advice_qty) > 0 ? 'negative' : ''}"><b>${UI.fmt(x.advice_qty, 0)}</b></td>
                <td>${x.last_stock_date ? String(x.last_stock_date).substring(0, 10) : '-'}</td>
                <td>${badge[x.advice_status] || x.advice_status}</td>
            </tr>`).join('');
    },
    async saveParams() {
        const inputs = [...document.querySelectorAll('.ss-in')];
        const byUid = {};
        inputs.forEach(i => {
            const uid = i.dataset.uid;
            (byUid[uid] || (byUid[uid] = {}))[i.dataset.f] = i.value;
        });
        let ok = 0;
        for (const [uid, f] of Object.entries(byUid)) {
            const body = {
                lead_time_days: Number(f.lead_time_days),
                service_level: Number(f.service_level) / 100
            };
            try { await API.put(`/api/inv/params/${uid}`, body); ok += 1; }
            catch (e) { UI.toast(`${uid}: ${e.message}`, 'error'); }
        }
        UI.toast(SS_L(`已保存 ${ok} 个料号参数`, `已保存 ${ok} 個料號參數`, `${ok} params saved`), 'success');
    },
    async calc() {
        const bu = document.getElementById('ssBu').value;
        if (!bu) return UI.toast(SS_L('请选择公司别', '請選擇公司別', 'Select BU'), 'error');
        try {
            const r = await API.post('/api/inv/safety-stock/calc', { bu_no: bu, months: 12 });
            UI.toast(r.message, 'success');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    }
};

registerPage('safetyStock', async (c) => {
    const buOpts = await CodeHelper.buSel({ selected: State.bu_no });
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-size:20px;">📦 ${SS_L('安全库存自动计算', '安全庫存自動計算', 'Safety Stock Calculator')}
                <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${SS_L('SS = Z × 日需求标准差 × √提前期；ROP = 日均需求 × 提前期 + SS', 'SS = Z × 日需求標準差 × √提前期；ROP = 日均需求 × 提前期 + SS', 'SS = Z x daily std x sqrt(LT)')}</small></h2>
        </div>
        <div class="card">
            <div class="toolbar">
                <select id="ssBu" onchange="SafetyPage.load()" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;min-width:120px;">${buOpts}</select>
                <button class="btn" onclick="SafetyPage.load()">🔄 ${t('refresh')}</button>
                <button class="btn" onclick="SafetyPage.saveParams()">💾 ${SS_L('保存参数', '保存參數', 'Save Params')}</button>
                <button class="btn btn-primary" onclick="SafetyPage.calc()">🧮 ${SS_L('重算安全库存', '重算安全庫存', 'Recalculate')}</button>
                <span style="font-size:12px;color:#94a3b8;margin-left:6px;">${SS_L('需求取近 12 个月出货，库存取最近一期期末', '需求取近 12 個月出貨，庫存取最近一期期末', 'Demand = last 12 months DN; stock = latest snapshot')}</span>
            </div>
            <div id="ssStat"></div>
            <table class="data-table">
                <thead><tr>
                    <th>${SS_L('料号', '料號', 'Item')}</th>
                    <th class="num">${SS_L('月均需求', '月均需求', 'Avg/M')}</th>
                    <th class="num">${SS_L('月标准差', '月標準差', 'Std/M')}</th>
                    <th class="num">${SS_L('提前期(天)', '提前期(天)', 'LT(days)')}</th>
                    <th class="num">${SS_L('服务水平', '服務水準', 'Service')}</th>
                    <th class="num">${SS_L('安全库存', '安全庫存', 'Safety')}</th>
                    <th class="num">${SS_L('补货点', '補貨點', 'ROP')}</th>
                    <th class="num">${SS_L('现有库存', '現有庫存', 'Stock')}</th>
                    <th class="num">${SS_L('建议补货', '建議補貨', 'Advice')}</th>
                    <th>${SS_L('库存日期', '庫存日期', 'Stock Date')}</th>
                    <th>${SS_L('状态', '狀態', 'Status')}</th>
                </tr></thead>
                <tbody id="ssBody"></tbody>
            </table>
        </div>`;
    await SafetyPage.load();
});
