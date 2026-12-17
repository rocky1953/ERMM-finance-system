-- ============================================================================
-- 067 银行流水同步与自动对账（FIN-04 补强）
-- ----------------------------------------------------------------------------
-- fin_bank_txn：独立银行流水表，承接银企直连 / 文件导入的银行实际流水，
--               并与现金日记账 mgm_casher_details 自动对账（matched_uid）。
-- 复用 bank 模块权限（/api/bank），不新增模块行。
-- ============================================================================

CREATE TABLE IF NOT EXISTS fin_bank_txn (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    acct_no VARCHAR(50) DEFAULT NULL COMMENT '银行账号',
    txn_date DATE NOT NULL COMMENT '交易日期',
    DB_CR VARCHAR(3) NOT NULL COMMENT 'DR=存入 / CR=支出（与现金日记账一致）',
    amount DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '交易金额（正数）',
    balance DECIMAL(18,2) DEFAULT NULL COMMENT '交易后余额',
    bank_ref VARCHAR(100) DEFAULT NULL COMMENT '银行参考号（同步去重键）',
    counterparty VARCHAR(200) DEFAULT NULL COMMENT '对方户名',
    memo VARCHAR(500) DEFAULT NULL COMMENT '摘要',
    matched_uid INT DEFAULT NULL COMMENT '匹配到的 mgm_casher_details.uid',
    status VARCHAR(10) DEFAULT 'unmatched' COMMENT 'unmatched=未达 / matched=已匹配',
    create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_ref (bu_no, acct_no, bank_ref),
    INDEX idx_bu_date (bu_no, txn_date),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='银行流水（银企直连/导入）';

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('067_bank_txn', NOW(), 'FIN-04 银行流水同步与自动对账：fin_bank_txn')
ON DUPLICATE KEY UPDATE applied_at=NOW();

SHOW TABLES LIKE 'fin_bank_txn';
