/**
 * 銀行貸款管理路由
 * 包含匯兌損益計算、利息日期更新
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500, n } = require('../utils/response');

// 列表
router.get('/', async (req, res) => {
    try {
        const { bu_no, status1, type1 } = req.query;
        let sql = 'SELECT * FROM mgm_bank_loan_details WHERE 1=1';
        const params = [];
        if (bu_no) { sql += ' AND bu_no=?'; params.push(bu_no); }
        if (status1) { sql += ' AND status1=?'; params.push(status1); }
        if (type1) { sql += ' AND type1=?'; params.push(type1); }
        sql += ' ORDER BY bu_no, loan_id';
        const [rows] = await pool.execute(sql, params);

        // 計算 pay_days 和匯兌損益
        const today = new Date();
        for (const r of rows) {
            if (r.next_paydate) {
                const next = new Date(r.next_paydate);
                r.pay_days = Math.ceil((next - today) / (1000 * 60 * 60 * 24));
            }
            r.diff_amt = Number(r.loan_amt || 0) * Number(r.exchange_rate || 0);
            r.loss_flag = r.diff_amt < 0 ? 'Y' : 'N';
        }
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

// 新增
router.post('/', async (req, res) => {
    try {
        const d = req.body;
        if (!d.bu_no) return fail(res, 'bu_no 為必填欄位', 400);
        if (!d.loan_id) return fail(res, 'loan_id 為必填欄位', 400);

        // 計算 next_paydate 和 pay_days
        let next_paydate = d.next_paydate;
        let pay_days = d.pay_days || 0;
        if (!next_paydate && d.last_paydate && d.pay_terms) {
            const last = new Date(d.last_paydate);
            next_paydate = new Date(last.setMonth(last.getMonth() + d.pay_terms)).toISOString().slice(0, 10);
        }
        if (next_paydate) {
            const next = new Date(next_paydate);
            pay_days = Math.ceil((next - new Date()) / (1000 * 60 * 60 * 24));
        }

        const [result] = await pool.execute(
            `INSERT INTO mgm_bank_loan_details (bu_no, YYYY, acct_no, type1, acct_amt, unit, loan_id,
               bank_id, branch_id, loan_type, pay_terms, terms_rate, interest_rate, begin_date, end_date,
               pay_days, payback_amt, loan_amt, exchange_rate, last_paydate, next_paydate, status1, loan_desc,
               diff_amt, loss_flag)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [n(d.bu_no), n(d.YYYY), n(d.acct_no), n(d.type1), n(d.acct_amt || 0), n(d.unit), n(d.loan_id),
             n(d.bank_id), n(d.branch_id), n(d.loan_type), n(d.pay_terms), n(d.terms_rate), n(d.interest_rate),
             n(d.begin_date), n(d.end_date), n(pay_days), n(d.payback_amt || 0), n(d.loan_amt || 0),
             n(d.exchange_rate || 1), n(d.last_paydate), n(next_paydate), n(d.status1 || '使用中'), n(d.loan_desc),
             n(d.diff_amt || 0), n(d.loss_flag || 'N')]
        );
        ok(res, { uid: result.insertId }, '銀行貸款已新增');
    } catch (err) { fail500(res, err); }
});

// 修改
router.put('/:uid', async (req, res) => {
    try {
        const d = req.body;
        await pool.execute(
            `UPDATE mgm_bank_loan_details SET bu_no=?, loan_id=?, bank_id=?, loan_type=?, pay_terms=?,
               terms_rate=?, interest_rate=?, exchange_rate=?, last_paydate=?, next_paydate=?,
               loan_amt=?, payback_amt=?, status1=?, loan_desc=? WHERE uid=?`,
            [n(d.bu_no), n(d.loan_id), n(d.bank_id), n(d.loan_type), n(d.pay_terms), n(d.terms_rate), n(d.interest_rate),
             n(d.exchange_rate), n(d.last_paydate), n(d.next_paydate), n(d.loan_amt), n(d.payback_amt), n(d.status1),
             n(d.loan_desc), n(req.params.uid)]
        );
        ok(res, null, '已更新');
    } catch (err) { fail500(res, err); }
});

// 刪除
router.delete('/:uid', async (req, res) => {
    try {
        await pool.execute('DELETE FROM mgm_bank_loan_details WHERE uid=?', [req.params.uid]);
        ok(res, null, '已刪除');
    } catch (err) { fail500(res, err); }
});

// 更新利息日期 + 匯兌損益 (批次)
router.post('/recalc', async (req, res) => {
    const conn = await pool.getConnection();
    try {
        const { bu_no } = req.body;
        if (!bu_no) return fail(res, '需要 bu_no');
        await conn.beginTransaction();

        // 取得當前匯率 (從 CURRENCY 碼表)
        const [fx] = await conn.execute(
            "SELECT code_value, value_number1 FROM cams_system_codes WHERE code_type='CURRENCY' AND inuse_flag='USE'"
        );
        const fxMap = {};
        fx.forEach(r => fxMap[r.code_value] = Number(r.value_number1));

        // 更新 pay_days 和匯兌損益
        const [loans] = await conn.execute('SELECT * FROM mgm_bank_loan_details WHERE bu_no=?', [bu_no]);
        const today = new Date();
        let total_loss = 0;

        for (const loan of loans) {
            const updates = [];
            const params = [];

            // pay_days
            if (loan.next_paydate) {
                const next = new Date(loan.next_paydate);
                const days = Math.max(0, Math.ceil((next - today) / (1000 * 60 * 60 * 24)));
                updates.push('pay_days=?');
                params.push(days);
            }

            // 匯兌損益: amt1=loan_amt × exchange_rate, amt2=loan_amt × new_rate
            const newRate = fxMap[loan.unit] || Number(loan.exchange_rate || 1);
            const amt1 = Number(loan.loan_amt || 0) * Number(loan.exchange_rate || 1);
            const amt2 = Number(loan.loan_amt || 0) * newRate;
            const diff = amt2 - amt1;
            updates.push('diff_amt=?'); params.push(diff);
            updates.push('loss_flag=?'); params.push(diff < 0 ? 'Y' : 'N');
            updates.push('exchange_rate=?'); params.push(newRate);

            if (updates.length > 0) {
                params.push(loan.uid);
                await conn.execute(`UPDATE mgm_bank_loan_details SET ${updates.join(',')} WHERE uid=?`, params);
            }
            if (diff < 0) total_loss += Math.abs(diff);
        }

        await conn.commit();
        ok(res, { loan_count: loans.length, total_exchange_loss: total_loss },
           `銀行貸款更新完成(${loans.length}筆, 匯兌損失 ${total_loss.toFixed(2)})`);
    } catch (err) {
        await conn.rollback();
        fail500(res, err);
    } finally {
        conn.release();
    }
});

// ===== CFO-09 银行对账（三方核对：银行贷款 vs 现金流水 vs 付款明细）=====

/**
 * GET /reconcile
 * 三方聚合：银行贷款余额 vs 现金流水净额 vs 已付款总额
 * Query: bu_no, YYYY_MM
 */
router.get('/reconcile', async (req, res) => {
    try {
        const { bu_no, YYYY_MM } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        if (YYYY_MM) { cond.push('YYYY_MM=?'); params.push(YYYY_MM); }
        const w = cond.length ? 'WHERE ' + cond.join(' AND ') : '';

        // 1) 银行贷款总余额
        const [loan] = await pool.execute(`
            SELECT SUM(loan_amt) total_loan, SUM(payback_amt) total_payback,
                   SUM(loan_amt - payback_amt) outstanding
            FROM mgm_bank_loan_details ${w}`, params);

        // 2) 现金流水（casher_details）
        const [cash] = await pool.execute(`
            SELECT DB_CR, SUM(sub_amt) amt, COUNT(*) cnt
            FROM mgm_casher_details ${w}
            GROUP BY DB_CR`, params);
        const cashIn = cash.filter(x => ['DB','DR','借'].includes(x.DB_CR)).reduce((s,x)=>s+Number(x.amt||0),0);
        const cashOut = cash.filter(x => ['CR','贷'].includes(x.DB_CR)).reduce((s,x)=>s+Number(x.amt||0),0);

        // 3) 付款明细（pay_detail）
        const pCond = [], pParams = [];
        if (bu_no) { pCond.push('bu_no=?'); pParams.push(bu_no); }
        if (YYYY_MM) { pCond.push('YYYY_MM=?'); pParams.push(YYYY_MM); }
        const [pay] = await pool.execute(`
            SELECT SUM(amount) total_paid, COUNT(*) cnt
            FROM pay_detail ${pCond.length ? 'WHERE ' + pCond.join(' AND ') : ''}`, pParams);

        // 差异：pay_detail 已付款 vs casher_details CR 现金流出
        // 正常应该 pay_detail.amount ≈ casher_details CR
        const paid = Number(pay[0]?.total_paid || 0);
        const cashCR = Number(cashOut || 0);
        const diff = paid - cashCR;

        ok(res, {
            bank_loan: loan[0],
            cash_flow: { in: Number(cashIn), out: Number(cashOut), net: Number(cashIn) - Number(cashOut) },
            pay_detail: pay[0],
            variance: {
                paid_vs_cash_cr: diff,
                flag: Math.abs(diff) > 1 ? 'DIFF' : 'OK'
            }
        });
    } catch (err) { fail500(res, err); }
});

/**
 * GET /reconcile/diff
 * 列出 pay_detail 付款明细在 casher_details 中找不到对应的记录（可能漏登）
 */
router.get('/reconcile/diff', async (req, res) => {
    try {
        const { bu_no, limit = 50 } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('p.bu_no=?'); params.push(bu_no); }
        params.push(limit);

        const [rows] = await pool.execute(`
            SELECT p.uid, p.bu_no, p.supplier_name, p.amount, p.pay_date, p.invoice_num, p.finance_type,
                   c.uid AS casher_uid, c.sub_amt AS casher_amt, c.wk_date
            FROM pay_detail p
            LEFT JOIN mgm_casher_details c
              ON p.bu_no = c.bu_no
             AND ABS(p.amount - c.sub_amt) < 1
             AND c.DB_CR IN ('CR','贷')
             AND c.wk_date BETWEEN DATE_SUB(p.pay_date, INTERVAL 3 DAY) AND DATE_ADD(p.pay_date, INTERVAL 3 DAY)
            ${cond.length ? 'WHERE ' + cond.join(' AND ') + ' AND c.uid IS NULL' : 'WHERE c.uid IS NULL'}
            ORDER BY p.pay_date DESC
            LIMIT ?`, params);

        ok(res, { unmatched_payments: rows, count: rows.length });
    } catch (err) { fail500(res, err); }
});

// ===== FIN-04 银行流水同步与自动对账（fin_bank_txn ↔ mgm_casher_details）=====

/** GET /txn — 银行流水查询。Query: bu_no, status, limit */
router.get('/txn', async (req, res) => {
    try {
        const { bu_no, status, limit = 200 } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        if (status) { cond.push('status=?'); params.push(status); }
        const w = cond.length ? 'WHERE ' + cond.join(' AND ') : '';
        params.push(Number(limit));
        const [rows] = await pool.execute(
            `SELECT * FROM fin_bank_txn ${w} ORDER BY txn_date DESC, uid DESC LIMIT ?`, params);
        ok(res, rows);
    } catch (err) { fail500(res, err); }
});

/** POST /txn/sync — 批量同步银行流水（银企直连 / 文件接入的接收端）。Body: { items:[...] } */
router.post('/txn/sync', async (req, res) => {
    try {
        const items = Array.isArray(req.body) ? req.body : (req.body.items || []);
        if (!items.length) return fail(res, '请提供银行流水 items');
        let inserted = 0, updated = 0;
        for (const t of items) {
            if (!t.bu_no || !t.txn_date || !t.DB_CR) return fail(res, '每笔流水需 bu_no / txn_date / DB_CR');
            const [r] = await pool.execute(
                `INSERT INTO fin_bank_txn (bu_no, acct_no, txn_date, DB_CR, amount, balance, bank_ref, counterparty, memo)
                 VALUES (?,?,?,?,?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE
                    txn_date=VALUES(txn_date), DB_CR=VALUES(DB_CR), amount=VALUES(amount),
                    balance=VALUES(balance), counterparty=VALUES(counterparty), memo=VALUES(memo)`,
                [t.bu_no, t.acct_no || null, t.txn_date, t.DB_CR, Number(t.amount || 0),
                 t.balance != null ? Number(t.balance) : null, t.bank_ref || null,
                 t.counterparty || null, t.memo || null]);
            if (r.affectedRows === 1) inserted++; else updated++;
        }
        ok(res, { inserted, updated, total: items.length }, `同步完成：新增 ${inserted}，更新 ${updated}`);
    } catch (err) { fail500(res, err); }
});

/** POST /txn/reconcile — 自动对账：把未达流水与现金日记账按金额+日期窗口匹配。Query: bu_no */
router.post('/txn/reconcile', async (req, res) => {
    try {
        const { bu_no } = req.query;
        const cond = [], params = [];
        if (bu_no) { cond.push('bu_no=?'); params.push(bu_no); }
        const w = cond.length ? 'AND ' + cond.join(' AND ') : '';
        const [txns] = await pool.execute(
            `SELECT * FROM fin_bank_txn WHERE status='unmatched' ${w}`, params);
        let matched = 0;
        for (const t of txns) {
            const [c] = await pool.execute(
                `SELECT uid FROM mgm_casher_details
                 WHERE bu_no=? AND DB_CR=? AND ABS(sub_amt-?)<0.01
                   AND wk_date BETWEEN DATE_SUB(?, INTERVAL 3 DAY) AND DATE_ADD(?, INTERVAL 3 DAY)
                   AND uid NOT IN (SELECT matched_uid FROM fin_bank_txn WHERE matched_uid IS NOT NULL)
                 ORDER BY ABS(DATEDIFF(wk_date,?)) LIMIT 1`,
                [t.bu_no, t.DB_CR, t.amount, t.txn_date, t.txn_date, t.txn_date]);
            if (c.length) {
                await pool.execute(
                    "UPDATE fin_bank_txn SET matched_uid=?, status='matched' WHERE uid=?", [c[0].uid, t.uid]);
                matched++;
            }
        }
        ok(res, { matched, unmatched: txns.length - matched, total: txns.length },
            `对账完成：匹配 ${matched} 笔，未达 ${txns.length - matched} 笔`);
    } catch (err) { fail500(res, err); }
});

/** GET /txn/unmatched — 未达账：银行流水未达 + 现金账未被匹配。Query: bu_no */
router.get('/txn/unmatched', async (req, res) => {
    try {
        const { bu_no } = req.query;
        const p = bu_no ? [bu_no] : [];
        const [bank] = await pool.execute(
            `SELECT * FROM fin_bank_txn WHERE status='unmatched' ${bu_no ? 'AND bu_no=?' : ''}
             ORDER BY txn_date DESC LIMIT 100`, p);
        const [cash] = await pool.execute(
            `SELECT c.uid, c.bu_no, c.num_vman, c.sub_amt, c.DB_CR, c.wk_date
             FROM mgm_casher_details c
             LEFT JOIN fin_bank_txn t ON t.matched_uid = c.uid
             WHERE t.matched_uid IS NULL ${bu_no ? 'AND c.bu_no=?' : ''}
             ORDER BY c.wk_date DESC LIMIT 100`, p);
        ok(res, { bank_unmatched: bank, bank_count: bank.length, cash_unmatched: cash, cash_count: cash.length });
    } catch (err) { fail500(res, err); }
});

module.exports = router;
