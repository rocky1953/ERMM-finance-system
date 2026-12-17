-- ============================================================================
-- 071 OTIF 准时交付追踪（OPS-04）
-- ----------------------------------------------------------------------------
-- 1) ops_otif_metric    OTIF 汇总（按公司别 + 期间）
-- 2) ops_so_promise     销售订单承诺交期维护（SO 主档无承诺交期字段，独立维护）
-- 3) cams_module_permission 新增 otif
-- 数据来源：ermm_erp_so（订单量）、ermm_erp_so_dn（实际交付）
-- 承诺交期：ops_so_promise.promise_date，缺省以 so_date + 7 天推算
-- ============================================================================

CREATE TABLE IF NOT EXISTS ops_otif_metric (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    period VARCHAR(10) NOT NULL COMMENT '期间 YYYY-MM',
    total_orders INT DEFAULT 0 COMMENT '订单数',
    on_time_cnt INT DEFAULT 0 COMMENT '准时订单数',
    in_full_cnt INT DEFAULT 0 COMMENT '足量订单数',
    otif_cnt INT DEFAULT 0 COMMENT '准时且足量订单数',
    on_time_rate DECIMAL(6,4) DEFAULT 0,
    in_full_rate DECIMAL(6,4) DEFAULT 0,
    otif_rate DECIMAL(6,4) DEFAULT 0,
    calc_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_bu_period (bu_no, period)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='OTIF 汇总指标（OPS-04）';

CREATE TABLE IF NOT EXISTS ops_so_promise (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    so_nbr VARCHAR(50) NOT NULL COMMENT '销售订单号',
    promise_date DATE NOT NULL COMMENT '承诺交期',
    remark VARCHAR(500) DEFAULT NULL,
    update_time DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_bu_so (bu_no, so_nbr)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='销售订单承诺交期（OPS-04）';

INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('otif', 'OTIF 准时交付追踪', '营运供应链', 1, 1, 1, 83)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('071_otif', NOW(), 'OPS-04 OTIF：汇总指标+承诺交期+权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();
