<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\ExcessDeliveryController;
use App\Http\Controllers\GoodsReceiptController;
use App\Http\Controllers\GrafikController;
use App\Http\Controllers\ItemController;
use App\Http\Controllers\KitchenBudgetController;
use App\Http\Controllers\LocationController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\PurchaseOrderController;
use App\Http\Controllers\PurchaseRequisitionController;
use App\Http\Controllers\StockController;
use App\Http\Controllers\TransferController;
use App\Http\Controllers\UsageController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\UserRequestController;
use App\Http\Controllers\VendorController;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn () => response()->json(['status' => 'ok']));

// Publik (dibatasi 5 percobaan per menit agar tahan brute force)
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:5,1');

// Wajib login (token Bearer). Hak akses detail per dokumen ada di app/Policies.
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);

    Route::get('/dashboard', DashboardController::class);
    Route::get('/grafik/{section}', [GrafikController::class, 'show']);

    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::post('/notifications/read-all', [NotificationController::class, 'readAll']);
    Route::post('/notifications/{id}/read', [NotificationController::class, 'read']);

    // ---------- Master data: semua boleh melihat (dibatasi lokasi yang ditugaskan) ----------
    Route::get('/locations', [LocationController::class, 'index']);
    Route::get('/items', [ItemController::class, 'index']); // ?location_id= gudang/lapangan -> barang milik gudangnya

    // Gudang & lapangan: hanya Admin.
    Route::middleware('role:admin')->group(function () {
        Route::apiResource('locations', LocationController::class)->only(['store', 'update', 'destroy']);
        Route::get('/locations/{location}/force-delete', [LocationController::class, 'forceDestroyPreview']);
        Route::delete('/locations/{location}/force', [LocationController::class, 'forceDestroy']);
    });

    // Barang per gudang: tambah/ubah/hapus (termasuk harga & stok awal) hanya Admin. Role lain hanya melihat.
    Route::middleware('role:admin')->group(function () {
        Route::apiResource('items', ItemController::class)->only(['store', 'update', 'destroy']);
    });

    // Vendor per gudang: Admin, Purchasing, Finance.
    Route::middleware('role:admin,purchasing,finance')->group(function () {
        Route::apiResource('vendors', VendorController::class)->except(['show']);
        Route::post('/locations/{location}/vendors', [VendorController::class, 'attach']);
        Route::delete('/locations/{location}/vendors/{vendor}', [VendorController::class, 'detach']);
    });

    // ---------- Stok ----------
    Route::get('/stock/balances', [StockController::class, 'balances']);
    Route::get('/stock/report', [StockController::class, 'report']);
    Route::get('/stock/movements', [StockController::class, 'movements']);
    Route::get('/stock/report/export/{format}', [StockController::class, 'export']);
    Route::post('/stock/adjustments', [StockController::class, 'adjust']); // hanya Admin (dicek di controller)

    // ---------- Pemakaian harian (lapangan) ----------
    // Didaftarkan sebelum apiResource supaya "export" tidak dianggap {usage}.
    Route::get('/usages/export/{format}', [UsageController::class, 'export']);
    Route::apiResource('usages', UsageController::class)->only(['index', 'store', 'show']);

    // ---------- UR (Unbudget Request: UR di luar budget bulanan diperiksa Admin dulu) ----------
    Route::apiResource('user-requests', UserRequestController::class);
    Route::post('/user-requests/{user_request}/submit', [UserRequestController::class, 'submit']);
    Route::get('/user-requests/{user_request}/budget-check', [UserRequestController::class, 'budgetCheck']);
    Route::post('/user-requests/{user_request}/approve-budget', [UserRequestController::class, 'approveBudget']);
    Route::post('/user-requests/{user_request}/reject-budget', [UserRequestController::class, 'rejectBudget']);
    Route::get('/user-requests/{user_request}/export/{format}', [UserRequestController::class, 'export']);

    // ---------- PR (Purchasing bisa mengembalikan PR ke Logistic untuk direvisi) ----------
    Route::apiResource('purchase-requisitions', PurchaseRequisitionController::class);
    Route::post('/purchase-requisitions/{purchase_requisition}/submit', [PurchaseRequisitionController::class, 'submit']);
    Route::post('/purchase-requisitions/{purchase_requisition}/return', [PurchaseRequisitionController::class, 'sendBack']);
    Route::get('/purchase-requisitions/{purchase_requisition}/export/{format}', [PurchaseRequisitionController::class, 'export']);

    // ---------- PO + penerimaan + pembayaran ----------
    // Didaftarkan sebelum apiResource supaya "open" tidak dianggap {purchase_order}.
    Route::get('/purchase-orders/open/export/{format}', [PurchaseOrderController::class, 'exportOpen']);
    Route::apiResource('purchase-orders', PurchaseOrderController::class);
    Route::prefix('/purchase-orders/{purchase_order}')->group(function () {
        Route::post('/submit', [PurchaseOrderController::class, 'submit']);
        Route::post('/approve', [PurchaseOrderController::class, 'approve']);
        Route::post('/reject', [PurchaseOrderController::class, 'reject']);
        Route::post('/send', [PurchaseOrderController::class, 'send']);
        Route::post('/receipts', [PurchaseOrderController::class, 'receive']);
        Route::post('/close', [PurchaseOrderController::class, 'close']);
        Route::post('/payments', [PaymentController::class, 'store']);
        Route::get('/export/{format}', [PurchaseOrderController::class, 'export']);
        Route::get('/receipts/export/{format}', [PurchaseOrderController::class, 'exportReceipts']);
    });

    Route::get('/payments', [PaymentController::class, 'index']);
    Route::put('/payments/{payment}', [PaymentController::class, 'update']);
    Route::delete('/payments/{payment}', [PaymentController::class, 'destroy']);
    Route::post('/payments/{payment}/pay', [PaymentController::class, 'pay']);
    Route::get('/payments/{payment}/bank-defaults', [PaymentController::class, 'bankDefaults']);
    Route::get('/payments/{payment}/export/{format}', [PaymentController::class, 'export']);

    // ---------- Penerimaan vendor di gudang (rekap) ----------
    Route::get('/goods-receipts/export/{format}', [GoodsReceiptController::class, 'exportRecap']);
    Route::get('/goods-receipts', [GoodsReceiptController::class, 'index']);
    Route::get('/goods-receipts/{goods_receipt}', [GoodsReceiptController::class, 'show']);
    Route::get('/goods-receipts/{goods_receipt}/export/{format}', [GoodsReceiptController::class, 'export']);

    // ---------- Kelebihan barang dari vendor (berita acara / menunggu diambil vendor) ----------
    Route::get('/excess-deliveries/export/{format}', [ExcessDeliveryController::class, 'exportRecap']);
    Route::get('/excess-deliveries', [ExcessDeliveryController::class, 'index']);
    Route::prefix('/excess-deliveries/{excess_delivery}')->group(function () {
        Route::get('/', [ExcessDeliveryController::class, 'show']);
        Route::post('/sign', [ExcessDeliveryController::class, 'sign']);
        Route::post('/decline', [ExcessDeliveryController::class, 'decline']);
        Route::post('/approve', [ExcessDeliveryController::class, 'approve']);
        Route::post('/reject', [ExcessDeliveryController::class, 'reject']);
        Route::post('/pickup', [ExcessDeliveryController::class, 'pickup']);
        Route::post('/payments', [ExcessDeliveryController::class, 'storePayment']);
        Route::get('/export/{format}', [ExcessDeliveryController::class, 'export']);
    });

    // ---------- Pengiriman gudang -> lapangan ----------
    Route::get('/transfers/export/{format}', [TransferController::class, 'exportRecap']);
    Route::apiResource('transfers', TransferController::class)->only(['index', 'store', 'show']);
    Route::post('/transfers/{transfer}/receive', [TransferController::class, 'receive']);
    Route::post('/transfers/{transfer}/receive-late', [TransferController::class, 'receiveLate']);
    Route::post('/transfers/{transfer}/resolve', [TransferController::class, 'resolve']);
    Route::get('/transfers/{transfer}/export/{format}', [TransferController::class, 'export']);

    // ---------- Budget bulanan Kitchen per lapangan (lihat: Admin/Purchasing/Finance; atur: Admin, dicek di controller) ----------
    Route::get('/kitchen-budgets', [KitchenBudgetController::class, 'index']);
    Route::get('/kitchen-budgets/history', [KitchenBudgetController::class, 'history']);
    Route::get('/kitchen-budgets/report', [KitchenBudgetController::class, 'report']);
    Route::get('/kitchen-budgets/report/export/{format}', [KitchenBudgetController::class, 'export']);
    Route::post('/kitchen-budgets', [KitchenBudgetController::class, 'store']);
    Route::delete('/kitchen-budgets/{kitchen_budget}', [KitchenBudgetController::class, 'destroy']);

    // ---------- Kelola user: hanya Admin ----------
    Route::middleware('role:admin')->group(function () {
        Route::apiResource('users', UserController::class);
    });
});
