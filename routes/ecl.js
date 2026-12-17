/**
 * FIN-05 坏账准备 / ECL 计提路由
 *
 * 数据来源：mgm_invoice_details（TX_type='AR'，未收 = sub_amt - payment），
 * 账龄 = DATEDIFF(CURDATE(), COALESCE(pay_date, wk_date))，分桶与 routes/arap.js 一致。
 *
 * 接口：
 *   GET  /api/ecl/policy              读取账龄区间计提比例
 *   PUT  /api/ecl/policy              批量更新计提比例
 *   GET  /api/ecl/preview             试算（bu_no 必填，period 作为基准期标签）
 *   POST /api/ecl/provision           确认计提（存草稿；同公司同期已过账则拒绝）
 *   GET  /api/ecl/provision           计提历史列表
 *   GET  /api/ecl/provision/:id       单张计提单 + 明细
 *   POST /api/ecl/provision/:id/post  草稿过账（锁定）
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');

const BUCKETS = [
    { key: 'd0_30', name: '0-30 天', cond: 'd <= 30' },
    { key: 'd31_60', name: '31-60 天', cond: 'd BETWEEN 31 AND 60' },
    { key: 'd61_90', name: '61-90 天', cond: 'd BETWEEN 61 AND 90' },
    { key: 'd91_180', name: '91-180 天', cond: 'd BETWEEN 91 AND 180' },
    { key: 'd180p', name: '180 天以上', cond: 'd > 180' }
];

async function getPolicy(conn) {
    const [rows] = await conn.query('SELECT * FROM fin_ecl_policy WHERE enabled=1 ORDER BY sort_order');
    const map = Object.fromEntries(rows.map(r => [r.bucket_key, Number(r.rate)]));
    return BUCKETS.map(b => ({ ...b, rate: map[b.key] != null ? map[b.key] : 0 }));
}

/** 汇总 AR 未收按账龄分桶（bu_no 可选）。 */
async function sumArByBucket(conn, bu_no) {
    const params = [];
    let where = `WHERE TX_type='AR' AND sub_amt > COALESCE(payment,0)`;
    if (bu_no) { where += ' AND bu_no=?'; params.push(bu_no); }
    const select = BUCKETS.map(b =>
        `SUM(CASE WHEN ${b.cond} THEN unpaid ELSE 0 END) AS ${b.key}`
    ).join(', ');
    const [rows] = await conn.query(
        `SELECT ${select}, SUM(unpaid) AS ar_total FROM (
            SELECT (sub_amt - COALESCE(payment,0)) AS unpaid,
                   DATEDIFF(CURDATE(), COALESCE(pay_date, wk_date)) AS d
            FROM mgm_invoice_details ${where}
        ) t`, params);
    return rows[0] || {};
}

// ===== 政策读取 =====
router.get('/policy', async (req, res) => {
    try { ok(res, await getPolicy(pool)); } catch (err) { fail500(res, err); }
});

// ===== 政策更新（批量） =====
router.put('/policy', async (req, res) => {
    try {
        const list = Array.isArray(req.body) ? req.body : (req.body.items || []);
        if (!list.length) return fail(res, '请提供要更新的比例');
        for (const it of list) {
            if (!BUCKETS.find(b => b.key === it.bucket_key)) return fail(res, `未知账龄桶 ${it.bucket_key}`);
            const rate = Number(it.rate);
            if (isNaN(rate) || rate < 0 || rate > 1) return fail(res, `比例须介于 0~1：${it.bucket_key}`);
            await pool.execute('UPDATE fin_ecl_policy SET rate=? WHERE bucket_key=?', [rate, it.bucket_key]);
        }
        ok(res, await getPolicy(pool), '比例已更新');
    } catch (err) { fail500(res, err); }
});

// ===== 试算 =====
router.get('/preview', async (req, res) => {
    try {
        const { bu_no, period } = req.query;
        if (!bu_no) return fail(res, '需要 bu_no');
        const policy = await getPolicy(pool);
        const sums = await sumArByBucket(pool, bu_no);
        const buckets = policy.map(p => {
            const ar = Number(sums[p.key] || 0);
            return { bucket_key: p.key, bucket_name: p.name, ar_amt: ar, rate: p.rate,
                     provision_amt: +(ar * p.rate).toFixed(2) };
        });
        const ar_total = Number(sums.ar_total || 0);
        const provision_total = +buckets.reduce((s, b) => s + b.provision_amt, 0).toFixed(2);
        // 上期已提（该公司最近一次已过账）
        const [prev] = await pool.execute(
            `SELECT provision_amt, period FROM fin_ecl_provision
             WHERE bu_no=? AND status='posted' ORDER BY period DESC LIMIT 1`, [bu_no]);
        const prev_provision = prev.length ? Number(prev[0].provision_amt) : 0;
        ok(res, {
            bu_no, period: period || null, buckets, ar_total, provision_total,
            prev_provision, prev_period: prev.length ? prev[0].period : null,
            provision_delta: +(provision_total - prev_provision).toFixed(2)
        });
    } catch (err) { fail500(res, err); }
});

// ===== 确认计提（存草稿） =====
router.post('/provision', async (req, res) => {
    const conn = await pool.getConnection();
    try {
        const { bu_no, period, remark } = req.body;
        if (!bu_no || !period) return fail(res, '需要 bu_no 与 period');
        const operator = (req.user && (req.user.user_id || req.user.xuser_id)) || 'system';

        // 同公司同期已过账则拒绝
        const [exist] = await conn.execute(
            'SELECT uid, status FROM fin_ecl_provision WHERE bu_no=? AND period=?', [bu_no, period]);
        if (exist.length && exist[0].status === 'posted') {
            return fail(res, `${bu_no} ${period} 已过账，不可重复计提`, 409);
        }

        const policy = await getPolicy(conn);
        const sums = await sumArByBucket(conn, bu_no);
        const buckets = policy.map(p => {
            const ar = Number(sums[p.key] || 0);
            return { bucket_key: p.key, bucket_name: p.name, ar_amt: ar, rate: p.rate,
                     provision_amt: +(ar * p.rate).toFixed(2) };
        });
        const ar_total = Number(sums.ar_total || 0);
        const provision_total = +buckets.reduce((s, b) => s + b.provision_amt, 0).toFixed(2);
        const [prev] = await conn.execute(
            `SELECT provision_amt FROM fin_ecl_provision WHERE bu_no=? AND status='posted'
             ORDER BY period DESC LIMIT 1`, [bu_no]);
        const prev_provision = prev.length ? Number(prev[0].provision_amt) : 0;

        await conn.beginTransaction();
        let provisionId;
        if (exist.length) {
            provisionId = exist[0].uid;
            await conn.execute(
                `UPDATE fin_ecl_provision SET ar_total=?, provision_amt=?, prev_provision=?,
                    remark=?, created_by=?, status='draft' WHERE uid=?`,
                [ar_total, provision_total, prev_provision, remark || null, operator, provisionId]);
            await conn.execute('DELETE FROM fin_ecl_provision_detail WHERE provision_id=?', [provisionId]);
        } else {
            const [r] = await conn.execute(
                `INSERT INTO fin_ecl_provision (bu_no, period, ar_total, provision_amt, prev_provision, remark, created_by)
                 VALUES (?,?,?,?,?,?,?)`,
                [bu_no, period, ar_total, provision_total, prev_provision, remark || null, operator]);
            provisionId = r.insertId;
        }
        for (const b of buckets) {
            await conn.execute(
                `INSERT INTO fin_ecl_provision_detail (provision_id, bucket_key, bucket_name, ar_amt, rate, provision_amt)
                 VALUES (?,?,?,?,?,?)`,
                [provisionId, b.bucket_key, b.bucket_name, b.ar_amt, b.rate, b.provision_amt]);
        }
        await conn.commit();
        ok(res, { uid: provisionId, bu_no, period, ar_total, provision_total, buckets }, '计提草稿已保存');
    } catch (err) {
        await conn.rollback().catch(() => {});
        fail500(res, err);
    } finally { conn.release(); }
});

// ===== 历史列表 =====
router.get('/provision', async (req, res) => {
    try {
        const { bu_no, period } = req.query;
        let sql = `SELECT uid, bu_no, period, ar_total, provision_amt, prev_provision, status,
                          created_by, created_time, posted_by, posted_time
                   FROM fin_ecl_provision WHERE 1=1`;
        const params = [];
        if (bu_no) { sql += ' AND bu_no=?'; params.push(bu_no); }
        if (period) { sql += ' AND period=?'; params.push(period); }
        sql += ' ORDER BY period DESC, bu_no LIMIT 100';
        const [rows] = await pool.execute(sql, params);
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

// ===== 单张 + 明细 =====
router.get('/provision/:id', async (req, res) => {
    try {
        const [[head]] = await pool.execute('SELECT * FROM fin_ecl_provision WHERE uid=?', [req.params.id]);
        if (!head) return fail(res, '计提单不存在', 404);
        const [detail] = await pool.execute(
            'SELECT * FROM fin_ecl_provision_detail WHERE provision_id=? ORDER BY uid', [req.params.id]);
        ok(res, { ...head, detail });
    } catch (err) { fail500(res, err); }
});

// ===== 过账 =====
router.post('/provision/:id/post', async (req, res) => {
    try {
        const operator = (req.user && (req.user.user_id || req.user.xuser_id)) || 'system';
        const [[head]] = await pool.execute('SELECT uid, status FROM fin_ecl_provision WHERE uid=?', [req.params.id]);
        if (!head) return fail(res, '计提单不存在', 404);
        if (head.status === 'posted') return fail(res, '该计提单已过账', 409);
        await pool.execute(
            `UPDATE fin_ecl_provision SET status='posted', posted_by=?, posted_time=NOW() WHERE uid=?`,
            [operator, req.params.id]);
        ok(res, { uid: Number(req.params.id), status: 'posted' }, '已过账');
    } catch (err) { fail500(res, err); }
});

module.exports = router;
