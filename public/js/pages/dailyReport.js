/**
 * 工作日报表页面
 *   视图：list 列表查询 / form 新增编辑 / analysis 分析（time 时间分类、client 客户类别、wheel 生命平衡轮）
 * 全局唯一对象 DRApp（避免跨页函数名冲突）
 */
(function () {
    // DB 存中文 wk_type → i18n key
    const WK_KEYS = {
        '日常工作': 'dr.wk.work', '职业发展': 'dr.wk.career', '财务状况': 'dr.wk.finance',
        '健康': 'dr.wk.health', '娱乐休闲': 'dr.wk.leisure', '家庭': 'dr.wk.family',
        '朋友圈': 'dr.wk.friends', '个人成长': 'dr.wk.growth', '自我实现': 'dr.wk.actualize'
    };
    const COLORS = ['#3498db', '#9b59b6', '#e67e22', '#27ae60', '#1abc9c', '#e74c3c', '#f39c12', '#34495e', '#16a085'];

    // 防 XSS：所有源自用户输入（或数据库历史值）的字符串拼入 HTML 前必须转义
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    const DRApp = {
        c: null,
        meta: null,
        me: null,
        charts: [],
        view: 'list',
        filters: { year: '', month: '', depart_id: '', user_id: '', date_from: '', date_to: '', status1: '', page: 1, pageSize: 10 },
        list: [],
        total: 0,
        formRows: [],

        todayStr() {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        },
        wkLabel(v) { return WK_KEYS[v] ? t(WK_KEYS[v]) : (v || '-'); },

        destroyCharts() { this.charts.forEach(ch => { try { ch.destroy(); } catch (e) { } }); this.charts = []; },

        // 读取列表画面当前筛选（DOM 优先，否则回退 this.filters），供各子画面继承上下文
        // 返回 {year, mm, depart_id, user_id}；年/月无值时回退当前年月
        currentListFilters() {
            const f = this.filters || {};
            const y = document.getElementById('drfYear'), m = document.getElementById('drfMonth');
            const d = document.getElementById('drfDept'), u = document.getElementById('drfUser');
            return {
                year: (y ? y.value : f.year) || String(State.year()),
                mm: (m ? m.value : f.month) || State.mm(),
                depart_id: (d ? d.value : f.depart_id) || '',
                user_id: (u ? u.value : f.user_id) || ''
            };
        },

        yearOptions(sel) {
            const y = State.year();
            let html = `<option value="">${t('dr.all')}</option>`;
            for (let yy = y + 1; yy >= y - 25; yy--) {
                html += `<option value="${yy}" ${String(sel) === String(yy) ? 'selected' : ''}>${yy}</option>`;
            }
            return html;
        },
        monthOptions(sel) {
            let html = `<option value="">${t('dr.all')}</option>`;
            for (let m = 1; m <= 12; m++) {
                const mm = String(m).padStart(2, '0');
                html += `<option value="${mm}" ${sel === mm ? 'selected' : ''}>${mm}</option>`;
            }
            return html;
        },
        writerOptions(sel) {
            const writers = (this.meta && this.meta.writers) || [];
            let html = `<option value="">${t('dr.all')}</option>` +
                writers.map(w => `<option value="${esc(w.user_id)}" ${sel === w.user_id ? 'selected' : ''}>${esc(w.user_id)} - ${esc(w.user_name || '')}</option>`).join('');
            return html;
        },
        deptOptions(sel) {
            const ds = (this.meta && this.meta.departments) || [];
            return `<option value="">${t('dr.all')}</option>` +
                ds.map(d => `<option value="${esc(d)}" ${sel === d ? 'selected' : ''}>${esc(tDept(d))}</option>`).join('');
        },

        // ============ 列表视图 ============
        async loadMeta(force = false) {
            if (!force && this.meta) return;
            const res = await API.get('/api/daily-report/meta');
            this.meta = res.data;
            this.me = res.data.me;
            if (!this.filters.year) this.filters.year = State.year();
        },

        renderList() {
            this.view = 'list';
            this.destroyCharts();
            const mgr = !!(this.me && this.me.isManager);
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label>${t('dr.year')}：<select id="drfYear">${this.yearOptions(this.filters.year)}</select></label>
                        <label>${t('dr.month')}：<select id="drfMonth">${this.monthOptions(this.filters.month)}</select></label>
                        ${mgr ? `<label>${t('dr.depart')}：<select id="drfDept">${this.deptOptions(this.filters.depart_id)}</select></label>
                                 <label>${t('dr.writer')}：<select id="drfUser">${this.writerOptions(this.filters.user_id)}</select></label>` : ''}
                        <label>${t('dr.date_from')}：<input type="date" id="drfFrom" value="${this.filters.date_from}"></label>
                        <label>${t('dr.date_to')}：<input type="date" id="drfTo" value="${this.filters.date_to}"></label>
                        <label>${t('dr.status')}：<select id="drfStatus">
                            <option value="">${t('dr.all')}</option>
                            <option value="USE" ${this.filters.status1 === 'USE' ? 'selected' : ''}>${t('dr.status.use')}</option>
                            <option value="NOUSE" ${this.filters.status1 === 'NOUSE' ? 'selected' : ''}>${t('dr.status.nouse')}</option>
                        </select></label>
                        <button class="btn btn-primary" onclick="DRApp.applyFilter()">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" onclick="DRApp.showHelp()">📖 ${t('dr.btn.guide')}</button>
                    </div>
                    <div class="toolbar" style="flex-wrap:wrap;gap:8px;margin-top:6px;">
                        <button class="btn btn-success" onclick="DRApp.openForm()">➕ ${t('dr.btn.add')}</button>
                        <button class="btn" onclick="DRApp.openAnalysis('time')">📊 ${t('dr.btn.an_time')}</button>
                        <button class="btn" onclick="DRApp.openAnalysis('client')">🧩 ${t('dr.btn.an_client')}</button>
                        <button class="btn" onclick="DRApp.openAnalysis('wheel')">☸️ ${t('dr.btn.an_wheel')}</button>
                        ${mgr ? `<button class="btn" style="background:#8e44ad;color:#fff;" onclick="DRApp.openSignoff()">📝 ${t('dr.sign.title')}</button>
                                 <button class="btn" style="background:#5d6d7e;color:#fff;" onclick="DRApp.openAudit()">📜 ${t('dr.audit.title')}</button>
                                 <button class="btn" style="background:#1a5276;color:#fff;" onclick="DRApp.openTimeliness()">📊 ${t('dr.tl.title')}</button>
                                 <button class="btn" style="background:#117a65;color:#fff;" onclick="DRApp.openSummary()">📋 ${t('dr.sum.title')}</button>
                                 <button class="btn" style="background:#b9770e;color:#fff;" onclick="DRApp.openTargets()">🎯 ${t('dr.tgt.title')}</button>
                                 <button class="btn" style="background:#1b4f72;color:#fff;" onclick="DRApp.openDashboard()">📈 ${t('dr.eff.title')}</button>
                                 <button class="btn" style="background:#6c3483;color:#fff;" onclick="DRApp.openForecast()">🔮 ${t('dr.fc.title')}</button>
                                 <button class="btn" style="background:#78281f;color:#fff;" onclick="DRApp.openMgmtReport()">📑 ${t('dr.mbr.title')}</button>
                                 <button class="btn" style="background:#7d6608;color:#fff;" onclick="DRApp.openAnnualReview()">🏆 ${t('dr.ar.title')}</button>` : ''}
                        <span style="margin-left:auto;color:#7f8c8d;font-size:0.9em;" id="drTotal"></span>
                    </div>
                    <div id="drTable">${t('loading')}</div>
                    <div class="toolbar" id="drPager" style="justify-content:flex-end;gap:8px;"></div>
                </div>`;
            this.loadList();
        },

        applyFilter() {
            this.filters.year = document.getElementById('drfYear').value;
            this.filters.month = document.getElementById('drfMonth').value;
            const de = document.getElementById('drfDept'), us = document.getElementById('drfUser');
            this.filters.depart_id = de ? de.value : '';
            this.filters.user_id = us ? us.value : '';
            this.filters.date_from = document.getElementById('drfFrom').value;
            this.filters.date_to = document.getElementById('drfTo').value;
            this.filters.status1 = document.getElementById('drfStatus').value;
            this.filters.page = 1;
            this.loadList();
        },

        async loadList() {
            const el = document.getElementById('drTable');
            if (!el) return;
            try {
                const f = this.filters;
                const qs = new URLSearchParams({ bu_no: State.bu_no, page: f.page, pageSize: f.pageSize });
                if (f.year) qs.set('year', f.year);
                if (f.month) qs.set('month', f.month);
                if (f.depart_id) qs.set('depart_id', f.depart_id);
                if (f.user_id) qs.set('user_id', f.user_id);
                if (f.date_from) qs.set('date_from', f.date_from);
                if (f.date_to) qs.set('date_to', f.date_to);
                if (f.status1) qs.set('status1', f.status1);

                const res = await API.get('/api/daily-report?' + qs.toString());
                this.list = res.data.list;
                this.total = res.data.total;
                f.page = res.data.page; f.pageSize = res.data.pageSize;
                this.renderTable();
                this.renderPager();
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c">${t('dr.msg.load_fail')}: ${e.message}</p>`;
            }
        },

        renderTable() {
            const el = document.getElementById('drTable');
            const tot = document.getElementById('drTotal');
            if (tot) tot.textContent = t('dr.page_total').replace('{n}', this.total);
            if (this.list.length === 0) { el.innerHTML = UI.empty('📝', t('dr.empty')); return; }
            el.innerHTML = `<table class="data-table">
                <thead><tr>
                    <th>${t('dr.col.seq')}</th><th>${t('dr.col.date')}</th><th>${t('dr.col.hours')}</th>
                    <th>${t('dr.col.work')}</th><th>${t('dr.col.delay')}</th>
                    <th>${t('dr.col.unresolved')}</th><th>${t('dr.col.writer')}</th>
                    <th>${t('dr.col.action')}</th>
                </tr></thead>
                <tbody>${this.list.map((r, i) => {
                    const uid = esc(r.user_id || '');
                    const uname = esc(r.user_name || r.user_id || '');
                    const yearMonth = (r.report_date || '').slice(0, 7).split('-');
                    const year = yearMonth[0] || '';
                    const month = yearMonth[1] || '';
                    const hasDelay = !!r.projects1;
                    const hasUnres = !!r.projects2;
                    const cellClickCls = 'dr-cell-jump';
                    const delayTdCls = 'max-width:180px;color:#e67e22;' + (hasDelay ? 'cursor:pointer;text-decoration:underline;' : '');
                    const unresTdCls = 'max-width:180px;color:#e74c3c;' + (hasUnres ? 'cursor:pointer;text-decoration:underline;' : '');
                    const tdAttrs = (kind) => {
                        const has = kind === 'delay' ? hasDelay : hasUnres;
                        return has ? `class="${cellClickCls}" data-jump-kind="${kind}" data-jump-uid="${uid}" data-jump-uname="${uname}" data-jump-year="${year}" data-jump-month="${month}"` : '';
                    };
                    return `
                    <tr${Number(r.locked) ? ' style="background:#fdf6e3;"' : ''}>
                        <td>${(this.filters.page - 1) * this.filters.pageSize + i + 1}</td>
                        <td>${esc(r.report_date)}${Number(r.locked) ? ' <span title="' + t('dr.sign.locked_tip') + '">🔒</span>' : ''}</td>
                        <td class="num">${UI.fmt(r.total_hours)}</td>
                        <td style="max-width:280px;" title="${esc(r.work_text || '')}">${esc(r.work_text || '-')}</td>
                        <td style="${delayTdCls}" ${tdAttrs('delay')}>${hasDelay ? esc(r.projects1) : '-'}</td>
                        <td style="${unresTdCls}" ${tdAttrs('unres')}>${hasUnres ? esc(r.projects2) : '-'}</td>
                        <td>${uname}</td>
                        <td>
                            <button class="btn btn-sm btn-info" title="${t('edit')}" data-edit-id="${Number(r.id) || 0}" data-edit-date="${esc(r.report_date)}">✏️</button>
                            ${Number(r.locked) ? '' : `<button class="btn btn-danger btn-sm" data-del-id="${Number(r.id) || 0}">🗑</button>`}
                        </td>
                    </tr>`;
                }).join('')}</tbody>
            </table>`;
            // 编辑 / 删除事件 + 延误/未解单元格跳转（委托）
            el.querySelectorAll('button[data-edit-id]').forEach(btn => {
                btn.addEventListener('click', () => this.edit(Number(btn.dataset.editId), btn.dataset.editDate));
            });
            el.querySelectorAll('button[data-del-id]').forEach(btn => {
                btn.addEventListener('click', () => this.del(Number(btn.dataset.delId)));
            });
            el.querySelectorAll('td.dr-cell-jump').forEach(td => {
                td.style.cursor = 'pointer';
                td.title = t('dr.jump_to_unfinished') || '';
                td.addEventListener('click', () => {
                    navigate('dailyReportUnfinished', {
                        autoDetail: {
                            user_id: td.dataset.jumpUid,
                            user_name: td.dataset.jumpUname,
                            year: Number(td.dataset.jumpYear),
                            month: td.dataset.jumpMonth
                        }
                    });
                });
            });
        },

        renderPager() {
            const pg = document.getElementById('drPager');
            if (!pg) return;
            const pages = Math.max(1, Math.ceil(this.total / this.filters.pageSize));
            const p = this.filters.page;
            pg.innerHTML = `
                <button class="btn btn-sm" ${p <= 1 ? 'disabled' : ''} onclick="DRApp.goPage(1)">⏮</button>
                <button class="btn btn-sm" ${p <= 1 ? 'disabled' : ''} onclick="DRApp.goPage(${p - 1})">◀</button>
                <span>${p} / ${pages}</span>
                <button class="btn btn-sm" ${p >= pages ? 'disabled' : ''} onclick="DRApp.goPage(${p + 1})">▶</button>
                <button class="btn btn-sm" ${p >= pages ? 'disabled' : ''} onclick="DRApp.goPage(${pages})">⏭</button>`;
        },
        goPage(p) { this.filters.page = p; this.loadList(); },

        async del(id) {
            if (!confirm(t('dr.msg.del_confirm'))) return;
            try {
                await API.del('/api/daily-report/' + id);
                UI.toast(t('dr.msg.deleted'), 'success');
                this.loadList();
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        // ============ 表单视图 ============
        async openForm() {
            this.view = 'form';
            this.destroyCharts();
            // 強制刷新 meta：新增/修改後往來對象可能變動；客戶/專案 listbox 依賴最新
            await this.loadMeta(true);
            this.formRows = [{ projects: '', from_time: '08:00', to_time: '08:30', wk_type: '日常工作', client_id: '', items_id: '' }];
            this.renderForm(this.todayStr(), null);
        },

        renderForm(dateStr, loaded, signLock) {
            this._formSignLock = signLock || null;
            const sl = !!signLock;
            const windowLocked = Math.abs(this.daysFromToday(dateStr)) > 7;
            const clients = (this.meta.clients || []).map(x => `<option value="${esc(x)}">`).join('');
            const projMap = this.meta.projectIdName || {};
            const items = (this.meta.items || []).map(x => {
                const pn = projMap[x];
                const label = pn ? `${esc(x)} · ${esc(pn)}` : esc(x);
                return `<option value="${esc(x)}">${label}</option>`;
            }).join('');
            const lockBanner = sl ? `
                    <div style="background:#fdf2e3;border:1px solid #e67e22;color:#a04000;padding:10px 14px;border-radius:8px;margin-bottom:10px;">
                        🔒 <b>${t('dr.sign.form_banner')}</b>
                        ${signLock.locked_by_name ? '　' + t('dr.sign.locked_by') + '：' + esc(signLock.locked_by_name) : ''}
                        ${signLock.locked_time ? '　' + t('dr.sign.locked_time') + '：' + esc(String(signLock.locked_time).replace('T', ' ').slice(0, 16)) : ''}
                        <div style="font-size:0.9em;margin-top:2px;">${t('dr.sign.form_banner_hint')}</div>
                    </div>` : '';
            this.c.innerHTML = `
                <div class="card">
                    ${lockBanner}
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.form.report_date')}：</b><input type="date" id="drFormDate" value="${dateStr}" ${sl ? 'disabled' : 'onchange="DRApp.onDateChange()"'}></label>
                        ${sl ? '' : `<button class="btn" onclick="DRApp.showGuide()">📖 ${t('dr.btn.guide')}</button>`}
                        <span id="drFormHint" style="color:#e67e22;font-size:0.9em;"></span>
                    </div>

                    <h3 style="margin:14px 0 8px;">${t('dr.form.detail_title')}</h3>
                    <table class="data-table">
                        <thead><tr>
                            <th style="width:50px;">${t('dr.col.seq')}</th>
                            <th>${t('dr.col.project')}</th>
                            <th style="width:110px;">${t('dr.col.from')}</th>
                            <th style="width:110px;">${t('dr.col.to')}</th>
                            <th style="width:140px;">${t('dr.col.wk_type')}</th>
                            <th style="width:80px;">${t('dr.col.hours')}</th>
                            <th style="width:140px;">${t('dr.col.client')}</th>
                            <th style="width:140px;">${t('dr.col.items')}</th>
                            <th style="width:60px;"></th>
                        </tr></thead>
                        <tbody id="drFormRows"></tbody>
                    </table>
                    <div class="toolbar" style="margin-top:8px;">
                        ${sl ? '' : `<button class="btn btn-sm" onclick="DRApp.addRow()">➕ ${t('dr.btn.add_row')}</button>`}
                        <span style="margin-left:auto;font-weight:700;">${t('dr.form.total_hours')}：<span id="drFormTotal">0.00</span> ${t('dr.axis.hours')}</span>
                    </div>

                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px;">
                        <div>
                            <label><b>${t('dr.form.delay_today')}</b></label>
                            <textarea id="drFormP1" rows="8" style="width:100%;margin-top:4px;min-height:160px;" placeholder="${(!sl && windowLocked) ? t('dr.form.lock_hint') : ''}" ${(sl || windowLocked) ? 'disabled' : ''}>${loaded ? esc(loaded.projects1 || '') : ''}</textarea>
                        </div>
                        <div>
                            <label><b>${t('dr.form.unresolved_now')}</b></label>
                            <textarea id="drFormP2" rows="8" style="width:100%;margin-top:4px;min-height:160px;" placeholder="${(!sl && windowLocked) ? t('dr.form.lock_hint') : ''}" ${(sl || windowLocked) ? 'disabled' : ''}>${loaded ? esc(loaded.projects2 || '') : ''}</textarea>
                        </div>
                    </div>
                    ${(!sl && windowLocked) ? `<div style="color:#e67e22;margin-top:8px;">⚠️ ${t('dr.form.lock_hint')}</div>` : ''}

                    <div class="toolbar" style="margin-top:14px;">
                        ${sl ? '' : `<button class="btn btn-primary" id="drSaveBtn" onclick="DRApp.save()">💾 ${t('save')}</button>`}
                        <button class="btn" data-keep="1" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <datalist id="drClientList">${clients}</datalist>
                    <datalist id="drItemsList">${items}</datalist>
                </div>`;
            this.refreshRows();
        },

        daysFromToday(dateStr) {
            const t0 = new Date(dateStr + 'T00:00:00');
            const n = new Date();
            const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
            return Math.round((t0 - today) / 86400000);
        },

        onDateChange() {
            const dateStr = document.getElementById('drFormDate').value;
            if (!dateStr) return;
            // 切换日期：尝试载入该日本人已有日报
            this.loadExisting(dateStr);
        },

        async loadExisting(dateStr) {
            // 以本人身份查该日日报（员工后端强制本人；经理显式传自己）
            const qs = new URLSearchParams({
                bu_no: State.bu_no, date_from: dateStr, date_to: dateStr, page: 1, pageSize: 1
            });
            if (this.me && this.me.isManager) qs.set('user_id', this.me.user_id);
            try {
                const res = await API.get('/api/daily-report?' + qs.toString());
                const row = (res.data.list || [])[0];
                if (!row) {
                    // 当天无日报：查本人当月签核锁，锁定则禁止新增
                    const ym = dateStr.slice(0, 7);
                    const lres = await API.get('/api/daily-report/locks?bu_no=' + encodeURIComponent(State.bu_no) +
                        '&YYYY_MM=' + encodeURIComponent(ym) + '&user_id=' + encodeURIComponent(this.me ? this.me.user_id : ''));
                    const lrow = (lres.data || [])[0];
                    const signLock = lrow && lrow.locked
                        ? { locked_by: lrow.locked_by, locked_by_name: lrow.locked_by_name, locked_time: lrow.locked_time }
                        : null;
                    this.formRows = [{ projects: '', from_time: '08:00', to_time: '08:30', wk_type: '日常工作', client_id: '', items_id: '' }];
                    this.renderForm(dateStr, null, signLock);
                    const hint = document.getElementById('drFormHint');
                    if (hint) hint.textContent = '';
                    return;
                }
                const got = await API.get('/api/daily-report/' + row.id);
                const m = got.data.master;
                this.formRows = got.data.details.map(d => ({
                    projects: d.projects || '', from_time: d.from_time || '', to_time: d.to_time || '',
                    wk_type: d.wk_type || '日常工作', client_id: d.client_id || '', items_id: d.items_id || ''
                }));
                this.renderForm(dateStr, m, got.data.lock);
                const hint = document.getElementById('drFormHint');
                if (hint) hint.textContent = 'ID #' + m.id;
            } catch (e) {
                UI.toast(e.message, 'error');
            }
        },

        readRowsFromDom() {
            const trs = document.querySelectorAll('#drFormRows tr.dr-row');
            const rows = [];
            trs.forEach(tr => {
                rows.push({
                    projects: tr.querySelector('.dr-f-project').value.trim(),
                    from_time: this.snapHalf(tr.querySelector('.dr-f-from').value),
                    to_time: this.snapHalf(tr.querySelector('.dr-f-to').value),
                    wk_type: tr.querySelector('.dr-f-wk').value,
                    client_id: tr.querySelector('.dr-f-client').value.trim(),
                    items_id: tr.querySelector('.dr-f-items').value.trim()
                });
            });
            return rows;
        },

        // 时间分钟强制对齐到 00/30（手动键入时纠偏）
        snapHalf(value) {
            const m = /^(\d{1,2}):(\d{2})$/.exec((value || '').trim());
            if (!m) return value || '';
            const hh = Number(m[1]);
            const mm = Number(m[2]);
            const snapped = mm < 15 ? 0 : mm < 45 ? 30 : 60;
            const h = snapped === 60 ? (hh + 1) % 24 : hh;
            const mi = snapped === 60 ? 0 : snapped;
            return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
        },

        // 可选时间点：08:00 ~ 23:30，每半小时一个（分钟只有 00/30）
        timeSlots() {
            const list = [];
            for (let h = 8; h <= 23; h++) {
                list.push(String(h).padStart(2, '0') + ':00');
                if (h < 23) list.push(String(h).padStart(2, '0') + ':30');
            }
            list.push('23:30');
            return list;
        },

        // 渲染时间下拉（替代原生 input[type=time]，确保分钟只能选 00/30）
        timeSelect(cls, cur, disabled) {
            const dis = disabled ? ' disabled' : '';
            const slots = this.timeSlots();
            let extra = '';
            if (!cur) {
                extra = '<option value="" selected>--:--</option>';
            } else if (!slots.includes(cur)) {
                // 历史异常值兜底：保留原值选项，避免下拉空白
                extra = '<option value="' + esc(cur) + '" selected>' + esc(cur) + '</option>';
            }
            const opts = slots.map(v =>
                `<option value="${v}" ${v === cur ? 'selected' : ''}>${v}</option>`).join('');
            return `<select class="${cls}" style="width:95px;min-height:48px;"${dis} onchange="DRApp.syncRowTimes()">${extra}${opts}</select>`;
        },

        syncRowTimes() {
            // 先把 from/to 分钟对齐到 00/30 并回写，防止手动键入非半点值
            document.querySelectorAll('#drFormRows tr.dr-row').forEach(tr => {
                const f = tr.querySelector('.dr-f-from');
                const to = tr.querySelector('.dr-f-to');
                if (f) { const v = this.snapHalf(f.value); if (v !== f.value) f.value = v; }
                if (to) { const v = this.snapHalf(to.value); if (v !== to.value) to.value = v; }
            });
            // 时间变更后重算各行小时与合计
            this.formRows = this.readRowsFromDom();
            const trs = document.querySelectorAll('#drFormRows tr.dr-row');
            let total = 0;
            trs.forEach((tr, i) => {
                const r = this.formRows[i];
                const h = this.calcHours(r.from_time, r.to_time);
                tr.querySelector('.dr-f-hours').textContent = h === null ? '-' : UI.fmt(h);
                if (h !== null) total += h;
            });
            const tot = document.getElementById('drFormTotal');
            if (tot) tot.textContent = UI.fmt(Math.round(total * 100) / 100);
        },

        calcHours(from, to) {
            const re = /^([01]\d|2[0-3]):[0-5]\d$/;
            if (!re.test(from || '') || !re.test(to || '')) return null;
            const [fh, fm] = from.split(':').map(Number);
            const [th, tm] = to.split(':').map(Number);
            const mins = (th * 60 + tm) - (fh * 60 + fm);
            if (mins <= 0) return null;
            return Math.round(mins / 60 * 100) / 100;
        },

        addRow() {
            this.formRows = this.readRowsFromDom();
            // 自动沿用上一行结束时间作为新行开始，预设 30 分钟（不超过 23:30）
            let nf = '', nt = '';
            const last = this.formRows[this.formRows.length - 1];
            if (last && /^([01]\d|2[0-3]):[0-5]\d$/.test(last.to_time || '')) {
                const [h, m] = last.to_time.split(':').map(Number);
                const endMin = h * 60 + m + 30;
                if (endMin <= 23 * 60 + 30) {
                    nf = last.to_time;
                    nt = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
                }
            }
            if (!nf) { nf = '08:00'; nt = '08:30'; }
            this.formRows.push({ projects: '', from_time: nf, to_time: nt, wk_type: '日常工作', client_id: '', items_id: '' });
            this.refreshRows();
        },
        delRow(btn) {
            this.formRows = this.readRowsFromDom();
            const idx = Number(btn.closest('tr').dataset.idx);
            this.formRows.splice(idx, 1);
            if (this.formRows.length === 0) this.formRows.push({ projects: '', from_time: '', to_time: '', wk_type: '日常工作', client_id: '', items_id: '' });
            this.refreshRows();
        },

        refreshRows() {
            const tb = document.getElementById('drFormRows');
            if (!tb) return;
            const wks = (this.meta.wk_types || ['日常工作']);
            const ro = !!this._formSignLock;
            const dis = ro ? ' disabled' : '';
            tb.innerHTML = this.formRows.map((r, i) => `
                <tr class="dr-row" data-idx="${i}">
                    <td>${i + 1}</td>
                    <td><input class="dr-f-project" style="width:100%;min-width:200px;min-height:48px;" value="${esc(r.projects || '')}"${dis}></td>
                    <td>${this.timeSelect('dr-f-from', r.from_time || '', ro)}</td>
                    <td>${this.timeSelect('dr-f-to', r.to_time || '', ro)}</td>
                    <td><select class="dr-f-wk" style="min-height:48px;"${dis}>${wks.map(w => `<option value="${esc(w)}" ${r.wk_type === w ? 'selected' : ''}>${this.wkLabel(w)}</option>`).join('')}</select></td>
                    <td class="num dr-f-hours" style="min-height:48px;">-</td>
                    <td><input class="dr-f-client" style="width:125px;min-height:48px;" list="drClientList" value="${esc(r.client_id || '')}"${dis}></td>
                    <td><input class="dr-f-items" style="width:125px;min-height:48px;" list="drItemsList" value="${esc(r.items_id || '')}"${dis}></td>
                    <td>${ro ? '' : `<button class="btn btn-danger btn-sm" onclick="DRApp.delRow(this)">✕</button>`}</td>
                </tr>`).join('');
            this.syncRowTimes();
        },

        async save() {
            if (this._saving) return; // 防重复提交（双击竞态）
            const dateStr = document.getElementById('drFormDate').value;
            if (!dateStr) { UI.toast(t('dr.msg.date_required'), 'error'); return; }
            const rows = this.readRowsFromDom();
            if (rows.length === 0) { UI.toast(t('dr.msg.detail_required'), 'error'); return; }
            for (const r of rows) {
                if (!r.projects) { UI.toast(t('dr.msg.project_required'), 'error'); return; }
                const h = this.calcHours(r.from_time, r.to_time);
                if (h === null) { UI.toast(t('dr.msg.time_invalid'), 'error'); return; }
                const [fh] = r.from_time.split(':').map(Number);
                const [th, tm] = r.to_time.split(':').map(Number);
                if (fh < 8 || th * 60 + tm > 23 * 60 + 30) { UI.toast(t('dr.msg.time_invalid'), 'error'); return; }
                // 每笔工作时间必须 ≥ 30 分钟，否则阻止保存
                if (h < 0.5) { UI.toast(t('dr.msg.under_30min'), 'error'); return; }
            }

            const body = {
                bu_no: State.bu_no,
                report_date: dateStr,
                projects1: document.getElementById('drFormP1').value.trim(),
                projects2: document.getElementById('drFormP2').value.trim(),
                details: rows
            };
            const btn = document.getElementById('drSaveBtn');
            this._saving = true;
            if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
            try {
                const res = await API.post('/api/daily-report', body);
                UI.toast(res.message || t('dr.msg.saved'), 'success');
                this.back();
            } catch (e) { UI.toast(e.message, 'error'); }
            finally {
                this._saving = false;
                if (btn) { btn.disabled = false; btn.style.opacity = ''; }
            }
        },

        back() { this.renderList(); },

        async edit(id, reportDate) {
            this.view = 'form';
            this.destroyCharts();
            const got = await API.get('/api/daily-report/' + id);
            if (!got || !got.data) return;
            const m = got.data.master;
            this.formRows = got.data.details.map(d => ({
                projects: d.projects || '', from_time: d.from_time || '', to_time: d.to_time || '',
                wk_type: d.wk_type || '日常工作', client_id: d.client_id || '', items_id: d.items_id || ''
            }));
            this.renderForm(reportDate || m.report_date, m, got.data.lock);
            const hint = document.getElementById('drFormHint');
            if (hint) hint.textContent = 'ID #' + m.id;
        },

        // 全功能操作说明（列表页工具栏入口）
        showHelp() {
            const HL = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] ?? zh);
            const S = (icon, title, body) => `<div style="margin-bottom:13px;"><div style="font-weight:700;color:#1a5276;">${icon} ${title}</div><div style="line-height:1.85;margin-top:2px;">${body}</div></div>`;
            const U = (a) => `<ul style="margin:4px 0 0 18px;">${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
            const html = `
                ${S('🗂️', HL('1. 查询与列表', '1. 查詢與列表', '1. Query & list'), U([
                    HL('筛选：年度、月份、部门、撰写人、日期区间、状态（USE 计入人效 / NOUSE 不计入）。',
                        '篩選：年度、月份、部門、撰寫人、日期區間、狀態（USE 計入人效 / NOUSE 不計入）。',
                        'Filters: year, month, department, writer, date range, status (USE = counted in efficiency, NOUSE = excluded).'),
                    HL('点「查询」刷新；列表按日期倒序，右上显示总笔数与分页。',
                        '點「查詢」刷新；列表按日期倒序，右上顯示總筆數與分頁。',
                        'Click Query to refresh. Rows are sorted by date (newest first); total count and paging are shown.'),
                    HL('每行「✏️」编辑、「🗑」删除；已锁定的记录不可删除。',
                        '每行「✏️」編輯、「🗑」刪除；已鎖定的記錄不可刪除。',
                        'Use ✏️ to edit and 🗑 to delete. Locked rows cannot be deleted.')
                ]))}
                ${S('➕', HL('2. 新增 / 编辑日报', '2. 新增 / 編輯日報', '2. Add / edit a report'), U([
                    HL('选择日期后，可添加多条工时明细：项目、起止时间、工作类型、时数、客户、事项。',
                        '選擇日期後，可新增多筆工時明細：專案、起止時間、工作類型、時數、客戶、事項。',
                        'Pick a date, then add detail rows: project, from–to time, work type, hours, client, items.'),
                    HL('时数按 0.25 小时为单位；底部自动合计总工时。',
                        '時數以 0.25 小時為單位；底部自動合計總工時。',
                        'Hours use 0.25-hour increments; total hours are summed automatically.'),
                    HL('另填「当日【延误】事情」与「目前【仍未解决】问题」，点「保存」提交。',
                        '另填「當日【延誤】事情」與「目前【仍未解決】問題」，點「保存」提交。',
                        'Fill in "Delayed today" and "Still unresolved", then click Save.'),
                    HL('表单内「📖 操作说明」含工时填写规则与错误示例。',
                        '表單內「📖 操作說明」含工時填寫規則與錯誤範例。',
                        'The in-form "📖 Instructions" explains hour-entry rules and common mistakes.')
                ]))}
                ${S('📊', HL('3. 时间分类 / 客户类别 / 生命平衡轮', '3. 時間分類 / 客戶類別 / 生命平衡輪', '3. Time / client / life-wheel analysis'), U([
                    HL('时间分类：按工作类型统计工时占比，识别时间投向。',
                        '時間分類：依工作類型統計工時佔比，辨識時間投向。',
                        'Time split: hours by work type, showing where time is spent.'),
                    HL('客户类别：按客户/项目统计投入工时，用于评估服务成本。',
                        '客戶類別：依客戶/專案統計投入工時，用於評估服務成本。',
                        'Client split: hours by client/project, useful for service-cost review.'),
                    HL('生命平衡轮：把工作类型映射到八大领域，检视工作与生活平衡。',
                        '生命平衡輪：將工作類型映射到八大領域，檢視工作與生活平衡。',
                        'Life wheel: maps work types to eight life domains to check balance.')
                ]))}
                ${S('📝', HL('4. 签核锁定', '4. 簽核鎖定', '4. Sign-off & lock'), U([
                    HL('选择年月后查询，勾选人员点「锁定勾选」或点「全部锁定」。',
                        '選擇年月後查詢，勾選人員點「鎖定勾選」或點「全部鎖定」。',
                        'Select year/month, then lock selected people or all people.'),
                    HL('锁定后该月日报不可新增、编辑、删除；解锁后恢复。',
                        '鎖定後該月日報不可新增、編輯、刪除；解鎖後恢復。',
                        'Locked months become read-only (no add/edit/delete) until unlocked.')
                ]))}
                ${S('📜', HL('5. 审计日志', '5. 稽核日誌', '5. Audit log'), U([
                    HL('查看日报的新增、修改、删除记录，含操作人、时间与字段变更。',
                        '查看日報的新增、修改、刪除記錄，含操作人、時間與欄位變更。',
                        'Shows create/update/delete events with operator, time and field changes.')
                ]))}
                ${S('⏱️', HL('6. 提交及时率', '6. 提交及時率', '6. Submission timeliness'), U([
                    HL('按月统计每人是否按时提交日报，用于考勤与纪律管理。',
                        '按月統計每人是否按時提交日報，用於考勤與紀律管理。',
                        'Monthly view of who submitted reports on time, for discipline and attendance.')
                ]))}
                ${S('📋', HL('7. 月度绩效汇总', '7. 月度績效彙總', '7. Monthly performance summary'), U([
                    HL('按月汇总每人的总工时、明细笔数与绩效数据，可导出。',
                        '按月彙總每人的總工時、明細筆數與績效數據，可匯出。',
                        'Monthly totals per person (hours, detail count, performance), exportable.')
                ]))}
                ${S('🎯', HL('8. 目标设定', '8. 目標設定', '8. Target setting'), U([
                    HL('阈值模式：设定每人每月最低工时等门槛。',
                        '閾值模式：設定每人每月最低工時等門檻。',
                        'Threshold mode: set minimum monthly hours per person.'),
                    HL('OKR 模式：设定目标与关键结果，并维护多人的 OKR。',
                        'OKR 模式：設定目標與關鍵結果，並維護多人的 OKR。',
                        'OKR mode: define objectives and key results for multiple people.')
                ]))}
                ${S('📈', HL('9. 人效仪表盘', '9. 人效儀表板', '9. Efficiency dashboard'), U([
                    HL('按月查看人效指标、部门对比与趋势。',
                        '按月查看人效指標、部門對比與趨勢。',
                        'Monthly efficiency metrics, department comparison and trends.')
                ]))}
                ${S('🔮', HL('10. 趋势预测', '10. 趨勢預測', '10. Forecast'), U([
                    HL('选择目标月份、范围（部门/公司）、指标与算法（WMA+线性回归）进行预测。',
                        '選擇目標月份、範圍（部門/公司）、指標與演算法（WMA+線性回歸）進行預測。',
                        'Choose target month, scope, metric and algorithm (WMA + linear regression).')
                ]))}
                ${S('📑', HL('11. 月度经营+人效报告', '11. 月度經營+人效報告', '11. Monthly ops + efficiency report'), U([
                    HL('按月生成经营与人效合并报告，可预览与导出。',
                        '按月生成經營與人效合併報告，可預覽與匯出。',
                        'Generates a combined operations and efficiency report for the month, preview and export.')
                ]))}
                ${S('🏆', HL('12. 年度绩效', '12. 年度績效', '12. Annual review'), U([
                    HL('按年度、评级（S/A/B/C）、部门查询年度绩效结果。',
                        '按年度、評級（S/A/B/C）、部門查詢年度績效結果。',
                        'Query annual results by year, grade (S/A/B/C) and department.')
                ]))}
                ${S('⚙️', HL('13. 状态与权限', '13. 狀態與權限', '13. Status & permissions'), U([
                    HL('USE / NOUSE 决定该笔日报是否计入人效统计。',
                        'USE / NOUSE 決定該筆日報是否計入人效統計。',
                        'USE / NOUSE determines whether a report counts toward efficiency.'),
                    HL('部门、撰写人、签核、审计等管理按钮仅主管可见。',
                        '部門、撰寫人、簽核、稽核等管理按鈕僅主管可見。',
                        'Department, writer, sign-off and audit controls are manager-only.')
                ]))}
                <div style="margin-top:6px;padding:8px 10px;background:#fdf2e9;border-left:3px solid #e67e22;">
                    ${HL('提示：所有统计按「状态 USE + 未锁定」口径计算；若数字异常，先确认是否有 NOUSE 或锁定记录。',
                        '提示：所有統計按「狀態 USE + 未鎖定」口徑計算；若數字異常，先確認是否有 NOUSE 或鎖定記錄。',
                        'Tip: all statistics use USE + unlocked records. If numbers look off, check for NOUSE or locked rows first.')}
                </div>`;
            UI.modal(`📖 ${t('dr.btn.guide')}`, `<div style="max-height:68vh;overflow:auto;font-size:0.94em;">${html}</div>`);
        },

        showGuide() {
            UI.modal(`📖 ${t('dr.guide.title')}`, `
                <div style="line-height:1.8;margin-bottom:12px;">${t('dr.guide.unit_rule')}</div>
                <div style="font-weight:700;color:#e74c3c;">${t('dr.guide.wrong')}</div>
                <table class="data-table" style="margin:6px 0 12px;">
                    <thead><tr><th>${t('dr.col.from')}~${t('dr.col.to')}</th><th>${t('dr.col.project')}</th><th>${t('dr.col.hours')}</th></tr></thead>
                    <tbody><tr><td>08:00 ~ 08:15</td>
                        <td>${t('dr.guide.example_tasks')}</td><td class="num">0.25</td></tr></tbody>
                </table>
                <div style="font-weight:700;color:#27ae60;">${t('dr.guide.right')}</div>
                <table class="data-table" style="margin:6px 0 0;">
                    <thead><tr><th>${t('dr.col.from')}~${t('dr.col.to')}</th><th>${t('dr.col.project')}</th><th>${t('dr.col.hours')}</th></tr></thead>
                    <tbody>
                        <tr><td>08:00 ~ 08:30</td><td>a</td><td class="num">0.50</td></tr>
                        <tr><td>08:30 ~ 09:00</td><td>b</td><td class="num">0.50</td></tr>
                        <tr><td>09:00 ~ 09:30</td><td>c</td><td class="num">0.50</td></tr>
                    </tbody>
                </table>
            `, `<button class="btn btn-primary" onclick="UI.closeModal()">${t('confirm')}</button>`);
        },

        // ============ P1-① 提交及时率看板 ============
        openTimeliness() {
            this.view = 'timeliness';
            this.destroyCharts();
            const lf = this.currentListFilters();
            if (!this._tlYM) {
                this._tlYM = { year: lf.year, mm: lf.mm };
            }
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.tl.period')}：</b>
                            <select id="tlYear">${this.yearOptions(this._tlYM.year)}</select> /
                            <select id="tlMonth">${this.monthOptions(this._tlYM.mm)}</select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadTimeliness()">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="tlBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            this.loadTimeliness();
        },

        async loadTimeliness() {
            const el = document.getElementById('tlBody');
            if (!el) return;
            const y = document.getElementById('tlYear').value;
            const mm = document.getElementById('tlMonth').value;
            this._tlYM = { year: y, mm };
            const ym = y + '/' + mm;
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const res = await API.get('/api/daily-report/timeliness?bu_no=' + encodeURIComponent(State.bu_no) + '&YYYY_MM=' + encodeURIComponent(ym));
                const rows = res.data || [];
                if (rows.length === 0) { el.innerHTML = UI.empty('📭', t('dr.tl.empty')); return; }
                const rateColor = (r) => r >= 90 ? '#27ae60' : r >= 70 ? '#e67e22' : '#e74c3c';
                el.innerHTML = `<table class="data-table">
                    <thead><tr>
                        <th>${t('dr.tl.col.writer')}</th><th>${t('dr.tl.col.depart')}</th>
                        <th>${t('dr.tl.col.due')}</th><th>${t('dr.tl.col.submitted')}</th>
                        <th>${t('dr.tl.col.on_time')}</th><th>${t('dr.tl.col.late')}</th>
                        <th>${t('dr.tl.col.missing')}</th><th>${t('dr.tl.col.rate')}</th>
                    </tr></thead>
                    <tbody>${rows.map(r => `
                        <tr>
                            <td>${esc(r.user_id)} - ${esc(r.user_name || '')}</td>
                            <td>${esc(r.depart_id || '-')}</td>
                            <td class="num">${r.due}</td>
                            <td class="num">${r.submitted}</td>
                            <td class="num" style="color:#27ae60;">${r.on_time}</td>
                            <td class="num" style="color:${r.late ? '#e67e22' : ''};">${r.late}</td>
                            <td class="num" style="color:${r.missing ? '#e74c3c' : ''};">${r.missing}</td>
                            <td class="num" style="font-weight:700;color:${rateColor(r.rate)};">${r.rate}%</td>
                        </tr>`).join('')}
                    </tbody></table>`;
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`;
            }
        },

        // ============ P1-② 月度绩效自动汇总 ============
        openSummary() {
            this.view = 'summary';
            this.destroyCharts();
            const lf = this.currentListFilters();
            if (!this._sumYM) {
                this._sumYM = { year: lf.year, mm: lf.mm };
            }
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.sum.period')}：</b>
                            <select id="sumYear">${this.yearOptions(this._sumYM.year)}</select> /
                            <select id="sumMonth">${this.monthOptions(this._sumYM.mm)}</select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadSummary()">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="sumGrowth" style="margin-top:12px;"></div>
                    <div id="sumBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            this.loadSummary();
        },

        // 年度各月成長率與累計倍數圖（實際業績依 forecast_detail.actual_amt）
        async loadGrowthChart(year) {
            const el = document.getElementById('sumGrowth');
            if (!el) return;
            try {
                const res = await API.get(`/api/forecast/annual-growth?bu_no=${encodeURIComponent(State.bu_no)}&year=${encodeURIComponent(year)}`);
                const d = res.data || {};
                if (!d.has_data) { el.innerHTML = ''; return; }
                const barColor = '#02743B', lineColor = '#80C1FF';
                el.innerHTML = `
                    <div class="card" style="padding:16px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                            <b>📈 ${year} ${t('dr.sum.growth.title')}</b>
                            <span style="font-size:0.85em;color:#7f8c8d;">
                                <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${barColor};margin:0 4px 0 8px;"></span>${t('dr.sum.growth.rate')}
                                <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${lineColor};margin:0 4px 0 12px;"></span>${t('dr.sum.growth.factor')}
                            </span>
                        </div>
                        <div style="font-size:0.8em;color:#95a5a6;line-height:1.5;margin-bottom:6px;">
                            ${t('dr.sum.growth.note')}
                        </div>
                        <div style="position:relative;height:300px;"><canvas id="sumGrowthChart"></canvas></div>
                    </div>`;
                const canvas = document.getElementById('sumGrowthChart');
                if (!canvas) return;
                const chart = new Chart(canvas, {
                    data: {
                        labels: d.labels,
                        datasets: [
                            {
                                type: 'bar', label: t('dr.sum.growth.rate'),
                                data: d.growth, backgroundColor: barColor, borderRadius: 4,
                                barPercentage: 0.55, categoryPercentage: 0.7, yAxisID: 'y'
                            },
                            {
                                type: 'line', label: t('dr.sum.growth.factor'),
                                data: d.factor, borderColor: lineColor, backgroundColor: lineColor,
                                borderWidth: 2, pointRadius: 3, pointHoverRadius: 5,
                                pointBackgroundColor: lineColor, tension: 0.3, yAxisID: 'y1'
                            }
                        ]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false,
                        animation: { duration: 200 },
                        interaction: { mode: 'index', intersect: false },
                        plugins: {
                            legend: {
                                display: true,
                                position: 'top',
                                align: 'end',
                                labels: {
                                    usePointStyle: true,
                                    pointStyleWidth: 14,
                                    padding: 16,
                                    font: { size: 13, weight: '500' },
                                    color: '#2c3e50'
                                }
                            },
                            tooltip: {
                                callbacks: {
                                    label: (c) => {
                                        const v = c.parsed.y;
                                        if (v == null) return '';
                                        return c.datasetIndex === 0
                                            ? `${t('dr.sum.growth.rate')}: ${v > 0 ? '+' : ''}${v}%`
                                            : `${t('dr.sum.growth.factor')}: ${Number(v).toFixed(2)}×`;
                                    }
                                }
                            }
                        },
                        scales: {
                            x: { grid: { display: false }, ticks: { color: '#7f8c8d' } },
                            y: {
                                position: 'left', suggestedMin: -20, suggestedMax: 50,
                                grid: { color: 'rgba(0,0,0,0.06)' },
                                ticks: { color: '#7f8c8d', callback: (v) => v + '%' },
                                title: { display: true, text: t('dr.sum.growth.rate'), color: '#7f8c8d' }
                            },
                            y1: {
                                position: 'right', min: 0, suggestedMax: 4.5,
                                grid: { drawOnChartArea: false },
                                ticks: { color: '#7f8c8d', callback: (v) => v + '×' },
                                title: { display: true, text: t('dr.sum.growth.factor'), color: '#7f8c8d' }
                            }
                        }
                    }
                });
                this.charts.push(chart);
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`;
            }
        },

        async loadSummary() {
            const el = document.getElementById('sumBody');
            if (!el) return;
            const y = document.getElementById('sumYear').value;
            const mm = document.getElementById('sumMonth').value;
            this._sumYM = { year: y, mm };
            const qs = new URLSearchParams({ bu_no: State.bu_no });
            if (mm) qs.set('YYYY_MM', `${y}-${mm}`);
            else qs.set('year', y);   // 月份选"全部"时走全年汇总
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            this.destroyCharts();   // 防止换年份查询时 canvas 被旧图表占用
            this.loadGrowthChart(y);
            try {
                const res = await API.get('/api/daily-report/monthly-summary?' + qs.toString());
                const rows = res.data || [];
                const hasChart = document.getElementById('sumGrowth') && document.getElementById('sumGrowthChart');
                if (rows.length === 0) {
                    if (hasChart) {
                        // 图表有数据但日报表无数据：区分提示
                        el.innerHTML = `<div style="text-align:center;padding:24px;color:#7f8c8d;">
                            <div style="font-size:2em;margin-bottom:8px;">📭</div>
                            <div>${t('dr.sum.empty_daily')}</div>
                            <div style="font-size:0.85em;color:#95a5a6;margin-top:6px;">${t('dr.sum.empty_hint')}</div>
                        </div>`;
                    } else {
                        el.innerHTML = UI.empty('📭', t('dr.sum.empty'));
                    }
                    return;
                }
                const tgtBadge = (val, over) => {
                    if (val == null) return '-';
                    if (over != null && over > 0) return `<span style="color:#e74c3c;font-weight:700;">${val} (↑${over})</span>`;
                    return `<span style="color:#27ae60;">${val}</span>`;
                };
                const achieveColor = (v) => v == null ? '#7f8c8d' : v >= 100 ? '#27ae60' : v >= 80 ? '#e67e22' : '#e74c3c';
                el.innerHTML = `<table class="data-table" style="font-size:0.9em;">
                    <thead><tr>
                        <th>${t('dr.sum.col.writer')}</th><th>${t('dr.sum.col.depart')}</th>
                        <th>${t('dr.sum.col.days')}</th><th>${t('dr.sum.col.hours')}</th>
                        <th>${t('dr.sum.col.target_h')}</th><th>${t('dr.sum.col.achieve')}</th>
                        <th>${t('dr.sum.col.delays')}</th><th>${t('dr.sum.col.max_delays')}</th>
                        <th>${t('dr.sum.col.unresolved')}</th><th>${t('dr.sum.col.max_unsolved')}</th>
                        <th>${t('dr.sum.col.work_ratio')}</th><th>${t('dr.sum.col.min_work')}</th>
                        <th>${t('dr.sum.col.avg_h')}</th><th>🎯 ${t('dr.okr.progress')}</th>
                    </tr></thead>
                    <tbody>${rows.map(r => `
                        <tr>
                            <td>${esc(r.user_id)} - ${esc(r.user_name || '')}</td>
                            <td>${esc(r.depart_id || '-')}</td>
                            <td class="num">${r.report_days}</td>
                            <td class="num" style="font-weight:700;">${UI.fmt(r.total_hours)}</td>
                            <td class="num">${r.target_hours != null ? UI.fmt(r.target_hours) : '-'}</td>
                            <td class="num" style="font-weight:700;color:${achieveColor(r.hours_achieve)};">${r.hours_achieve != null ? r.hours_achieve + '%' : '-'}</td>
                            <td class="num" style="color:${r.delay_cnt ? '#e67e22' : ''};">${r.delay_cnt}</td>
                            <td class="num">${tgtBadge(r.max_delays, r.delay_over)}</td>
                            <td class="num" style="color:${r.unresolved_cnt ? '#e74c3c' : ''};">${r.unresolved_cnt}</td>
                            <td class="num">${tgtBadge(r.max_unresolved, r.unresolved_over)}</td>
                            <td class="num">${r.work_ratio}%</td>
                            <td class="num">${r.min_work_ratio != null ? r.min_work_ratio + '%' : '-'}</td>
                            <td class="num">${UI.fmt(r.avg_hours)}</td>
                            <td class="num" style="font-weight:700;color:${achieveColor(r.okr_progress)};" title="${esc(r.okr_objective || '')}">${r.okr_progress != null ? Math.round(r.okr_progress * 10) / 10 + '%' : '-'}</td>
                        </tr>`).join('')}
                    </tbody></table>`;
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`;
            }
        },

        // ============ P1-③ 目标设定与管理 ============
        openTargets() {
            this.view = 'targets';
            this.destroyCharts();
            const lf = this.currentListFilters();
            if (!this._tgtYM) {
                this._tgtYM = { year: lf.year, mm: lf.mm };
            }
            if (!this._tgtMode) this._tgtMode = 'threshold';
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <div style="display:inline-flex;border:1px solid #bdc3c7;border-radius:6px;overflow:hidden;">
                            <button id="modeThreshold" class="btn" style="border:none;border-radius:0;">📏 ${t('dr.okr.mode_threshold')}</button>
                            <button id="modeOkr" class="btn" style="border:none;border-radius:0;border-left:1px solid #bdc3c7;">🎯 ${t('dr.okr.mode_okr')}</button>
                        </div>
                        <label><b>${t('dr.tgt.period')}：</b>
                            <select id="tgtYear">${this.yearOptions(this._tgtYM.year)}</select> /
                            <select id="tgtMonth">${this.monthOptions(this._tgtYM.mm)}</select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadTargets()">🔍 ${t('dr.btn.query')}</button>
                        <span id="tgtActions"></span>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="tgtBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            document.getElementById('modeThreshold').addEventListener('click', () => this.switchTgtMode('threshold'));
            document.getElementById('modeOkr').addEventListener('click', () => this.switchTgtMode('okr'));
            this.renderTgtMode();
        },

        switchTgtMode(mode) {
            if (this._tgtMode === mode) return;
            this._tgtMode = mode;
            this.renderTgtMode();
        },

        renderTgtMode() {
            const isOkr = this._tgtMode === 'okr';
            const btnThr = document.getElementById('modeThreshold');
            const btnOkr = document.getElementById('modeOkr');
            if (btnThr) btnThr.style.background = isOkr ? '' : '#1B4F72', btnThr.style.color = isOkr ? '' : '#fff';
            if (btnOkr) btnOkr.style.background = isOkr ? '#1B4F72' : '', btnOkr.style.color = isOkr ? '#fff' : '';
            const act = document.getElementById('tgtActions');
            if (act) {
                act.innerHTML = isOkr
                    ? `<button class="btn btn-success" onclick="DRApp.addOkrRow()">➕ ${t('dr.okr.add_person')}</button>
                       <button class="btn btn-primary" id="okrSaveBtn" onclick="DRApp.saveOkrs()">💾 ${t('save')}</button>`
                    : `<button class="btn btn-success" onclick="DRApp.addTargetRow()">➕ ${t('dr.tgt.add_row')}</button>
                       <button class="btn btn-primary" onclick="DRApp.saveTargets()">💾 ${t('save')}</button>`;
            }
            if (isOkr) this.loadOkrs(); else this.loadTargets();
        },

        async loadTargets() {
            const el = document.getElementById('tgtBody');
            if (!el) return;
            if (this._tgtMode === 'okr') return this.loadOkrs();
            const y = document.getElementById('tgtYear').value;
            const mm = document.getElementById('tgtMonth').value;
            this._tgtYM = { year: y, mm };
            const ym = y + '/' + mm;
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const res = await API.get('/api/daily-report/targets?bu_no=' + encodeURIComponent(State.bu_no) + '&YYYY_MM=' + encodeURIComponent(ym));
                const rows = res.data || [];
                this._tgtRows = rows.length > 0 ? rows : [];
                this.renderTargetTable();
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`;
            }
        },

        renderTargetTable() {
            const el = document.getElementById('tgtBody');
            if (!el) return;
            const rows = this._tgtRows || [];
            if (rows.length === 0) {
                el.innerHTML = UI.empty('🎯', t('dr.tgt.empty'));
                return;
            }
            el.innerHTML = `<table class="data-table" style="font-size:0.9em;">
                <thead><tr>
                    <th>${t('dr.tgt.col.writer')}</th>
                    <th>${t('dr.tgt.col.target_hours')}</th>
                    <th>${t('dr.tgt.col.max_delays')}</th>
                    <th>${t('dr.tgt.col.max_unresolved')}</th>
                    <th>${t('dr.tgt.col.min_work_ratio')}</th>
                    <th>${t('dr.tgt.col.remark')}</th>
                    <th>${t('dr.tgt.col.set_by')}</th>
                    <th></th>
                </tr></thead>
                <tbody>${rows.map((r, i) => `
                    <tr data-tgt-idx="${i}">
                        <td>${esc(r.user_id)} - ${esc(r.user_name || '')}<input type="hidden" class="tgt-uid" value="${esc(r.user_id)}"></td>
                        <td><input class="tgt-th" type="number" step="0.5" style="width:80px;" value="${r.target_hours != null ? r.target_hours : ''}" placeholder="-"></td>
                        <td><input class="tgt-md" type="number" step="1" style="width:60px;" value="${r.max_delays != null ? r.max_delays : ''}" placeholder="-"></td>
                        <td><input class="tgt-mu" type="number" step="1" style="width:60px;" value="${r.max_unresolved != null ? r.max_unresolved : ''}" placeholder="-"></td>
                        <td><input class="tgt-mw" type="number" step="1" min="0" max="100" style="width:60px;" value="${r.min_work_ratio != null ? r.min_work_ratio : ''}" placeholder="-"></td>
                        <td><input class="tgt-rm" style="width:200px;" value="${esc(r.remark || '')}"></td>
                        <td style="font-size:0.85em;color:#7f8c8d;">${esc(r.set_by_name || '')}<br>${this.fmtDT(r.set_time)}</td>
                        <td><button class="btn btn-danger btn-sm" data-tgt-del="${i}">✕</button></td>
                    </tr>`).join('')}
                </tbody></table>`;
            el.querySelectorAll('button[data-tgt-del]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.dataset.tgtDel);
                    this._tgtRows.splice(idx, 1);
                    this.renderTargetTable();
                });
            });
        },

        addTargetRow() {
            const uid = prompt(t('dr.tgt.input_uid'));
            if (!uid) return;
            if (!this._tgtRows) this._tgtRows = [];
            if (this._tgtRows.find(r => r.user_id === uid)) {
                UI.toast(t('dr.tgt.duplicate'), 'error'); return;
            }
            this._tgtRows.push({ user_id: uid, user_name: uid, target_hours: null, max_delays: null, max_unresolved: null, min_work_ratio: null, remark: '', set_by_name: '', set_time: null });
            this.renderTargetTable();
        },

        async saveTargets() {
            const rows = this._tgtRows || [];
            if (rows.length === 0) { UI.toast(t('dr.tgt.empty_rows'), 'error'); return; }
            const ym = this._tgtYM.year + '/' + this._tgtYM.mm;
            const targets = rows.map(r => {
                const tr = document.querySelector(`tr[data-tgt-idx="${rows.indexOf(r)}"]`);
                if (!tr) return null;
                return {
                    user_id: tr.querySelector('.tgt-uid').value,
                    target_hours: tr.querySelector('.tgt-th').value,
                    max_delays: tr.querySelector('.tgt-md').value,
                    max_unresolved: tr.querySelector('.tgt-mu').value,
                    min_work_ratio: tr.querySelector('.tgt-mw').value,
                    remark: tr.querySelector('.tgt-rm').value
                };
            }).filter(Boolean);
            try {
                const res = await API.post('/api/daily-report/targets', { bu_no: State.bu_no, YYYY_MM: ym, targets });
                UI.toast(res.message || 'OK', 'success');
                this.loadTargets();
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        // ============ M2 OKR 模式 ============
        async loadOkrs() {
            const el = document.getElementById('tgtBody');
            if (!el) return;
            const y = document.getElementById('tgtYear').value;
            const mm = document.getElementById('tgtMonth').value;
            this._tgtYM = { year: y, mm };
            const ym = y + '/' + mm;
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const res = await API.get('/api/daily-report/okrs?bu_no=' + encodeURIComponent(State.bu_no) + '&YYYY_MM=' + encodeURIComponent(ym));
                this._okrRows = (res.data || []).map(o => ({
                    user_id: o.user_id, user_name: o.user_name || o.user_id,
                    depart_id: o.depart_id || '', objective: o.objective || '',
                    status: o.status || 'ACTIVE',
                    set_by_name: o.set_by_name || '', set_time: o.set_time,
                    krs: (o.krs || []).map(k => ({
                        content: k.content || '',
                        start_val: k.start_val != null ? Number(k.start_val) : 0,
                        target_val: k.target_val != null ? Number(k.target_val) : 0,
                        actual_val: k.actual_val != null ? Number(k.actual_val) : 0,
                        unit: k.unit || '', weight: Number(k.weight) || 0
                    }))
                }));
                this.renderOkrCards();
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`;
            }
        },

        // KR 完成率（与后端同口径，截断 0–120%）
        krProgress(k) {
            const s = Number(k.start_val), g = Number(k.target_val), a = Number(k.actual_val);
            if (!isFinite(s) || !isFinite(g) || !isFinite(a) || g <= s) return 0;
            return Math.max(0, Math.min(120, (a - s) / (g - s) * 100));
        },

        okrWeighted(krs) {
            if (!krs || krs.length === 0) return null;
            const wsum = krs.reduce((s, k) => s + (Number(k.weight) || 0), 0);
            if (wsum > 0) return krs.reduce((s, k) => s + this.krProgress(k) * (Number(k.weight) || 0), 0) / wsum;
            return krs.reduce((s, k) => s + this.krProgress(k), 0) / krs.length;
        },

        renderOkrCards() {
            const el = document.getElementById('tgtBody');
            if (!el) return;
            const rows = this._okrRows || [];
            if (rows.length === 0) {
                el.innerHTML = UI.empty('🎯', t('dr.okr.empty'));
                return;
            }
            const pctColor = v => v == null ? '#7f8c8d' : v >= 100 ? '#27ae60' : v >= 70 ? '#2980b9' : v >= 40 ? '#e67e22' : '#e74c3c';
            el.innerHTML = rows.map((r, oi) => {
                const wp = this.okrWeighted(r.krs);
                return `<div class="okr-card" data-oi="${oi}" style="border:1px solid #d5dbdb;border-radius:8px;padding:12px 14px;margin-bottom:14px;background:#fcfdfd;">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                        <b style="font-size:1.05em;">${esc(r.user_id)} - ${esc(r.user_name)}</b>
                        <span style="color:#7f8c8d;font-size:0.85em;">${esc(r.depart_id || '')}</span>
                        <span style="font-size:0.8em;color:#95a5a6;margin-left:auto;">${esc(r.set_by_name || '')} ${this.fmtDT(r.set_time)}</span>
                        <button class="btn btn-danger btn-sm" data-okr-del="${oi}">✕</button>
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;">
                        <span style="font-weight:700;color:#1B4F72;white-space:nowrap;">O</span>
                        <input class="okr-o" style="flex:1;" value="${esc(r.objective)}" placeholder="${esc(t('dr.okr.objective_ph'))}">
                        <span style="font-size:0.85em;font-weight:700;color:${pctColor(wp)};white-space:nowrap;" class="okr-wp">
                            ${wp == null ? '' : t('dr.okr.progress') + ': ' + Math.round(wp * 10) / 10 + '%'}
                        </span>
                    </div>
                    <table class="data-table" style="font-size:0.85em;">
                        <thead><tr>
                            <th style="width:30px;">#</th>
                            <th>KR</th>
                            <th style="width:80px;">${t('dr.okr.start')}</th>
                            <th style="width:80px;">${t('dr.okr.target')}</th>
                            <th style="width:80px;">${t('dr.okr.actual')}</th>
                            <th style="width:70px;">${t('dr.okr.unit')}</th>
                            <th style="width:70px;">${t('dr.okr.weight')}</th>
                            <th style="width:80px;">${t('dr.okr.progress')}</th>
                            <th style="width:40px;"></th>
                        </tr></thead>
                        <tbody>${r.krs.map((k, ki) => `
                            <tr data-ki="${ki}">
                                <td class="num">${ki + 1}</td>
                                <td><input class="kr-c" style="width:100%;min-width:220px;" value="${esc(k.content)}"></td>
                                <td><input class="kr-s" type="number" style="width:70px;" value="${k.start_val}"></td>
                                <td><input class="kr-g" type="number" style="width:70px;" value="${k.target_val}"></td>
                                <td><input class="kr-a" type="number" style="width:70px;" value="${k.actual_val}"></td>
                                <td><input class="kr-u" style="width:60px;" value="${esc(k.unit)}"></td>
                                <td><input class="kr-w" type="number" min="0" max="100" style="width:55px;" value="${k.weight}"></td>
                                <td class="num kr-p" style="font-weight:700;color:${pctColor(this.krProgress(k))};">${Math.round(this.krProgress(k) * 10) / 10}%</td>
                                <td><button class="btn btn-danger btn-sm" data-kr-del="${ki}">✕</button></td>
                            </tr>`).join('')}
                        </tbody>
                    </table>
                    <div style="margin-top:8px;display:flex;align-items:center;gap:12px;">
                        <button class="btn btn-sm" data-kr-add="${oi}">➕ ${t('dr.okr.add_kr')}</button>
                        <span class="kr-wsum" style="font-size:0.85em;color:#7f8c8d;">${t('dr.okr.weight_sum')}: ${r.krs.reduce((s, k) => s + (Number(k.weight) || 0), 0)}</span>
                    </div>
                </div>`;
            }).join('');

            // 事件：字段即时重算完成率
            el.querySelectorAll('.okr-card').forEach(card => {
                const oi = Number(card.dataset.oi);
                card.querySelectorAll('input[class^="kr-"]').forEach(inp => {
                    inp.addEventListener('input', () => this.refreshOkrCard(oi));
                });
                card.querySelectorAll('button[data-kr-del]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        this._okrRows[oi].krs.splice(Number(btn.dataset.krDel), 1);
                        this.renderOkrCards();
                    });
                });
                const addBtn = card.querySelector('button[data-kr-add]');
                if (addBtn) addBtn.addEventListener('click', () => this.addKrRow(oi));
                card.querySelector('button[data-okr-del]').addEventListener('click', () => {
                    this._okrRows.splice(oi, 1);
                    this.renderOkrCards();
                });
            });
        },

        // 不重绘、只依 DOM 当前值更新某张卡的进度颜色（输入中即时回馈）
        refreshOkrCard(oi) {
            const card = document.querySelector(`.okr-card[data-oi="${oi}"]`);
            if (!card) return;
            const row = this._okrRows[oi];
            const pctColor = v => v >= 100 ? '#27ae60' : v >= 70 ? '#2980b9' : v >= 40 ? '#e67e22' : '#e74c3c';
            const trs = card.querySelectorAll('tbody tr');
            trs.forEach(tr => {
                const ki = Number(tr.dataset.ki);
                const k = row.krs[ki];
                if (!k) return;
                k.content = tr.querySelector('.kr-c').value;
                k.start_val = tr.querySelector('.kr-s').value === '' ? 0 : Number(tr.querySelector('.kr-s').value);
                k.target_val = tr.querySelector('.kr-g').value === '' ? 0 : Number(tr.querySelector('.kr-g').value);
                k.actual_val = tr.querySelector('.kr-a').value === '' ? 0 : Number(tr.querySelector('.kr-a').value);
                k.unit = tr.querySelector('.kr-u').value;
                k.weight = tr.querySelector('.kr-w').value === '' ? 0 : Number(tr.querySelector('.kr-w').value);
                const p = this.krProgress(k);
                const pc = tr.querySelector('.kr-p');
                pc.textContent = Math.round(p * 10) / 10 + '%';
                pc.style.color = pctColor(p);
            });
            row.objective = card.querySelector('.okr-o').value;
            const wp = this.okrWeighted(row.krs);
            const wpe = card.querySelector('.okr-wp');
            if (wpe) {
                wpe.textContent = wp == null ? '' : t('dr.okr.progress') + ': ' + Math.round(wp * 10) / 10 + '%';
                wpe.style.color = wp == null ? '#7f8c8d' : pctColor(wp);
            }
            const ws = card.querySelector('.kr-wsum');
            if (ws) ws.textContent = `${t('dr.okr.weight_sum')}: ${row.krs.reduce((s, k) => s + (Number(k.weight) || 0), 0)}`;
        },

        addOkrRow() {
            const uid = prompt(t('dr.okr.input_uid'));
            if (!uid) return;
            if (!this._okrRows) this._okrRows = [];
            if (this._okrRows.find(r => r.user_id === uid)) { UI.toast(t('dr.tgt.duplicate'), 'error'); return; }
            this._okrRows.push({ user_id: uid, user_name: uid, depart_id: '', objective: '', status: 'ACTIVE', krs: [], set_by_name: '', set_time: null });
            this.renderOkrCards();
        },

        addKrRow(oi) {
            const row = this._okrRows[oi];
            if (!row) return;
            if (row.krs.length >= 5) { UI.toast(t('dr.okr.kr_max'), 'error'); return; }
            // 先同步目前 DOM 值，再新增空列
            this.refreshOkrCard(oi);
            row.krs.push({ content: '', start_val: 0, target_val: 100, actual_val: 0, unit: '', weight: row.krs.length === 0 ? 100 : 0 });
            this.renderOkrCards();
        },

        async saveOkrs() {
            const rows = this._okrRows || [];
            if (rows.length === 0) { UI.toast(t('dr.okr.empty_rows'), 'error'); return; }
            // 从 DOM 收集最新值
            const okrs = [];
            for (let oi = 0; oi < rows.length; oi++) {
                const card = document.querySelector(`.okr-card[data-oi="${oi}"]`);
                if (!card) continue;
                const row = rows[oi];
                row.objective = card.querySelector('.okr-o').value;
                const krs = [];
                card.querySelectorAll('tbody tr').forEach(tr => {
                    krs.push({
                        content: tr.querySelector('.kr-c').value.trim(),
                        start_val: tr.querySelector('.kr-s').value === '' ? 0 : Number(tr.querySelector('.kr-s').value),
                        target_val: tr.querySelector('.kr-g').value === '' ? 0 : Number(tr.querySelector('.kr-g').value),
                        actual_val: tr.querySelector('.kr-a').value === '' ? 0 : Number(tr.querySelector('.kr-a').value),
                        unit: tr.querySelector('.kr-u').value.trim(),
                        weight: tr.querySelector('.kr-w').value === '' ? 0 : Number(tr.querySelector('.kr-w').value)
                    });
                });
                if (!row.objective.trim()) { UI.toast(t('dr.okr.need_objective') + ' (' + row.user_id + ')', 'error'); return; }
                if (krs.length < 1 || krs.length > 5) { UI.toast(t('dr.okr.kr_count') + ' (' + row.user_id + ')', 'error'); return; }
                if (krs.some(k => !k.content)) { UI.toast(t('dr.okr.kr_content') + ' (' + row.user_id + ')', 'error'); return; }
                okrs.push({ user_id: row.user_id, objective: row.objective.trim(), status: row.status || 'ACTIVE', krs });
            }
            const ym = this._tgtYM.year + '/' + this._tgtYM.mm;
            const btn = document.getElementById('okrSaveBtn');
            if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
            try {
                const res = await API.post('/api/daily-report/okrs', { bu_no: State.bu_no, YYYY_MM: ym, okrs });
                UI.toast(res.message || 'OK', 'success');
                await this.loadOkrs();
            } catch (e) { UI.toast(e.message, 'error'); }
            finally { const b2 = document.getElementById('okrSaveBtn'); if (b2) { b2.disabled = false; b2.style.opacity = ''; } }
        },

        // ============ P2-① 人效仪表盘 ============
        openDashboard() {
            this.view = 'dashboard';
            this.destroyCharts();
            const lf = this.currentListFilters();
            if (!this._dashYM) {
                this._dashYM = { year: lf.year, mm: lf.mm };
            }
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.eff.period')}：</b>
                            <select id="dashYear">${this.yearOptions(this._dashYM.year)}</select> /
                            <select id="dashMonth">${this.monthOptions(this._dashYM.mm)}</select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadDashboard()">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="dashBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            this.loadDashboard();
        },

        // ============ M3-B 趋势预测 ============
        openForecast() {
            this.view = 'forecast';
            this.destroyCharts();
            if (!this._fc) {
                const d = new Date();
                d.setMonth(d.getMonth() + 1); // 预设下月
                this._fc = {
                    year: d.getFullYear(), mm: String(d.getMonth() + 1).padStart(2, '0'),
                    scope: 'DEPT', metric: 'HOURS', algo: 'WMA_LR', selected: ''
                };
            }
            const fc = this._fc;
            const senior = !!(this.me && this.me.isSenior);
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.fc.target_month')}：</b>
                            <select id="fcYear">${this.yearOptions(fc.year)}</select> /
                            <select id="fcMonth">${this.monthOptions(fc.mm)}</select>
                        </label>
                        <label><b>${t('dr.fc.scope')}：</b>
                            <select id="fcScope" onchange="DRApp.fcChangeScope(this.value)">
                                <option value="DEPT" ${fc.scope === 'DEPT' ? 'selected' : ''}>${t('dr.fc.scope_dept')}</option>
                                <option value="USER" ${fc.scope === 'USER' ? 'selected' : ''}>${t('dr.fc.scope_user')}</option>
                            </select>
                        </label>
                        <label><b>${t('dr.fc.algo')}：</b>
                            <select id="fcAlgo" onchange="DRApp.fcChangeAlgo(this.value)">
                                <option value="WMA_LR" ${fc.algo === 'WMA_LR' ? 'selected' : ''}>${t('dr.fc.algo_mix')}</option>
                                <option value="WMA" ${fc.algo === 'WMA' ? 'selected' : ''}>${t('dr.fc.algo_wma')}</option>
                                <option value="LR" ${fc.algo === 'LR' ? 'selected' : ''}>${t('dr.fc.algo_lr')}</option>
                            </select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadForecast()">🔍 ${t('dr.btn.query')}</button>
                        ${senior ? `<button class="btn" style="background:#7d6608;color:#fff;" onclick="DRApp.rerunForecast()">⚙ ${t('dr.fc.rerun')}</button>` : ''}
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="fcMetricTabs" style="margin:12px 0 8px;display:flex;gap:6px;flex-wrap:wrap;"></div>
                    <div id="fcBody">${t('loading')}</div>
                </div>`;
            this.renderFcMetricTabs();
            this.loadForecast();
        },

        fcMetricsFor(scope) {
            return scope === 'USER'
                ? [['HOURS', t('dr.fc.metric_hours')], ['DELAYS', t('dr.fc.metric_delays')], ['UNRESOLVED', t('dr.fc.metric_unresolved')]]
                : [['HOURS', t('dr.fc.metric_hours')], ['PER_CAPITA_HOURS', t('dr.fc.metric_percap')], ['DELAYS', t('dr.fc.metric_delays')], ['UNRESOLVED', t('dr.fc.metric_unresolved')]];
        },

        renderFcMetricTabs() {
            const box = document.getElementById('fcMetricTabs');
            if (!box) return;
            box.innerHTML = this.fcMetricsFor(this._fc.scope).map(([m, label]) =>
                `<button class="btn btn-sm ${m === this._fc.metric ? 'btn-primary' : 'btn-outline'}" onclick="DRApp.fcChangeMetric('${m}')">${label}</button>`
            ).join('');
        },

        fcChangeScope(v) {
            this._fc.scope = v;
            this._fc.metric = v === 'USER' ? 'HOURS' : 'HOURS';
            this._fc.selected = '';
            this.renderFcMetricTabs();
            this.loadForecast();
        },
        fcChangeMetric(m) { this._fc.metric = m; this._fc.selected = ''; this.renderFcMetricTabs(); this.loadForecast(); },
        fcChangeAlgo(v) { this._fc.algo = v; },

        async loadForecast() {
            const el = document.getElementById('fcBody');
            if (!el) return;
            const y = document.getElementById('fcYear').value;
            const mm = document.getElementById('fcMonth').value;
            this._fc.year = y; this._fc.mm = mm;
            const ym = y + '/' + mm;
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const url = `/api/daily-report/efficiency-forecast?bu_no=${encodeURIComponent(State.bu_no)}`
                    + `&target_ym=${encodeURIComponent(ym)}&scope=${this._fc.scope}&metric=${this._fc.metric}&algo=${this._fc.algo}`;
                const res = await API.get(url);
                this._fcData = res.data;
                this.renderForecast();
            } catch (e) { el.innerHTML = `<p style="color:#e74c3c">${esc(e.message)}</p>`; }
        },

        async rerunForecast() {
            const y = this._fc.year, mm = this._fc.mm;
            try {
                const res = await API.post('/api/daily-report/efficiency-forecast/run',
                    { bu_no: State.bu_no, target_ym: `${y}-${mm}`, algo: this._fc.algo });
                const r = res.data || {};
                UI.toast(`${t('dr.fc.rerun_done')}：${r.upserted || 0} / ⚠${r.danger || 0} / 🟠${r.warn || 0}`, 'success');
                this.loadForecast();
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        renderForecast() {
            const fc = this._fc;
            const d = this._fcData;
            const el = document.getElementById('fcBody');
            if (!d) return;
            const isInt = fc.metric === 'DELAYS' || fc.metric === 'UNRESOLVED';
            const unit = isInt ? '' : ' h';
            const rows = (d.rows || []).slice();
            const insufficient = d.insufficient || [];

            // 风险排序：DANGER > WARN > NORMAL
            const order = { DANGER: 0, WARN: 1, NORMAL: 2 };
            rows.sort((a, b) => (order[a.risk_level] - order[b.risk_level]) || String(a.scope_name).localeCompare(String(b.scope_name), 'zh-TW'));

            if (!fc.selected || !rows.some(r => r.scope_id === fc.selected)) {
                fc.selected = rows.length ? rows[0].scope_id : '';
            }
            const cur = rows.find(r => r.scope_id === fc.selected);

            const riskBadge = lv => lv === 'DANGER'
                ? '<span style="background:#fdecea;color:#c0392b;padding:2px 8px;border-radius:10px;font-size:12px;">🔴 DANGER</span>'
                : lv === 'WARN'
                    ? '<span style="background:#fef5e7;color:#b9770e;padding:2px 8px;border-radius:10px;font-size:12px;">🟠 WARN</span>'
                    : '<span style="background:#eafaf1;color:#1e8449;padding:2px 8px;border-radius:10px;font-size:12px;">🟢 NORMAL</span>';
            const dirArrow = dir => dir === 'OVER' ? '<span style="color:#c0392b;">↑</span>'
                : dir === 'UNDER' ? '<span style="color:#5d6d7e;">↓</span>' : '';
            // 部門範圍顯示部門名（多語言），人員範圍維持姓名原文
            const scopeLabel = r => fc.scope === 'DEPT'
                ? tDept(r.scope_name || r.scope_id)
                : (r.scope_name || r.scope_id);

            el.innerHTML = `
                <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:16px;margin-bottom:14px;">
                    <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                        <div class="toolbar" style="margin-bottom:6px;gap:8px;">
                            <b style="font-size:14px;">🔮 ${esc(d.target_ym)} ${t('dr.fc.chart_title')}</b>
                            <select id="fcObject" style="margin-left:auto;max-width:200px;" onchange="DRApp.fcPick(this.value)">
                                ${rows.map(r => `<option value="${esc(r.scope_id)}" ${r.scope_id === fc.selected ? 'selected' : ''}>${esc(scopeLabel(r))}</option>`).join('')}
                            </select>
                        </div>
                        <div style="position:relative;height:300px;"><canvas id="fcChart"></canvas></div>
                        <div style="font-size:12px;color:#95a5a6;margin-top:4px;text-align:center;">${t('dr.fc.band80_note')}</div>
                    </div>
                    <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:14px;">
                        ${cur ? `
                            <div style="color:#7f8c8d;font-size:0.85em;">${esc(scopeLabel(cur))} · ${esc(d.target_ym)}</div>
                            <div style="font-size:2em;font-weight:700;color:#6c3483;margin:6px 0;">${UI.fmt(cur.forecast_val, isInt ? 0 : 1)}${unit}</div>
                            <div style="margin:8px 0;">${riskBadge(cur.risk_level)} ${dirArrow(cur.risk_dir)}</div>
                            <table style="width:100%;font-size:13px;margin-top:8px;">
                                <tr><td style="color:#7f8c8d;">${t('dr.fc.band80')}</td><td style="text-align:right;">${UI.fmt(cur.lower_bound, isInt ? 0 : 1)} ~ ${UI.fmt(cur.upper_bound, isInt ? 0 : 1)}${unit}</td></tr>
                                <tr><td style="color:#7f8c8d;">${t('dr.fc.hist_n')}</td><td style="text-align:right;">${cur.history_n} ${t('dr.fc.months_unit')}</td></tr>
                                <tr><td style="color:#7f8c8d;">${t('dr.fc.algo')}</td><td style="text-align:right;">${cur.algo}</td></tr>
                            </table>` : `<div style="color:#95a5a6;padding:30px 0;text-align:center;">${t('dr.fc.no_object')}</div>`}
                    </div>
                </div>
                <div style="overflow-x:auto;">
                <table class="data-table" style="font-size:0.88em;">
                    <thead><tr>
                        <th>${fc.scope === 'DEPT' ? t('dr.eff.dept_title') : t('dr.sum.col.writer')}</th>
                        <th>${t('dr.fc.forecast')}</th>
                        <th>${t('dr.fc.band80')}</th>
                        <th>${t('dr.fc.risk')}</th>
                        <th>${t('dr.fc.hist_n')}</th>
                    </tr></thead>
                    <tbody>
                        ${rows.map(r => `<tr style="cursor:pointer;${r.scope_id === fc.selected ? 'background:#f4ecf7;' : ''}" onclick="DRApp.fcPick('${esc(r.scope_id).replace(/'/g, "\\'")}')">
                            <td>${esc(scopeLabel(r))}</td>
                            <td style="text-align:right;font-weight:600;">${UI.fmt(r.forecast_val, isInt ? 0 : 1)}${unit}</td>
                            <td style="text-align:right;color:#7f8c8d;">${UI.fmt(r.lower_bound, isInt ? 0 : 1)} ~ ${UI.fmt(r.upper_bound, isInt ? 0 : 1)}</td>
                            <td style="text-align:center;">${riskBadge(r.risk_level)} ${dirArrow(r.risk_dir)}</td>
                            <td style="text-align:center;">${r.history_n}</td>
                        </tr>`).join('')}
                        ${insufficient.map(x => `<tr style="color:#aaa;">
                            <td>${esc(scopeLabel(x))}</td>
                            <td colspan="4" style="text-align:center;">${t('dr.fc.insufficient', { n: x.history_n })}</td>
                        </tr>`).join('')}
                    </tbody>
                </table>
                </div>
                ${rows.length === 0 && insufficient.length === 0 ? UI.empty('🔮', t('dr.fc.empty')) : ''}`;

            if (cur) this.drawFcChart(d, cur, isInt);
        },

        fcPick(scopeId) {
            this._fc.selected = scopeId;
            this.renderForecast();
        },

        drawFcChart(d, cur, isInt) {
            const labels = [...d.history_months, d.target_ym];
            const n = cur.history.length;
            const hist = cur.history;
            // 历史实际绿线（预测月留 null）
            const actualData = [...hist, null];
            // 预测紫虚线：最后历史点与预测点接续
            const fcLineData = Array(n - 1).fill(null).concat([hist[n - 1], cur.forecast_val]);
            // 80% 置信带（只在最后两个点有值，fill 两线之间）
            const bandLow = Array(n - 1).fill(null).concat([hist[n - 1], cur.lower_bound]);
            const bandHigh = Array(n - 1).fill(null).concat([hist[n - 1], cur.upper_bound]);
            const fmtV = v => isInt ? Math.round(v) : (Math.round(v * 10) / 10);

            // 数值范围（含预测与区间），用于计算 Y 轴上下界
            const allVals = [...hist, cur.forecast_val, cur.lower_bound, cur.upper_bound].filter(v => v != null && !isNaN(v));
            const dataMin = Math.min(...allVals);
            const dataMax = Math.max(...allVals);
            const span = dataMax - dataMin || Math.max(1, dataMax * 0.1);
            const yMin = Math.floor((dataMin - span * 0.25) / (isInt ? 1 : 1)) * (isInt ? 1 : 1);
            const yMax = Math.ceil((dataMax + span * 0.25) / (isInt ? 1 : 1)) * (isInt ? 1 : 1);
            // nice 刻度：目标 5~6 条
            const targetTicks = 6;
            const rawStep = (yMax - yMin) / targetTicks;
            const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
            const niceStep = rawStep / mag <= 1 ? mag
                : rawStep / mag <= 2 ? 2 * mag
                : rawStep / mag <= 5 ? 5 * mag : 10 * mag;
            const tickMin = Math.floor(yMin / niceStep) * niceStep;
            const tickMax = Math.ceil(yMax / niceStep) * niceStep;

            const ch = new Chart(document.getElementById('fcChart'), {
                type: 'line',
                data: {
                    labels,
                    datasets: [
                        { label: t('dr.fc.actual'), data: actualData, borderColor: '#27ae60', backgroundColor: 'rgba(39,174,96,0.08)', tension: 0.25, pointRadius: 4, borderWidth: 2, spanGaps: false },
                        { label: t('dr.fc.upper80'), data: bandHigh.map(fmtV), borderColor: 'rgba(155,89,182,0.4)', borderDash: [3, 3], backgroundColor: 'rgba(155,89,182,0.12)', pointRadius: 0, fill: '+1', borderWidth: 1 },
                        { label: t('dr.fc.lower80'), data: bandLow.map(fmtV), borderColor: 'rgba(155,89,182,0.4)', borderDash: [3, 3], pointRadius: 0, fill: false, borderWidth: 1 },
                        { label: t('dr.fc.forecast'), data: fcLineData.map(fmtV), borderColor: '#9b59b6', borderDash: [6, 4], borderWidth: 2.5, pointRadius: 5, pointBackgroundColor: '#9b59b6', fill: false }
                    ]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { position: 'top', labels: { boxWidth: 14, font: { size: 11 }, usePointStyle: true } },
                        tooltip: {
                            filter: (item) => item.datasetIndex !== 1,
                            callbacks: { label: (item) => `${item.dataset.label}: ${item.parsed.y == null ? '-' : fmtV(item.parsed.y)}${isInt ? '' : ' h'}` }
                        }
                    },
                    scales: {
                        x: {
                            display: true,
                            grid: { color: 'rgba(0,0,0,0.05)' },
                            ticks: { display: true, autoSkip: false, maxRotation: 0, font: { size: 11 }, color: '#555' }
                        },
                        y: {
                            display: true,
                            min: tickMin,
                            max: tickMax,
                            grid: { color: 'rgba(0,0,0,0.05)' },
                            ticks: {
                                stepSize: niceStep,
                                callback: v => fmtV(v),
                                font: { size: 11 },
                                color: '#555'
                            }
                        }
                    }
                }
            });
            this.charts.push(ch);
        },

        async loadDashboard() {
            const el = document.getElementById('dashBody');
            if (!el) return;
            const y = document.getElementById('dashYear').value;
            const mm = document.getElementById('dashMonth').value;
            this._dashYM = { year: y, mm };
            const ym = y + '/' + mm;
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const res = await API.get('/api/daily-report/efficiency-dashboard?bu_no=' + encodeURIComponent(State.bu_no) + '&YYYY_MM=' + encodeURIComponent(ym));
                const d = res.data;
                const k = d.kpi;
                const fmtMoney = v => UI.fmt(v);
                const kpiCard = (label, val, sub, color) => `
                    <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:14px 16px;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                        <div style="color:#7f8c8d;font-size:0.85em;">${esc(label)}</div>
                        <div style="font-size:1.5em;font-weight:700;color:${color || '#2c3e50'};margin:4px 0;">${esc(val)}</div>
                        <div style="font-size:0.8em;color:#95a5a6;">${esc(sub || '')}</div>
                    </div>`;

                const cross = d.crossValidation;
                const rateColor = cross.match_rate >= 80 ? '#27ae60' : cross.match_rate >= 50 ? '#e67e22' : '#e74c3c';

                el.innerHTML = `
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:16px;">
                        ${kpiCard(t('dr.eff.kpi.output'), fmtMoney(k.total_output), `${t('dr.eff.kpi.invoice')}: ${fmtMoney(k.invoice_amt)}`, '#2980b9')}
                        ${kpiCard(t('dr.eff.kpi.emp'), k.employee_cnt, `${t('dr.eff.kpi.reporter')}: ${k.report_user_cnt}`, '#8e44ad')}
                        ${kpiCard(t('dr.eff.kpi.per_output'), fmtMoney(k.per_capita_output), t('dr.eff.kpi.per_output_sub'), '#27ae60')}
                        ${kpiCard(t('dr.eff.kpi.per_hours'), UI.fmt(k.per_capita_hours) + ' h', `${t('dr.eff.kpi.total_hours')}: ${UI.fmt(k.total_hours)} h`, '#e67e22')}
                        ${kpiCard(t('dr.eff.kpi.salary'), fmtMoney(k.salary_total), `${t('dr.eff.kpi.per_salary')}: ${fmtMoney(k.per_capita_salary)}`, '#c0392b')}
                        ${kpiCard(t('dr.eff.dept_labor_rate'), k.labor_cost_rate == null ? '-' : k.labor_cost_rate + '%', t('dr.eff.dept_p5_tip'), '#16a085')}
                    </div>

                    <div style="margin-bottom:16px;">
                        <h4 style="margin:0 0 10px 0;">${t('dr.eff.dept_title')}</h4>
                        <div style="overflow-x:auto;">
                        <table class="data-table" style="font-size:0.85em;white-space:nowrap;" id="deptSortTable">
                            <thead><tr>
                                <th data-sort="depart_id" style="cursor:pointer;">${t('dr.sum.col.depart')}</th>
                                <th data-sort="emp_cnt" style="cursor:pointer;">${t('dr.eff.kpi.emp')}</th>
                                <th data-sort="total_hours" style="cursor:pointer;">${t('dr.eff.kpi.hours')}</th>
                                <th data-sort="per_capita_hours" style="cursor:pointer;">${t('dr.eff.kpi.per_hours')}</th>
                                <th data-sort="output_share" style="cursor:pointer;">${t('dr.eff.dept_share')}</th>
                                <th data-sort="timeliness_rate" style="cursor:pointer;">${t('dr.eff.dept_timely')}</th>
                                <th data-sort="work_ratio" style="cursor:pointer;">${t('dr.eff.dept_workratio')}</th>
                                <th data-sort="okr_progress" style="cursor:pointer;">🎯 ${t('dr.okr.progress')}</th>
                                <th title="${esc(t('dr.eff.dept_p5_tip'))}">${t('dr.eff.dept_per_output')}</th>
                                <th title="${esc(t('dr.eff.dept_p5_tip'))}">${t('dr.eff.dept_per_salary')}</th>
                                <th title="${esc(t('dr.eff.dept_p5_tip'))}">${t('dr.eff.dept_labor_rate')}</th>
                            </tr></thead>
                            <tbody id="deptSortBody"></tbody>
                        </table>
                        </div>
                    </div>

                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-bottom:16px;">
                        <div>
                            <h4 style="margin:0 0 10px 0;">${t('dr.eff.radar_title')}</h4>
                            <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                                <canvas id="deptRadar" height="220"></canvas>
                            </div>
                        </div>
                        <div>
                            <h4 style="margin:0 0 10px 0;">${t('dr.eff.cross_title')}</h4>
                            <div style="background:#f8f9fa;padding:12px;border-radius:6px;margin-bottom:10px;">
                                <span style="font-size:1.8em;font-weight:700;color:${rateColor};">${cross.match_rate}%</span>
                                <span style="color:#7f8c8d;margin-left:8px;">${t('dr.eff.cross_rate')}</span>
                                <div style="font-size:0.85em;color:#7f8c8d;margin-top:4px;">
                                    ${t('dr.eff.cross_matched')}: ${cross.matched_cnt} / ${cross.report_item_cnt}
                                    ${cross.unmatched_cnt > 0 ? `<span style="color:#e74c3c;">（${t('dr.eff.cross_unmatched')}: ${cross.unmatched_cnt}）</span>` : ''}
                                </div>
                            </div>
                            <table class="data-table" style="font-size:0.85em;">
                                <thead><tr><th>${t('dr.eff.cross_item')}</th><th>${t('dr.eff.cross_report')}</th><th>ERP</th><th>${t('dr.eff.cross_status')}</th></tr></thead>
                                <tbody>${cross.items.slice(0, 8).map(it => `
                                    <tr>
                                        <td>${esc(it.items_id)}</td>
                                        <td class="num">${it.report_cnt}</td>
                                        <td class="num">${it.erp_doc_type || '-'} (${it.erp_doc_cnt})</td>
                                        <td>${it.matched ? '<span style="color:#27ae60;">✓</span>' : '<span style="color:#e74c3c;">✗</span>'}</td>
                                    </tr>`).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div>
                        <h4 style="margin:0 0 10px 0;">${t('dr.eff.trend_title')}（${t('dr.eff.trend_6m')}）</h4>
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                            <canvas id="dashTrend" height="100"></canvas>
                        </div>
                    </div>`;

                // M2：部门表可点击排序
                this._dashDepts = d.departments || [];
                if (!this._deptSort) this._deptSort = { key: 'total_hours', dir: 'desc' };
                this.renderDeptTable();
                document.querySelectorAll('#deptSortTable th[data-sort]').forEach(th => {
                    th.addEventListener('click', () => {
                        const key = th.dataset.sort;
                        if (this._deptSort.key === key) this._deptSort.dir = this._deptSort.dir === 'asc' ? 'desc' : 'asc';
                        else { this._deptSort = { key, dir: 'asc' }; }
                        this.renderDeptTable();
                    });
                });

                // M2：部门雷达图（五维标准化 0–100；产值维暂无部门数据）
                const radarColors = ['#2980b9', '#27ae60', '#e67e22', '#8e44ad', '#c0392b', '#16a085', '#d35400', '#2c3e50'];
                this.charts.push(new Chart(document.getElementById('deptRadar'), {
                    type: 'radar',
                    data: {
                        labels: [t('dr.eff.radar_hours'), t('dr.eff.radar_output'), t('dr.eff.radar_timely'), t('dr.eff.radar_okr'), t('dr.eff.radar_workratio')],
                        datasets: (d.deptRadar || []).map((r, i) => ({
                            label: r.depart_id,
                            data: [r.hours ?? 0, r.output ?? 0, r.timeliness ?? 0, r.okr ?? 0, r.work_ratio ?? 0],
                            borderColor: radarColors[i % radarColors.length],
                            backgroundColor: radarColors[i % radarColors.length] + '22',
                            pointBackgroundColor: radarColors[i % radarColors.length]
                        }))
                    },
                    options: {
                        responsive: true,
                        plugins: { legend: { position: 'bottom' } },
                        scales: { r: { min: 0, max: 100, ticks: { stepSize: 20 } } }
                    }
                }));

                // 趋势双轴图：产值（柱）+ 工时（线）
                const labels = d.trend.map(t => t.YYYY_MM);
                this.charts.push(new Chart(document.getElementById('dashTrend'), {
                    type: 'bar',
                    data: {
                        labels,
                        datasets: [
                            { type: 'bar', label: t('dr.eff.kpi.output'), data: d.trend.map(t => t.output), backgroundColor: 'rgba(41,128,185,0.6)', yAxisID: 'y', order: 2 },
                            { type: 'line', label: t('dr.eff.kpi.hours'), data: d.trend.map(t => t.total_hours), borderColor: '#e67e22', backgroundColor: 'rgba(230,126,34,0.2)', tension: 0.3, yAxisID: 'y1', order: 1 }
                        ]
                    },
                    options: {
                        responsive: true,
                        plugins: { legend: { position: 'top' } },
                        scales: {
                            y: { type: 'linear', position: 'left', title: { display: true, text: t('dr.eff.kpi.output') } },
                            y1: { type: 'linear', position: 'right', title: { display: true, text: t('dr.eff.kpi.hours') }, grid: { drawOnChartArea: false } }
                        }
                    }
                }));
            } catch (e) { el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`; }
        },

        // M2：部门横向对比表（表头点击排序）
        renderDeptTable() {
            const tb = document.getElementById('deptSortBody');
            if (!tb) return;
            const { key, dir } = this._deptSort || { key: 'total_hours', dir: 'desc' };
            const rows = (this._dashDepts || []).slice().sort((a, b) => {
                let va = a[key], vb = b[key];
                if (va == null) va = -Infinity;
                if (vb == null) vb = -Infinity;
                if (typeof va === 'string') return dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
                return dir === 'asc' ? va - vb : vb - va;
            });
            // 表头排序箭头
            document.querySelectorAll('#deptSortTable th[data-sort]').forEach(th => {
                const base = th.textContent.replace(/\s*[▲▼]\s*$/, '');
                th.textContent = base + (th.dataset.sort === key ? (dir === 'asc' ? ' ▲' : ' ▼') : '');
            });
            const rateColor = v => v == null ? '#7f8c8d' : v >= 90 ? '#27ae60' : v >= 70 ? '#e67e22' : '#e74c3c';
            const dash = `<span style="color:#bdc3c7;" title="${esc(t('dr.eff.dept_p5_tip'))}">-</span>`;
            tb.innerHTML = rows.map(dp => `
                <tr>
                    <td>${esc(tDept(dp.depart_id))}</td>
                    <td class="num">${dp.emp_cnt}</td>
                    <td class="num">${UI.fmt(dp.total_hours)}</td>
                    <td class="num">${UI.fmt(dp.per_capita_hours)}</td>
                    <td class="num" style="color:#1a5276;font-weight:700;">${dp.output_share}%</td>
                    <td class="num" style="color:${rateColor(dp.timeliness_rate)};font-weight:700;">${dp.timeliness_rate}%</td>
                    <td class="num">${dp.work_ratio}%</td>
                    <td class="num" style="color:${rateColor(dp.okr_progress)};font-weight:700;">${dp.okr_progress != null ? Math.round(dp.okr_progress * 10) / 10 + '%' : '-'}</td>
                    <td class="num">${dash}</td>
                    <td class="num">${dash}</td>
                    <td class="num">${dash}</td>
                </tr>`).join('')
                || `<tr><td colspan="11" style="text-align:center;color:#95a5a6;">${t('dr.empty')}</td></tr>`;
        },

        openMgmtReport() {
            this.view = 'mgmtReport';
            this.destroyCharts();
            const lf = this.currentListFilters();
            if (!this._mbrYM) {
                this._mbrYM = { year: lf.year, mm: lf.mm };
            }
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.mbr.period')}：</b>
                            <select id="mbrYear">${this.yearOptions(this._mbrYM.year)}</select> /
                            <select id="mbrMonth">${this.monthOptions(this._mbrYM.mm)}</select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadMgmtReport()">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" style="background:#78281f;color:#fff;" onclick="DRApp.pushMgmtReport()">📤 ${t('dr.mbr.push')}</button>
                        <button class="btn" style="background:#1a5276;color:#fff;" onclick="DRApp.openMgmtInbox()">📨 ${t('dr.mbr.inbox')}</button>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="mbrBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            this.loadMgmtReport();
        },

        async loadMgmtReport() {
            const el = document.getElementById('mbrBody');
            if (!el) return;
            const y = document.getElementById('mbrYear').value;
            const mm = document.getElementById('mbrMonth').value;
            this._mbrYM = { year: y, mm };
            const ym = y + '/' + mm;
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const res = await API.get('/api/daily-report/monthly-business-report?bu_no=' + encodeURIComponent(State.bu_no) + '&YYYY_MM=' + encodeURIComponent(ym));
                const r = res.data;
                const b = r.business, h = r.hr, e = r.efficiency;
                const momTag = b.output_mom != null
                    ? `<span style="color:${b.output_mom >= 0 ? '#27ae60' : '#e74c3c'};font-size:0.85em;">(${b.output_mom >= 0 ? '↑' : '↓'} ${Math.abs(b.output_mom)}%)</span>`
                    : '';
                el.innerHTML = `
                    <h3 style="margin:0 0 12px 0;color:#2c3e50;">📑 ${t('dr.mbr.title')} · ${esc(r.period)}</h3>
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:18px;">
                        <div style="background:#eaf2f8;padding:14px;border-radius:8px;">
                            <div style="font-weight:700;color:#1a5276;margin-bottom:6px;">💰 ${t('dr.mbr.business')}</div>
                            <div>${t('dr.eff.kpi.output')}: <b>${UI.fmt(b.output)}</b> ${momTag}</div>
                            <div>${t('dr.mbr.invoice')}: ${UI.fmt(b.invoice_amt)} (${b.invoice_cnt} ${t('dr.mbr.pen')})</div>
                            <div>${t('dr.mbr.po')}: ${UI.fmt(b.po_amt)} (${b.po_cnt} ${t('dr.mbr.pen')})</div>
                            <div>${t('dr.mbr.so')}: ${b.so_cnt} ${t('dr.mbr.pen')}</div>
                        </div>
                        <div style="background:#f4ecf7;padding:14px;border-radius:8px;">
                            <div style="font-weight:700;color:#6c3483;margin-bottom:6px;">👥 ${t('dr.mbr.hr')}</div>
                            <div>${t('dr.eff.kpi.emp')}: <b>${h.employee_cnt}</b></div>
                            <div>${t('dr.eff.kpi.salary')}: ${UI.fmt(h.salary_total)}</div>
                            <div>${t('dr.eff.kpi.per_salary')}: ${UI.fmt(h.avg_salary)}</div>
                        </div>
                        <div style="background:#e8f8f5;padding:14px;border-radius:8px;">
                            <div style="font-weight:700;color:#117a65;margin-bottom:6px;">⚙️ ${t('dr.mbr.efficiency')}</div>
                            <div>${t('dr.eff.kpi.per_output')}: <b>${UI.fmt(e.per_capita_output)}</b></div>
                            <div>${t('dr.eff.kpi.per_hours')}: ${UI.fmt(e.per_capita_hours)} h</div>
                            <div>${t('dr.sum.col.work_ratio')}: ${e.work_ratio}%</div>
                            <div>${t('dr.mbr.report_users')}: ${e.report_users} (${e.report_days} ${t('dr.mbr.days')})</div>
                        </div>
                    </div>

                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;">
                        <div>
                            <h4 style="margin:0 0 10px 0;">🏆 ${t('dr.mbr.top')}</h4>
                            <table class="data-table" style="font-size:0.9em;">
                                <thead><tr><th>#</th><th>${t('dr.sum.col.writer')}</th><th>${t('dr.sum.col.depart')}</th><th>${t('dr.sum.col.hours')}</th></tr></thead>
                                <tbody>${r.top_performers.map((u, i) => `
                                    <tr><td>${i + 1}</td><td>${esc(u.user_id)} ${esc(u.user_name || '')}</td><td>${esc(u.depart_id || '-')}</td><td class="num">${UI.fmt(u.total_hours)}</td></tr>`).join('') || `<tr><td colspan="4" style="text-align:center;color:#95a5a6;">${t('dr.empty')}</td></tr>`}
                                </tbody>
                            </table>
                        </div>
                        <div>
                            <h4 style="margin:0 0 10px 0;">⚠️ ${t('dr.mbr.bottom')}</h4>
                            <table class="data-table" style="font-size:0.9em;">
                                <thead><tr><th>#</th><th>${t('dr.sum.col.writer')}</th><th>${t('dr.sum.col.depart')}</th><th>${t('dr.sum.col.hours')}</th></tr></thead>
                                <tbody>${r.bottom_performers.map((u, i) => `
                                    <tr style="background:#fdf6e3;"><td>${i + 1}</td><td>${esc(u.user_id)} ${esc(u.user_name || '')}</td><td>${esc(u.depart_id || '-')}</td><td class="num">${UI.fmt(u.total_hours)}</td></tr>`).join('') || `<tr><td colspan="4" style="text-align:center;color:#95a5a6;">${t('dr.empty')}</td></tr>`}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div style="margin-top:18px;">
                        <h4 style="margin:0 0 10px 0;">🏢 ${t('dr.eff.dept_title')}</h4>
                        <table class="data-table" style="font-size:0.9em;">
                            <thead><tr><th>${t('dr.sum.col.depart')}</th><th>${t('dr.eff.kpi.emp')}</th><th>${t('dr.eff.kpi.hours')}</th><th>${t('dr.eff.kpi.per_hours')}</th></tr></thead>
                            <tbody>${r.departments.map(dp => `
                                <tr>
                                    <td>${esc(tDept(dp.depart_id))}</td>
                                    <td class="num">${dp.emp_cnt}</td>
                                    <td class="num">${UI.fmt(dp.total_hours)}</td>
                                    <td class="num">${dp.emp_cnt > 0 ? UI.fmt(Math.round(dp.total_hours / dp.emp_cnt * 100) / 100) : 0}</td>
                                </tr>`).join('') || `<tr><td colspan="4" style="text-align:center;color:#95a5a6;">${t('dr.empty')}</td></tr>`}
                            </tbody>
                        </table>
                    </div>

                    <div style="margin-top:14px;font-size:0.8em;color:#95a5a6;">${t('dr.mbr.gen_at')}: ${esc(r.generated_at)}</div>`;
            } catch (e) { el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`; }
        },

        async pushMgmtReport() {
            const y = document.getElementById('mbrYear').value;
            const mm = document.getElementById('mbrMonth').value;
            const ym = y + '/' + mm;
            try {
                const res = await API.post('/api/daily-report/monthly-business-report/push', { bu_no: State.bu_no, YYYY_MM: ym });
                const d = res.data;
                if (d.delivered) {
                    UI.toast(`${t('dr.mbr.pushed_ok')}：${esc(ym)} → ${d.recipients.length} 位高管`, 'success');
                } else {
                    UI.toast(`${t('dr.mbr.push_failed')}：${esc(d.message || '')}`, 'error');
                }
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        // ============ P2-② 高管报告收件箱 ============
        openMgmtInbox() {
            this.view = 'mgmtInbox';
            this.destroyCharts();
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <h3 style="margin:0;">📨 ${t('dr.mbr.inbox')}</h3>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.openMgmtReport()">↩️ ${t('dr.mbr.back_to_report')}</button>
                    </div>
                    <div id="inboxBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            this.loadMgmtInbox();
        },

        async loadMgmtInbox() {
            const el = document.getElementById('inboxBody');
            if (!el) return;
            try {
                const res = await API.get('/api/daily-report/mgmt-reports?bu_no=' + encodeURIComponent(State.bu_no));
                const rows = res.data || [];
                if (rows.length === 0) {
                    el.innerHTML = `<p style="color:#95a5a6;text-align:center;padding:30px;">${t('dr.empty')}</p>`;
                    return;
                }
                const statusBadge = s => {
                    if (s === 'PUSHED') return '<span style="background:#d4efdf;color:#196f3d;padding:2px 8px;border-radius:10px;font-size:0.8em;">✓ ' + t('dr.mbr.st_pushed') + '</span>';
                    if (s === 'FAILED') return '<span style="background:#fadbd8;color:#922b21;padding:2px 8px;border-radius:10px;font-size:0.8em;">✗ ' + t('dr.mbr.st_failed') + '</span>';
                    return '<span style="background:#fcf3cf;color:#7d6608;padding:2px 8px;border-radius:10px;font-size:0.8em;">' + t('dr.mbr.st_pending') + '</span>';
                };
                el.innerHTML = `
                    <table class="data-table" style="font-size:0.9em;">
                        <thead><tr>
                            <th>${t('dr.mbr.col_period')}</th><th>${t('dr.mbr.col_status')}</th>
                            <th>${t('dr.mbr.col_output')}</th><th>${t('dr.mbr.col_emp')}</th><th>${t('dr.mbr.col_per_output')}</th>
                            <th>${t('dr.mbr.col_pusher')}</th><th>${t('dr.mbr.col_push_time')}</th>
                            <th>${t('dr.mbr.col_delivered')}</th><th>${t('dr.mbr.col_recipients')}</th>
                            <th>${t('dr.mbr.col_action')}</th>
                        </tr></thead>
                        <tbody>${rows.map(r => `
                            <tr>
                                <td><b>${esc(r.YYYY_MM)}</b></td>
                                <td>${statusBadge(r.status)}</td>
                                <td class="num">${UI.fmt(Number(r.output) || 0)}</td>
                                <td class="num">${Number(r.employee_cnt) || 0}</td>
                                <td class="num">${UI.fmt(Number(r.per_capita_output) || 0)}</td>
                                <td>${esc(r.pushed_by_name || r.pushed_by || '-')}</td>
                                <td style="font-size:0.8em;">${esc(r.pushed_time || '-')}</td>
                                <td style="font-size:0.8em;">${esc(r.delivered_time || '-')}${r.error_msg ? `<div style="color:#e74c3c;font-size:0.75em;">${esc(r.error_msg)}</div>` : ''}</td>
                                <td style="font-size:0.75em;max-width:180px;word-break:break-all;">${esc(r.recipients || '-')}</td>
                                <td><button class="btn btn-primary" style="padding:2px 10px;font-size:0.8em;" onclick="DRApp.viewMgmtReport(${r.id})">${t('dr.mbr.col_view')}</button></td>
                            </tr>`).join('')}
                        </tbody>
                    </table>`;
            } catch (e) { el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`; }
        },

        async viewMgmtReport(id) {
            try {
                const res = await API.get('/api/daily-report/mgmt-reports/' + id);
                const r = res.data;
                const rd = r.report_data || {};
                const b = rd.business || {}, h = rd.hr || {}, e = rd.efficiency || {};
                const deptRows = (rd.departments || []).map(d => `
                    <tr><td>${esc(d.depart_id)}</td><td class="num">${d.emp_cnt}</td><td class="num">${UI.fmt(d.total_hours)}</td></tr>`).join('');
                const topRows = (rd.top_performers || []).map((u, i) => `
                    <tr><td>${i + 1}</td><td>${esc(u.user_id)} ${esc(u.user_name || '')}</td><td>${esc(u.depart_id || '-')}</td><td class="num">${UI.fmt(u.total_hours)}</td></tr>`).join('');
                this.c.innerHTML = `
                    <div class="card">
                        <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                            <h3 style="margin:0;">📑 ${esc(r.bu_no)} · ${esc(r.YYYY_MM)}</h3>
                            <button class="btn" style="margin-left:auto;" onclick="DRApp.openMgmtInbox()">↩️ ${t('dr.mbr.back_to_inbox')}</button>
                        </div>
                        <div style="margin-top:12px;">
                            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:16px;">
                                <div style="background:#eaf2f8;padding:14px;border-radius:8px;">
                                    <div style="font-weight:700;color:#1a5276;margin-bottom:6px;">💰 ${t('dr.mbr.business')}</div>
                                    <div>${t('dr.eff.kpi.output')}: <b>${UI.fmt(b.output)}</b></div>
                                    <div>${t('dr.mbr.invoice')}: ${UI.fmt(b.invoice_amt)}</div>
                                    <div>${t('dr.mbr.po')}: ${UI.fmt(b.po_amt)}</div>
                                </div>
                                <div style="background:#f4ecf7;padding:14px;border-radius:8px;">
                                    <div style="font-weight:700;color:#6c3483;margin-bottom:6px;">👥 ${t('dr.mbr.hr')}</div>
                                    <div>${t('dr.eff.kpi.emp')}: <b>${h.employee_cnt}</b></div>
                                    <div>${t('dr.eff.kpi.salary')}: ${UI.fmt(h.salary_total)}</div>
                                </div>
                                <div style="background:#e8f8f5;padding:14px;border-radius:8px;">
                                    <div style="font-weight:700;color:#117a65;margin-bottom:6px;">⚙️ ${t('dr.mbr.efficiency')}</div>
                                    <div>${t('dr.eff.kpi.per_output')}: <b>${UI.fmt(e.per_capita_output)}</b></div>
                                    <div>${t('dr.eff.kpi.per_hours')}: ${e.per_capita_hours} h</div>
                                </div>
                            </div>
                            <h4>🏆 Top 5</h4>
                            <table class="data-table" style="font-size:0.9em;margin-bottom:16px;">
                                <thead><tr><th>#</th><th>${t('dr.sum.col.writer')}</th><th>${t('dr.sum.col.depart')}</th><th>${t('dr.sum.col.hours')}</th></tr></thead>
                                <tbody>${topRows}</tbody>
                            </table>
                            <h4>🏢 部门</h4>
                            <table class="data-table" style="font-size:0.9em;">
                                <thead><tr><th>${t('dr.sum.col.depart')}</th><th>${t('dr.eff.kpi.emp')}</th><th>${t('dr.eff.kpi.hours')}</th></tr></thead>
                                <tbody>${deptRows}</tbody>
                            </table>
                            <div style="margin-top:14px;font-size:0.8em;color:#7f8c8d;">
                                ${t('dr.mbr.col_push_time')}: ${esc(r.pushed_time)} · ${t('dr.mbr.col_pusher')}: ${esc(r.pushed_by_name)}
                            </div>
                        </div>
                    </div>`;
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        // ============ M1 年度绩效自动生成 + 分布图 ============
        openAnnualReview() {
            this.view = 'annualReview';
            this.destroyCharts();
            const lf = this.currentListFilters();
            if (!this._arY) this._arY = String(lf.year);
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.ar.year')}：</b><select id="arYear">${this.yearOptions(this._arY)}</select></label>
                        <label>${t('dr.ar.grade')}：
                            <select id="arGrade">
                                <option value="">${t('dr.ar.all_grades')}</option>
                                <option value="S">S</option><option value="A">A</option>
                                <option value="B">B</option><option value="C">C</option>
                            </select>
                        </label>
                        <label>${t('dr.sum.col.depart')}：
                            <select id="arDept"><option value="">${t('dr.ar.all_depts')}</option></select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadAnnualReview()">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" style="background:#7d6608;color:#fff;" onclick="DRApp.generateAnnualReview()">⚙️ ${t('dr.ar.generate')}</button>
                        <button class="btn" style="background:#1b4f72;color:#fff;" onclick="DRApp.exportAnnualReview()">📥 ${t('dr.ar.export')}</button>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="arBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            // 部门下拉（从 meta 填充）
            const deptSel = document.getElementById('arDept');
            (this.meta?.depts || []).forEach(d => {
                const o = document.createElement('option');
                o.value = d.dept_id || d; o.textContent = tDept(d.dept_name || d.dept_id || d);
                deptSel.appendChild(o);
            });
            this.loadAnnualReview();
        },

        async loadAnnualReview() {
            const el = document.getElementById('arBody');
            if (!el) return;
            const y = document.getElementById('arYear').value;
            const grade = document.getElementById('arGrade').value;
            const dept = document.getElementById('arDept').value;
            this._arY = y;
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                let url = '/api/daily-report/annual-review?bu_no=' + encodeURIComponent(State.bu_no) + '&year=' + encodeURIComponent(y);
                if (grade) url += '&grade=' + encodeURIComponent(grade);
                if (dept) url += '&depart_id=' + encodeURIComponent(dept);
                const res = await API.get(url);
                const d = res.data;
                this._arData = d;
                const list = d.list || [];
                const dist = d.distribution || { grade_counts: {}, histogram: [], dept_grade: [], avg_score: 0, total: 0 };
                if (dist.total === 0) {
                    el.innerHTML = `<div style="text-align:center;padding:40px;color:#95a5a6;">
                        <p style="font-size:2em;">🏆</p>
                        <p>${t('dr.ar.empty').replace('{year}', y)}</p>
                        <p style="font-size:0.9em;">${t('dr.ar.empty_hint')}</p>
                    </div>`;
                    return;
                }
                const GRADE_STYLE = {
                    S: 'background:#f1c40f;color:#7e5500;',
                    A: 'background:#27ae60;color:#fff;',
                    B: 'background:#e67e22;color:#fff;',
                    C: 'background:#e74c3c;color:#fff;'
                };
                const badge = g => `<span style="display:inline-block;width:26px;height:26px;line-height:26px;border-radius:50%;text-align:center;font-weight:700;${GRADE_STYLE[g] || ''}">${esc(g)}</span>`;
                const gc = dist.grade_counts;

                el.innerHTML = `
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px;">
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;text-align:center;">
                            <div style="color:#7f8c8d;font-size:0.85em;">${t('dr.ar.headcount')}</div>
                            <div style="font-size:1.6em;font-weight:700;color:#2c3e50;">${dist.total}</div>
                        </div>
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;text-align:center;">
                            <div style="color:#7f8c8d;font-size:0.85em;">${t('dr.ar.avg_score')}</div>
                            <div style="font-size:1.6em;font-weight:700;color:#1b4f72;">${UI.fmt(dist.avg_score)}</div>
                        </div>
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;text-align:center;">
                            <div style="color:#7f8c8d;font-size:0.85em;">S/A ${t('dr.ar.excellent')}</div>
                            <div style="font-size:1.6em;font-weight:700;color:#27ae60;">${((gc.S || 0) + (gc.A || 0))} <span style="font-size:0.55em;color:#95a5a5;">(${dist.total ? Math.round(((gc.S || 0) + (gc.A || 0)) / dist.total * 1000) / 10 : 0}%)</span></div>
                        </div>
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;text-align:center;">
                            <div style="color:#7f8c8d;font-size:0.85em;">S / A / B / C</div>
                            <div style="font-size:1.2em;font-weight:700;padding-top:6px;">
                                <span style="color:#b7950b;">${gc.S || 0}</span> /
                                <span style="color:#27ae60;">${gc.A || 0}</span> /
                                <span style="color:#e67e22;">${gc.B || 0}</span> /
                                <span style="color:#e74c3c;">${gc.C || 0}</span>
                            </div>
                        </div>
                    </div>

                    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-bottom:18px;">
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                            <h4 style="margin:0 0 8px;text-align:center;font-size:0.95em;">${t('dr.ar.chart_grade')}</h4>
                            <canvas id="arGradeChart" height="180"></canvas>
                        </div>
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                            <h4 style="margin:0 0 8px;text-align:center;font-size:0.95em;">${t('dr.ar.chart_hist')}</h4>
                            <canvas id="arHistChart" height="180"></canvas>
                        </div>
                        <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                            <h4 style="margin:0 0 8px;text-align:center;font-size:0.95em;">${t('dr.ar.chart_dept')}</h4>
                            <canvas id="arDeptChart" height="180"></canvas>
                        </div>
                    </div>

                    <table class="data-table" style="font-size:0.9em;">
                        <thead><tr>
                            <th>#</th><th>${t('dr.sum.col.writer')}</th><th>${t('dr.sum.col.depart')}</th>
                            <th>${t('dr.ar.total')}</th><th>${t('dr.ar.grade')}</th>
                            <th>${t('dr.ar.s_hours')}</th><th>${t('dr.ar.s_timely')}</th>
                            <th>${t('dr.ar.s_work')}</th><th>${t('dr.ar.s_penalty')}</th><th>🎯 ${t('dr.okr.bonus')}</th>
                            <th>${t('dr.ar.months')}</th><th>${t('dr.ar.over_m')}</th><th>${t('dr.ar.detail')}</th>
                        </tr></thead>
                        <tbody>${list.map((r, i) => `
                            <tr style="cursor:pointer;" onclick="DRApp.viewAnnualDetail(${r.id})">
                                <td class="num">${i + 1}</td>
                                <td>${esc(r.user_id)} ${esc(r.user_name || '')}</td>
                                <td>${esc(r.depart_id || '-')}</td>
                                <td class="num" style="font-weight:700;font-size:1.05em;">${UI.fmt(r.total_score)}</td>
                                <td style="text-align:center;">${badge(r.grade)}</td>
                                <td class="num">${UI.fmt(r.score_hours)}</td>
                                <td class="num">${UI.fmt(r.score_timeliness)}</td>
                                <td class="num">${UI.fmt(r.score_workratio)}</td>
                                <td class="num">${UI.fmt(r.score_penalty)}</td>
                                <td class="num" style="color:${Number(r.okr_bonus) > 0 ? '#27ae60' : '#95a5a6'};font-weight:700;">+${UI.fmt(Number(r.okr_bonus) || 0)}</td>
                                <td class="num">${r.months_submitted}</td>
                                <td class="num" style="color:${r.over_months > 0 ? '#e74c3c' : '#27ae60'};font-weight:700;">${r.over_months}</td>
                                <td><button class="btn btn-primary" style="padding:2px 10px;font-size:0.8em;">${t('dr.ar.view')}</button></td>
                            </tr>`).join('')}
                        </tbody>
                    </table>`;

                // 图1：等第甜甜圈
                this.charts.push(new Chart(document.getElementById('arGradeChart'), {
                    type: 'doughnut',
                    data: {
                        labels: ['S', 'A', 'B', 'C'],
                        datasets: [{
                            data: [gc.S || 0, gc.A || 0, gc.B || 0, gc.C || 0],
                            backgroundColor: ['#f1c40f', '#27ae60', '#e67e22', '#e74c3c']
                        }]
                    },
                    options: { responsive: true, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } } }
                }));
                // 图2：分数直方图
                this.charts.push(new Chart(document.getElementById('arHistChart'), {
                    type: 'bar',
                    data: {
                        labels: dist.histogram.map(h => h.bin),
                        datasets: [{ label: t('dr.ar.headcount'), data: dist.histogram.map(h => h.count),
                            backgroundColor: 'rgba(27,79,114,0.65)' }]
                    },
                    options: { responsive: true, plugins: { legend: { display: true, position: 'top', labels: { usePointStyle: true, padding: 12 } } },
                        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
                }));
                // 图3：部门 × 等第堆叠
                const deptRows = dist.dept_grade;
                this.charts.push(new Chart(document.getElementById('arDeptChart'), {
                    type: 'bar',
                    data: {
                        labels: deptRows.map(x => x.depart_id || '-'),
                        datasets: [
                            { label: 'S', data: deptRows.map(x => x.S), backgroundColor: '#f1c40f' },
                            { label: 'A', data: deptRows.map(x => x.A), backgroundColor: '#27ae60' },
                            { label: 'B', data: deptRows.map(x => x.B), backgroundColor: '#e67e22' },
                            { label: 'C', data: deptRows.map(x => x.C), backgroundColor: '#e74c3c' }
                        ]
                    },
                    options: { responsive: true,
                        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } },
                        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } }
                }));
            } catch (e) { el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`; }
        },

        async generateAnnualReview() {
            const y = document.getElementById('arYear').value;
            if (!confirm(t('dr.ar.confirm_gen').replace('{year}', y))) return;
            const btn = document.querySelector('#arBody')?.previousElementSibling?.querySelector('button[onclick^="DRApp.generateAnnualReview"]');
            try {
                if (btn) { btn.disabled = true; btn.textContent = '⏳ ' + t('loading'); }
                const res = await API.post('/api/daily-report/annual-review/generate', { bu_no: State.bu_no, yyyy: y });
                UI.toast(res.message || t('dr.ar.gen_ok'), 'success');
                this.loadAnnualReview();
            } catch (e) { UI.toast(e.message, 'error'); }
            finally { if (btn) { btn.disabled = false; btn.textContent = '⚙️ ' + t('dr.ar.generate'); } }
        },

        exportAnnualReview() {
            const y = document.getElementById('arYear').value;
            API.download('/api/daily-report/export/annual-review.xlsx?bu_no=' + encodeURIComponent(State.bu_no) + '&year=' + encodeURIComponent(y))
                .catch(e => UI.toast(e.message, 'error'));
        },

        async viewAnnualDetail(id) {
            this.view = 'annualDetail';
            this.destroyCharts();
            this.c.innerHTML = `<div class="card"><p style="color:#7f8c8d;">${t('loading')}</p></div>`;
            try {
                const res = await API.get('/api/daily-report/annual-review/' + id);
                const r = res.data;
                const months = (r.review_data && r.review_data.months) || [];
                const GRADE_STYLE = {
                    S: 'background:#f1c40f;color:#7e5500;', A: 'background:#27ae60;color:#fff;',
                    B: 'background:#e67e22;color:#fff;', C: 'background:#e74c3c;color:#fff;'
                };
                this.c.innerHTML = `
                    <div class="card">
                        <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                            <h3 style="margin:0;">🏆 ${esc(r.yyyy)} ${t('dr.ar.title')} · ${esc(r.user_id)} ${esc(r.user_name || '')}
                                <span style="display:inline-block;width:30px;height:30px;line-height:30px;border-radius:50%;text-align:center;font-weight:700;margin-left:8px;${GRADE_STYLE[r.grade] || ''}">${esc(r.grade)}</span>
                                <span style="font-size:0.8em;color:#7f8c8d;margin-left:8px;">${esc(r.depart_id || '')}</span>
                            </h3>
                            <button class="btn" style="margin-left:auto;" onclick="DRApp.openAnnualReview()">↩️ ${t('dr.ar.back_list')}</button>
                        </div>
                        <div style="margin-top:14px;">
                            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:18px;">
                                <div style="background:#fef9e7;padding:14px;border-radius:8px;text-align:center;">
                                    <div style="color:#7f8c8d;font-size:0.85em;">${t('dr.ar.total')}</div>
                                    <div style="font-size:1.8em;font-weight:700;color:#7d6608;">${UI.fmt(Number(r.total_score))}</div>
                                </div>
                                <div style="background:#eaf2f8;padding:14px;border-radius:8px;">
                                    <div style="color:#7f8c8d;font-size:0.85em;margin-bottom:6px;">${t('dr.ar.s_hours')}（40%）</div>
                                    <div style="font-size:1.3em;font-weight:700;">${UI.fmt(Number(r.score_hours))}</div>
                                </div>
                                <div style="background:#e8f8f5;padding:14px;border-radius:8px;">
                                    <div style="color:#7f8c8d;font-size:0.85em;margin-bottom:6px;">${t('dr.ar.s_timely')}（30%）</div>
                                    <div style="font-size:1.3em;font-weight:700;">${UI.fmt(Number(r.score_timeliness))}</div>
                                </div>
                                <div style="background:#f4ecf7;padding:14px;border-radius:8px;">
                                    <div style="color:#7f8c8d;font-size:0.85em;margin-bottom:6px;">${t('dr.ar.s_work')}（20%）</div>
                                    <div style="font-size:1.3em;font-weight:700;">${UI.fmt(Number(r.score_workratio))}</div>
                                </div>
                                <div style="background:#fdedec;padding:14px;border-radius:8px;">
                                    <div style="color:#7f8c8d;font-size:0.85em;margin-bottom:6px;">${t('dr.ar.s_penalty')}（10%）</div>
                                    <div style="font-size:1.3em;font-weight:700;">${UI.fmt(Number(r.score_penalty))}</div>
                                </div>
                                <div style="background:#e9f7ef;padding:14px;border-radius:8px;">
                                    <div style="color:#7f8c8d;font-size:0.85em;margin-bottom:6px;">🎯 ${t('dr.okr.bonus')}（+5）</div>
                                    <div style="font-size:1.3em;font-weight:700;color:#27ae60;">+${UI.fmt(Number(r.okr_bonus) || 0)}</div>
                                    <div style="font-size:0.78em;color:#7f8c8d;margin-top:2px;">${r.review_data && r.review_data.okr_avg_progress != null ? t('dr.okr.progress') + ' ' + Math.round(r.review_data.okr_avg_progress * 10) / 10 + '%' : ''}</div>
                                </div>
                            </div>
                            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px;">
                                <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                                    <h4 style="margin:0 0 8px;text-align:center;font-size:0.95em;">${t('dr.ar.radar')}</h4>
                                    <canvas id="arRadar" height="200"></canvas>
                                </div>
                                <div style="background:#fff;border:1px solid #e8e8e8;border-radius:8px;padding:12px;">
                                    <h4 style="margin:0 0 8px;text-align:center;font-size:0.95em;">${t('dr.ar.trend12')}</h4>
                                    <canvas id="arLine" height="200"></canvas>
                                </div>
                            </div>
                            <h4>${t('dr.ar.month_detail')}</h4>
                            <table class="data-table" style="font-size:0.85em;">
                                <thead><tr>
                                    <th>${t('dr.ar.col_ym')}</th><th>${t('dr.sum.col.days')}</th>
                                    <th>${t('dr.sum.col.hours')}</th><th>${t('dr.sum.col.target_h')}</th>
                                    <th>${t('dr.sum.col.achieve')}</th><th>${t('dr.sum.col.work_ratio')}</th>
                                    <th>${t('dr.sum.col.delays')}</th><th>${t('dr.sum.col.unresolved')}</th>
                                    <th>🎯 ${t('dr.okr.progress')}</th>
                                    <th>${t('dr.ar.col_locked')}</th>
                                </tr></thead>
                                <tbody>${months.map(m => `
                                    <tr${m.locked ? ' style="background:#fef9e7;"' : ''}>
                                        <td><b>${esc(m.YYYY_MM)}</b><div style="font-size:0.78em;color:#95a5a6;">${esc(m.okr_objective || '')}</div></td>
                                        <td class="num">${m.report_days}${m.due_days ? '/' + m.due_days : ''}</td>
                                        <td class="num">${UI.fmt(m.total_hours)}</td>
                                        <td class="num">${m.target_hours != null ? UI.fmt(m.target_hours) : '-'}</td>
                                        <td class="num" style="color:${m.hours_achieve == null ? '#95a5a6' : m.hours_achieve >= 100 ? '#27ae60' : m.hours_achieve >= 85 ? '#e67e22' : '#e74c3c'};">${m.hours_achieve != null ? m.hours_achieve + '%' : '-'}</td>
                                        <td class="num">${m.work_ratio}%</td>
                                        <td class="num" style="color:${m.max_delays != null && m.delay_cnt > m.max_delays ? '#e74c3c' : ''};">${m.delay_cnt}${m.max_delays != null ? '/' + m.max_delays : ''}</td>
                                        <td class="num" style="color:${m.max_unresolved != null && m.unresolved_cnt > m.max_unresolved ? '#e74c3c' : ''};">${m.unresolved_cnt}${m.max_unresolved != null ? '/' + m.max_unresolved : ''}</td>
                                        <td class="num" style="font-weight:700;color:${m.okr_progress == null ? '#95a5a6' : m.okr_progress >= 100 ? '#27ae60' : m.okr_progress >= 70 ? '#2980b9' : '#e67e22'};">${m.okr_progress != null ? Math.round(m.okr_progress * 10) / 10 + '%' : '-'}</td>
                                        <td style="text-align:center;">${m.locked ? '🔒' : ''}</td>
                                    </tr>`).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>`;

                // 雷达图（四维标准化）
                this.charts.push(new Chart(document.getElementById('arRadar'), {
                    type: 'radar',
                    data: {
                        labels: [t('dr.ar.s_hours'), t('dr.ar.s_timely'), t('dr.ar.s_work'), t('dr.ar.s_penalty')],
                        datasets: [{
                            label: r.user_name || r.user_id,
                            data: [Number(r.score_hours), Number(r.score_timeliness), Number(r.score_workratio), Number(r.score_penalty)],
                            backgroundColor: 'rgba(125,102,8,0.2)', borderColor: '#7d6608', pointBackgroundColor: '#7d6608'
                        }]
                    },
                    options: { responsive: true, scales: { r: { min: 0, max: 100, ticks: { stepSize: 25 } } } }
                }));
                // 12 月趋势
                this.charts.push(new Chart(document.getElementById('arLine'), {
                    type: 'line',
                    data: {
                        labels: months.map(m => m.YYYY_MM),
                        datasets: [
                            { label: t('dr.sum.col.achieve'), data: months.map(m => m.hours_achieve),
                              borderColor: '#2980b9', backgroundColor: 'rgba(41,128,185,0.1)', tension: 0.3, yAxisID: 'y' },
                            { label: t('dr.sum.col.work_ratio'), data: months.map(m => m.work_ratio),
                              borderColor: '#27ae60', backgroundColor: 'rgba(39,174,92,0.08)', tension: 0.3, yAxisID: 'y', borderDash: [5, 4] },
                            { label: '🎯 ' + t('dr.okr.progress'), data: months.map(m => m.okr_progress),
                              borderColor: '#8e44ad', backgroundColor: 'rgba(142,68,173,0.08)', tension: 0.3, yAxisID: 'y', spanGaps: true }
                        ]
                    },
                    options: { responsive: true,
                        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } },
                        scales: {
                            y: { min: 0, max: 120, title: { display: true, text: '%' } }
                        } }
                }));
            } catch (e) {
                this.c.innerHTML = `<div class="card"><p style="color:#e74c3c;">${esc(e.message)}</p></div>`;
            }
        },

        // ============ 签核管理面板 ============
        openSignoff() {
            this.view = 'signoff';
            this.destroyCharts();
            const lf = this.currentListFilters();
            if (!this._signYM) {
                this._signYM = { year: lf.year, mm: lf.mm };
            }
            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        <label><b>${t('dr.sign.period')}：</b>
                            <select id="drsYear">${this.yearOptions(this._signYM.year)}</select> /
                            <select id="drsMonth">${this.monthOptions(this._signYM.mm)}</select>
                        </label>
                        <button class="btn btn-primary" onclick="DRApp.loadLocks()">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" style="background:#8e44ad;color:#fff;" onclick="DRApp.lockSelected()">🔒 ${t('dr.sign.lock_selected')}</button>
                        <button class="btn" style="background:#6c3483;color:#fff;" onclick="DRApp.lockAll()">🔒 ${t('dr.sign.lock_all')}</button>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="drsBody" style="margin-top:12px;">${t('loading')}</div>
                </div>`;
            this.loadLocks();
        },

        signYM() {
            const y = document.getElementById('drsYear').value;
            const mm = document.getElementById('drsMonth').value;
            this._signYM = { year: y, mm };
            return `${y}-${mm}`;
        },

        async loadLocks() {
            const el = document.getElementById('drsBody');
            if (!el) return;
            const ym = this.signYM();
            const senior = !!(this.me && this.me.isSenior);
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const res = await API.get('/api/daily-report/locks?bu_no=' + encodeURIComponent(State.bu_no) + '&YYYY_MM=' + encodeURIComponent(ym));
                const rows = res.data || [];
                this._lockRows = rows;
                if (rows.length === 0) {
                    el.innerHTML = UI.empty('📭', t('dr.sign.empty'));
                    return;
                }
                const statusBadge = (r) => {
                    if (r.locked) return `<span style="color:#8e44ad;font-weight:700;">🔒 ${t('dr.sign.status.locked')}</span>`;
                    if (r.lock_status === 'UNLOCKED') return `<span style="color:#7f8c8d;">🔓 ${t('dr.sign.status.unlocked')}</span>`;
                    return `<span style="color:#27ae60;">${t('dr.sign.status.none')}</span>`;
                };
                const lockInfo = (r) => r.locked
                    ? `${esc(r.locked_by_name || r.locked_by || '')}<br><span style="color:#7f8c8d;font-size:0.85em;">${this.fmtDT(r.locked_time)}</span>`
                    : (r.lock_status === 'UNLOCKED'
                        ? `<span style="color:#d35400;">${esc(r.unlocked_by_name || r.unlocked_by || '')} ${this.fmtDT(r.unlocked_time)}</span><br><span style="color:#7f8c8d;font-size:0.85em;">${esc(r.unlock_reason || '')}</span>`
                        : '-');
                el.innerHTML = `<table class="data-table">
                    <thead><tr>
                        <th style="width:36px;"></th>
                        <th>${t('dr.sign.col.writer')}</th><th>${t('dr.sign.col.depart')}</th>
                        <th>${t('dr.sign.col.reports')}</th><th>${t('dr.sign.col.hours')}</th>
                        <th>${t('dr.sign.col.delays')}</th><th>${t('dr.sign.col.unresolved')}</th>
                        <th>${t('dr.sign.col.status')}</th><th>${t('dr.sign.col.info')}</th>
                        <th>${t('dr.sign.col.action')}</th>
                    </tr></thead>
                    <tbody>${rows.map(r => `
                        <tr${r.locked ? ' style="background:#f4ecf7;"' : ''}>
                            <td><input type="checkbox" class="drs-chk" data-uid="${esc(r.user_id)}" ${r.locked ? 'disabled' : ''}></td>
                            <td>${esc(r.user_id)} - ${esc(r.user_name || '')}</td>
                            <td>${esc(r.depart_id || '-')}</td>
                            <td class="num">${r.report_cnt}</td>
                            <td class="num">${UI.fmt(r.hours)}</td>
                            <td class="num" style="color:${r.delays ? '#e67e22' : ''};">${r.delays}</td>
                            <td class="num" style="color:${r.unresolved ? '#e74c3c' : ''};">${r.unresolved}</td>
                            <td>${statusBadge(r)}</td>
                            <td style="max-width:220px;font-size:0.88em;">${lockInfo(r)}</td>
                            <td>${(senior && r.locked) ? `<button class="btn btn-sm" style="background:#d35400;color:#fff;" data-unlock-uid="${esc(r.user_id)}" data-unlock-name="${esc(r.user_name || r.user_id)}">🔓 ${t('dr.sign.unlock')}</button>` : '-'}</td>
                        </tr>`).join('')}
                    </tbody></table>`;
                el.querySelectorAll('button[data-unlock-uid]').forEach(btn => {
                    btn.addEventListener('click', () => this.askUnlock(btn.dataset.unlockUid, btn.dataset.unlockName));
                });
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c;">${t('dr.msg.load_fail')}: ${esc(e.message)}</p>`;
            }
        },

        async lockSelected() {
            const uids = Array.from(document.querySelectorAll('.drs-chk:checked')).map(c => c.dataset.uid);
            if (uids.length === 0) { UI.toast(t('dr.sign.pick_first'), 'error'); return; }
            if (!confirm(t('dr.sign.confirm_lock').replace('{n}', uids.length))) return;
            const ym = this._signYM.year + '/' + this._signYM.mm;
            try {
                const res = await API.post('/api/daily-report/lock', { bu_no: State.bu_no, YYYY_MM: ym, user_ids: uids });
                UI.toast(res.message || 'OK', 'success');
                this.loadLocks();
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        async lockAll() {
            if (!confirm(t('dr.sign.confirm_lock_all'))) return;
            const ym = this._signYM.year + '/' + this._signYM.mm;
            try {
                const res = await API.post('/api/daily-report/lock', { bu_no: State.bu_no, YYYY_MM: ym, batch: true });
                UI.toast(res.message || 'OK', 'success');
                this.loadLocks();
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        askUnlock(uid, uname) {
            UI.modal(`🔓 ${t('dr.sign.unlock')} - ${esc(uname)} (${esc(uid)})`, `
                <div style="line-height:1.8;margin-bottom:8px;color:#a04000;">${t('dr.sign.unlock_notice')}</div>
                <label><b>${t('dr.sign.unlock_reason')}：</b></label>
                <textarea id="drsUnlockReason" rows="4" style="width:100%;margin-top:4px;" placeholder="${t('dr.sign.unlock_reason_ph')}"></textarea>
            `, `
                <button class="btn btn-primary" onclick="DRApp.doUnlock('${esc(uid)}','${esc(uname)}')">${t('confirm')}</button>
                <button class="btn" onclick="UI.closeModal()">${t('cancel')}</button>
            `);
        },

        async doUnlock(uid, uname) {
            const reason = (document.getElementById('drsUnlockReason').value || '').trim();
            if (!reason) { UI.toast(t('dr.sign.reason_required'), 'error'); return; }
            const ym = this._signYM.year + '/' + this._signYM.mm;
            try {
                const res = await API.post('/api/daily-report/unlock', { bu_no: State.bu_no, YYYY_MM: ym, user_id: uid, reason });
                UI.closeModal();
                UI.toast(res.message || 'OK', 'success');
                this.loadLocks();
            } catch (e) { UI.toast(e.message, 'error'); }
        },

        // ============ 审计日志查询弹窗 ============
        openAudit() {
            const lf = this.currentListFilters();
            this._auditFilter = { year: lf.year, mm: lf.mm, action: '', page: 1 };
            UI.modal(`📜 ${t('dr.audit.title')}`, `
                <div style="min-width:780px;max-width:90vw;">
                    <div class="toolbar" style="flex-wrap:wrap;gap:8px;">
                        <select id="draYear">${this.yearOptions(this._auditFilter.year)}</select> /
                        <select id="draMonth">${this.monthOptions(this._auditFilter.mm)}</select>
                        <select id="draAction">
                            <option value="">${t('dr.all')}</option>
                            ${['CREATE', 'UPDATE', 'DELETE', 'LOCK', 'UNLOCK'].map(a =>
                                `<option value="${a}">${t('dr.audit.act.' + a)}</option>`).join('')}
                        </select>
                        <button class="btn btn-primary btn-sm" onclick="DRApp.loadAudit(1)">🔍 ${t('dr.btn.query')}</button>
                    </div>
                    <div id="draBody" style="margin-top:10px;max-height:60vh;overflow:auto;">${t('loading')}</div>
                </div>
            `, `<button class="btn" onclick="UI.closeModal()">${t('modal.close')}</button>`);
            this.loadAudit(1);
        },

        auditActionBadge(a) {
            const colors = { CREATE: '#27ae60', UPDATE: '#2980b9', DELETE: '#e74c3c', LOCK: '#8e44ad', UNLOCK: '#d35400' };
            const key = 'dr.audit.act.' + a;
            return `<span style="background:${colors[a] || '#7f8c8d'};color:#fff;padding:2px 8px;border-radius:10px;font-size:0.82em;white-space:nowrap;">${t(key)}</span>`;
        },

        async loadAudit(page) {
            const el = document.getElementById('draBody');
            if (!el) return;
            const f = this._auditFilter;
            f.year = document.getElementById('draYear').value;
            f.mm = document.getElementById('draMonth').value;
            f.action = document.getElementById('draAction').value;
            f.page = page || 1;
            const qs = new URLSearchParams({ bu_no: State.bu_no, page: f.page, pageSize: 15 });
            if (f.year && f.mm) qs.set('YYYY_MM', f.year + '-' + f.mm);
            if (f.action) qs.set('action', f.action);
            el.innerHTML = `<p style="color:#7f8c8d;">${t('loading')}</p>`;
            try {
                const res = await API.get('/api/daily-report/audit-logs?' + qs.toString());
                const rows = res.data.list || [];
                this._auditRows = rows;
                if (rows.length === 0) { el.innerHTML = UI.empty('📭', t('dr.audit.empty')); return; }
                const pages = Math.max(1, Math.ceil(res.data.total / res.data.pageSize));
                el.innerHTML = `<table class="data-table" style="font-size:0.88em;">
                    <thead><tr>
                        <th>${t('dr.audit.col.time')}</th><th>${t('dr.audit.col.action')}</th>
                        <th>${t('dr.audit.col.target')}</th><th>${t('dr.audit.col.operator')}</th>
                        <th>${t('dr.audit.col.ip')}</th><th>${t('dr.audit.col.remark')}</th><th></th>
                    </tr></thead>
                    <tbody>${rows.map((r, i) => `
                        <tr>
                            <td style="white-space:nowrap;">${this.fmtDT(r.created_time)}</td>
                            <td>${this.auditActionBadge(r.action)}</td>
                            <td>${esc(r.target_user_name || r.target_user_id)}<br><span style="color:#7f8c8d;font-size:0.9em;">${esc(r.YYYY_MM || '')} ${esc(r.report_date || '')}</span></td>
                            <td>${esc(r.operator_name || r.operator_id)}</td>
                            <td style="font-size:0.85em;">${esc(r.operator_ip || '-')}</td>
                            <td style="max-width:200px;font-size:0.85em;color:#d35400;">${esc(r.remark || '-')}</td>
                            <td><button class="btn btn-sm" data-diff-idx="${i}">${t('dr.audit.view_diff')}</button></td>
                        </tr>`).join('')}
                    </tbody></table>
                    <div class="toolbar" style="justify-content:flex-end;gap:8px;margin-top:8px;">
                        <button class="btn btn-sm" ${f.page <= 1 ? 'disabled' : ''} onclick="DRApp.loadAudit(${f.page - 1})">◀</button>
                        <span>${f.page} / ${pages}</span>
                        <button class="btn btn-sm" ${f.page >= pages ? 'disabled' : ''} onclick="DRApp.loadAudit(${f.page + 1})">▶</button>
                    </div>`;
                el.querySelectorAll('button[data-diff-idx]').forEach(btn => {
                    btn.addEventListener('click', () => this.showAuditDiff(Number(btn.dataset.diffIdx)));
                });
            } catch (e) {
                el.innerHTML = `<p style="color:#e74c3c;">${esc(e.message)}</p>`;
            }
        },

        showAuditDiff(idx) {
            const r = (this._auditRows || [])[idx];
            if (!r) return;
            const pretty = (val) => {
                if (val == null || val === '') return '(' + t('dr.audit.none') + ')';
                if (typeof val === 'string') {
                    try { val = JSON.parse(val); } catch (e) { return val; }
                }
                return JSON.stringify(val, null, 2);
            };
            const block = (title, val) => `
                <div style="margin-top:8px;"><b>${title}</b></div>
                <pre style="background:#f8f9fa;border:1px solid #e0e0e0;border-radius:6px;padding:8px;max-height:260px;overflow:auto;font-size:12px;white-space:pre-wrap;word-break:break-all;">${esc(pretty(val))}</pre>`;
            UI.modal(`${t('dr.audit.view_diff')} #${r.id} - ${this.auditActionBadge(r.action)}`,
                `<div style="min-width:640px;max-width:88vw;max-height:72vh;overflow:auto;">
                    <div style="color:#7f8c8d;font-size:0.9em;">${this.fmtDT(r.created_time)}　${esc(r.operator_name || '')} (${esc(r.operator_id)})　${esc(r.operator_ip || '')}</div>
                    ${block(t('dr.audit.old_data'), r.old_data)}
                    ${block(t('dr.audit.new_data'), r.new_data)}
                    ${r.remark ? `<div style="margin-top:8px;color:#d35400;"><b>${t('dr.audit.col.remark')}：</b>${esc(r.remark)}</div>` : ''}
                </div>`,
                `<button class="btn btn-primary" onclick="UI.closeModal()">${t('modal.close')}</button>`);
        },

        // 日期时间格式化（mysql datetime / ISO 一律转本地 YYYY-MM-DD HH:mm）
        fmtDT(v) {
            if (!v) return '-';
            const s = String(v);
            if (s.includes('T')) {
                const d = new Date(s);
                if (!isNaN(d.getTime())) {
                    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ` +
                        `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
                }
            }
            return s.slice(0, 16);
        },

        // ============ 分析视图 ============
        openAnalysis(kind) {
            this.view = 'analysis';
            this.destroyCharts();
            const mgr = !!(this.me && this.me.isManager);
            // 继承列表画面的筛选上下文（年/月/部门/撰写人），避免跳回登入者+当前月
            const lf = this.currentListFilters();
            const year = lf.year;
            const mm = lf.mm;
            const deptFilter = kind === 'time' && mgr
                ? `<label>${t('dr.depart')}：<select id="draDept">${this.deptOptions(lf.depart_id)}</select></label>` : '';
            const defUser = lf.user_id || (this.me ? this.me.user_id : '');
            const writerFilter = `
                <label>${t('dr.writer')}：<select id="draUser">${mgr ? this.writerOptions(defUser) : ''}</select></label>`;

            this.c.innerHTML = `
                <div class="card">
                    <div class="toolbar" style="flex-wrap:wrap;gap:10px;">
                        ${deptFilter}
                        ${writerFilter}
                        <label>${t('dr.year')}：<select id="draYear">${this.yearOptions(year)}</select></label>
                        <label>${t('dr.month')}：<select id="draMonth">${this.monthOptions(mm)}</select></label>
                        <button class="btn btn-primary" onclick="DRApp.runAnalysis('${kind}')">🔍 ${t('dr.btn.query')}</button>
                        <button class="btn" style="margin-left:auto;" onclick="DRApp.back()">↩️ ${t('dr.btn.back')}</button>
                    </div>
                    <div id="draBody" style="margin-top:14px;">${t('loading')}</div>
                </div>`;
            if (!mgr) {
                const sel = document.getElementById('draUser');
                sel.innerHTML = `<option value="${esc(this.me.user_id)}">${esc(this.me.user_name)}</option>`;
            }
            this.runAnalysis(kind);
        },

        analysisParams() {
            const p = { bu_no: State.bu_no, year: '', month: '', depart_id: '', user_id: '' };
            const y = document.getElementById('draYear'), mo = document.getElementById('draMonth');
            const d = document.getElementById('draDept'), u = document.getElementById('draUser');
            if (y) p.year = y.value;
            if (mo) p.month = mo.value;
            if (d) p.depart_id = d.value;
            if (u) p.user_id = u.value;
            return p;
        },

        async runAnalysis(kind) {
            const body = document.getElementById('draBody');
            this.destroyCharts();
            const p = this.analysisParams();
            try {
                if (kind === 'time') {
                    body.innerHTML = `
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;">
                            <div><canvas id="drChartBar" height="260"></canvas></div>
                            <div><canvas id="drChartDonut" height="260"></canvas></div>
                        </div>
                        <div style="margin-top:8px;font-size:12px;color:#94a3b8;text-align:center;">💡 ${t('dr.an.click_hint') || '點擊柱狀圖或圓餅圖扇區可查看該分類明細'}</div>`;
                    const qs = new URLSearchParams(p);
                    const res = await API.get('/api/daily-report/analysis/time-category?' + qs.toString());
                    const labels = res.data.map(r => this.wkLabel(r.wk_type));
                    const data = res.data.map(r => Number(r.hours));
                    // 點擊鑽取：柱圖與環圖都用 index 對應 res.data
                    const drill = (elements) => {
                        if (!elements || !elements.length) return;
                        const item = res.data[elements[0].index];
                        if (item) this.openTimeDetail(item.wk_type, Number(item.hours), p);
                    };
                    this.charts.push(new Chart(document.getElementById('drChartBar'), {
                        type: 'bar',
                        data: { labels, datasets: [{ label: t('dr.axis.hours'), data, backgroundColor: COLORS }] },
                        options: { responsive: true, plugins: { legend: { display: true, position: 'top', labels: { usePointStyle: true, padding: 12 } } },
                            scales: { y: { beginAtZero: true, title: { display: true, text: t('dr.axis.hours') } } },
                            onClick: (evt, elements) => drill(elements),
                            onHover: (evt, elements) => { evt.native.target.style.cursor = elements.length ? 'pointer' : 'default'; }
                        }
                    }));
                    // 環圖百分比標籤（本頁專用插件：>3% 扇區中心顯示比率）
                    const donutPctPlugin = {
                        id: 'drDonutPct',
                        afterDraw(chart) {
                            const ds = chart.data.datasets[0];
                            const sum = ds.data.reduce((s, v) => s + Number(v || 0), 0) || 1;
                            const meta = chart.getDatasetMeta(0);
                            const ctx = chart.ctx;
                            ctx.save();
                            ctx.font = '600 11px system-ui, sans-serif';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            meta.data.forEach((el, i) => {
                                const v = Number(ds.data[i] || 0);
                                if (v <= 0) return;
                                const pct = v / sum * 100;
                                if (pct < 3) return;
                                const pos = el.getCenterPoint();
                                ctx.fillStyle = '#fff';
                                ctx.fillText(pct.toFixed(1) + '%', pos.x, pos.y);
                            });
                            ctx.restore();
                        }
                    };
                    this.charts.push(new Chart(document.getElementById('drChartDonut'), {
                        type: 'doughnut',
                        data: { labels, datasets: [{ data, backgroundColor: COLORS }] },
                        options: { responsive: true, plugins: {
                            tooltip: { callbacks: { label: (ctx) => {
                                const sum = ctx.dataset.data.reduce((s, v) => s + Number(v || 0), 0) || 1;
                                return `${ctx.label}: ${UI.fmt(ctx.parsed)} (${(ctx.parsed / sum * 100).toFixed(1)}%)`;
                            } } } },
                            onClick: (evt, elements) => drill(elements),
                            onHover: (evt, elements) => { evt.native.target.style.cursor = elements.length ? 'pointer' : 'default'; }
                        },
                        plugins: [donutPctPlugin]
                    }));
                } else if (kind === 'client') {
                    body.innerHTML = `
                        <div style="max-width:520px;margin:0 auto;"><canvas id="drChartClient" height="260"></canvas></div>
                        <div style="text-align:center;margin-top:12px;font-size:15px;font-weight:700;color:#2c3e50;">
                            ${t('dr.an.total_hours')}：<span id="drClientTotal" style="color:#2980b9;"></span>
                        </div>`;
                    const qs = new URLSearchParams(p);
                    const res = await API.get('/api/daily-report/analysis/client?' + qs.toString());
                    const labels = res.data.list.map(r => r.client_id ? r.client_id : t('dr.an.client_none'));
                    const data = res.data.list.map(r => Number(r.hours));
                    document.getElementById('drClientTotal').textContent = UI.fmt(res.data.total_hours) + ' ' + t('dr.axis.hours');
                    if (data.length === 0) { body.insertAdjacentHTML('afterbegin', UI.empty('🧩', t('dr.empty'))); }
                    this.charts.push(new Chart(document.getElementById('drChartClient'), {
                        type: 'doughnut',
                        data: { labels, datasets: [{ data, backgroundColor: COLORS }] },
                        options: { responsive: true, plugins: {
                            tooltip: { callbacks: { label: (ctx) => {
                                const sum = ctx.dataset.data.reduce((s, v) => s + Number(v || 0), 0) || 1;
                                return `${ctx.label}: ${UI.fmt(ctx.parsed)} (${(ctx.parsed / sum * 100).toFixed(1)}%)`;
                            } } } } }
                    }));
                } else if (kind === 'wheel') {
                    body.innerHTML = `
                        <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:18px;align-items:center;">
                            <div><canvas id="drChartWheel" height="280"></canvas></div>
                            <div><canvas id="drChartWL" height="200"></canvas></div>
                        </div>
                        <div id="drWheelBanner" style="margin-top:14px;padding:14px 18px;border-radius:8px;font-size:14px;line-height:1.7;"></div>`;
                    const qs = new URLSearchParams(p);
                    const res = await API.get('/api/daily-report/analysis/balance-wheel?' + qs.toString());
                    const d = res.data;
                    const labels = d.wheel.map(r => this.wkLabel(r.wk_type));
                    const data = d.wheel.map(r => Number(r.hours));
                    this.charts.push(new Chart(document.getElementById('drChartWheel'), {
                        type: 'radar',
                        data: { labels, datasets: [{ label: t('dr.axis.hours'), data,
                            backgroundColor: 'rgba(155,89,182,0.25)', borderColor: '#9b59b6', pointBackgroundColor: '#9b59b6' }] },
                        options: { responsive: true, scales: { r: { beginAtZero: true } } }
                    }));
                    this.charts.push(new Chart(document.getElementById('drChartWL'), {
                        type: 'bar',
                        data: {
                            labels: [t('dr.an.work_hours'), t('dr.an.life_hours')],
                            datasets: [{ label: t('dr.axis.hours'), data: [Number(d.work_hours), Number(d.life_hours)], backgroundColor: ['#3498db', '#27ae60'] }]
                        },
                        options: { indexAxis: 'y', plugins: { legend: { display: true, position: 'top', labels: { usePointStyle: true, padding: 12 } } },
                            scales: { x: { beginAtZero: true, title: { display: true, text: t('dr.axis.hours') } } } }
                    }));
                    const total = Number(d.work_hours) + Number(d.life_hours);
                    const ratio = total > 0 ? Number(d.life_hours) / total : 0;
                    const key = ratio < 0.2 ? 'dr.wheel.suggest_low' : ratio < 0.4 ? 'dr.wheel.suggest_mid' : 'dr.wheel.suggest_high';
                    const banner = document.getElementById('drWheelBanner');
                    banner.style.background = ratio < 0.2 ? '#fdecea' : ratio < 0.4 ? '#fef6e7' : '#eafaf1';
                    banner.style.color = ratio < 0.2 ? '#c0392b' : ratio < 0.4 ? '#b9770e' : '#1e8449';
                    banner.textContent = '💡 ' + t(key);
                }
            } catch (e) {
                body.innerHTML = `<p style="color:#e74c3c"></p>`;
                body.querySelector('p').textContent = e.message;
            }
        },

        // ===== 時間分類明細彈窗（柱圖/環圖點擊鑽取） =====
        ensureTimeModal() {
            if (!document.getElementById('drTimeModalStyle')) {
                const st = document.createElement('style');
                st.id = 'drTimeModalStyle';
                st.textContent = `
.dr-time-overlay{position:fixed;inset:0;background:rgba(0,0,0,.5);display:none;z-index:9999;align-items:center;justify-content:center;}
.dr-time-overlay.show{display:flex;}
.dr-time-card{background:#fff;border-radius:12px;width:90%;max-width:920px;max-height:82vh;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,.25);overflow:hidden;}
.dr-time-header{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;background:linear-gradient(135deg,#2c3e50,#34495e);color:#fff;}
.dr-time-title{font-size:1.05em;font-weight:700;}
.dr-time-close{background:none;border:none;color:#fff;font-size:1.3em;cursor:pointer;padding:0 4px;line-height:1;}
.dr-time-close:hover{opacity:.7;}
.dr-time-sub{padding:8px 20px;background:#f8f9fa;color:#64748b;font-size:.88em;border-bottom:1px solid #e2e8f0;}
.dr-time-body{padding:16px 20px;overflow-y:auto;flex:1;}
.dr-time-table{width:100%;border-collapse:collapse;font-size:.9em;}
.dr-time-table th,.dr-time-table td{padding:8px 10px;border-bottom:1px solid #e2e8f0;}
.dr-time-table thead th{background:#f8f9fa;color:#1e293b;font-weight:700;text-align:left;white-space:nowrap;}
.dr-time-table td.num,.dr-time-table th.num{text-align:right;font-variant-numeric:tabular-nums;}
.dr-time-table tbody tr:hover{background:#f1f5f9;}
.dr-time-table tfoot td{font-weight:800;background:#eaf2f8;color:#1a5276;}`;
                document.head.appendChild(st);
            }
            let ov = document.getElementById('drTimeModalOverlay');
            if (ov) return ov;
            ov = document.createElement('div');
            ov.id = 'drTimeModalOverlay';
            ov.className = 'dr-time-overlay';
            ov.innerHTML = `
                <div class="dr-time-card">
                    <div class="dr-time-header">
                        <span class="dr-time-title" id="drTimeTitle"></span>
                        <button type="button" class="dr-time-close" data-close>✕</button>
                    </div>
                    <div class="dr-time-sub" id="drTimeSub"></div>
                    <div class="dr-time-body" id="drTimeBody"></div>
                    <div style="padding:12px 20px;border-top:1px solid #e2e8f0;text-align:right;background:#fafafa;">
                        <button type="button" class="btn" data-close>${t('modal.close') || '關閉'}</button>
                    </div>
                </div>`;
            document.body.appendChild(ov);
            const card = ov.firstElementChild;
            ov.addEventListener('click', (e) => {
                if (e.target.closest('[data-close]')) { ov.classList.remove('show'); return; }
                if (!card.contains(e.target)) ov.classList.remove('show');
            });
            document.addEventListener('keydown', (e) => { if (e.key === 'Escape') ov.classList.remove('show'); });
            return ov;
        },

        async openTimeDetail(wkType, hours, analysisParams) {
            const ov = this.ensureTimeModal();
            const body = ov.querySelector('#drTimeBody');
            ov.querySelector('#drTimeTitle').textContent = `📋 ${this.wkLabel(wkType)} 明細`;
            ov.querySelector('#drTimeSub').textContent = t('loading') || '載入中...';
            body.innerHTML = `<div style="text-align:center;padding:30px;color:#94a3b8;">⏳ ${t('loading') || '載入中...'}</div>`;
            ov.classList.add('show');

            try {
                const qs = new URLSearchParams(analysisParams || {});
                qs.set('wk_type', wkType);
                const res = await API.get('/api/daily-report/analysis/time-detail?' + qs.toString());
                const d = res.data || {};
                const rows = d.rows || [];
                ov.querySelector('#drTimeSub').textContent = `${d.total_hours || 0} ${t('dr.axis.hours') || '小時'} · ${rows.length} 筆`;
                if (rows.length === 0) {
                    body.innerHTML = `<div style="text-align:center;padding:30px;color:#94a3b8;">${t('dr.empty') || '暫無資料'}</div>`;
                    return;
                }
                const fmtDate = (v) => v ? String(v).slice(0, 10) : '-';
                body.innerHTML = `<div style="overflow-x:auto;"><table class="dr-time-table">
                    <thead><tr><th>日期</th><th>撰写人</th><th>工作内容</th><th>起止时间</th><th class="num">小时</th></tr></thead>
                    <tbody>${rows.map(r => `<tr>
                        <td style="white-space:nowrap;">${esc(fmtDate(r.report_date))}</td>
                        <td style="white-space:nowrap;">${esc(r.user_name)}</td>
                        <td title="${esc(r.projects)}">${esc(String(r.projects || '-').length > 42 ? String(r.projects).slice(0, 42) + '…' : (r.projects || '-'))}</td>
                        <td style="white-space:nowrap;color:#64748b;">${esc(r.from_time || '')} ~ ${esc(r.to_time || '')}</td>
                        <td class="num">${Number(r.use_time || 0).toFixed(1)}</td>
                    </tr>`).join('')}</tbody>
                    <tfoot><tr><td colspan="4" style="text-align:right;"><b>合計（${rows.length} 筆）</b></td>
                        <td class="num"><b>${Number(d.total_hours || 0).toFixed(1)}</b></td></tr></tfoot>
                </table></div>`;
            } catch (e) {
                body.innerHTML = `<p style="color:#e74c3c">❌ ${esc(e.message)}</p>`;
            }
        }
    };

    window.DRApp = DRApp;

    registerPage('dailyReport', async (c) => {
        DRApp.c = c;
        // 跟随顶部全局「月份」选择：进入页面或切换全局月份时，年度/月份筛选同步更新
        const globalYm = String(State.YYYY_MM || '');
        if (/^\d{4}-\d{2}$/.test(globalYm)) {
            DRApp.filters.year = globalYm.slice(0, 4);
            DRApp.filters.month = globalYm.slice(5, 7);
            DRApp.filters.page = 1;
        }
        try {
            await DRApp.loadMeta();
        } catch (e) {
            c.innerHTML = `<div class="card"><p class="dr-load-err" style="color:#e74c3c"></p></div>`;
            c.querySelector('.dr-load-err').textContent = t('dr.msg.load_fail') + ': ' + e.message;
            return;
        }
        DRApp.renderList();
    });
})();
