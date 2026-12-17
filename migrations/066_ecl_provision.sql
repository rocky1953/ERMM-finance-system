-- ============================================================================
-- 066 坏账准备 / ECL 计提模块（FIN-05）
-- ----------------------------------------------------------------------------
-- 1) fin_ecl_policy            账龄区间计提比例（预置 5 桶，与 arap 账龄一致）
-- 2) fin_ecl_provision         计提单主表（每公司每期间一张，draft/posted）
-- 3) fin_ecl_provision_detail  计提明细（按账龄桶）
-- 4) cams_module_permission    新增 eclProvision（一般 0 / 操作员 1 / 管理员 1）
-- 数据来源：mgm_invoice_details（TX_type='AR'，未收 = sub_amt - payment）
-- ============================================================================

CREATE TABLE IF NOT EXISTS fin_ecl_policy (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bucket_key VARCHAR(20) NOT NULL COMMENT '桶标识 d0_30/d31_60/d61_90/d91_180/d180p',
    bucket_name VARCHAR(50) NOT NULL COMMENT '桶名称（显示用）',
    day_min INT NOT NULL DEFAULT 0 COMMENT '账龄下限（天，含）',
    day_max INT DEFAULT NULL COMMENT '账龄上限（天，含；NULL=无上限）',
    rate DECIMAL(6,4) NOT NULL DEFAULT 0 COMMENT '计提比例（0.01=1%）',
    sort_order INT DEFAULT 0,
    enabled TINYINT DEFAULT 1,
    update_time DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_bucket (bucket_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ECL 账龄区间计提比例';

CREATE TABLE IF NOT EXISTS fin_ecl_provision (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    period VARCHAR(10) NOT NULL COMMENT '计提基准期间 YYYY-MM',
    ar_total DECIMAL(18,2) DEFAULT 0 COMMENT 'AR 未收总额',
    provision_amt DECIMAL(18,2) DEFAULT 0 COMMENT '本期计提合计',
    prev_provision DECIMAL(18,2) DEFAULT 0 COMMENT '上期已提（参考）',
    status VARCHAR(10) DEFAULT 'draft' COMMENT 'draft=草稿 / posted=已过账',
    remark VARCHAR(500) DEFAULT NULL,
    created_by VARCHAR(50) DEFAULT NULL,
    created_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    posted_by VARCHAR(50) DEFAULT NULL,
    posted_time DATETIME DEFAULT NULL,
    UNIQUE KEY uk_bu_period (bu_no, period),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ECL 计提单主表';

CREATE TABLE IF NOT EXISTS fin_ecl_provision_detail (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    provision_id INT NOT NULL COMMENT '计提单 uid',
    bucket_key VARCHAR(20) NOT NULL,
    bucket_name VARCHAR(50) DEFAULT NULL,
    ar_amt DECIMAL(18,2) DEFAULT 0 COMMENT '该桶未收金额',
    rate DECIMAL(6,4) DEFAULT 0 COMMENT '计提比例',
    provision_amt DECIMAL(18,2) DEFAULT 0 COMMENT '该桶计提额',
    INDEX idx_provision (provision_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ECL 计提明细（按账龄桶）';

-- 预置 5 桶默认比例（可按公司实际调整）
INSERT INTO fin_ecl_policy (bucket_key, bucket_name, day_min, day_max, rate, sort_order) VALUES
('d0_30',   '0-30 天',    0,   30,  0.0050, 1),
('d31_60',  '31-60 天',   31,  60,  0.0100, 2),
('d61_90',  '61-90 天',   61,  90,  0.0500, 3),
('d91_180', '91-180 天',  91,  180, 0.2000, 4),
('d180p',   '180 天以上', 181, NULL, 0.5000, 5)
ON DUPLICATE KEY UPDATE bucket_name=VALUES(bucket_name), sort_order=VALUES(sort_order);

-- 模块权限：坏账准备计提属财务操作，不开放给「一般」角色
INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('eclProvision', '坏账准备计提', '财务分析', 0, 1, 1, 71)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('066_ecl_provision', NOW(), 'FIN-05 坏账准备/ECL 计提：政策表+计提单+权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();

SELECT bucket_key, bucket_name, rate FROM fin_ecl_policy ORDER BY sort_order;
