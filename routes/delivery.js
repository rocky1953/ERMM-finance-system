/**
 * OPS-04 OTIF 准时交付追踪路由（挂载于 /api/delivery）
 *
 * 口径（按销售订单号聚合 DN）：
 *   准时 On Time  ：首个 DN 日期 <= 承诺交期
 *   足量 In Full  ：DN 累计出货量 >= 订单量
 *   OTIF          ：两者同时满足
 * 承诺交期来源：ops_so_promise.promise_date；缺省以 SO 下单日 + 7 天推算；
 *               无 SO 主档时以首个 DN 日期视为准时（数据不足，标记推算来源）
 *
 * 接口：
 *   GET  /api/delivery/otif?bu_no=&period=    OTIF 指标 + 趋势 + 未达标清单
 *   POST /api/delivery/otif/calc              按期落库汇总
 *   GET  /api/delivery/promise?bu_no=         承诺交期清单
 *   POST /api/delivery/promise                批量维护承诺交期
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');

const DEFAULT_LEAD_DAYS = 7;

function addDays(dateStr, days) {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + days);
    return d.toISOString().substring(0, 10);
}

/** 取一个期间（或全部）的订单级交付明细 */
async function fetchOrders(conn, bu_no, period) {
    const cond = ['d.bu_no=?'], params = [bu_no];
    if (period) { cond.push("DATE_FORMAT(d.DN_date,'%Y-%m')=?"); params.push(period); }
    const [rows] = await conn.execute(
        `SELECT d.so_nbr,
                MIN(d.DN_date) first_dn,
                SUM(d.DN_qty) dn_qty,
                MAX(d.so_qty) so_qty,
                MAX(d.client_name) client_name,
                GROUP_CONCAT(DISTINCT d.xitems) xitems,
                MAX(s.so_date) so_date,
                MAX(p.promise_date) promise_date
         FROM ermm_erp_so_dn d
         LEFT JOIN ermm_erp_so s ON s.so_nbr=d.so_nbr AND s.bu_no=d.bu_no
         LEFT JOIN ops_so_promise p ON p.so_nbr=d.so_nbr AND p.bu_no=d.bu_no
         WHERE ${cond.join(' AND ')}
         GROUP BY d.so_nbr
         ORDER BY MIN(d.DN_date) DESC`, params
    );
    return rows.map(r => {
        const soQty = Number(r.so_qty || 0);
        const dnQty = Number(r.dn_qty || 0);
        let promise = r.promise_date ? String(r.promise_date).substring(0, 10) : null;
        let promiseSource = promise ? 'promise' : null;
        if (!promise && r.so_date) {
            promise = addDays(String(r.so_date).substring(0, 10), DEFAULT_LEAD_DAYS);
            promiseSource = 'so_date+7';
        }
        if (!promise) {
            promise = String(r.first_dn).substring(0, 10);
            promiseSource = 'dn_fallback';
        }
        const firstDn = String(r.first_dn).substring(0, 10);
        const onTime = firstDn <= promise;
        const inFull = soQty > 0 ? dnQty + 1e-6 >= soQty : true;
        const daysLate = Math.max(0, Math.round((new Date(firstDn) - new Date(promise)) / 86400000));
        const shortQty = soQty > 0 ? Math.max(0, Number((soQty - dnQty).toFixed(4))) : 0;
        let reason = '';
        if (!onTime && !inFull) reason = '延迟且短交';
        else if (!onTime) reason = '延迟交货';
        else if (!inFull) reason = '数量不足';

        return {
            so_nbr: r.so_nbr, client_name: r.client_name, xitems: r.xitems,
            so_qty: Number(soQty.toFixed(4)), dn_qty: Number(dnQty.toFixed(4)),
            short_qty: shortQty, promise_date: promise, promise_source: promiseSource,
            first_dn: firstDn, days_late: daysLate,
            on_time: onTime, in_full: inFull, otif: onTime && inFull, reason
        };
    });
}

function summarize(orders) {
    const total = orders.length;
    const onTime = orders.filter(o => o.on_time).length;
    const inFull = orders.filter(o => o.in_full).length;
    const otif = orders.filter(o => o.otif).length;
    return {
        total_orders: total,
        on_time_cnt: onTime,
        in_full_cnt: inFull,
        otif_cnt: otif,
        on_time_rate: total ? Number((onTime / total).toFixed(4)) : 0,
        in_full_rate: total ? Number((inFull / total).toFixed(4)) : 0,
        otif_rate: total ? Number((otif / total).toFixed(4)) : 0
    };
}

/** GET /otif —— 指标 + 近 12 期趋势 + 未达标清单 */
router.get('/otif', async (req, res) => {
    try {
        const { bu_no, period } = req.query;
        if (!bu_no) return fail(res, '请提供公司别 bu_no');

        const target = period || (await (async () => {
            const [[r]] = await pool.execute(
                "SELECT MAX(DATE_FORMAT(DN_date,'%Y-%m')) p FROM ermm_erp_so_dn WHERE bu_no=?", [bu_no]
            );
            return r && r.p ? r.p : null;
        })());
        if (!target) return fail(res, `${bu_no} 无出货记录，无法计算 OTIF`);

        const orders = await fetchOrders(pool, bu_no, target);
        const summary = summarize(orders);

        // 近 12 期趋势
        const [allRows] = await pool.execute(
            `SELECT DATE_FORMAT(d.DN_date,'%Y-%m') period,
                    d.so_nbr, MIN(d.DN_date) first_dn, SUM(d.DN_qty) dn_qty,
                    MAX(d.so_qty) so_qty, MAX(s.so_date) so_date, MAX(p.promise_date) promise_date
             FROM ermm_erp_so_dn d
             LEFT JOIN ermm_erp_so s ON s.so_nbr=d.so_nbr AND s.bu_no=d.bu_no
             LEFT JOIN ops_so_promise p ON p.so_nbr=d.so_nbr AND p.bu_no=d.bu_no
             WHERE d.bu_no=?
             GROUP BY period, d.so_nbr
             ORDER BY period DESC`, [bu_no]
        );
        const byPeriod = {};
        for (const r of allRows) {
            const p = r.period;
            const arr = byPeriod[p] || (byPeriod[p] = []);
            const soQty = Number(r.so_qty || 0);
            const dnQty = Number(r.dn_qty || 0);
            let promise = r.promise_date ? String(r.promise_date).substring(0, 10) : null;
            if (!promise && r.so_date) promise = addDays(String(r.so_date).substring(0, 10), DEFAULT_LEAD_DAYS);
            if (!promise) promise = String(r.first_dn).substring(0, 10);
            const firstDn = String(r.first_dn).substring(0, 10);
            const onTime = firstDn <= promise;
            const inFull = soQty > 0 ? dnQty + 1e-6 >= soQty : true;
            arr.push({ on_time: onTime, in_full: inFull, otif: onTime && inFull });
        }
        const trend = Object.keys(byPeriod).sort().slice(-12)
            .map(p => ({ period: p, ...summarize(byPeriod[p]) }));

        const unmet = orders.filter(o => !o.otif);
        ok(res, { period: target, summary, trend, unmet, orders });
    } catch (err) { fail500(res, err); }
});

/** POST /otif/calc —— 按期落库（覆盖） */
router.post('/otif/calc', async (req, res) => {
    try {
        const { bu_no, period } = req.body || {};
        if (!bu_no) return fail(res, '请提供公司别 bu_no');
        if (!period) return fail(res, '请提供期间 period（YYYY-MM）');
        const orders = await fetchOrders(pool, bu_no, period);
        if (!orders.length) return fail(res, `期间 ${period} 无出货记录`);
        const s = summarize(orders);
        await pool.execute(
            `INSERT INTO ops_otif_metric
               (bu_no, period, total_orders, on_time_cnt, in_full_cnt, otif_cnt,
                on_time_rate, in_full_rate, otif_rate, calc_time)
             VALUES (?,?,?,?,?,?,?,?,?,NOW())
             ON DUPLICATE KEY UPDATE
                total_orders=VALUES(total_orders), on_time_cnt=VALUES(on_time_cnt),
                in_full_cnt=VALUES(in_full_cnt), otif_cnt=VALUES(otif_cnt),
                on_time_rate=VALUES(on_time_rate), in_full_rate=VALUES(in_full_rate),
                otif_rate=VALUES(otif_rate), calc_time=NOW()`,
            [bu_no, period, s.total_orders, s.on_time_cnt, s.in_full_cnt, s.otif_cnt,
             s.on_time_rate, s.in_full_rate, s.otif_rate]
        );
        ok(res, s, `OTIF 已落库（${period}）`);
    } catch (err) { fail500(res, err); }
});

/** GET /promise —— 承诺交期清单 */
router.get('/promise', async (req, res) => {
    try {
        const { bu_no } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        const [rows] = await pool.execute(
            `SELECT * FROM ops_so_promise ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
             ORDER BY promise_date DESC`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

/** POST /promise —— 批量维护承诺交期（body: {bu_no, items:[{so_nbr, promise_date}]}） */
router.post('/promise', async (req, res) => {
    try {
        const { bu_no, items } = req.body || {};
        if (!bu_no) return fail(res, '请提供公司别 bu_no');
        const list = Array.isArray(items) ? items : [];
        if (!list.length) return fail(res, '请提供承诺交期清单 items');
        let cnt = 0;
        for (const it of list) {
            if (!it.so_nbr || !it.promise_date) continue;
            await pool.execute(
                `INSERT INTO ops_so_promise (bu_no, so_nbr, promise_date)
                 VALUES (?,?,?)
                 ON DUPLICATE KEY UPDATE promise_date=VALUES(promise_date), update_time=NOW()`,
                [bu_no, it.so_nbr, it.promise_date]
            );
            cnt += 1;
        }
        ok(res, { saved: cnt }, `已保存 ${cnt} 笔承诺交期`);
    } catch (err) { fail500(res, err); }
});

module.exports = router;
