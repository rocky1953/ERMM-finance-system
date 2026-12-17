/**
 * OPS-05 品质管理 QMS
 * ① 品质指标（IQC/IPQC/OQC 合格率、客诉开案）② 检验单录入与判定
 * ③ 不良柏拉图 ④ 客诉处理与闭环
 */
const QMS_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] || zh);
const qpct = (v) => `${(Number(v || 0) * 100).toFixed(1)}%`;

const QmsPage = {
    async load() {
        const bu = document.getElementById('qmsBu').value;
        const period = document.getElementById('qmsPeriod').value;
        const qs = [];
        if (bu) qs.push('bu_no=' + encodeURIComponent(bu));
        if (period) qs.push('period=' + encodeURIComponent(period));
        const q = qs.length ? '?' + qs.join('&') : '';
        try {
            const [sum, insp, pareto, comp] = await Promise.all([
                API.get('/api/qms/summary' + q),
                API.get('/api/qms/inspection' + q + (qs.length ? '&' : '?') + 'limit=50'),
                API.get('/api/qms/defect-pareto' + q),
                API.get('/api/qms/complaint' + (bu ? '?bu_no=' + encodeURIComponent(bu) : ''))
            ]);
            this.renderSummary(sum.data || {});
            this.renderInspections(insp.data || []);
            this.renderPareto(pareto.data || {});
            this.renderComplaints(comp.data || []);
        } catch (e) {
            document.getElementById('qmsInspBody').innerHTML = `<tr><td colspan="9" style="color:#c0392b;padding:14px;">❌ ${e.message}</td></tr>`;
        }
    },
    renderSummary(d) {
        const types = d.by_type || [];
        const card = (t) => {
            const x = types.find(v => v.ref_type === t) || { insp_cnt: 0, pass_rate: 0, insp_qty: 0, fail_qty: 0 };
            return `<div class="kpi-card ${x.pass_rate >= 0.98 ? 'green' : 'red'}">
                <div class="kpi-label">${t}</div>
                <div class="kpi-value">${qpct(x.pass_rate)}</div>
                <div style="font-size:12px;color:#64748b;margin-top:4px;">${x.insp_cnt} ${QMS_L('单', '單', 'sheets')} · ${QMS_L('不良', '不良', 'fail')} ${UI.fmt(x.fail_qty, 0)}</div>
            </div>`;
        };
        const c = d.complaint || {};
        document.getElementById('qmsKpi').innerHTML = `
            <div class="kpi-grid">
                ${card('IQC')}${card('IPQC')}${card('OQC')}
                <div class="kpi-card"><div class="kpi-label">${QMS_L('总合格率', '總合格率', 'Overall Pass')}</div>
                    <div class="kpi-value">${qpct(d.pass_rate)}</div></div>
                <div class="kpi-card ${Number(c.open) ? 'red' : 'green'}"><div class="kpi-label">${QMS_L('客诉未结', '客訴未結', 'Open Complaints')}</div>
                    <div class="kpi-value ${Number(c.open) ? 'negative' : 'positive'}">${c.open || 0}</div>
                    <div style="font-size:12px;color:#64748b;margin-top:4px;">${QMS_L('累计', '累計', 'total')} ${c.total || 0}</div></div>
            </div>`;
    },
    renderInspections(rows) {
        const el = document.getElementById('qmsInspBody');
        if (!rows.length) {
            el.innerHTML = `<tr><td colspan="9" style="text-align:center;color:#94a3b8;padding:18px;">${QMS_L('暂无检验单，请点击「新增检验单」', '暫無檢驗單，請點擊「新增檢驗單」', 'No inspection records')}</td></tr>`;
            return;
        }
        el.innerHTML = rows.map(r => {
            const pr = Number(r.insp_qty) ? Number(r.pass_qty) / Number(r.insp_qty) : 0;
            return `<tr>
                <td><span style="padding:2px 8px;border-radius:10px;background:#e0f2fe;color:#075985;font-size:12px;">${r.ref_type}</span></td>
                <td>${r.ref_no || '-'}</td><td>${r.xitems || '-'}</td>
                <td>${r.supplier_name || r.client_name || '-'}</td>
                <td>${String(r.insp_date).substring(0, 10)}</td>
                <td class="num">${UI.fmt(r.insp_qty, 2)}</td>
                <td class="num">${UI.fmt(r.pass_qty, 2)}</td>
                <td class="num ${Number(r.fail_qty) ? 'negative' : ''}">${UI.fmt(r.fail_qty, 2)}</td>
                <td>${r.result === 'PASS'
                    ? `<span style="color:#16a34a;font-weight:600;">PASS ${qpct(pr)}</span>`
                    : `<span style="color:#c0392b;font-weight:600;">FAIL</span>`}
                    <button class="btn btn-sm" style="margin-left:6px;" onclick="QmsPage.detail(${r.uid})">${QMS_L('明细', '明細', 'Detail')}</button></td>
            </tr>`;
        }).join('');
    },
    renderPareto(d) {
        const el = document.getElementById('qmsPareto');
        const list = d.list || [];
        if (!list.length) { el.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:18px;">${QMS_L('暂无不良记录', '暫無不良記錄', 'No defect records')}</td></tr>`; return; }
        el.innerHTML = list.map(x => `
            <tr>
                <td>${x.defect_code}</td><td>${x.defect_name || '-'}</td>
                <td><span style="font-size:12px;">${x.severity}</span></td>
                <td class="num">${UI.fmt(x.qty, 2)}</td>
                <td class="num">${x.pct}%</td>
                <td style="min-width:180px;">
                    <div style="background:#e2e8f0;border-radius:4px;height:10px;position:relative;">
                        <div style="width:${Math.min(100, x.pct)}%;background:#ef4444;height:10px;border-radius:4px;"></div>
                        <span style="position:absolute;right:4px;top:-2px;font-size:11px;color:#475569;">${x.cum_pct}%</span>
                    </div>
                </td>
            </tr>`).join('');
        document.getElementById('qmsParetoTotal').textContent =
            `${QMS_L('不良合计', '不良合計', 'Total defects')}：${UI.fmt(d.total_qty, 2)}`;
    },
    renderComplaints(rows) {
        const el = document.getElementById('qmsCompBody');
        if (!rows.length) {
            el.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:18px;">${QMS_L('暂无客诉记录', '暫無客訴記錄', 'No complaints')}</td></tr>`;
            return;
        }
        const badge = {
            open: `<span style="padding:2px 8px;border-radius:10px;background:#fee2e2;color:#991b1b;font-size:12px;">${QMS_L('待处理', '待處理', 'Open')}</span>`,
            processing: `<span style="padding:2px 8px;border-radius:10px;background:#fef3c7;color:#92400e;font-size:12px;">${QMS_L('处理中', '處理中', 'Processing')}</span>`,
            closed: `<span style="padding:2px 8px;border-radius:10px;background:#dcfce7;color:#166534;font-size:12px;">${QMS_L('已结案', '已結案', 'Closed')}</span>`
        };
        el.innerHTML = rows.map(r => `
            <tr>
                <td>${r.client_name || '-'}</td><td>${r.xitems || '-'}</td>
                <td class="num">${UI.fmt(r.qty, 2)}</td>
                <td style="max-width:280px;">${r.issue}</td>
                <td>${r.severity}</td>
                <td>${badge[r.status] || r.status}</td>
                <td>${r.open_date ? String(r.open_date).substring(0, 10) : '-'} → ${r.close_date ? String(r.close_date).substring(0, 10) : '-'}</td>
                <td>${r.status !== 'closed'
                    ? `<button class="btn btn-sm btn-primary" onclick="QmsPage.closeComplaint(${r.uid})">${QMS_L('结案', '結案', 'Close')}</button>`
                    : `<span style="font-size:12px;color:#94a3b8;">${r.countermeasure || ''}</span>`}</td>
            </tr>`).join('');
    },
    openInspection() {
        const bu = document.getElementById('qmsBu').value;
        UI.modal(QMS_L('新增检验单', '新增檢驗單', 'New Inspection'), `
            <div class="form-row">
                <div class="form-group"><label>${QMS_L('检验类型', '檢驗類型', 'Type')}</label>
                    <select id="qiType"><option value="IQC">IQC</option><option value="IPQC">IPQC</option><option value="OQC">OQC</option></select></div>
                <div class="form-group"><label>${QMS_L('来源单号', '來源單號', 'Ref No.')}</label><input id="qiRef" placeholder="PO / MO / SO"></div>
                <div class="form-group"><label>${QMS_L('检验日期', '檢驗日期', 'Date')}</label>
                    <input type="date" id="qiDate" value="${new Date().toISOString().substring(0, 10)}"></div>
            </div>
            <div class="form-row">
                <div class="form-group"><label>${QMS_L('料号', '料號', 'Item')}</label><input id="qiItem"></div>
                <div class="form-group"><label>${QMS_L('供应商/客户', '供應商/客戶', 'Vendor/Client')}</label><input id="qiParty"></div>
                <div class="form-group"><label>${QMS_L('检验数量', '檢驗數量', 'Insp Qty')}</label><input type="number" id="qiQty" value="0" step="0.0001"></div>
            </div>
            <div style="font-weight:600;font-size:13px;margin:8px 0;">${QMS_L('不良明细（留空即判定合格）', '不良明細（留空即判定合格）', 'Defects (empty = PASS)')}</div>
            <div id="qiDefects">
                ${this.defectRow()}
            </div>
            <button class="btn btn-sm" onclick="QmsPage.addDefectRow()">➕ ${QMS_L('添加不良', '添加不良', 'Add defect')}</button>
        `, `<button class="btn" onclick="UI.closeModal()">${t('cancel')}</button>
            <button class="btn btn-primary" onclick="QmsPage.saveInspection('${bu}')">${t('save')}</button>`);
    },
    defectRow() {
        return `<div class="form-row qi-defect">
            <div class="form-group"><label>${QMS_L('不良代码', '不良代碼', 'Code')}</label><input class="qid-code" placeholder="D01"></div>
            <div class="form-group"><label>${QMS_L('不良名称', '不良名稱', 'Name')}</label><input class="qid-name"></div>
            <div class="form-group"><label>${QMS_L('数量', '數量', 'Qty')}</label><input type="number" class="qid-qty" value="0" step="0.0001"></div>
            <div class="form-group"><label>${QMS_L('严重度', '嚴重度', 'Severity')}</label>
                <select class="qid-sev"><option value="minor">minor</option><option value="major">major</option><option value="critical">critical</option></select></div>
            <div class="form-group"><label>${QMS_L('处理方式', '處理方式', 'Disposition')}</label>
                <select class="qid-disp"><option value="">-</option><option value="退货">退货</option><option value="特采">特采</option><option value="报废">报废</option><option value="返工">返工</option></select></div>
        </div>`;
    },
    addDefectRow() {
        document.getElementById('qiDefects').insertAdjacentHTML('beforeend', this.defectRow());
    },
    async saveInspection(bu) {
        const defects = [...document.querySelectorAll('.qi-defect')].map(row => ({
            defect_code: row.querySelector('.qid-code').value.trim(),
            defect_name: row.querySelector('.qid-name').value.trim(),
            qty: Number(row.querySelector('.qid-qty').value || 0),
            severity: row.querySelector('.qid-sev').value,
            disposition: row.querySelector('.qid-disp').value
        })).filter(d => d.defect_code);
        const body = {
            bu_no: bu,
            ref_type: document.getElementById('qiType').value,
            ref_no: document.getElementById('qiRef').value.trim(),
            xitems: document.getElementById('qiItem').value.trim(),
            supplier_name: document.getElementById('qiParty').value.trim(),
            insp_date: document.getElementById('qiDate').value,
            insp_qty: Number(document.getElementById('qiQty').value || 0),
            defects
        };
        if (!body.insp_qty || body.insp_qty <= 0) return UI.toast(QMS_L('检验数量必须大于 0', '檢驗數量必須大於 0', 'Insp qty > 0'), 'error');
        try {
            const r = await API.post('/api/qms/inspection', body);
            UI.toast(r.message, 'success');
            UI.closeModal();
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },
    async detail(uid) {
        try {
            const r = await API.get(`/api/qms/inspection/${uid}`);
            const d = r.data;
            const rows = (d.defects || []).map(x => `
                <tr><td>${x.defect_code}</td><td>${x.defect_name || '-'}</td>
                    <td class="num">${UI.fmt(x.qty, 2)}</td><td>${x.severity}</td><td>${x.disposition || '-'}</td></tr>`).join('');
            UI.modal(`${d.ref_type} · ${d.ref_no || ''} · ${String(d.insp_date).substring(0, 10)}`, `
                <div style="font-size:13px;color:#475569;margin-bottom:10px;">
                    ${QMS_L('检验', '檢驗', 'Insp')} ${UI.fmt(d.insp_qty, 2)} ·
                    ${QMS_L('合格', '合格', 'Pass')} ${UI.fmt(d.pass_qty, 2)} ·
                    ${QMS_L('不良', '不良', 'Fail')} <b style="color:#c0392b">${UI.fmt(d.fail_qty, 2)}</b> ·
                    ${QMS_L('判定', '判定', 'Result')} <b>${d.result}</b>
                </div>
                ${(d.defects || []).length ? `<table class="data-table"><thead><tr>
                    <th>${QMS_L('代码', '代碼', 'Code')}</th><th>${QMS_L('名称', '名稱', 'Name')}</th>
                    <th class="num">${QMS_L('数量', '數量', 'Qty')}</th><th>${QMS_L('严重度', '嚴重度', 'Severity')}</th>
                    <th>${QMS_L('处理', '處理', 'Disposition')}</th></tr></thead><tbody>${rows}</tbody></table>`
                    : `<p style="color:#16a34a;">${QMS_L('无不良记录', '無不良記錄', 'No defects')}</p>`}
            `, `<button class="btn" onclick="UI.closeModal()">${QMS_L('关闭', '關閉', 'Close')}</button>`);
        } catch (e) { UI.toast(e.message, 'error'); }
    },
    openComplaint() {
        const bu = document.getElementById('qmsBu').value;
        UI.modal(QMS_L('新增客诉', '新增客訴', 'New Complaint'), `
            <div class="form-row">
                <div class="form-group"><label>${QMS_L('客户', '客戶', 'Client')}</label><input id="qcClient"></div>
                <div class="form-group"><label>${QMS_L('料号', '料號', 'Item')}</label><input id="qcItem"></div>
                <div class="form-group"><label>${QMS_L('数量', '數量', 'Qty')}</label><input type="number" id="qcQty" value="0" step="0.0001"></div>
            </div>
            <div class="form-row">
                <div class="form-group"><label>${QMS_L('严重度', '嚴重度', 'Severity')}</label>
                    <select id="qcSev"><option value="minor">minor</option><option value="major" selected>major</option><option value="critical">critical</option></select></div>
                <div class="form-group"><label>${QMS_L('负责人', '負責人', 'Owner')}</label><input id="qcOwner"></div>
            </div>
            <div class="form-group"><label>${QMS_L('问题描述', '問題描述', 'Issue')}</label><input id="qcIssue"></div>
        `, `<button class="btn" onclick="UI.closeModal()">${t('cancel')}</button>
            <button class="btn btn-primary" onclick="QmsPage.saveComplaint('${bu}')">${t('save')}</button>`);
    },
    async saveComplaint(bu) {
        const issue = document.getElementById('qcIssue').value.trim();
        if (!issue) return UI.toast(QMS_L('请填写问题描述', '請填寫問題描述', 'Issue required'), 'error');
        try {
            const r = await API.post('/api/qms/complaint', {
                bu_no: bu,
                client_name: document.getElementById('qcClient').value.trim(),
                xitems: document.getElementById('qcItem').value.trim(),
                qty: Number(document.getElementById('qcQty').value || 0),
                severity: document.getElementById('qcSev').value,
                owner: document.getElementById('qcOwner').value.trim(),
                issue,
                open_date: new Date().toISOString().substring(0, 10)
            });
            UI.toast(r.message, 'success');
            UI.closeModal();
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    },
    async closeComplaint(uid) {
        const cm = prompt(QMS_L('请输入改善对策（结案）', '請輸入改善對策（結案）', 'Countermeasure'));
        if (cm === null) return;
        try {
            const r = await API.put(`/api/qms/complaint/${uid}`, { status: 'closed', countermeasure: cm });
            UI.toast(r.message, 'success');
            await this.load();
        } catch (e) { UI.toast(e.message, 'error'); }
    }
};

registerPage('qms', async (c) => {
    const buOpts = await CodeHelper.buSel({ selected: State.bu_no });
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-size:20px;">🔬 ${QMS_L('品质管理 QMS', '品質管理 QMS', 'Quality Management')}
                <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${QMS_L('IQC / IPQC / OQC 检验 · 不良柏拉图 · 客诉闭环', 'IQC / IPQC / OQC 檢驗 · 不良柏拉圖 · 客訴閉環', 'Inspections · Pareto · Complaints')}</small></h2>
        </div>
        <div class="card">
            <div class="toolbar">
                <select id="qmsBu" onchange="QmsPage.load()" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;min-width:120px;">${buOpts}</select>
                <input id="qmsPeriod" value="${State.YYYY_MM || ''}" placeholder="YYYY-MM" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;width:110px;">
                <button class="btn" onclick="QmsPage.load()">🔄 ${t('refresh')}</button>
                <button class="btn btn-primary" onclick="QmsPage.openInspection()">➕ ${QMS_L('新增检验单', '新增檢驗單', 'New Inspection')}</button>
                <button class="btn btn-warning" onclick="QmsPage.openComplaint()">📣 ${QMS_L('新增客诉', '新增客訴', 'New Complaint')}</button>
            </div>
            <div id="qmsKpi"></div>
        </div>
        <div class="card">
            <div class="card-title">${QMS_L('检验单', '檢驗單', 'Inspections')}</div>
            <table class="data-table">
                <thead><tr>
                    <th>${QMS_L('类型', '類型', 'Type')}</th><th>${QMS_L('来源单号', '來源單號', 'Ref No.')}</th>
                    <th>${QMS_L('料号', '料號', 'Item')}</th><th>${QMS_L('供应商/客户', '供應商/客戶', 'Party')}</th>
                    <th>${QMS_L('日期', '日期', 'Date')}</th><th class="num">${QMS_L('检验数', '檢驗數', 'Insp')}</th>
                    <th class="num">${QMS_L('合格', '合格', 'Pass')}</th><th class="num">${QMS_L('不良', '不良', 'Fail')}</th>
                    <th>${QMS_L('判定', '判定', 'Result')}</th>
                </tr></thead>
                <tbody id="qmsInspBody"></tbody>
            </table>
        </div>
        <div class="card">
            <div class="card-title">${QMS_L('不良柏拉图', '不良柏拉圖', 'Defect Pareto')}
                <span id="qmsParetoTotal" style="float:right;font-size:12px;color:#64748b;font-weight:normal;"></span></div>
            <table class="data-table">
                <thead><tr><th>${QMS_L('代码', '代碼', 'Code')}</th><th>${QMS_L('名称', '名稱', 'Name')}</th>
                    <th>${QMS_L('严重度', '嚴重度', 'Severity')}</th><th class="num">${QMS_L('数量', '數量', 'Qty')}</th>
                    <th class="num">${QMS_L('占比', '佔比', 'Pct')}</th><th>${QMS_L('累计', '累計', 'Cumulative')}</th></tr></thead>
                <tbody id="qmsPareto"></tbody>
            </table>
        </div>
        <div class="card">
            <div class="card-title">${QMS_L('客诉看板', '客訴看板', 'Complaints')}</div>
            <table class="data-table">
                <thead><tr><th>${QMS_L('客户', '客戶', 'Client')}</th><th>${QMS_L('料号', '料號', 'Item')}</th>
                    <th class="num">${QMS_L('数量', '數量', 'Qty')}</th><th>${QMS_L('问题', '問題', 'Issue')}</th>
                    <th>${QMS_L('严重度', '嚴重度', 'Severity')}</th><th>${QMS_L('状态', '狀態', 'Status')}</th>
                    <th>${QMS_L('受理 → 结案', '受理 → 結案', 'Open → Close')}</th><th>${QMS_L('操作', '操作', 'Action')}</th></tr></thead>
                <tbody id="qmsCompBody"></tbody>
            </table>
        </div>`;
    await QmsPage.load();
});
