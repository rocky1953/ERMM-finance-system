/**
 * ERMM 財務模組 - Express 後端主入口
 * Node.js + Express + MySQL2
 */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { testConnection } = require('./config/db');
const { authRequired } = require('./middleware/auth');
const trace = require('./middleware/trace');
const metrics = require('./middleware/metrics');
const auditBare = require('./middleware/audit');
const errorHandler = require('./middleware/error_handler');

const app = express();
const PORT = process.env.PORT || 3000;

// ======= CTO-04 可观测性中间件 =======
// 顺序：trace（为每个请求生 traceId）→ metrics（采集接口指标）→ body json
app.use(trace);
app.use(metrics);

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ======= CTO-03 兜底审计（写请求自动捕获） =======
// 必须在所有路由之前（包括 auth），这样连登录登出都能被兜底覆盖
app.use(auditBare);

// 請求日誌
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const ms = Date.now() - start;
        console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} → ${res.statusCode} (${ms}ms)`);
    });
    next();
});

// ======= 路由引入 =======
const authRoutes = require('./routes/auth');
const systemRoutes = require('./routes/system');
const arapRoutes = require('./routes/arap');
const invoiceRoutes = require('./routes/invoice');
const cashRoutes = require('./routes/cash');
const bankRoutes = require('./routes/bank');
const payRoutes = require('./routes/pay');
const checkRoutes = require('./routes/check');
const summaryRoutes = require('./routes/summary');
const batchRoutes = require('./routes/batch');
const reportRoutes = require('./routes/report');
const riskRoutes = require('./routes/risk');
const forecastRoutes = require('./routes/forecast');
const poRoutes = require('./routes/po');
const soRoutes = require('./routes/so');
const preorderRoutes = require('./routes/preorder');
const kpiRoutes = require('./routes/kpi');
const branchRoutes = require('./routes/branch');
const relationRoutes = require('./routes/relation');
const monthlyRoutes = require('./routes/monthly');
const accountRoutes = require('./routes/account');
const batchCtrlRoutes = require('./routes/batchCtrl');
const dnRoutes = require('./routes/dn');
const userRoutes = require('./routes/user');
const tempPoRoutes = require('./routes/tempPo');
const xitemsRoutes = require('./routes/xitems');
const kpiQueryRoutes = require('./routes/kpiQuery');
const benchmarkRoutes = require('./routes/benchmark');
const bepRoutes = require('./routes/bep');
const actionRoutes = require('./routes/action');
const alertRoutes = require('./routes/alert');
const analysisRoutes = require('./routes/analysis');
const cashForecastRoutes = require('./routes/cashForecast');
const cashMCRoutes = require('./routes/cashMonteCarlo');
const diagnosisRoutes = require('./routes/diagnosis');
const budgetRoutes = require('./routes/budget');
const consolidationRoutes = require('./routes/consolidation');
const fxRoutes = require('./routes/fx');
const closingRoutes = require('./routes/closing');
const prRequestRoutes = require('./routes/prRequest');
const poGrnRoutes = require('./routes/poGrn');
const poMatchRoutes = require('./routes/poMatch');
const receiptRoutes = require('./routes/receipt');
const arMatchRoutes = require('./routes/arMatch');
const permissionRoutes = require('./routes/permission');
const metricCenterRoutes = require('./routes/metricCenter');
const notifierRoutes = require('./routes/notifier');
const contractRoutes = require('./routes/contracts');
const mgmtAccountingRoutes = require('./routes/mgmtAccounting');
const aiqaRoutes = require('./routes/aiqa');
const voiceRoutes = require('./routes/voice');
const dailySummaryRoutes = require('./routes/dailySummary');
const arSmartRoutes = require('./routes/arSmart');
const dataQualityRoutes = require('./routes/dataQuality');
const scenarioRoutes = require('./routes/scenario');
const llmRoutes = require('./routes/llm');
const llmAuditRoutes = require('./routes/llmAudit');
const dailyReportRoutes = require('./routes/dailyReport');
const financeRoutes = require('./routes/finance');
const integrationRoutes = require('./routes/integration');
const taxRoutes = require('./routes/tax');
const taxPlanningRoutes = require('./routes/taxPlanning');
const taxComplianceRoutes = require('./routes/taxCompliance');
const strategyRoutes = require('./routes/strategy');
const cashLiquidityRoutes = require('./routes/cashLiquidity');
const investmentRoutes = require('./routes/investment');
const warRoomRoutes = require('./routes/warRoom');
const codesRoutes = require('./routes/codes');
const workflowRoutes = require('./routes/workflow');
const expenseRoutes = require('./routes/expense');
const payRequestRoutes = require('./routes/payRequest');
const soCreditRoutes = require('./routes/soCredit');
const profitRoutes = require('./routes/profit');
const rollingBudgetRoutes = require('./routes/rollingBudget');
const inventoryTurnoverRoutes = require('./routes/inventoryTurnover');
const boardPackRoutes = require('./routes/boardPack');
const projectProfitRoutes = require('./routes/projectProfit');
const hrEfficiencyRoutes = require('./routes/hrEfficiency');
const monitorRoutes = require('./routes/monitor');
const dashboardImportRoutes = require('./routes/dashboardImport');
const docsBrowserRoutes = require('./routes/docsBrowser');
const eclRoutes = require('./routes/ecl');
// ======= 第 3 波 · 营运供应链（COO） =======
const vendorScorecardRoutes = require('./routes/vendorScorecard');
const sopRoutes = require('./routes/sop');
const safetyStockRoutes = require('./routes/safetyStock');
const deliveryRoutes = require('./routes/delivery');
const qmsRoutes = require('./routes/qms');
// ======= 路由註冊 =======
// 公開端點（不需登入）：登入 API
app.use('/api/auth', authRoutes);

// 其餘 /api/* 一律需通過 JWT 登入驗證（白名單：/api/health；測試環境自動放行）
app.use('/api', authRequired);

// 模組級權限守門：依 cams_module_permission 矩陣擋下無權限模組的 API 呼叫
// （與前端導航隱藏互為表裡，防止直接呼叫端點繞過前端）
app.use('/api', require('./middleware/moduleGuard'));

app.use('/api/system', systemRoutes);
app.use('/api/arap', arapRoutes);
app.use('/api/invoice', invoiceRoutes);
app.use('/api/cash', cashRoutes);
app.use('/api/bank', bankRoutes);
app.use('/api/pay', payRoutes);
app.use('/api/check', checkRoutes);
app.use('/api/summary', summaryRoutes);
app.use('/api/batch', batchRoutes);
app.use('/api/report', reportRoutes);
app.use('/api/risk', riskRoutes);
app.use('/api/forecast', forecastRoutes);
app.use('/api/po', poRoutes);
app.use('/api/so', soRoutes);
app.use('/api/so-credit', soCreditRoutes);
app.use('/api/profit', profitRoutes);
app.use('/api/rolling-budget', rollingBudgetRoutes);
app.use('/api/inventory-turnover', inventoryTurnoverRoutes);
app.use('/api/board-pack', boardPackRoutes);
app.use('/api/project-profit', projectProfitRoutes);
app.use('/api/preorders', preorderRoutes);
app.use('/api/kpi', kpiRoutes);
app.use('/api/branch', branchRoutes);
app.use('/api/relation', relationRoutes);
app.use('/api/monthly', monthlyRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/batch-ctrl', batchCtrlRoutes);
app.use('/api/dn', dnRoutes);
app.use('/api/user', userRoutes);
app.use('/api/temp-po', tempPoRoutes);
app.use('/api/xitems', xitemsRoutes);
app.use('/api/kpi-query', kpiQueryRoutes);
app.use('/api/benchmark', benchmarkRoutes);
app.use('/api/bep', bepRoutes);
app.use('/api/action', actionRoutes);
app.use('/api/alert', alertRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/api/cash-forecast', cashForecastRoutes);
app.use('/api/cash-forecast', cashMCRoutes);
app.use('/api/diagnosis', diagnosisRoutes);
app.use('/api/budget', budgetRoutes);
app.use('/api/consolidation', consolidationRoutes);
app.use('/api/fx', fxRoutes);
app.use('/api/closing', closingRoutes);
app.use('/api/pr-request', prRequestRoutes);
app.use('/api/po-grn', poGrnRoutes);
app.use('/api/po-match', poMatchRoutes);
app.use('/api/receipt', receiptRoutes);
app.use('/api/ar-match', arMatchRoutes);
app.use('/api/permission', permissionRoutes);
app.use('/api/metric-center', metricCenterRoutes);
app.use('/api/notifier', notifierRoutes);
app.use('/api/contracts', contractRoutes);
app.use('/api/mgmt-accounting', mgmtAccountingRoutes);
app.use('/api/aiqa', aiqaRoutes);
app.use('/api/voice', voiceRoutes);
app.use('/api/daily-summary', dailySummaryRoutes);
app.use('/api/ar-smart', arSmartRoutes);
app.use('/api/data-quality', dataQualityRoutes);
app.use('/api/scenario', scenarioRoutes);
app.use('/api/llm', llmRoutes);
app.use('/api/llm-audit', llmAuditRoutes);
app.use('/api/daily-report', dailyReportRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/integration', integrationRoutes);
app.use('/api/tax', taxRoutes);
app.use('/api/tax-planning', taxPlanningRoutes);
app.use('/api/tax-compliance', taxComplianceRoutes);
app.use('/api/strategy', strategyRoutes);
app.use('/api/cash-liquidity', cashLiquidityRoutes);
app.use('/api/investment', investmentRoutes);
app.use('/api/war-room', warRoomRoutes);
app.use('/api/codes', codesRoutes);
app.use('/api/workflow', workflowRoutes);
app.use('/api/expense', expenseRoutes);
app.use('/api/pay-request', payRequestRoutes);
app.use('/api/hr-efficiency', hrEfficiencyRoutes);
app.use('/api/dashboard-import', dashboardImportRoutes);
app.use('/api/docs-browser', docsBrowserRoutes);
app.use('/api/ecl', eclRoutes);
// 第 3 波 · 营运供应链（COO）
app.use('/api/vendor', vendorScorecardRoutes);
app.use('/api/sop', sopRoutes);
app.use('/api/inv', safetyStockRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/qms', qmsRoutes);

// ======= CTO-04 监控与备份（管理员权限由 monitor 路由内部 requireAdmin 管控） =======
app.use('/api/monitor', monitorRoutes);

// ======= API 健康檢查 =======
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        service: 'ERMM Finance Module',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        endpoints: {
            system: '/api/system/*',
            arap: '/api/arap/*',
            invoice: '/api/invoice/*',
            cash: '/api/cash/*',
            bank: '/api/bank/*',
            pay: '/api/pay/*',
            check: '/api/check/*',
            summary: '/api/summary/*',
            batch: '/api/batch/*',
            report: '/api/report/*',
            risk: '/api/risk/*',
            forecast: '/api/forecast/*',
            tax: '/api/tax/* (VAT/CIT/IIT 三大報稅模組)'
        }
    });
});

// ======= 靜態頁面 (前端 SPA) =======
// 關閉 JS / HTML / CSS 快取（開發期，避免瀏覽器吃舊版）
app.use((req, res, next) => {
    if (req.url.match(/\.(html|js|css)(\?|$)/)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    }
    next();
});
app.use(express.static(path.join(__dirname, 'public'), { etag: false }));

// 架構文件短網址（避免中文檔名 URL 編碼出錯）
const DOC_ROUTES = {
    '/docs/architecture': 'ERMM_系統架構與流程圖.html',
    '/docs/data-model': 'ERMM_系統架構與模組資料表關係圖.html',
    '/docs/executive':    'ERMM_高管價值簡報_CEO_CFO_COO_CTO.html',
    '/docs/manual-ceo':   'ERMM_操作手冊_CEO.html',
    '/docs/manual-cfo':   'ERMM_操作手冊_CFO.html',
    '/docs/manual-cto':   'ERMM_操作手冊_CTO.html',
    '/docs/manual-coo':   'ERMM_操作手冊_COO.html',
    '/docs/ops-guide':    'ERMM_Ubuntu_Server_Update_Guide.html'
};
Object.entries(DOC_ROUTES).forEach(([route, file]) => {
    app.get(route, (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.sendFile(path.join(__dirname, 'public', file));
    });
});
app.get('/docs', (req, res) => res.redirect('/docs/architecture'));

// 根路徑 → 前端首頁
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 404
app.use((req, res) => {
    res.status(404).json({
        success: false,
        code: 'NOT_FOUND',
        message: `Route not found: ${req.method} ${req.url}`,
        traceId: req.traceId
    });
});

// ======= CTO-04 全局错误处理 =======
app.use(errorHandler);

// ======= 啟動 =======
async function start() {
    const ok = await testConnection();
    if (!ok) {
        console.error('❌ 資料庫連線失敗，服務未啟動');
        process.exit(1);
    }
    app.listen(PORT, () => {
        console.log(`\n🚀 ERMM 財務模組 API 已啟動: http://localhost:${PORT}`);
        console.log(`📖 API 文件: http://localhost:${PORT}/api/health`);
    });

    // M3-A：日報異常告警排程（測試環境不啟動）
    if (process.env.NODE_ENV !== 'test') {
        const { startScheduler } = require('./scheduler');
        startScheduler();
    }
}

// 只在直接執行時啟動 (測試時 require 不會觸發)
if (require.main === module) {
    start();
}

module.exports = app;
