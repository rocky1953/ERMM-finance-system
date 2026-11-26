/**
 * 在 alert_rule 表新增 5 筆 CEO 關心的 KPI 預警規則
 * 檢查 rule_name 是否已存在，避免重複插入
 * 
 * CEO 關注的 5 個 KPI：
 * 1. sale_growth     銷售成長率(%)  — Top-line 動能
 * 2. profit_growth    淨利成長率(%)  — Bottom-line 成長
 * 3. roe              ROE(%)         — 股東回報率
 * 4. inventory_turn   存貨周轉率     — 營運資金效率
 * 5. interest_cov     利息保障倍數   — 債務安全邊界
 */
require('dotenv').config();
const { pool } = require('../config/db');

async function main() {
    const rules = [
        {
            rule_name: '銷售成長率下滑', kpi_id: 'sale_growth', cond: 'lt',
            threshold: -10, notify_channel: 'email,line', notify_user: 'ceo',
            cooldown_hours: 24, alert_domain: 'FINANCE',
        },
        {
            rule_name: '淨利成長率下滑', kpi_id: 'profit_growth', cond: 'lt',
            threshold: -10, notify_channel: 'email,line', notify_user: 'ceo',
            cooldown_hours: 24, alert_domain: 'FINANCE',
        },
        {
            rule_name: 'ROE 低於門檻', kpi_id: 'roe', cond: 'lt',
            threshold: 8, notify_channel: 'email', notify_user: 'ceo',
            cooldown_hours: 24, alert_domain: 'FINANCE',
        },
        {
            rule_name: '存貨周轉率過低', kpi_id: 'inventory_turn', cond: 'lt',
            threshold: 4, notify_channel: 'email', notify_user: 'coo',
            cooldown_hours: 48, alert_domain: 'FINANCE',
        },
        {
            rule_name: '利息保障倍數過低', kpi_id: 'interest_cov', cond: 'lt',
            threshold: 3, notify_channel: 'email,line', notify_user: 'cfo',
            cooldown_hours: 24, alert_domain: 'FINANCE',
        },
    ];

    let inserted = 0, skipped = 0;
    for (const r of rules) {
        const [exist] = await pool.execute(
            'SELECT uid FROM alert_rule WHERE rule_name=? AND alert_domain=? LIMIT 1',
            [r.rule_name, r.alert_domain]
        );
        if (exist.length > 0) {
            console.log(`SKIP  ${r.rule_name} (uid=${exist[0].uid} 已存在)`);
            skipped++;
            continue;
        }
        await pool.execute(
            `INSERT INTO alert_rule (rule_name, kpi_id, cond, threshold,
                notify_channel, notify_user, cooldown_hours, status, alert_domain)
             VALUES (?,?,?,?,?,?,?,1,?)`,
            [r.rule_name, r.kpi_id, r.cond, r.threshold,
             r.notify_channel, r.notify_user, r.cooldown_hours, r.alert_domain]
        );
        console.log(`INSERT ${r.rule_name} (${r.kpi_id}) threshold=${r.threshold} cond=${r.cond}`);
        inserted++;
    }
    console.log(`\n完成：inserted=${inserted}, skipped=${skipped}`);
    const [cnt] = await pool.execute("SELECT COUNT(*) AS c FROM alert_rule WHERE alert_domain='FINANCE'");
    console.log(`FINANCE 域規則總數：${cnt[0].c}`);
    await pool.end();
}

main().catch(e => { console.error('FAIL', e); process.exit(1); });
