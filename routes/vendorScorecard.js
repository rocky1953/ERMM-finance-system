/**
 * OPS-01 供应商绩效评估路由
 *
 * 数据来源：
 *   ermm_erp_po.deliver_ontime  → 交期准时率（40%）
 *   qms_inspection（IQC，ref_no=po_id）→ 品质合格率（40%），无检验数据按 100% 计
 *   ermm_erp_po.unit_price / 同料号均价 → 价格指数（20%），指数越低越优
 *
 * 接口：
 *   GET  /api/vendor/scorecard?vendor_id=&period=&bu_no=  记分卡查询
 *   POST /api/vendor/scorecard/calc                        按期重算评分
 *   GET  /api/vendor/scorecard/:id                         记分卡 + PO 明细下钻
 *   GET  /api/vendor/vendors?bu_no=                        供应商清单
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');

const W_ON_TIME = 40;
const W_QUALITY = 40;
const W_PRICE = 20;

function gradeOf(score) {
    if (score >= 90) return 'A';
    if (score >= 75) return 'B';
    if (score >= 60) return 'C';
    return 'D';
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/** GET /scorecard —— 记分卡列表（按综合评分降序） */
router.get('/scorecard', async (req, res) => {
    try {
        const { bu_no, period, vendor_id } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        if (period) { cond.push('period=?'); params.push(period); }
        if (vendor_id) { cond.push('vendor_name=?'); params.push(vendor_id); }
        const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';
        const [rows] = await pool.execute(
            `SELECT * FROM sup_scorecard ${where} ORDER BY period DESC, score DESC`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

/** POST /scorecard/calc —— 按期重算（覆盖同公司同期间结果） */
router.post('/scorecard/calc', async (req, res) => {
    const { bu_no, period } = req.body || {};
    if (!bu_no) return fail(res, '请提供公司别 bu_no');
    if (!period) return fail(res, '请提供期间 period（YYYY-MM）');
    const conn = await pool.getConnection();
    try {
        // ① 同料号均价（作为价格指数基准）
        const [avgRows] = await conn.execute(
            `SELECT xitems, AVG(unit_price) avg_price FROM ermm_erp_po
             WHERE bu_no=? AND DATE_FORMAT(po_date,'%Y-%m')=? AND unit_price > 0
             GROUP BY xitems`, [bu_no, period]
        );
        const avgMap = {};
        avgRows.forEach(r => { avgMap[r.xitems] = Number(r.avg_price) || 0; });

        // ② 本期采购单明细
        const [poRows] = await conn.execute(
            `SELECT po_id, supplier_name, xitems, po_date, po_qty, unit_price, po_amount, deliver_ontime
             FROM ermm_erp_po
             WHERE bu_no=? AND DATE_FORMAT(po_date,'%Y-%m')=?
               AND supplier_name IS NOT NULL AND supplier_name<>''
             ORDER BY supplier_name, po_date`, [bu_no, period]
        );
        if (!poRows.length) return fail(res, `期间 ${period} 无采购单数据，无法计算`);

        // ③ IQC 检验结果（按来源单号汇总）
        const [inspRows] = await conn.execute(
            `SELECT ref_no, SUM(insp_qty) insp_qty, SUM(fail_qty) fail_qty
             FROM qms_inspection
             WHERE bu_no=? AND ref_type='IQC' AND ref_no IS NOT NULL
               AND DATE_FORMAT(insp_date,'%Y-%m')=?
             GROUP BY ref_no`, [bu_no, period]
        );
        const inspMap = {};
        inspRows.forEach(r => { inspMap[r.ref_no] = { insp: Number(r.insp_qty) || 0, fail: Number(r.fail_qty) || 0 }; });

        // ④ 按供应商聚合
        const vendorMap = {};
        for (const po of poRows) {
            const v = vendorMap[po.supplier_name] || (vendorMap[po.supplier_name] = {
                po_cnt: 0, on_time_cnt: 0, insp_qty: 0, fail_qty: 0, insp_cnt: 0,
                ratio_sum: 0, ratio_cnt: 0, lines: []
            });
            const onTime = String(po.deliver_ontime || '').toUpperCase() === 'Y';
            const avg = avgMap[po.xitems] || 0;
            const price = Number(po.unit_price) || 0;
            const ratio = avg > 0 && price > 0 ? price / avg : 1;

            v.po_cnt += 1;
            if (onTime) v.on_time_cnt += 1;
            v.ratio_sum += ratio;
            v.ratio_cnt += 1;

            const ins = inspMap[po.po_id];
            if (ins) {
                v.insp_qty += ins.insp;
                v.fail_qty += ins.fail;
                v.insp_cnt += 1;
            }
            v.lines.push({ po, onTime, ratio, ins });
        }

        await conn.beginTransaction();
        // 覆盖式重算：先清旧结果
        const [old] = await conn.execute(
            'SELECT uid FROM sup_scorecard WHERE bu_no=? AND period=?', [bu_no, period]
        );
        for (const o of old) {
            await conn.execute('DELETE FROM sup_scorecard_detail WHERE scorecard_id=?', [o.uid]);
        }
        await conn.execute('DELETE FROM sup_scorecard WHERE bu_no=? AND period=?', [bu_no, period]);

        let count = 0;
        for (const [vendor, v] of Object.entries(vendorMap)) {
            const onTimeRate = v.po_cnt ? v.on_time_cnt / v.po_cnt : 0;
            const qualityRate = v.insp_qty > 0 ? (v.insp_qty - v.fail_qty) / v.insp_qty : 1;
            const priceIndex = v.ratio_cnt ? (v.ratio_sum / v.ratio_cnt) * 100 : 100;
            // 价格指数 100 = 同料号均价；每低 10% 得满分档（200-index 截断到 0~100）
            const priceScore = clamp(200 - priceIndex, 0, 100);
            const score = onTimeRate * W_ON_TIME + qualityRate * W_QUALITY + (priceScore / 100) * W_PRICE;
            const grade = gradeOf(score);

            const [ins] = await conn.execute(
                `INSERT INTO sup_scorecard
                   (bu_no, vendor_name, period, po_cnt, on_time_cnt, on_time_rate,
                    quality_rate, insp_cnt, price_index, score, grade, calc_time)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?,NOW())`,
                [bu_no, vendor, period, v.po_cnt, v.on_time_cnt,
                 Number(onTimeRate.toFixed(4)), Number(qualityRate.toFixed(4)), v.insp_cnt,
                 Number(priceIndex.toFixed(4)), Number(score.toFixed(2)), grade]
            );
            const scId = ins.insertId;
            for (const ln of v.lines) {
                await conn.execute(
                    `INSERT INTO sup_scorecard_detail
                       (scorecard_id, po_id, xitems, po_date, po_qty, unit_price, po_amount,
                        on_time, insp_qty, fail_qty, price_ratio)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
                    [scId, ln.po.po_id, ln.po.xitems, ln.po.po_date, ln.po.po_qty,
                     ln.po.unit_price, ln.po.po_amount, ln.onTime ? 'Y' : 'N',
                     ln.ins ? ln.ins.insp : 0, ln.ins ? ln.ins.fail : 0,
                     Number(ln.ratio.toFixed(4))]
                );
            }
            count += 1;
        }
        await conn.commit();
        ok(res, { vendor_cnt: count, po_cnt: poRows.length }, `已重算 ${count} 家供应商评分`);
    } catch (err) {
        try { await conn.rollback(); } catch (e) { /* ignore */ }
        fail500(res, err);
    } finally {
        conn.release();
    }
});

/** GET /scorecard/:id —— 单张记分卡 + 采购单明细 */
router.get('/scorecard/:id', async (req, res) => {
    try {
        const [rows] = await pool.execute('SELECT * FROM sup_scorecard WHERE uid=?', [req.params.id]);
        if (!rows.length) return fail(res, '记分卡不存在', 404);
        const [detail] = await pool.execute(
            'SELECT * FROM sup_scorecard_detail WHERE scorecard_id=? ORDER BY po_date', [req.params.id]
        );
        ok(res, { ...rows[0], detail });
    } catch (err) { fail500(res, err); }
});

/** GET /vendors —— 供应商清单（含采购单量，供筛选用） */
router.get('/vendors', async (req, res) => {
    try {
        const { bu_no } = req.query;
        const params = [], cond = ["supplier_name IS NOT NULL", "supplier_name<>''"];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        const [rows] = await pool.execute(
            `SELECT supplier_name, COUNT(*) po_cnt, MIN(po_date) first_po, MAX(po_date) last_po,
                    SUM(po_amount) po_amount
             FROM ermm_erp_po WHERE ${cond.join(' AND ')}
             GROUP BY supplier_name ORDER BY po_cnt DESC`, params
        );
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

module.exports = router;
