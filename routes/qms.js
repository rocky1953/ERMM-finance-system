/**
 * OPS-05 品质管理 QMS 路由
 *
 * 接口：
 *   GET  /api/qms/inspection?bu_no=&ref_type=&period=   检验单列表
 *   POST /api/qms/inspection                            建立检验单（含不良明细）
 *   GET  /api/qms/inspection/:uid                       检验单 + 不良明细
 *   GET  /api/qms/defect-pareto?bu_no=&period=          不良柏拉图
 *   GET  /api/qms/complaint?bu_no=&status=              客诉列表
 *   POST /api/qms/complaint                             建立客诉
 *   PUT  /api/qms/complaint/:uid                        处理 / 结案
 *   GET  /api/qms/summary?bu_no=&period=                品质指标汇总
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');

const REF_TYPES = ['IQC', 'IPQC', 'OQC'];

/** GET /inspection —— 检验单列表 */
router.get('/inspection', async (req, res) => {
    try {
        const { bu_no, ref_type, period, limit = 100 } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        if (ref_type) { cond.push('ref_type=?'); params.push(ref_type); }
        if (period) { cond.push("DATE_FORMAT(insp_date,'%Y-%m')=?"); params.push(period); }
        params.push(Number(limit) || 100);
        const [rows] = await pool.execute(
            `SELECT * FROM qms_inspection
             ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
             ORDER BY insp_date DESC, uid DESC LIMIT ?`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

/** POST /inspection —— 建立检验单（自动判定 PASS/FAIL 并写不良明细） */
router.post('/inspection', async (req, res) => {
    const d = req.body || {};
    if (!d.bu_no) return fail(res, '请提供公司别 bu_no');
    if (!d.insp_date) return fail(res, '请提供检验日期 insp_date');
    const refType = REF_TYPES.includes(d.ref_type) ? d.ref_type : 'IQC';
    const inspQty = Number(d.insp_qty || 0);
    if (isNaN(inspQty) || inspQty <= 0) return fail(res, '检验数量必须大于 0');

    const defects = Array.isArray(d.defects) ? d.defects.filter(x => x && x.defect_code) : [];
    const defectQty = defects.reduce((s, x) => s + Number(x.qty || 0), 0);
    const failQty = d.fail_qty !== undefined && d.fail_qty !== null && d.fail_qty !== ''
        ? Number(d.fail_qty) : defectQty;
    if (isNaN(failQty) || failQty < 0 || failQty > inspQty) return fail(res, '不合格数须介于 0 ~ 检验数量');
    const passQty = inspQty - failQty;
    const result = failQty > 0 ? 'FAIL' : 'PASS';

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [ins] = await conn.execute(
            `INSERT INTO qms_inspection
               (bu_no, ref_type, ref_no, xitems, supplier_name, client_name, insp_date,
                insp_qty, pass_qty, fail_qty, result, inspector, remark, created_by)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [d.bu_no, refType, d.ref_no || null, d.xitems || null, d.supplier_name || null,
             d.client_name || null, d.insp_date, inspQty, passQty, failQty, result,
             req.user?.user_id || d.inspector || null, d.remark || null, req.user?.user_id || null]
        );
        const id = ins.insertId;
        for (const df of defects) {
            await conn.execute(
                `INSERT INTO qms_defect (inspection_id, defect_code, defect_name, qty, severity, disposition, remark)
                 VALUES (?,?,?,?,?,?,?)`,
                [id, df.defect_code, df.defect_name || null, Number(df.qty || 0),
                 df.severity || 'minor', df.disposition || null, df.remark || null]
            );
        }
        await conn.commit();
        ok(res, { uid: id, result, pass_qty: passQty, fail_qty: failQty },
            result === 'PASS' ? '检验判定合格，已入库' : '检验判定不合格，已记录不良');
    } catch (err) {
        try { await conn.rollback(); } catch (e) { /* ignore */ }
        fail500(res, err);
    } finally { conn.release(); }
});

/** GET /inspection/:uid —— 检验单 + 不良明细 */
router.get('/inspection/:uid', async (req, res) => {
    try {
        const [rows] = await pool.execute('SELECT * FROM qms_inspection WHERE uid=?', [req.params.uid]);
        if (!rows.length) return fail(res, '检验单不存在', 404);
        const [defects] = await pool.execute(
            'SELECT * FROM qms_defect WHERE inspection_id=? ORDER BY qty DESC', [req.params.uid]
        );
        ok(res, { ...rows[0], defects });
    } catch (err) { fail500(res, err); }
});

/** GET /defect-pareto —— 不良柏拉图（不良代码汇总 + 累计占比） */
router.get('/defect-pareto', async (req, res) => {
    try {
        const { bu_no, period, ref_type } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('i.bu_no=?'); params.push(bu_no); }
        if (ref_type) { cond.push('i.ref_type=?'); params.push(ref_type); }
        if (period) { cond.push("DATE_FORMAT(i.insp_date,'%Y-%m')=?"); params.push(period); }
        const [rows] = await pool.execute(
            `SELECT d.defect_code, MAX(d.defect_name) defect_name, SUM(d.qty) qty,
                    COUNT(*) occur_cnt, MAX(d.severity) severity
             FROM qms_defect d
             JOIN qms_inspection i ON i.uid=d.inspection_id
             ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
             GROUP BY d.defect_code
             ORDER BY qty DESC`, params
        );
        const total = rows.reduce((s, r) => s + Number(r.qty || 0), 0);
        let cum = 0;
        const list = rows.map(r => {
            const qty = Number(r.qty || 0);
            cum += qty;
            return {
                defect_code: r.defect_code,
                defect_name: r.defect_name,
                qty,
                occur_cnt: Number(r.occur_cnt || 0),
                severity: r.severity,
                pct: total ? Number((qty / total * 100).toFixed(2)) : 0,
                cum_pct: total ? Number((cum / total * 100).toFixed(2)) : 0
            };
        });
        ok(res, { total_qty: total, list });
    } catch (err) { fail500(res, err); }
});

/** GET /complaint —— 客诉列表 */
router.get('/complaint', async (req, res) => {
    try {
        const { bu_no, status, limit = 100 } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        if (status) { cond.push('status=?'); params.push(status); }
        params.push(Number(limit) || 100);
        const [rows] = await pool.execute(
            `SELECT * FROM qms_complaint
             ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
             ORDER BY FIELD(status,'open','processing','closed'), open_date DESC LIMIT ?`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

/** POST /complaint —— 建立客诉 */
router.post('/complaint', async (req, res) => {
    try {
        const d = req.body || {};
        if (!d.bu_no) return fail(res, '请提供公司别 bu_no');
        if (!d.issue) return fail(res, '请提供客诉问题描述 issue');
        const [ins] = await pool.execute(
            `INSERT INTO qms_complaint
               (bu_no, client_name, xitems, qty, issue, severity, status, owner, open_date, remark, created_by)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
            [d.bu_no, d.client_name || null, d.xitems || null, Number(d.qty || 0), d.issue,
             d.severity || 'major', d.status || 'open', d.owner || null,
             d.open_date || new Date().toISOString().substring(0, 10), d.remark || null,
             req.user?.user_id || null]
        );
        ok(res, { uid: ins.insertId }, '客诉单已建立');
    } catch (err) { fail500(res, err); }
});

/** PUT /complaint/:uid —— 处理 / 结案 */
router.put('/complaint/:uid', async (req, res) => {
    try {
        const d = req.body || {};
        const status = ['open', 'processing', 'closed'].includes(d.status) ? d.status : null;
        if (!status) return fail(res, '状态须为 open / processing / closed');
        const closeDate = status === 'closed'
            ? (d.close_date || new Date().toISOString().substring(0, 10)) : null;
        await pool.execute(
            `UPDATE qms_complaint
             SET status=?, owner=COALESCE(?, owner), countermeasure=COALESCE(?, countermeasure),
                 close_date=?, remark=COALESCE(?, remark)
             WHERE uid=?`,
            [status, d.owner || null, d.countermeasure || null, closeDate, d.remark || null, req.params.uid]
        );
        ok(res, { status }, status === 'closed' ? '客诉已结案' : '客诉状态已更新');
    } catch (err) { fail500(res, err); }
});

/** GET /summary —— 品质指标汇总（按检验类型合格率 + 客诉开案数） */
router.get('/summary', async (req, res) => {
    try {
        const { bu_no, period } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        if (period) { cond.push("DATE_FORMAT(insp_date,'%Y-%m')=?"); params.push(period); }

        const [byType] = await pool.execute(
            `SELECT ref_type, COUNT(*) insp_cnt, SUM(insp_qty) insp_qty,
                    SUM(pass_qty) pass_qty, SUM(fail_qty) fail_qty
             FROM qms_inspection
             ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
             GROUP BY ref_type`, params
        );
        const types = byType.map(r => {
            const iq = Number(r.insp_qty || 0), pq = Number(r.pass_qty || 0);
            return {
                ref_type: r.ref_type, insp_cnt: Number(r.insp_cnt || 0),
                insp_qty: iq, pass_qty: pq, fail_qty: Number(r.fail_qty || 0),
                pass_rate: iq ? Number((pq / iq).toFixed(4)) : 0
            };
        });
        const totalInsp = types.reduce((s, t) => s + t.insp_qty, 0);
        const totalPass = types.reduce((s, t) => s + t.pass_qty, 0);

        const cCond = [], cParams = [];
        if (bu_no) { cCond.push('bu_no=?'); cParams.push(bu_no); }
        if (period) { cCond.push("DATE_FORMAT(open_date,'%Y-%m')=?"); cParams.push(period); }
        const [complaints] = await pool.execute(
            `SELECT status, COUNT(*) cnt FROM qms_complaint
             ${cCond.length ? 'WHERE ' + cCond.join(' AND ') : ''}
             GROUP BY status`, cParams
        );
        const cMap = Object.fromEntries(complaints.map(r => [r.status, Number(r.cnt)]));

        ok(res, {
            by_type: types,
            insp_total_qty: totalInsp,
            pass_rate: totalInsp ? Number((totalPass / totalInsp).toFixed(4)) : 0,
            complaint: {
                open: cMap.open || 0,
                processing: cMap.processing || 0,
                closed: cMap.closed || 0,
                total: (cMap.open || 0) + (cMap.processing || 0) + (cMap.closed || 0)
            }
        });
    } catch (err) { fail500(res, err); }
});

module.exports = router;
