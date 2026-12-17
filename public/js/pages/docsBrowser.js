/** docs 文档浏览：可切换浏览目录，按 HTML / Markdown / PowerPoint / PDF 分组，新标签页预览。 */
const DB_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] || zh);

const DocsBrowser = {
    // 当前浏览目录；空字符串代表系统内建 docs 目录。
    currentDir: '',
    // 目录选择窗口中正在浏览的目录。
    browsePath: '',

    esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    },

    formatSize(bytes) {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    },

    dirQuery() {
        return this.currentDir ? `?dir=${encodeURIComponent(this.currentDir)}` : '';
    },

    async load() {
        ['dbHtmlList', 'dbMdList', 'dbPptList', 'dbPdfList'].forEach(id => {
            document.getElementById(id).innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;">⏳ ${DB_L('载入中…', '載入中…', 'Loading…')}</div>`;
        });
        try {
            const res = await API.get('/api/docs-browser/list' + this.dirQuery());
            const data = res.data || { html: [], md: [], ppt: [], pdf: [], total: 0 };
            document.getElementById('dbTotal').textContent = data.total;
            document.getElementById('dbHtmlCount').textContent = data.html.length;
            document.getElementById('dbMdCount').textContent = data.md.length;
            document.getElementById('dbPptCount').textContent = data.ppt.length;
            document.getElementById('dbPdfCount').textContent = data.pdf.length;
            document.getElementById('dbDirLabel').textContent = data.is_docs ? 'docs' : data.dir;
            document.getElementById('dbBackDocs').style.display = data.is_docs ? 'none' : 'inline-block';
            this.render('html', data.html);
            this.render('md', data.md);
            this.render('ppt', data.ppt);
            this.render('pdf', data.pdf);
        } catch (err) {
            const html = `<div style="padding:28px;text-align:center;color:#c0392b;">❌ ${this.esc(err.message)}</div>`;
            ['dbHtmlList', 'dbMdList', 'dbPptList', 'dbPdfList'].forEach(id => {
                document.getElementById(id).innerHTML = html;
            });
        }
    },

    render(type, files) {
        const containerId = { html: 'dbHtmlList', md: 'dbMdList', ppt: 'dbPptList', pdf: 'dbPdfList' }[type];
        const container = document.getElementById(containerId);
        const icons = { html: '🌐', md: '📝', ppt: '📊', pptx: '📊', pdf: '📕' };
        if (!files.length) {
            container.innerHTML = `<div style="padding:28px;text-align:center;color:#94a3b8;">${DB_L('没有文件', '沒有文件', 'No files')}</div>`;
            return;
        }
        container.innerHTML = files.map(file => `
            <button type="button" class="db-doc-item" data-path="${this.esc(file.path)}"
                    title="${DB_L('在新页面打开', '在新頁面開啟', 'Open in a new tab')}">
                <span class="db-doc-icon">${icons[file.type] || '📄'}</span>
                <span class="db-doc-main">
                    <span class="db-doc-name">${this.esc(file.name)}</span>
                    <span class="db-doc-path">${this.esc(file.path)}</span>
                </span>
                <span class="db-doc-meta">${this.formatSize(file.size)}<br>${new Date(file.modified_time).toLocaleDateString()}</span>
                <span class="db-doc-open">↗</span>
            </button>
        `).join('');
        container.querySelectorAll('.db-doc-item').forEach(button => {
            button.addEventListener('click', () => this.openDoc(button.dataset.path));
        });
    },

    openDoc(relativePath) {
        // 直接打开同源查看器，由新页面自行携带 JWT 取文件，避免跨窗口写入失败。
        let url = `/docViewer.html?path=${encodeURIComponent(relativePath)}`;
        if (this.currentDir) url += `&dir=${encodeURIComponent(this.currentDir)}`;
        const preview = window.open(url, '_blank', 'noopener');
        if (!preview) {
            UI.toast(DB_L('浏览器拦截了新窗口，请允许弹出窗口', '瀏覽器封鎖了新視窗，請允許彈出視窗', 'Please allow pop-ups for this site'), 'error');
        }
    },

    // ===== 目录选择 =====

    chooseDir() {
        document.getElementById('dbDirModal').style.display = 'flex';
        document.getElementById('dbDirHint').textContent = '';
        this.browseDir(this.currentDir);
    },

    closeDir() {
        document.getElementById('dbDirModal').style.display = 'none';
    },

    async browseDir(dir) {
        const target = dir || '';
        try {
            const res = await API.get('/api/docs-browser/dirs?dir=' + encodeURIComponent(target));
            const data = res.data || { dir: '', parent: null, dirs: [], drives: [] };
            this.browsePath = data.dir || '';
            document.getElementById('dbPathInput').value = data.dir || '';

            document.getElementById('dbDrives').innerHTML = (data.drives || []).map(drive => `
                <button type="button" class="db-chip" data-dir="${this.esc(drive)}">💽 ${this.esc(drive)}</button>
            `).join('');

            const rows = [];
            if (data.parent) {
                rows.push(`<button type="button" class="db-subdir" data-dir="${this.esc(data.parent)}">⬆ ${DB_L('上一级', '上一級', 'Parent')}</button>`);
            }
            (data.dirs || []).forEach(item => {
                rows.push(`<button type="button" class="db-subdir" data-dir="${this.esc(item.path)}">📁 ${this.esc(item.name)}</button>`);
            });
            document.getElementById('dbSubdirs').innerHTML = rows.length
                ? rows.join('')
                : `<div style="padding:14px;color:#94a3b8;font-size:13px;">${DB_L('此目录下没有子目录', '此目錄下沒有子目錄', 'No sub-directories')}</div>`;

            document.querySelectorAll('#dbDrives .db-chip, #dbSubdirs .db-subdir').forEach(button => {
                button.addEventListener('click', () => this.browseDir(button.dataset.dir));
            });
            document.getElementById('dbDirHint').textContent = data.dir
                ? `${DB_L('当前浏览', '目前瀏覽', 'Browsing')}：${data.dir}`
                : DB_L('请选择磁盘或输入路径', '請選擇磁碟或輸入路徑', 'Choose a drive or enter a path');
        } catch (err) {
            document.getElementById('dbDirHint').textContent = '❌ ' + err.message;
        }
    },

    browseTypedPath() {
        const value = document.getElementById('dbPathInput').value.trim();
        this.browseDir(value);
    },

    applyBrowsedDir() {
        this.applyDir(this.browsePath);
    },

    applyDir(dir) {
        this.currentDir = dir || '';
        this.closeDir();
        this.load();
    }
};

registerPage('docsBrowser', async (container) => {
    // 本模块仅限管理员使用，非管理员即使直接进入页面也不载入任何文件清单。
    if (typeof Auth !== 'undefined' && !Auth.isAdmin()) {
        container.innerHTML = `
            <div class="card" style="padding:40px;text-align:center;">
                <div style="font-size:42px;">🔒</div>
                <h2 style="margin:12px 0 8px;font-size:18px;color:#1f4e79;">${DB_L('仅限管理员使用', '僅限管理員使用', 'Administrators Only')}</h2>
                <div style="font-size:13px;color:#64748b;">${DB_L('「文档浏览」需要管理员权限，请联系系统管理员开通。', '「文件瀏覽」需要管理員權限，請聯繫系統管理員開通。', 'This module requires administrator permission.')}</div>
            </div>`;
        return;
    }

    container.innerHTML = `
        <style>
            .db-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;}
            .db-list{display:flex;flex-direction:column;gap:8px;}
            .db-doc-item{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;text-align:left;background:#fff;border:1px solid #e2e8f0;border-radius:8px;cursor:pointer;color:#1f2937;font-family:inherit;}
            .db-doc-item:hover{background:#eef6fc;border-color:#7db9de;}
            .db-doc-icon{font-size:22px;flex:0 0 auto;}
            .db-doc-main{min-width:0;flex:1;}
            .db-doc-name{display:block;font-size:14px;font-weight:600;word-break:break-all;}
            .db-doc-path{display:block;font-size:11px;color:#94a3b8;margin-top:3px;word-break:break-all;}
            .db-doc-meta{flex:0 0 88px;text-align:right;font-size:11px;color:#94a3b8;line-height:1.6;}
            .db-doc-open{flex:0 0 auto;color:#2e86c1;font-size:18px;}
            .db-dir-label{display:inline-block;max-width:560px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom;color:#1f4e79;}
            .db-modal-mask{position:fixed;inset:0;background:rgba(15,23,42,.45);display:none;align-items:center;justify-content:center;z-index:9999;padding:20px;}
            .db-modal{background:#fff;border-radius:12px;width:min(720px,100%);max-height:86vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(15,23,42,.28);}
            .db-modal-title{padding:16px 20px;border-bottom:1px solid #e2e8f0;font-size:16px;font-weight:700;color:#1f4e79;}
            .db-modal-body{padding:16px 20px;overflow:auto;flex:1;}
            .db-drives{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;}
            .db-chip{padding:6px 12px;border:1px solid #cbd5e1;border-radius:999px;background:#f8fafc;cursor:pointer;font-size:13px;font-family:inherit;}
            .db-chip:hover{background:#e3f2fd;border-color:#90caf9;}
            .db-path-row{display:flex;gap:8px;margin-bottom:14px;}
            .db-path-row input{flex:1;min-width:0;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;font-family:Consolas,monospace;}
            .db-subdirs{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;max-height:40vh;overflow:auto;}
            .db-subdir{padding:8px 10px;border:1px solid #e2e8f0;border-radius:6px;background:#fff;text-align:left;cursor:pointer;font-size:13px;font-family:inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
            .db-subdir:hover{background:#eef6fc;border-color:#7db9de;}
            .db-modal-foot{display:flex;align-items:center;gap:10px;padding:14px 20px;border-top:1px solid #e2e8f0;}
            .db-modal-foot .db-hint{flex:1;min-width:0;font-size:12px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
            .db-btn-primary{background:#1f4e79;color:#fff;border:1px solid #1f4e79;}
            .db-btn-primary:hover{background:#2e86c1;}
            @media(max-width:1000px){.db-grid{grid-template-columns:1fr;}}
        </style>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
            <div>
                <h2 style="margin:0 0 4px;font-size:20px;">📚 ${DB_L('文档浏览', '文件瀏覽', 'Document Browser')}</h2>
                <div style="font-size:13px;color:#64748b;">
                    ${DB_L('当前目录', '目前目錄', 'Directory')}：<b id="dbDirLabel" class="db-dir-label">docs</b>
                    · ${DB_L('共', '共', 'total')} <b id="dbTotal">—</b> ${DB_L('个文件，点击名单在新页面打开', '個文件，點擊名單在新頁面開啟', 'files. Click a file to open it in a new tab')}
                </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="btn" onclick="DocsBrowser.chooseDir()">📁 ${DB_L('选择目录', '選擇目錄', 'Choose Directory')}</button>
                <button class="btn" onclick="DocsBrowser.load()">🔄 ${DB_L('重新扫描', '重新掃描', 'Rescan')}</button>
                <button class="btn" id="dbBackDocs" style="display:none;" onclick="DocsBrowser.applyDir('')">↩ ${DB_L('回到 docs', '回到 docs', 'Back to docs')}</button>
            </div>
        </div>
        <div class="db-grid">
            <div class="card">
                <div class="card-title">🌐 HTML <span style="font-size:12px;color:#64748b;font-weight:normal;">(.html · <b id="dbHtmlCount">—</b>)</span></div>
                <div id="dbHtmlList" class="db-list"><div style="padding:28px;text-align:center;color:#94a3b8;">⏳ ${DB_L('载入中…', '載入中…', 'Loading…')}</div></div>
            </div>
            <div class="card">
                <div class="card-title">📝 Markdown <span style="font-size:12px;color:#64748b;font-weight:normal;">(.md · <b id="dbMdCount">—</b>)</span></div>
                <div id="dbMdList" class="db-list"><div style="padding:28px;text-align:center;color:#94a3b8;">⏳ ${DB_L('载入中…', '載入中…', 'Loading…')}</div></div>
            </div>
            <div class="card">
                <div class="card-title">📊 PowerPoint <span style="font-size:12px;color:#64748b;font-weight:normal;">(.ppt / .pptx · <b id="dbPptCount">—</b>)</span></div>
                <div id="dbPptList" class="db-list"><div style="padding:28px;text-align:center;color:#94a3b8;">⏳ ${DB_L('载入中…', '載入中…', 'Loading…')}</div></div>
            </div>
            <div class="card">
                <div class="card-title">📕 PDF <span style="font-size:12px;color:#64748b;font-weight:normal;">(.pdf · <b id="dbPdfCount">—</b>)</span></div>
                <div id="dbPdfList" class="db-list"><div style="padding:28px;text-align:center;color:#94a3b8;">⏳ ${DB_L('载入中…', '載入中…', 'Loading…')}</div></div>
            </div>
        </div>

        <div id="dbDirModal" class="db-modal-mask">
            <div class="db-modal">
                <div class="db-modal-title">📁 ${DB_L('选择要浏览的目录', '選擇要瀏覽的目錄', 'Choose a Directory')}</div>
                <div class="db-modal-body">
                    <div class="db-drives" id="dbDrives"></div>
                    <div class="db-path-row">
                        <input id="dbPathInput" type="text" placeholder="${DB_L('输入或粘贴目录路径，例如 E:\\finance\\docs', '輸入或貼上目錄路徑，例如 E:\\finance\\docs', 'Enter a directory path')}" onkeydown="if(event.key==='Enter')DocsBrowser.browseTypedPath()">
                        <button class="btn" onclick="DocsBrowser.browseTypedPath()">${DB_L('前往', '前往', 'Go')}</button>
                    </div>
                    <div class="db-subdirs" id="dbSubdirs"></div>
                </div>
                <div class="db-modal-foot">
                    <span class="db-hint" id="dbDirHint"></span>
                    <button class="btn" onclick="DocsBrowser.closeDir()">${DB_L('取消', '取消', 'Cancel')}</button>
                    <button class="btn db-btn-primary" onclick="DocsBrowser.applyBrowsedDir()">${DB_L('使用此目录', '使用此目錄', 'Use This Directory')}</button>
                </div>
            </div>
        </div>
    `;
    await DocsBrowser.load();
});
