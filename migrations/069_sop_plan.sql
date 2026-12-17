-- ============================================================================
-- 069 S&OP 产销协同（OPS-02）
-- ----------------------------------------------------------------------------
-- 1) sop_demand_plan   需求计划（按公司别 + 料号 + 期间 + 版本）
-- 2) sop_supply_plan   供给 / 产能计划
-- 3) cams_module_permission 新增 sop
-- 平衡逻辑：需求计划 vs（供给计划 + 期末库存），缺口自动预警
-- ============================================================================

CREATE TABLE IF NOT EXISTS sop_demand_plan (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    xitems VARCHAR(100) NOT NULL COMMENT '料号 / 品项',
    period VARCHAR(10) NOT NULL COMMENT '计划期间 YYYY-MM',
    forecast_qty DECIMAL(18,4) DEFAULT 0 COMMENT '需求预测量',
    version VARCHAR(10) DEFAULT 'V1' COMMENT '版本',
    source VARCHAR(20) DEFAULT 'manual' COMMENT '来源 manual/so',
    remark VARCHAR(500) DEFAULT NULL,
    created_by VARCHAR(50) DEFAULT NULL,
    created_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_bu_item_period_ver (bu_no, xitems, period, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='S&OP 需求计划（OPS-02）';

CREATE TABLE IF NOT EXISTS sop_supply_plan (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    xitems VARCHAR(100) NOT NULL COMMENT '料号 / 品项',
    period VARCHAR(10) NOT NULL COMMENT '计划期间 YYYY-MM',
    capacity_qty DECIMAL(18,4) DEFAULT 0 COMMENT '产能上限',
    planned_qty DECIMAL(18,4) DEFAULT 0 COMMENT '计划生产 / 供给量',
    version VARCHAR(10) DEFAULT 'V1',
    remark VARCHAR(500) DEFAULT NULL,
    created_by VARCHAR(50) DEFAULT NULL,
    created_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_bu_item_period_ver (bu_no, xitems, period, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='S&OP 供给 / 产能计划（OPS-02）';

INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('sop', 'S&OP 产销协同', '营运供应链', 1, 1, 1, 81)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('069_sop_plan', NOW(), 'OPS-02 S&OP：需求计划+供给计划+权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();
