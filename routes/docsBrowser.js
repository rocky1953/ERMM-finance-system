/**
 * docs 文档浏览
 * GET /api/docs-browser/list?dir=…       — 分组列出 HTML / Markdown / PowerPoint / PDF
 * GET /api/docs-browser/dirs?dir=…       — 列出磁盘与子目录，用于切换浏览目录
 * GET /api/docs-browser/content?path=…   — 读取 HTML/Markdown；Markdown 转为 HTML
 * GET /api/docs-browser/file?path=…      — PDF 读取；PPT/PPTX 转 PDF 预览
 */
const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { pathToFileURL } = require('url');
const { marked } = require('../public/vendor/marked.min.js');
const { ok, fail, fail500 } = require('../utils/response');

const execFileAsync = promisify(execFile);
const router = express.Router();
const DOCS_ROOT = path.resolve(__dirname, '..', 'docs');
const ALLOWED_EXT = new Set(['.html', '.md', '.pdf', '.ppt', '.pptx']);
const PREVIEW_CACHE = path.join(os.tmpdir(), 'ermm-doc-preview');
const SOFFICE_PATH = process.env.SOFFICE_PATH ||
    (process.platform === 'win32' ? 'C:\\Program Files\\LibreOffice\\program\\soffice.exe' : 'soffice');

function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

async function walk(dir, relativeDir = '') {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            files.push(...await walk(fullPath, relativePath));
            continue;
        }
        const file = await describeFile(fullPath, relativePath, entry.name);
        if (file) files.push(file);
    }
    return files;
}

/** 只读取当前层目录的文档，不递归；其他目录可能包含大量文件。 */
async function listFlat(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        const file = await describeFile(path.join(dir, entry.name), entry.name, entry.name);
        if (file) files.push(file);
    }
    return files;
}

async function describeFile(fullPath, relativePath, name) {
    const ext = path.extname(name).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) return null;
    try {
        const stat = await fs.stat(fullPath);
        if (!stat.isFile()) return null;
        return { name, path: relativePath, type: ext.slice(1), size: stat.size, modified_time: stat.mtime };
    } catch (err) {
        return null;
    }
}

function isWithin(baseDir, target) {
    const relative = path.relative(baseDir, target);
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** 校验用户选择的目录，必须是真实存在的目录。 */
async function resolveDirectory(dirParam) {
    if (!dirParam || String(dirParam).includes('\0')) return null;
    const candidate = path.resolve(String(dirParam));
    try {
        const stat = await fs.stat(candidate);
        if (!stat.isDirectory()) return null;
        return await fs.realpath(candidate);
    } catch (err) {
        return null;
    }
}

/** 列出可浏览的磁盘根目录，供目录选择窗口使用。 */
async function listDrives() {
    if (process.platform !== 'win32') return ['/'];
    const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZAB'.split('');
    const checks = await Promise.all(letters.map(async letter => {
        const root = `${letter}:\\`;
        try {
            await fs.access(root);
            return root;
        } catch (err) {
            return null;
        }
    }));
    return checks.filter(Boolean).sort();
}

/** 只允许读取指定目录内支持的文档，防止路径穿越与符号链接跳出目录。 */
async function resolveDoc(relativePath, baseDir = DOCS_ROOT) {
    if (!relativePath || String(relativePath).includes('\0')) return null;
    const root = path.resolve(baseDir);
    const candidate = path.resolve(root, String(relativePath).replace(/[\\/]+/g, path.sep));
    if (!isWithin(root, candidate) || candidate === root) return null;
    if (!ALLOWED_EXT.has(path.extname(candidate).toLowerCase())) return null;

    try {
        const realRoot = await fs.realpath(root);
        const realPath = await fs.realpath(candidate);
        if (!isWithin(realRoot, realPath) || realPath === realRoot) return null;
        const stat = await fs.stat(realPath);
        if (!stat.isFile()) return null;
        return realPath;
    } catch (err) {
        return null;
    }
}

/** dir 为空时使用 docs 目录，否则使用用户选择的目录。 */
async function resolveBase(dirParam) {
    if (!dirParam) return DOCS_ROOT;
    return resolveDirectory(dirParam);
}

/** 用 LibreOffice 将 PowerPoint 转为 PDF；按源文件路径、大小与修改时间缓存。 */
async function convertPowerPointToPdf(fullPath) {
    const stat = await fs.stat(fullPath);
    const hash = crypto.createHash('sha1')
        .update(`${fullPath}:${stat.size}:${stat.mtimeMs}`).digest('hex');
    const cachePath = path.join(PREVIEW_CACHE, `${hash}.pdf`);
    try {
        await fs.access(cachePath);
        return cachePath;
    } catch (e) { /* 尚未生成缓存 */ }

    const workDir = path.join(PREVIEW_CACHE, `${hash}-${crypto.randomBytes(4).toString('hex')}`);
    await fs.mkdir(workDir, { recursive: true });
    try {
        const profileUrl = pathToFileURL(path.join(workDir, 'profile')).href;
        await execFileAsync(SOFFICE_PATH, [
            `-env:UserInstallation=${profileUrl}`,
            '--headless', '--nologo', '--nodefault', '--nofirststartwizard',
            '--convert-to', 'pdf', '--outdir', workDir, fullPath
        ], { timeout: 90000, windowsHide: true, maxBuffer: 1024 * 1024 });

        const generated = path.join(workDir, `${path.basename(fullPath, path.extname(fullPath))}.pdf`);
        await fs.copyFile(generated, cachePath);
        return cachePath;
    } catch (err) {
        const detail = String(err.stderr || err.message || err).trim();
        throw new Error(`PowerPoint 转 PDF 失败，请确认 LibreOffice 可用：${detail}`);
    } finally {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
}

function markdownPage(fileName, markdown) {
    const body = marked.parse(markdown, { gfm: true, breaks: false });
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<base target="_blank">
<title>${escapeHtml(fileName)}</title>
<style>
:root{--ink:#1f2937;--muted:#64748b;--line:#e2e8f0;--accent:#1f4e79;--soft:#eef6fc;}
*{box-sizing:border-box;}
body{margin:0;background:#f5f7fa;color:var(--ink);font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;line-height:1.75;}
main{max-width:1120px;margin:0 auto;padding:28px 24px 72px;}
header{background:linear-gradient(135deg,#1f4e79,#2e86c1);color:#fff;border-radius:12px;padding:20px 26px;margin-bottom:20px;}
header h1{font-size:22px;line-height:1.4;margin:0;word-break:break-all;}
article{background:#fff;border:1px solid var(--line);border-radius:12px;padding:28px 34px;}
h1,h2,h3,h4{color:var(--accent);line-height:1.4;}
h1{font-size:25px;border-bottom:2px solid var(--line);padding-bottom:10px;}
h2{font-size:20px;border-bottom:1px solid var(--line);padding-bottom:8px;margin-top:34px;}
h3{font-size:17px;margin-top:26px;}
a{color:#1670b7;}
table{width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;display:block;overflow-x:auto;}
th{background:var(--accent);color:#fff;padding:9px 11px;text-align:left;}
td{padding:8px 11px;border-bottom:1px solid var(--line);vertical-align:top;}
tr:nth-child(even) td{background:#f8fafc;}
code{background:#eef2f7;color:#0f4c81;padding:2px 6px;border-radius:4px;font-family:Consolas,monospace;font-size:13px;}
pre{background:#0f172a;color:#e2e8f0;padding:16px;border-radius:8px;overflow:auto;line-height:1.6;}
pre code{background:none;color:inherit;padding:0;}
blockquote{margin:16px 0;padding:10px 16px;background:var(--soft);border-left:4px solid #2e86c1;color:#475569;}
img{max-width:100%;height:auto;}
hr{border:0;border-top:1px solid var(--line);margin:28px 0;}
@media(max-width:720px){main{padding:14px 10px 40px;}article{padding:20px 16px;}}
@media print{body{background:#fff;}main{max-width:none;padding:0;}article{border:0;padding:0;}}
</style>
</head>
<body><main><header><h1>${escapeHtml(fileName)}</h1></header><article>${body}</article></main></body>
</html>`;
}

router.get('/list', async (req, res) => {
    try {
        const dirParam = String(req.query.dir || '').trim();
        const baseDir = await resolveBase(dirParam);
        if (!baseDir) return fail(res, '目录不存在或无法访问', 404);
        const isDocs = baseDir === DOCS_ROOT;
        const files = isDocs ? await walk(baseDir) : await listFlat(baseDir);
        const byName = (a, b) => a.path.localeCompare(b.path, 'zh-CN');
        const html = files.filter(f => f.type === 'html').sort(byName);
        const md = files.filter(f => f.type === 'md').sort(byName);
        const ppt = files.filter(f => f.type === 'ppt' || f.type === 'pptx').sort(byName);
        const pdf = files.filter(f => f.type === 'pdf').sort(byName);
        ok(res, {
            root: isDocs ? 'docs' : baseDir,
            dir: isDocs ? '' : baseDir,
            is_docs: isDocs,
            html, md, ppt, pdf, total: files.length
        });
    } catch (err) { fail500(res, err); }
});

router.get('/dirs', async (req, res) => {
    try {
        const dirParam = String(req.query.dir || '').trim();
        const drives = await listDrives();
        if (!dirParam) return ok(res, { dir: '', parent: null, dirs: [], drives });

        const baseDir = await resolveDirectory(dirParam);
        if (!baseDir) return fail(res, '目录不存在或无法访问', 404);

        const entries = await fs.readdir(baseDir, { withFileTypes: true }).catch(() => []);
        const dirs = entries
            .filter(entry => entry.isDirectory())
            .map(entry => ({ name: entry.name, path: path.join(baseDir, entry.name) }))
            .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
        const parent = path.dirname(baseDir);
        ok(res, { dir: baseDir, parent: parent === baseDir ? null : parent, dirs, drives });
    } catch (err) { fail500(res, err); }
});

router.get('/content', async (req, res) => {
    try {
        const relativePath = String(req.query.path || '');
        const baseDir = await resolveBase(String(req.query.dir || '').trim());
        if (!baseDir) return fail(res, '目录不存在或无法访问', 404);
        const fullPath = await resolveDoc(relativePath, baseDir);
        if (!fullPath) return fail(res, '文件不存在或格式不允许', 404);
        const ext = path.extname(fullPath).toLowerCase();
        if (ext !== '.html' && ext !== '.md') return fail(res, '二进制文档请使用文件预览接口', 400);
        const source = await fs.readFile(fullPath, 'utf8');
        const type = ext === '.md' ? 'md' : 'html';
        const name = path.basename(fullPath);
        ok(res, {
            name, path: relativePath, type,
            html: type === 'md' ? markdownPage(name, source) : source
        });
    } catch (err) {
        if (err && err.code === 'ENOENT') return fail(res, '文件不存在', 404);
        fail500(res, err);
    }
});

router.get('/file', async (req, res) => {
    try {
        const baseDir = await resolveBase(String(req.query.dir || '').trim());
        if (!baseDir) return fail(res, '目录不存在或无法访问', 404);
        const fullPath = await resolveDoc(String(req.query.path || ''), baseDir);
        if (!fullPath) return fail(res, '文件不存在或格式不允许', 404);
        const ext = path.extname(fullPath).toLowerCase();
        if (!['.pdf', '.ppt', '.pptx'].includes(ext)) {
            return fail(res, '此接口只读取 PDF / PowerPoint', 400);
        }

        const outputPath = ext === '.pdf' ? fullPath : await convertPowerPointToPdf(fullPath);
        res.set('Content-Type', 'application/pdf');
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Preview-Type', 'pdf');
        if (outputPath !== fullPath) res.set('X-Preview-Converted', '1');
        res.sendFile(outputPath);
    } catch (err) {
        if (err && err.code === 'ENOENT') return fail(res, '文件不存在', 404);
        fail500(res, err);
    }
});

module.exports = router;
