/**
 * FIN-05 坏账准备 / ECL 计提
 * ① 账龄区间计提比例维护 ② 按公司别+基准期试算 ③ 确认计提 / 过账 ④ 历史清单
 * 数据来源：mgm_invoice_details（AR 未收按账龄分桶），与应收账龄一致。
 */
const ECL_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] || zh);
const money = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const EclPage = {
    policy: [],
    preview: null,

    async init() {
        await this.loadPolicy();
        await this.loadHistory();
    },

    // ===== ① 政策比例 =====
    async loadPolicy() {
        try {
            const r = await API.get('/api/ecl/policy');
            this.policy = r.data || [];
            const tb = document.getElementById('eclPolicyBody');
            tb.innerHTML = this.policy.map(p => `
                <tr>
                    <td>${p.name}</td>
                    <td style="text-align:right;">
                        <input type="number" step="0.01" min="0" max="100" data-bucket="${p.key}"
                               value="${(p.rate * 100).toFixed(2)}" class="ecl-rate"
                               style="width:90px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;text-align:right;"> %
                    </td>
                </tr>`).join('');
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async savePolicy() {
        const items = [...document.querySelectorAll('.ecl-rate')].map(inp => ({
            bucket_key: inp.dataset.bucket, rate: Number(inp.value) / 100
        }));
        try {
            await API.put('/api/ecl/policy', { items });
            UI.toast(ECL_L('比例已保存', '比例已保存', 'Rates saved'), 'success');
            await this.loadPolicy();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    // ===== ② 试算 =====
    async runPreview() {
        const bu_no = document.getElementById('eclBu').value;
        const period = document.getElementById('eclPeriod').value;
        if (!bu_no) return UI.toast(ECL_L('请选择公司别', '請選擇公司別', 'Select BU'), 'error');
        if (!period) return UI.toast(ECL_L('请选择基准期间', '請選擇基準期間', 'Select period'), 'error');
        const box = document.getElementById('eclPreview');
        box.innerHTML = `<div style="padding:16px;color:#94a3b8;">⏳ ${ECL_L('试算中…', '試算中…', 'Calculating…')}</div>`;
        try {
            const r = await API.get(`/api/ecl/preview?bu_no=${encodeURIComponent(bu_no)}&period=${encodeURIComponent(period)}`);
            this.preview = r.data;
            this.renderPreview();
        } catch (e) { box.innerHTML = `<div style="padding:16px;color:#c0392b;">❌ ${e.message}</div>`; }
    },

    renderPreview() {
        const d = this.preview;
        if (!d) return;
        const rows = d.buckets.map(b => `
            <tr>
                <td>${b.bucket_name}</td>
                <td style="text-align:right;">${money(b.ar_amt)}</td>
                <td style="text-align:right;">${(b.rate * 100).toFixed(2)}%</td>
                <td style="text-align:right;">${money(b.provision_amt)}</td>
            </tr>`).join('');
        document.getElementById('eclPreview').innerHTML = `
            <table class="data-table">
                <thead><tr>
                    <th>${ECL_L('账龄区间', '帳齡區間', 'Ageing Bucket')}</th>
                    <th style="text-align:right;">${ECL_L('未收金额', '未收金額', 'Unpaid AR')}</th>
                    <th style="text-align:right;">${ECL_L('计提比例', '計提比例', 'Rate')}</th>
                    <th style="text-align:right;">${ECL_L('计提额', '計提額', 'Provision')}</th>
                </tr></thead>
                <tbody>${rows}</tbody>
                <tfoot>
                    <tr style="font-weight:700;background:#f1f5f9;">
                        <td>${ECL_L('合计', '合計', 'Total')}</td>
                        <td style="text-align:right;">${money(d.ar_total)}</td><td></td>
                        <td style="text-align:right;">${money(d.provision_total)}</td>
                    </tr>
                </tfoot>
            </table>
            <div style="margin-top:10px;font-size:13px;color:#475569;">
                ${ECL_L('上期已提', '上期已提', 'Previous provision')}：<b>${money(d.prev_provision)}</b>
                ${d.prev_period ? `（${d.prev_period}）` : ''}
                &nbsp;→&nbsp;${ECL_L('本期应补提（冲回）', '本期應補提（沖回）', 'Additional (reversal)')}：
                <b style="color:${d.provision_delta < 0 ? '#16a34a' : '#c0392b'};">${money(d.provision_delta)}</b>
            </div>`;
        document.getElementById('eclBtnProvision').disabled = false;
    },

    // ===== ③ 确认计提 =====
    async confirmProvision() {
        if (!this.preview) return;
        const bu_no = document.getElementById('eclBu').value;
        const period = document.getElementById('eclPeriod').value;
        const remark = document.getElementById('eclRemark').value || '';
        try {
            const r = await API.post('/api/ecl/provision', { bu_no, period, remark });
            UI.toast(ECL_L('计提草稿已保存', '計提草稿已保存', 'Provision draft saved'), 'success');
            document.getElementById('eclBtnProvision').disabled = true;
            await this.loadHistory();
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    // ===== ④ 历史 =====
    async loadHistory() {
        const bu_no = document.getElementById('eclBu').value;
        try {
            const r = await API.get(`/api/ecl/provision${bu_no ? '?bu_no=' + encodeURIComponent(bu_no) : ''}`);
            const list = r.data || [];
            const tb = document.getElementById('eclHistoryBody');
            if (!list.length) {
                tb.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:18px;">${ECL_L('暂无计提记录', '暫無計提記錄', 'No provisions')}</td></tr>`;
                return;
            }
            tb.innerHTML = list.map(p => `
                <tr>
                    <td>${p.period}</td><td>${p.bu_no}</td>
                    <td style="text-align:right;">${money(p.ar_total)}</td>
                    <td style="text-align:right;">${money(p.provision_amt)}</td>
                    <td>${p.status === 'posted'
                        ? `<span style="color:#16a34a;">${ECL_L('已过账', '已過帳', 'Posted')}</span>`
                        : `<span style="color:#b45309;">${ECL_L('草稿', '草稿', 'Draft')}</span>`}</td>
                    <td style="font-size:12px;color:#94a3b8;">${p.created_time || ''}</td>
                    <td>
                        <button class="btn btn-sm" onclick="EclPage.viewDetail(${p.uid})">${ECL_L('明细', '明細', 'Detail')}</button>
                        ${p.status !== 'posted' ? `<button class="btn btn-sm btn-primary" onclick="EclPage.post(${p.uid})">${ECL_L('过账', '過帳', 'Post')}</button>` : ''}
                    </td>
                </tr>`).join('');
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async viewDetail(uid) {
        try {
            const r = await API.get(`/api/ecl/provision/${uid}`);
            const d = r.data;
            const rows = (d.detail || []).map(b => `
                <tr><td>${b.bucket_name}</td><td style="text-align:right;">${money(b.ar_amt)}</td>
                    <td style="text-align:right;">${(b.rate * 100).toFixed(2)}%</td>
                    <td style="text-align:right;">${money(b.provision_amt)}</td></tr>`).join('');
            UI.modal(`${ECL_L('计提单', '計提單', 'Provision')} #${uid} · ${d.bu_no} ${d.period}`, `
                <div style="font-size:13px;color:#64748b;margin-bottom:10px;">
                    ${ECL_L('状态', '狀態', 'Status')}：${d.status} · ${ECL_L('合计', '合計', 'Total')}：<b>${money(d.provision_amt)}</b>
                    ${d.remark ? `<br>${ECL_L('备注', '備註', 'Remark')}：${d.remark}` : ''}
                </div>
                <table class="data-table"><thead><tr>
                    <th>${ECL_L('账龄区间', '帳齡區間', 'Bucket')}</th>
                    <th style="text-align:right;">${ECL_L('未收金额', '未收金額', 'Unpaid')}</th>
                    <th style="text-align:right;">${ECL_L('比例', '比例', 'Rate')}</th>
                    <th style="text-align:right;">${ECL_L('计提额', '計提額', 'Provision')}</th>
                </tr></thead><tbody>${rows}</tbody></table>
            `, `<button class="btn" onclick="UI.closeModal()">${ECL_L('关闭', '關閉', 'Close')}</button>`);
        } catch (e) { UI.toast(e.message, 'error'); }
    },

    async post(uid) {
        try {
            await API.post(`/api/ecl/provision/${uid}/post`);
            UI.toast(ECL_L('已过账', '已過帳', 'Posted'), 'success');
            await this.loadHistory();
        } catch (e) { UI.toast(e.message, 'error'); }
    }
};

registerPage('eclProvision', async (c) => {
    const buOpts = await CodeHelper.buSel({ selected: State.bu_no });
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-size:20px;">🧮 ${ECL_L('坏账准备计提', '壞帳準備計提', 'ECL Provision')}
                <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${ECL_L('按应收账龄区间计提预期信用损失', '按應收帳齡區間計提預期信用損失', 'Expected credit loss by AR ageing')}</small></h2>
        </div>

        <div class="card">
            <div class="card-title">${ECL_L('① 试算条件', '① 試算條件', '① Criteria')}</div>
            <div style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap;">
                <div><label style="font-size:12px;color:#64748b;">${ECL_L('公司别', '公司別', 'BU')}</label>
                    <select id="eclBu" onchange="EclPage.loadHistory()" style="display:block;margin-top:4px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;min-width:120px;">${buOpts}</select></div>
                <div><label style="font-size:12px;color:#64748b;">${ECL_L('基准期间', '基準期間', 'Period')}</label>
                    <input id="eclPeriod" value="${State.YYYY_MM || ''}" placeholder="YYYY-MM"
                           style="display:block;margin-top:4px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;width:130px;"></div>
                <div style="flex:1;min-width:180px;"><label style="font-size:12px;color:#64748b;">${ECL_L('备注（可选）', '備註（可選）', 'Remark')}</label>
                    <input id="eclRemark" style="display:block;margin-top:4px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;width:100%;"></div>
                <button class="btn" onclick="EclPage.runPreview()">${ECL_L('试算', '試算', 'Preview')}</button>
                <button class="btn btn-primary" id="eclBtnProvision" disabled onclick="EclPage.confirmProvision()">${ECL_L('确认计提', '確認計提', 'Confirm')}</button>
            </div>
            <div id="eclPreview" style="margin-top:14px;"></div>
        </div>

        <div class="card">
            <div class="card-title">${ECL_L('② 账龄区间计提比例', '② 帳齡區間計提比例', '② Ageing Rates')}
                <button class="btn btn-sm" style="float:right;" onclick="EclPage.savePolicy()">${ECL_L('保存比例', '保存比例', 'Save Rates')}</button></div>
            <table class="data-table" style="max-width:480px;">
                <thead><tr><th>${ECL_L('账龄区间', '帳齡區間', 'Bucket')}</th><th style="text-align:right;">${ECL_L('计提比例', '計提比例', 'Rate')}</th></tr></thead>
                <tbody id="eclPolicyBody"></tbody>
            </table>
        </div>

        <div class="card">
            <div class="card-title">${ECL_L('③ 计提历史', '③ 計提歷史', '③ History')}</div>
            <table class="data-table">
                <thead><tr>
                    <th>${ECL_L('期间', '期間', 'Period')}</th><th>${ECL_L('公司别', '公司別', 'BU')}</th>
                    <th style="text-align:right;">${ECL_L('AR 未收', 'AR 未收', 'Unpaid AR')}</th>
                    <th style="text-align:right;">${ECL_L('计提合计', '計提合計', 'Provision')}</th>
                    <th>${ECL_L('状态', '狀態', 'Status')}</th><th>${ECL_L('建立时间', '建立時間', 'Created')}</th>
                    <th>${ECL_L('操作', '操作', 'Actions')}</th>
                </tr></thead>
                <tbody id="eclHistoryBody"></tbody>
            </table>
        </div>
    `;
    await EclPage.init();
});
