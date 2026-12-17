-- ============================================================================
-- 070 安全库存自动计算（OPS-03）
-- ----------------------------------------------------------------------------
-- 1) inv_safety_stock  安全库存参数与计算结果（按公司别 + 料号）
-- 2) cams_module_permission 新增 safetyStock
-- 需求来源：ermm_erp_so_dn 历史出货（按月汇总算均值 / 标准差）
-- 库存来源：e2_xitems_daily_status 最近一期期末库存
-- 公式：安全库存 = Z(服务水平) × 日需求标准差 × √提前期
--       补货点 = 日均需求 × 提前期 + 安全库存
-- ============================================================================

CREATE TABLE IF NOT EXISTS inv_safety_stock (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    xitems VARCHAR(100) NOT NULL COMMENT '料号 / 品项',
    item_name VARCHAR(200) DEFAULT NULL,
    avg_demand DECIMAL(18,4) DEFAULT 0 COMMENT '月均需求',
    demand_std DECIMAL(18,4) DEFAULT 0 COMMENT '月需求标准差',
    lead_time_days INT DEFAULT 7 COMMENT '采购提前期（天）',
    service_level DECIMAL(6,4) DEFAULT 0.9500 COMMENT '服务水平（0.95=95%）',
    z_value DECIMAL(6,4) DEFAULT 1.6449 COMMENT '服务水平对应 Z 值',
    safety_qty DECIMAL(18,4) DEFAULT 0 COMMENT '安全库存量',
    reorder_point DECIMAL(18,4) DEFAULT 0 COMMENT '补货点',
    stock_qty DECIMAL(18,4) DEFAULT 0 COMMENT '最新期末库存',
    advice_qty DECIMAL(18,4) DEFAULT 0 COMMENT '建议补货量',
    advice_status VARCHAR(20) DEFAULT 'unknown' COMMENT 'urgent/watch/ok/unknown',
    last_stock_date DATE DEFAULT NULL COMMENT '库存取数日期',
    calc_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_bu_item (bu_no, xitems)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='安全库存参数与结果（OPS-03）';

INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('safetyStock', '安全库存自动计算', '营运供应链', 1, 1, 1, 82)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('070_safety_stock', NOW(), 'OPS-03 安全库存：参数结果表+权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();
