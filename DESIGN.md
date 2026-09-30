# System Design & Architecture Document (DESIGN.md)

**Project**: Sistem Operasional Packing, Logistik, Gudang & Retail (Kencana Frontend Mobile)  
**Dokumen Versi**: 1.0.0  
**Tanggal**: 2026-09-27

---

## 1. Ringkasan Aplikasi Mobile (Frontend Overview)

`packing_frontend` adalah aplikasi mobile operasional gudang dan ritel berbasis **React Native** (0.73.6) yang dirancang untuk perangkat Android industri (handheld terminal PDA, barcode scanner terintegrasi, dan smartphone staf).

Aplikasi ini mencakup seluruh rantai operasional lapangan:

- **Packing & Dispatch**: Pemindaian koli, packing unit, pembuatan packing list, surat jalan, dan penerimaan surat jalan.
- **Manajemen Stok Lapangan**: Stok opname berbasis pemindaian massal, mutasi antar cabang, dan cek stok _real-time_.
- **POS & Bazar Offline**: Kasir bergerak untuk bazar atau pameran dengan pencetakan struk termal via Bluetooth dan penyimpanan lokal SQLite yang dapat disinkronkan saat kembali online.
- **Quality Control**: Fitur checker pengiriman, retur barang admin, dan penerimaan retur di Distribution Center (DC).

```
+-----------------------------------------------------------------------------------+
|                        ARSITEKTUR FRONTEND MOBILE                                 |
+-----------------------------------------------------------------------------------+
|                                                                                   |
|   +---------------------------------------------------------------------------+   |
|   |                       UI Screens (React Navigation)                       |   |
|   |  - PackingScreen      - SuratJalanScreen     - BazarCashierScreen         |   |
|   |  - SoScanScreen       - ReturAdminScreen     - AmbilBarangScreen          |   |
|   +---------------------------------------------------------------------------+   |
|                                    |                                              |
|         +--------------------------+--------------------------+                   |
|         |                                                     |                   |
|         v                                                     v                   |
|   +-----------------------+                             +---------------------+   |
|   |     State & Context   |                             |   Hardware Services |   |
|   |  - AuthContext        |                             |  - PrinterService   |   |
|   |  - AsyncStorage       |                             |  - Sound Effects    |   |
|   |  - Geolocation (GPS)  |                             |  - Camera / Barcode |   |
|   +-----------------------+                             +---------------------+   |
|         |                                                     |                   |
|         v                                                     v                   |
|   +-----------------------+                             +---------------------+   |
|   |   ApiService (Axios)  |                             |   Offline SQLite    |   |
|   |  - apiClient (Port 3000)                            |   (StokOpname.db)   |   |
|   |  - apiClientWeb       |                             |  - barang           |   |
|   +-----------------------+                             |  - hasil_opname     |   |
|         |                                               |  - bazar_sales      |   |
|         v                                               +---------------------+   |
|   Backend REST API                                                                |
|                                                                                   |
+-----------------------------------------------------------------------------------+
```

---

## 2. Navigasi & Struktur Layar (Navigation Structure)

Navigasi aplikasi dikelola menggunakan `@react-navigation/native-stack` yang didefinisikan pada [`App.js`](file:///d:/my%20project/packing_frontend/App.js):

### 2.1 Alur Autentikasi & Masuk:

1. **`SplashScreen`**: Pemeriksaan sesi tersimpan pada AsyncStorage dan validasi token.
2. **`LoginScreen`**: Input kode user dan password + pengambilan koordinat GPS (latitude/longitude).
3. **`BranchSelectionScreen`**: Pemilihan cabang tugas aktif pengguna.
4. **`DashboardScreen` / `ManagementDashboardScreen`**: Halaman beranda dengan menu navigasi cepat berdasarkan hak akses.

### 2.2 Modul Layar Operasional:

| Modul               | Nama Layar (Screen)                                                                                               | Fungsi Utama                                                                                       |
| :------------------ | :---------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| **Packing**         | `PackingScreen`, `PackingHistoryScreen`, `PackingListScreen`, `RiwayatPackingListScreen`                          | Pemindaian unit, packing box/koli, pencetakan label packing list.                                  |
| **Surat Jalan**     | `SuratJalanScreen`, `TerimaSjScreen`                                                                              | Pembuatan surat jalan ekspedisi dan verifikasi barcode penerimaan di cabang tujuan.                |
| **Checker & Retur** | `CheckerScreen`, `ReturAdminScreen`, `TerimaReturDcScreen`, `LostOrderScreen`                                     | Validasi muatan checker, pengajuan retur cabang, konfirmasi retur di DC, investigasi selisih.      |
| **Stok & Mutasi**   | `RealTimeStockScreen`, `LowStockScreen`, `MutasiStoreScreen`, `MutasiTerimaScreen`, `AmbilBarangScreen`           | Cek sisa stok, permintaan mutasi barang antar cabang, pengambilan bahan/barang.                    |
| **Stok Opname**     | `SoScanScreen`, `SoBrowseScreen`, `StokOpnameScreen`                                                              | Pemindaian barcode produk fisik di gudang, penyimpanan ke SQLite lokal, upload batch.              |
| **Bazar / POS**     | `BazarCashierScreen`, `BazarSyncScreen`, `BazarProductListScreen`, `BazarSalesHistoryScreen`, `BazarOpnameScreen` | Kasir offline, download katalog produk, simpan transaksi lokal, cetak struk thermal, sinkronisasi. |
| **Lain-lain**       | `LinkWhatsappScreen`, `PenjualanLangsungScreen`, `MintaBahanFormScreen`, `BukuTamuBrowseScreen`                   | QR link bot WhatsApp, penjualan langsung, form bahan, buku tamu.                                   |

---

## 3. Arsitektur Offline-First & SQLite (`StokOpname.db`)

Untuk mendukung operasional di area gudang dengan sinyal minim atau event bazar luar ruangan, aplikasi menggunakan database lokal SQLite yang dikelola di [`src/services/Database.js`](file:///d:/my%20project/packing_frontend/src/services/Database.js):

### 3.1 Skema Tabel Lokal Utama:

- **`barang`**: Kamus master produk lokal (`barcode`, `kode`, `nama`, `ukuran`, `lokasi`, `stok_sistem`).
- **`master_lokasi`**: Daftar rak dan zona penyimpanan di gudang.
- **`barang_unit` & `hasil_opname_unit`**: Pelacakan serial individual barang saat opname.
- **`hasil_opname`**: Rekap kuantitas fisik hasil pemindaian per barcode dan lokasi.
- **`bazar_sales` & `bazar_sales_detail`**: Transaksi penjualan kasir offline sebelum disinkronkan ke server pusat via endpoint `/api/bazar/sync-sales`.

```mermaid
flowchart LR
    Scan[Scan Barcode / Transaksi] --> LocalDB[(SQLite: StokOpname.db)]
    LocalDB --> UI[Update Tampilan Instan]
    LocalDB -. Sync Saat Online .-> API[Backend REST API]
    API --> MySQL[(MySQL Pusat)]
```

---

## 4. Integrasi Perangkat Keras (Hardware Integrations)

### 4.1 Bluetooth Thermal Printer (`PrinterService.js`)

- Menggunakan `react-native-thermal-receipt-printer-image-qr`.
- Mendukung printer thermal 58mm dan 80mm standar ESC/POS.
- Mencetak struk transaksi bazar, nomor surat jalan, serta label koli packing.

### 4.2 Barcode & QR Scanner

- Mendukung pemindaian menggunakan kamera bawaan perangkat atau perangkat scanner laser terintegrasi (PDA Android yang mengirimkan event keystroke barcode).
- Didukung oleh `react-native-sound-player` untuk memberikan umpan balik suara instan:
  - _Beep Sukses_: Barcode valid dan tercatat.
  - _Beep Gagal / Error_: Barcode tidak terdaftar atau duplikat.

### 4.3 Geolocation Geofencing

- Menggunakan `react-native-geolocation-service`.
- Mengirimkan `latitude` dan `longitude` saat login dan memilih cabang untuk memastikan staf berada dalam radius lokasi toko/gudang yang diizinkan.

### 4.4 Push Notifications (`NotificationService.js`)

- `@react-native-firebase/messaging` menangani pesan FCM latar belakang (_background_ & _quit state_).
- `@notifee/react-native` menampilkan _heads-up notification_ lokal dengan saluran prioritas tinggi (High Importance) saat aplikasi sedang dibuka.

---

## 5. Standar Komunikasi API (`ApiService.js`)

Aplikasi menggunakan Axios yang dikonfigurasi pada [`src/api/ApiService.js`](file:///d:/my%20project/packing_frontend/src/api/ApiService.js):

1. **`apiClient`**: Mengarah ke server backend mobile port `3000` (atau port trial `3002`/`3004`).
2. **`apiClientWeb`**: Mengarah ke server backend web port `8000` (untuk endpoint data manajemen performa).
3. **Penyertaan Token**: Token JWT dari `AuthContext` disertakan dalam header:
   ```javascript
   headers: {
     Authorization: `Bearer ${token}`;
   }
   ```
4. **Respon Baku**: Mengikuti format `{ success: true, message: string, data: any }`.
