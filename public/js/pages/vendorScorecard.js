/**
 * OPS-01 供应商绩效评估
 * ① 按公司别 + 期间重算评分 ② 供应商排名（分级 A/B/C/D）③ 下钻采购单明细
 * 数据来源：ermm_erp_po（交期 / 价格）+ qms_inspection（IQC 品质）
 */
const VSC_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] || zh);
const pct = (v) => `${(Number(v || 0) * 100).toFixed(1)}%`;

const VendorPage = {
    list: [],
    async load() {
        const bu = document.getElementById('vscBu').value;
        const period = document.getElementById('vscPeriod').value;
        const el = document.getElementById('vscBody');
        el.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#94a3b8;padding:16px;">⏳ ${VSC_L('加载中…', '載入中…', 'Loading…')}</td></tr>`;
        try {
            const qs = [];
            if (bu) qs.push('bu_no=' + encodeURIComponent(bu));
            if (period) qs.push('period=' + encodeURIComponent(period));
            const r = await API.get('/api/vendor/scorecard' + (qs.length ? '?' + qs.join('&') : ''));
            this.list = r.data || [];
            this.render();
        } catch (e) {
            el.innerHTML = `<tr><td colspan="9" style="color:#c0392b;padding:16px;">❌ ${e.message}</td></tr>`;
        }
    },
    render() {
        const el = document.getElementById('vscBody');
        const stat = document.getElementById('vscStat');
        if (!this.list.length) {
            el.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#94a3b8;padding:18px;">${VSC_L('暂无记分卡，请选择期间后点击「重算评分」', '暫無記分卡，請選擇期間後點擊「重算評分」', 'No scorecard yet, click Recalculate')}</td></tr>`;
            stat.innerHTML = '';
            return;
        }
        const gradeColor = { A: '#16a34a', B: '#0ea5e9', C: '#b45309', D: '#c0392b' };
        const cnt = { A: 0, B: 0, C: 0, D: 0 };
        this.list.forEach(v => { cnt[v.grade] = (cnt[v.grade] || 0) + 1; });
        const avg = this.list.reduce((s, v) => s + Number(v.score || 0), 0) / this.list.length;
        stat.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-label">${VSC_L('供应商数', '供應商數', 'Vendors')}</div><div class="kpi-value">${this.list.length}</div></div>
                <div class="kpi-card green"><div class="kpi-label">${VSC_L('平均评分', '平均評分', 'Avg Score')}</div><div class="kpi-value">${avg.toFixed(1)}</div></div>
                <div class="kpi-card"><div class="kpi-label">A / B / C / D</div><div class="kpi-value" style="font-size:18px;">${cnt.A || 0} / ${cnt.B || 0} / ${cnt.C || 0} / ${cnt.D || 0}</div></div>
            </div>`;
        el.innerHTML = this.list.map((v, i) => `
            <tr>
                <td>${i + 1}</td>
                <td>${v.vendor_name}</td>
                <td>${v.period}</td>
                <td class="num">${v.po_cnt}</td>
                <td class="num">${pct(v.on_time_rate)}</td>
                <td class="num">${pct(v.quality_rate)}${Number(v.insp_cnt) ? '' : `<span style="font-size:11px;color:#94a3b8;"> (${VSC_L('无检验', '無檢驗', 'no insp')})</span>`}</td>
                <td class="num">${Number(v.price_index || 0).toFixed(1)}</td>
                <td class="num"><b>${Number(v.score || 0).toFixed(1)}</b></td>
                <td><span style="padding:2px 10px;border-radius:10px;color:#fff;background:${gradeColor[v.grade] || '#64748b'};font-size:12px;">${v.grade}</span>
                    <button class="btn btn-sm" style="margin-left:6px;" onclick="VendorPage.detail(${v.uid})">${VSC_L('明细', '明細', 'Detail')}</button></td>
            </tr>`).join('');
    },
    async calc() {
        const bu = document.getElementById('vscBu').value;
        const period = document.getElementById('vscPeriod').value;
        if (!bu) return UI.toast(VSC_L('请选择公司别', '請選擇公司別', 'Select BU'), 'error');
        if (!period) return UI.toast(VSC_L('请选择期间（YYYY-MM）', '請選擇期間（YYYY-MM）', 'Select period'), 'error');
        try {
            const r = await API.post('/api/vendor/scorecard/calc', { bu_no: bu, period });
            UI.toast(r.message, 'success');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },
    async detail(uid) {
        try {
            const r = await API.get(`/api/vendor/scorecard/${uid}`);
            const d = r.data;
            const rows = (d.detail || []).map(x => `
                <tr>
                    <td>${x.po_id || '-'}</td><td>${x.xitems || '-'}</td>
                    <td>${x.po_date ? String(x.po_date).substring(0, 10) : '-'}</td>
                    <td class="num">${UI.fmt(x.po_qty, 2)}</td>
                    <td class="num">${UI.fmt(x.unit_price, 4)}</td>
                    <td class="num">${Number(x.price_ratio || 1).toFixed(3)}</td>
                    <td style="text-align:center;">${x.on_time === 'Y' ? '✅' : '❌'}</td>
                    <td class="num">${Number(x.insp_qty || 0) ? `${UI.fmt(x.insp_qty, 0)} / ${UI.fmt(x.fail_qty, 0)}` : '-'}</td>
                </tr>`).join('');
            UI.modal(`${d.vendor_name} · ${d.period} · ${VSC_L('评分', '評分', 'Score')} ${Number(d.score).toFixed(1)} (${d.grade})`, `
                <div style="font-size:13px;color:#475569;margin-bottom:10px;">
                    ${VSC_L('准时率', '準時率', 'On-time')} <b>${pct(d.on_time_rate)}</b> ·
                    ${VSC_L('品质合格率', '品質合格率', 'Quality')} <b>${pct(d.quality_rate)}</b> ·
                    ${VSC_L('价格指数', '價格指數', 'Price Index')} <b>${Number(d.price_index).toFixed(1)}</b>
                </div>
                <table class="data-table"><thead><tr>
                    <th>PO</th><th>${VSC_L('料号', '料號', 'Item')}</th><th>${VSC_L('日期', '日期', 'Date')}</th>
                    <th class="num">${VSC_L('数量', '數量', 'Qty')}</th><th class="num">${VSC_L('单价', '單價', 'Price')}</th>
                    <th class="num">${VSC_L('价格比', '價格比', 'Price Ratio')}</th><th>${VSC_L('准时', '準時', 'On Time')}</th>
                    <th class="num">${VSC_L('检验/不良', '檢驗/不良', 'Insp/Fail')}</th>
                </tr></thead><tbody>${rows}</tbody></table>
            `, `<button class="btn" onclick="UI.closeModal()">${VSC_L('关闭', '關閉', 'Close')}</button>`);
        } catch (e) { UI.toast(e.message, 'error'); }
    }
};

registerPage('vendorScorecard', async (c) => {
    const buOpts = await CodeHelper.buSel({ selected: State.bu_no });
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-size:20px;">🏅 ${VSC_L('供应商绩效评估', '供應商績效評估', 'Supplier Scorecard')}
                <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${VSC_L('交期准时率 40% + 品质合格率 40% + 价格指数 20%', '交期準時率 40% + 品質合格率 40% + 價格指數 20%', 'On-time 40% + Quality 40% + Price 20%')}</small></h2>
        </div>
        <div class="card">
            <div class="toolbar">
                <select id="vscBu" onchange="VendorPage.load()" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;min-width:120px;">${buOpts}</select>
                <input id="vscPeriod" value="${State.YYYY_MM || ''}" placeholder="YYYY-MM" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;width:110px;">
                <button class="btn" onclick="VendorPage.load()">🔄 ${t('refresh')}</button>
                <button class="btn btn-primary" onclick="VendorPage.calc()">🧮 ${VSC_L('重算评分', '重算評分', 'Recalculate')}</button>
            </div>
            <div id="vscStat"></div>
            <table class="data-table">
                <thead><tr>
                    <th>#</th><th>${VSC_L('供应商', '供應商', 'Vendor')}</th><th>${VSC_L('期间', '期間', 'Period')}</th>
                    <th class="num">${VSC_L('采购单数', '採購單數', 'POs')}</th>
                    <th class="num">${VSC_L('准时率', '準時率', 'On-time')}</th>
                    <th class="num">${VSC_L('品质合格率', '品質合格率', 'Quality')}</th>
                    <th class="num">${VSC_L('价格指数', '價格指數', 'Price Idx')}</th>
                    <th class="num">${VSC_L('综合评分', '綜合評分', 'Score')}</th>
                    <th>${VSC_L('分级 / 操作', '分級 / 操作', 'Grade / Action')}</th>
                </tr></thead>
                <tbody id="vscBody"></tbody>
            </table>
        </div>`;
    await VendorPage.load();
});
