/**
 * OPS-02 S&OP 产销协同路由
 *
 * 平衡逻辑（按料号）：
 *   需求 = 需求计划 forecast_qty，缺省以本期 SO 订单量（so_qty）代替
 *   供给 = 供给计划 planned_qty，缺省以本期 DN 出货量代替
 *   可用 = 供给 + 期末库存（e2_xitems_daily_status 最近一期）；若设定产能上限则封顶
 *   缺口 = 需求 - 可用（>0 缺料，<0 且超过需求 30% 视为积压）
 *
 * 接口：
 *   GET  /api/sop/balance?bu_no=&period=   供需平衡分析
 *   GET  /api/sop/plan?bu_no=&period=&type=  计划清单
 *   POST /api/sop/plan                      维护需求 / 供给计划（upsert）
 *   DELETE /api/sop/plan/:id?type=          删除计划行
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');

/** 最近一期库存（按料号） */
async function latestStock(conn, bu_no) {
    const [rows] = await conn.execute(
        `SELECT s.xitems, SUM(s.qty_balance) qty_balance, MAX(s.stock_date) stock_date
         FROM e2_xitems_daily_status s
         JOIN (SELECT xitems, MAX(stock_date) md FROM e2_xitems_daily_status
               WHERE bu_no=? GROUP BY xitems) t
           ON s.xitems=t.xitems AND s.stock_date=t.md
         WHERE s.bu_no=?
         GROUP BY s.xitems`, [bu_no, bu_no]
    );
    return Object.fromEntries(rows.map(r => [r.xitems, r]));
}

/** GET /balance —— 需求 vs 供给 vs 库存，缺口预警 */
router.get('/balance', async (req, res) => {
    try {
        const { bu_no, period, version = 'V1' } = req.query;
        if (!bu_no) return fail(res, '请提供公司别 bu_no');
        if (!period) return fail(res, '请提供期间 period（YYYY-MM）');

        const [demand] = await pool.execute(
            `SELECT xitems, SUM(forecast_qty) qty FROM sop_demand_plan
             WHERE bu_no=? AND period=? AND version=? GROUP BY xitems`, [bu_no, period, version]
        );
        const [supply] = await pool.execute(
            `SELECT xitems, SUM(capacity_qty) capacity_qty, SUM(planned_qty) planned_qty
             FROM sop_supply_plan
             WHERE bu_no=? AND period=? AND version=? GROUP BY xitems`, [bu_no, period, version]
        );
        const [soActual] = await pool.execute(
            `SELECT xitems, SUM(so_qty) qty FROM ermm_erp_so
             WHERE bu_no=? AND YYYY_MM=? GROUP BY xitems`, [bu_no, period]
        );
        const [dnActual] = await pool.execute(
            `SELECT xitems, SUM(DN_qty) qty FROM ermm_erp_so_dn
             WHERE bu_no=? AND DATE_FORMAT(DN_date,'%Y-%m')=? GROUP BY xitems`, [bu_no, period]
        );
        const stockMap = await latestStock(pool, bu_no);

        const toMap = (rows) => Object.fromEntries(rows.map(r => [r.xitems, r]));
        const dMap = toMap(demand), sMap = toMap(supply), soMap = toMap(soActual), dnMap = toMap(dnActual);

        const items = new Set([
            ...Object.keys(dMap), ...Object.keys(sMap), ...Object.keys(soMap),
            ...Object.keys(dnMap), ...Object.keys(stockMap)
        ]);

        const rows = [];
        for (const xitems of items) {
            const demandQty = Number(dMap[xitems]?.qty ?? soMap[xitems]?.qty ?? 0);
            const plannedQty = Number(sMap[xitems]?.planned_qty ?? dnMap[xitems]?.qty ?? 0);
            const capacityQty = Number(sMap[xitems]?.capacity_qty || 0);
            const stockQty = Number(stockMap[xitems]?.qty_balance || 0);
            let available = plannedQty + stockQty;
            if (capacityQty > 0) available = Math.min(available, capacityQty + stockQty);
            const gap = demandQty - available;
            let status = 'balanced';
            if (gap > 0.0001) status = 'shortage';
            else if (demandQty > 0 && gap < -demandQty * 0.3) status = 'excess';

            rows.push({
                xitems,
                demand_qty: Number(demandQty.toFixed(4)),
                demand_source: dMap[xitems] ? 'plan' : (soMap[xitems] ? 'so' : 'none'),
                planned_qty: Number(plannedQty.toFixed(4)),
                supply_source: sMap[xitems] ? 'plan' : (dnMap[xitems] ? 'dn' : 'none'),
                capacity_qty: Number(capacityQty.toFixed(4)),
                stock_qty: Number(stockQty.toFixed(4)),
                last_stock_date: stockMap[xitems]?.stock_date || null,
                available_qty: Number(available.toFixed(4)),
                gap_qty: Number(gap.toFixed(4)),
                status
            });
        }
        rows.sort((a, b) => b.gap_qty - a.gap_qty);

        const summary = {
            period,
            item_cnt: rows.length,
            shortage_cnt: rows.filter(r => r.status === 'shortage').length,
            excess_cnt: rows.filter(r => r.status === 'excess').length,
            demand_total: Number(rows.reduce((s, r) => s + r.demand_qty, 0).toFixed(4)),
            available_total: Number(rows.reduce((s, r) => s + r.available_qty, 0).toFixed(4)),
            gap_total: Number(rows.reduce((s, r) => s + r.gap_qty, 0).toFixed(4))
        };
        ok(res, { summary, rows });
    } catch (err) { fail500(res, err); }
});

/** GET /plan —— 计划清单 */
router.get('/plan', async (req, res) => {
    try {
        const { bu_no, period, type = 'demand', version = 'V1' } = req.query;
        const table = type === 'supply' ? 'sop_supply_plan' : 'sop_demand_plan';
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        if (period) { cond.push('period=?'); params.push(period); }
        cond.push('version=?'); params.push(version);
        const [rows] = await pool.execute(
            `SELECT * FROM ${table} WHERE ${cond.join(' AND ')} ORDER BY period DESC, xitems`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

/** POST /plan —— 维护需求 / 供给计划（upsert） */
router.post('/plan', async (req, res) => {
    try {
        const d = req.body || {};
        const type = d.type === 'supply' ? 'supply' : 'demand';
        if (!d.bu_no) return fail(res, '请提供公司别 bu_no');
        if (!d.xitems) return fail(res, '请提供料号 xitems');
        if (!d.period) return fail(res, '请提供期间 period（YYYY-MM）');
        const version = d.version || 'V1';
        const by = req.user?.user_id || null;

        if (type === 'demand') {
            const qty = Number(d.forecast_qty || 0);
            if (isNaN(qty) || qty < 0) return fail(res, '需求量必须为非负数');
            await pool.execute(
                `INSERT INTO sop_demand_plan (bu_no, xitems, period, forecast_qty, version, source, remark, created_by)
                 VALUES (?,?,?,?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE forecast_qty=VALUES(forecast_qty), source=VALUES(source),
                   remark=VALUES(remark), update_time=NOW()`,
                [d.bu_no, d.xitems, d.period, qty, version, d.source || 'manual', d.remark || null, by]
            );
        } else {
            const planned = Number(d.planned_qty || 0);
            const capacity = Number(d.capacity_qty || 0);
            if (isNaN(planned) || planned < 0) return fail(res, '计划量必须为非负数');
            if (isNaN(capacity) || capacity < 0) return fail(res, '产能必须为非负数');
            await pool.execute(
                `INSERT INTO sop_supply_plan (bu_no, xitems, period, capacity_qty, planned_qty, version, remark, created_by)
                 VALUES (?,?,?,?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE capacity_qty=VALUES(capacity_qty), planned_qty=VALUES(planned_qty),
                   remark=VALUES(remark), update_time=NOW()`,
                [d.bu_no, d.xitems, d.period, capacity, planned, version, d.remark || null, by]
            );
        }
        ok(res, { type }, type === 'demand' ? '需求计划已保存' : '供给计划已保存');
    } catch (err) { fail500(res, err); }
});

/** DELETE /plan/:id?type= —— 删除计划行 */
router.delete('/plan/:id', async (req, res) => {
    try {
        const table = req.query.type === 'supply' ? 'sop_supply_plan' : 'sop_demand_plan';
        await pool.execute(`DELETE FROM ${table} WHERE uid=?`, [req.params.id]);
        ok(res, null, '已删除');
    } catch (err) { fail500(res, err); }
});

module.exports = router;
