/**
 * OPS-03 安全库存自动计算路由（挂载于 /api/inv）
 *
 * 数据来源：
 *   需求：ermm_erp_so_dn 近 12 个月出货量（按月汇总 → 均值 / 标准差）
 *   库存：e2_xitems_daily_status 最近一期期末库存
 *
 * 公式（标准库存管理模型）：
 *   日需求标准差 σd = 月标准差 σm / √30
 *   安全库存 SS = Z(服务水平) × σd × √提前期
 *   补货点 ROP = 日均需求 × 提前期 + SS
 *
 * 接口：
 *   GET  /api/inv/params?bu_no=              参数与试算结果
 *   PUT  /api/inv/params/:uid                更新单料号提前期 / 服务水平
 *   POST /api/inv/safety-stock/calc          重算安全库存 / 补货点
 *   GET  /api/inv/reorder-advice?bu_no=      补货建议清单
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');

const Z_TABLE = [
    [0.800, 0.8416], [0.850, 1.0364], [0.900, 1.2816], [0.950, 1.6449],
    [0.975, 1.9600], [0.990, 2.3263], [0.995, 2.5758], [0.999, 3.0902]
];
const DEFAULT_LEAD_DAYS = 7;
const DEFAULT_SL = 0.95;

function zOf(sl) {
    const v = Number(sl);
    let best = Z_TABLE[3];
    let diff = Infinity;
    for (const row of Z_TABLE) {
        const d = Math.abs(row[0] - v);
        if (d < diff) { diff = d; best = row; }
    }
    return best[1];
}

function monthList(startYm, endYm) {
    const list = [];
    let [y, m] = startYm.split('-').map(Number);
    const [ey, em] = endYm.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
        list.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) { m = 1; y += 1; }
        if (list.length > 36) break;
    }
    return list;
}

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

/** GET /params —— 参数与结果清单 */
router.get('/params', async (req, res) => {
    try {
        const { bu_no } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        const [rows] = await pool.execute(
            `SELECT * FROM inv_safety_stock ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}
             ORDER BY advice_status='urgent' DESC, advice_qty DESC`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

/** PUT /params/:uid —— 更新提前期 / 服务水平 */
router.put('/params/:uid', async (req, res) => {
    try {
        const { lead_time_days, service_level } = req.body || {};
        const lt = Number(lead_time_days);
        const sl = Number(service_level);
        if (lead_time_days !== undefined && (isNaN(lt) || lt <= 0 || lt > 365)) return fail(res, '提前期须为 0~365 天');
        if (service_level !== undefined && (isNaN(sl) || sl < 0.5 || sl >= 1)) return fail(res, '服务水平须介于 0.5 ~ 1（不含 1）');
        await pool.execute(
            `UPDATE inv_safety_stock
             SET lead_time_days=COALESCE(?, lead_time_days),
                 service_level=COALESCE(?, service_level)
             WHERE uid=?`,
            [lead_time_days !== undefined ? lt : null,
             service_level !== undefined ? sl : null, req.params.uid]
        );
        ok(res, null, '参数已保存，请重算安全库存');
    } catch (err) { fail500(res, err); }
});

/** POST /safety-stock/calc —— 重算安全库存与补货点 */
router.post('/safety-stock/calc', async (req, res) => {
    const { bu_no, months = 12 } = req.body || {};
    if (!bu_no) return fail(res, '请提供公司别 bu_no');
    const span = Math.min(Math.max(Number(months) || 12, 3), 36);
    try {
        // ① 取最近一期出货月份，回推 span 个月
        const [[mx]] = await pool.execute(
            'SELECT MAX(DN_date) md FROM ermm_erp_so_dn WHERE bu_no=?', [bu_no]
        );
        if (!mx || !mx.md) return fail(res, `${bu_no} 无出货记录（ermm_erp_so_dn），无法计算需求波动`);

        const endYm = String(mx.md).substring(0, 7);
        const endD = new Date(`${endYm}-01`);
        const startD = new Date(endD);
        startD.setMonth(startD.getMonth() - (span - 1));
        const startYm = `${startD.getFullYear()}-${String(startD.getMonth() + 1).padStart(2, '0')}`;
        const monthsArr = monthList(startYm, endYm);

        // ② 按月汇总出货量
        const [dnRows] = await pool.execute(
            `SELECT xitems, DATE_FORMAT(DN_date,'%Y-%m') ym, SUM(DN_qty) qty
             FROM ermm_erp_so_dn
             WHERE bu_no=? AND DN_date >= ?
             GROUP BY xitems, ym`, [bu_no, `${startYm}-01`]
        );
        const byItem = {};
        for (const r of dnRows) {
            (byItem[r.xitems] || (byItem[r.xitems] = {}))[r.ym] = Number(r.qty) || 0;
        }

        // ③ 现有参数（保留用户设定）
        const [paramRows] = await pool.execute(
            'SELECT xitems, lead_time_days, service_level FROM inv_safety_stock WHERE bu_no=?', [bu_no]
        );
        const paramMap = Object.fromEntries(paramRows.map(r => [r.xitems, r]));

        // ④ 最新库存
        const stockMap = await latestStock(pool, bu_no);

        // ⑤ 逐料号计算
        const items = new Set([...Object.keys(byItem), ...Object.keys(stockMap)]);
        let cnt = 0;
        for (const xitems of items) {
            const monthly = monthsArr.map(ym => Number(byItem[xitems]?.[ym] || 0));
            const n = monthly.length;
            const avg = n ? monthly.reduce((s, v) => s + v, 0) / n : 0;
            const variance = n ? monthly.reduce((s, v) => s + (v - avg) ** 2, 0) / n : 0;
            const std = Math.sqrt(variance);

            const lt = Number(paramMap[xitems]?.lead_time_days || DEFAULT_LEAD_DAYS);
            const sl = Number(paramMap[xitems]?.service_level || DEFAULT_SL);
            const z = zOf(sl);
            const dailyAvg = avg / 30;
            const dailyStd = std / Math.sqrt(30);
            const safetyQty = z * dailyStd * Math.sqrt(lt);
            const rop = dailyAvg * lt + safetyQty;

            const st = stockMap[xitems];
            const stockQty = st ? Number(st.qty_balance || 0) : null;
            let adviceStatus = 'unknown';
            let adviceQty = 0;
            if (stockQty !== null) {
                if (stockQty < safetyQty) { adviceStatus = 'urgent'; }
                else if (stockQty < rop) { adviceStatus = 'watch'; }
                else { adviceStatus = 'ok'; }
                adviceQty = Math.max(0, Math.ceil(rop - stockQty));
            }

            await pool.execute(
                `INSERT INTO inv_safety_stock
                   (bu_no, xitems, avg_demand, demand_std, lead_time_days, service_level, z_value,
                    safety_qty, reorder_point, stock_qty, advice_qty, advice_status, last_stock_date, calc_time)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())
                 ON DUPLICATE KEY UPDATE
                    avg_demand=VALUES(avg_demand), demand_std=VALUES(demand_std),
                    z_value=VALUES(z_value), safety_qty=VALUES(safety_qty),
                    reorder_point=VALUES(reorder_point), stock_qty=VALUES(stock_qty),
                    advice_qty=VALUES(advice_qty), advice_status=VALUES(advice_status),
                    last_stock_date=VALUES(last_stock_date), calc_time=NOW()`,
                [bu_no, xitems, Number(avg.toFixed(4)), Number(std.toFixed(4)), lt, sl, z,
                 Number(safetyQty.toFixed(4)), Number(rop.toFixed(4)),
                 stockQty === null ? 0 : Number(stockQty.toFixed(4)),
                 adviceQty, adviceStatus, st ? st.stock_date : null]
            );
            cnt += 1;
        }
        ok(res, { item_cnt: cnt, period_from: startYm, period_to: endYm },
            `已重算 ${cnt} 个料号（需求期间 ${startYm} ~ ${endYm}）`);
    } catch (err) { fail500(res, err); }
});

/** GET /reorder-advice —— 补货建议清单（仅需补货项） */
router.get('/reorder-advice', async (req, res) => {
    try {
        const { bu_no } = req.query;
        const cond = ["advice_status IN ('urgent','watch')"], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        const [rows] = await pool.execute(
            `SELECT * FROM inv_safety_stock WHERE ${cond.join(' AND ')}
             ORDER BY FIELD(advice_status,'urgent','watch'), advice_qty DESC`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

module.exports = router;
