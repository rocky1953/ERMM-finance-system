/**
 * 导入财务仪表板资料
 * ------------------------------------------------------------------
 * ① 下载模板（含使用说明 + 4 张资料表）／按公司别+年月导出仪表板现行资料
 * ② 选择 Excel → 校验（只检查不写库）→ 开始导入，逐表回报成功/失败明细
 * ③ 资料表清单：说明本模块对应的 4 张资料表与导入方式
 */
registerPage('dashboardImport', async (c) => {
    const buOpts = await CodeHelper.buSel({
        includeAll: true, allLabel: t('di.all_bu'), selected: State.bu_no
    });
    c.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <h2 style="margin:0;font-size:20px;">📥 ${t('page.dashboardImport')}
                <small style="font-size:13px;color:#7f8c8d;font-weight:normal;">${t('di.sub')}</small></h2>
        </div>

        <!-- ① 模板与导出 -->
        <div class="card">
            <div class="card-title">${t('di.sec_tpl')}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
                <div style="border:1px dashed #cbd5e1;border-radius:8px;padding:14px;">
                    <div style="font-weight:600;margin-bottom:6px;">${t('di.dl_tpl')}</div>
                    <div style="font-size:12px;color:#64748b;line-height:1.6;margin-bottom:12px;">${t('di.tpl_desc')}</div>
                    <button class="btn btn-primary" id="diBtnTpl" onclick="DashboardImport.downloadTemplate()">${t('di.dl_tpl')}</button>
                </div>
                <div style="border:1px dashed #cbd5e1;border-radius:8px;padding:14px;">
                    <div style="font-weight:600;margin-bottom:6px;">${t('di.export')}</div>
                    <div style="font-size:12px;color:#64748b;line-height:1.6;margin-bottom:10px;">${t('di.exp_desc')}</div>
                    <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">
                        <div>
                            <label style="font-size:12px;color:#64748b;">${t('di.bu')}</label>
                            <select id="diBu" style="display:block;margin-top:4px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;min-width:120px;">${buOpts}</select>
                        </div>
                        <div>
                            <label style="font-size:12px;color:#64748b;">${t('di.month')}</label>
                            <input id="diMonth" value="${State.YYYY_MM || ''}" placeholder="${t('di.month_ph')}"
                                   style="display:block;margin-top:4px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;width:120px;">
                        </div>
                        <button class="btn" id="diBtnExport" onclick="DashboardImport.exportData()">${t('di.export')}</button>
                    </div>
                </div>
            </div>
        </div>

        <!-- ② 导入 -->
        <div class="card">
            <div class="card-title">${t('di.sec_imp')}</div>
            <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;">
                <input type="file" id="diFile" accept=".xlsx,.xlsm" onchange="DashboardImport.pickFile(this)"
                       style="font-size:13px;">
                <span id="diFileInfo" style="font-size:12px;color:#94a3b8;">${t('di.no_file')}</span>
                <button class="btn" id="diBtnCheck" onclick="DashboardImport.submit(true)">${t('di.check')}</button>
                <button class="btn btn-primary" id="diBtnRun" onclick="DashboardImport.confirmImport()">${t('di.run')}</button>
            </div>
            <div style="margin-top:8px;font-size:12px;color:#94a3b8;">${t('di.imp_desc')}</div>
            <div style="margin-top:8px;font-size:12px;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:8px 10px;">
                ⚠️ ${t('di.warn_replace')}
            </div>
            <div id="diResult" style="margin-top:14px;"></div>
        </div>

        <!-- ③ 资料表清单 -->
        <div class="card">
            <div class="card-title">${t('di.sec_tables')}</div>
            <table class="data-table">
                <thead><tr>
                    <th>${t('di.col_sheet')}</th>
                    <th>${t('di.col_table')}</th>
                    <th>${t('di.col_purpose')}</th>
                    <th>${t('di.col_key')}</th>
                    <th>${t('di.col_method')}</th>
                </tr></thead>
                <tbody>
                    <tr>
                        <td><b>财务摘要</b></td><td>mgm_finance_summary</td>
                        <td>月度资产负债表、损益表、现金流量与风险模型等仪表板核心数字</td>
                        <td>bu_no + YYYY_MM</td>
                        <td>${t('di.method_upsert')}</td>
                    </tr>
                    <tr>
                        <td><b>发票明细</b></td><td>mgm_invoice_details</td>
                        <td>应收／应付发票明细，仪表板账龄与客户结构分析来源</td>
                        <td>bu_no + YYYY_MM</td>
                        <td>${t('di.method_replace')}</td>
                    </tr>
                    <tr>
                        <td><b>现金安全水位</b></td><td>mgm_cash_safe_level</td>
                        <td>各公司别现金安全水位，用于现金预测的低水位警示线</td>
                        <td>bu_no</td>
                        <td>${t('di.method_upsert')}</td>
                    </tr>
                    <tr>
                        <td><b>同业标杆</b></td><td>industry_benchmark</td>
                        <td>各 KPI 的同业分位值（P10/P25/中位数/P75/P90）</td>
                        <td>kpi_id + industry + year</td>
                        <td>${t('di.method_upsert')}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    `;
    DashboardImport.reset();
});

const DashboardImport = {
    fileName: '',
    base64: '',
    busy: false,

    reset() {
        this.fileName = '';
        this.base64 = '';
        this.busy = false;
        const info = document.getElementById('diFileInfo');
        if (info) info.textContent = t('di.no_file');
        const box = document.getElementById('diResult');
        if (box) box.innerHTML = '';
        this.setBusy(false);
    },

    setBusy(busy) {
        ['diBtnTpl', 'diBtnExport', 'diBtnCheck', 'diBtnRun'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = !!busy;
        });
    },

    esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    },

    async downloadTemplate() {
        try {
            this.setBusy(true);
            await API.download('/api/dashboard-import/template');
            UI.toast(t('di.dl_ok'), 'success');
        } catch (e) {
            UI.toast(e.message, 'error');
        } finally { this.setBusy(false); }
    },

    async exportData() {
        const buEl = document.getElementById('diBu');
        const mmEl = document.getElementById('diMonth');
        const qs = [];
        if (buEl && buEl.value) qs.push('bu_no=' + encodeURIComponent(buEl.value));
        if (mmEl && mmEl.value.trim()) qs.push('YYYY_MM=' + encodeURIComponent(mmEl.value.trim()));
        try {
            this.setBusy(true);
            await API.download('/api/dashboard-import/export' + (qs.length ? '?' + qs.join('&') : ''));
            UI.toast(t('di.exp_ok'), 'success');
        } catch (e) {
            UI.toast(e.message, 'error');
        } finally { this.setBusy(false); }
    },

    pickFile(input) {
        const f = input.files && input.files[0];
        if (!f) return;
        if (!/\.(xlsx|xlsm)$/i.test(f.name)) {
            UI.toast(t('di.file_type_err'), 'error');
            input.value = '';
            return;
        }
        if (f.size > 20 * 1024 * 1024) {
            UI.toast(t('di.file_too_large'), 'error');
            input.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            this.fileName = f.name;
            this.base64 = String(reader.result).split(',')[1] || '';
            const info = document.getElementById('diFileInfo');
            if (info) {
                info.innerHTML = `<b style="color:#27ae60;">${this.esc(f.name)}</b>
                    <span style="color:#94a3b8;">(${Math.max(1, Math.round(f.size / 1024))} KB)</span>`;
            }
            const box = document.getElementById('diResult');
            if (box) box.innerHTML = '';
        };
        reader.readAsDataURL(f);
    },

    confirmImport() {
        if (!this.base64) { UI.toast(t('di.need_file'), 'error'); return; }
        UI.modal(`⚠️ ${t('di.confirm_title')}`,
            `<div style="line-height:1.8;font-size:13px;">
                <p>${t('di.confirm_body')}</p>
                <p style="color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:8px 10px;">${t('di.warn_replace')}</p>
                <p style="color:#64748b;font-size:12px;">${this.esc(this.fileName)}</p>
             </div>`,
            `<button class="btn" onclick="UI.closeModal()">${t('di.cancel')}</button>
             <button class="btn btn-primary" onclick="UI.closeModal();DashboardImport.submit(false)">${t('di.confirm_ok')}</button>`);
    },

    async submit(dryRun) {
        if (this.busy) return;
        if (!this.base64) { UI.toast(t('di.need_file'), 'error'); return; }
        this.busy = true;
        this.setBusy(true);
        const box = document.getElementById('diResult');
        if (box) {
            box.innerHTML = `<div style="padding:24px;text-align:center;color:#64748b;">${dryRun ? t('di.checking') : t('di.importing')}</div>`;
        }
        try {
            const res = await API.post('/api/dashboard-import/import', {
                file_base64: this.base64,
                file_name: this.fileName,
                dry_run: !!dryRun
            });
            this.renderResult(res.data, !!dryRun);
            UI.toast(dryRun ? t('di.check_ok') : t('di.import_ok'), 'success');
        } catch (e) {
            if (box) box.innerHTML = `<div style="padding:14px;color:#e74c3c;">${this.esc(e.message)}</div>`;
            UI.toast(e.message, 'error');
        } finally {
            this.busy = false;
            this.setBusy(false);
        }
    },

    stat(label, value, color) {
        return `<div style="min-width:110px;padding:10px 14px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;">
            <div style="font-size:11px;color:#64748b;">${label}</div>
            <div style="font-size:20px;font-weight:700;color:${color};">${value}</div>
        </div>`;
    },

    renderResult(d, dryRun) {
        const box = document.getElementById('diResult');
        if (!box || !d) return;
        const tot = d.totals || { success: 0, failed: 0, replaced: 0 };
        const head = `
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
                ${this.stat(t('di.col_success'), tot.success, '#27ae60')}
                ${this.stat(t('di.col_failed'), tot.failed, tot.failed ? '#e74c3c' : '#94a3b8')}
                ${this.stat(t('di.col_replaced'), tot.replaced, '#8e44ad')}
                ${this.stat('⏱ ms', d.elapsed_ms || 0, '#64748b')}
                ${dryRun ? `<span class="badge" style="background:#fef3c7;color:#92400e;">${t('di.dry_run_badge')}</span>` : ''}
                <span style="font-size:12px;color:#64748b;">${this.esc(d.file_name || '')}</span>
            </div>`;

        const rows = (d.sheets || []).map(s => {
            const errHtml = (s.errors || []).length ? `
                <tr><td colspan="7" style="background:#fff7f7;">
                    <div style="font-size:12px;font-weight:600;color:#b91c1c;margin-bottom:6px;">${t('di.errors')}</div>
                    <div style="max-height:180px;overflow:auto;">
                        <table style="width:100%;font-size:12px;border-collapse:collapse;">
                            <thead><tr>
                                <th style="text-align:left;padding:4px 8px;background:#fee2e2;color:#991b1b;width:90px;">${t('di.error_row')}</th>
                                <th style="text-align:left;padding:4px 8px;background:#fee2e2;color:#991b1b;">${t('di.error_msg')}</th>
                            </tr></thead>
                            <tbody>${s.errors.map(e2 => `<tr>
                                <td style="padding:4px 8px;border-bottom:1px solid #f1f5f9;">${this.esc(e2.row)}</td>
                                <td style="padding:4px 8px;border-bottom:1px solid #f1f5f9;color:#7f1d1d;">${this.esc(e2.message)}</td>
                            </tr>`).join('')}</tbody>
                        </table>
                    </div>
                    ${s.errors_truncated ? `<div style="font-size:11px;color:#b45309;margin-top:6px;">${t('di.errors_more', { n: s.error_total })}</div>` : ''}
                </td></tr>` : '';

            return `<tbody>
                <tr>
                    <td><b>${this.esc(s.sheet)}</b></td>
                    <td style="font-size:12px;color:#64748b;">${this.esc(s.table)}</td>
                    <td style="font-size:12px;">${s.method === 'replace' ? t('di.method_replace') : t('di.method_upsert')}</td>
                    <td style="text-align:right;">${s.total}</td>
                    <td style="text-align:right;font-weight:600;color:#27ae60;">${s.success}</td>
                    <td style="text-align:right;font-weight:600;color:${s.failed ? '#e74c3c' : '#94a3b8'};">${s.failed}</td>
                    <td style="text-align:right;">${s.replaced || 0}</td>
                </tr>
                ${s.missing ? `<tr><td colspan="7" style="background:#fffbeb;color:#b45309;font-size:12px;">${this.esc(s.message || t('di.missing_sheet'))}</td></tr>` : ''}
                ${errHtml}
            </tbody>`;
        }).join('');

        box.innerHTML = `${head}
            <table class="data-table">
                <thead><tr>
                    <th>${t('di.col_sheet')}</th>
                    <th>${t('di.col_table')}</th>
                    <th>${t('di.col_method')}</th>
                    <th>${t('di.col_total')}</th>
                    <th>${t('di.col_success')}</th>
                    <th>${t('di.col_failed')}</th>
                    <th>${t('di.col_replaced')}</th>
                </tr></thead>
                ${rows}
            </table>
            ${(tot.failed === 0) ? `<div style="margin-top:10px;font-size:12px;color:#27ae60;">✅ ${t('di.no_error')}</div>` : ''}`;
    }
};
