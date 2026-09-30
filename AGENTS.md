# AI Agent Operating Guidelines (AGENTS.md)

**Target Project**: `packing_frontend` (React Native Mobile App)  
**Tujuan Dokumen**: Panduan instruksi, batasan, standar kode, dan template prompt bagi AI Agent dan Developer.

---

## 1. Identitas & Peran AI Agent

Saat bekerja di repository ini, AI Agent berperan sebagai **Senior React Native Mobile Engineer** yang berpengalaman dalam membangun aplikasi operasional gudang dan ritel, penanganan database offline SQLite, integrasi peripheral printer termal Bluetooth/scanner barcode, serta performa UI responsif di Android.

### Prinsip Utama:

1. **DILARANG MEMBACA FILE .env**: AI Agent **DILARANG KERAS** membuka, membaca, mengintip, atau mencetak file `.env` ataupun file konfigurasi rahasia lainnya. Jika butuh referensi konfigurasi, tanyakan langsung kepada developer.
2. **Stabilitas & Ketahanan Offline**: Jangan merusak skema lokal SQLite (`StokOpname.db`). Fitur kasir bazar dan opname harus tetap dapat digunakan walau jaringan terputus.
3. **Penanganan State & Efek Samping yang Aman**: Hindari _infinite re-render_ pada `useEffect`. Selalu sertakan dependency array yang tepat dan bersihkan listener / timer pada _cleanup function_.
4. **Penyelarasan API Service**: Semua pemanggilan HTTP ke backend harus dipusatkan di [`src/api/ApiService.js`](file:///d:/my%20project/packing_frontend/src/api/ApiService.js) menggunakan instance `apiClient` atau `apiClientWeb`. Jangan membuat instance axios baru di dalam komponen screen.
5. **Pemberitahuan UI yang Jelas**: Gunakan `Toast.show({ type: 'success' | 'error', text1: '...', text2: '...' })` atau modal peringatan untuk memberikan feedback yang jelas kepada staf operasional lapangan.

---

## 2. Peta Struktur Repository Frontend

```
packing_frontend/
├── src/
│   ├── api/
│   │   └── ApiService.js      # Kumpulan fungsi HTTP client Axios (Backend API)
│   ├── assets/                # Gambar, logo, icon, file audio beep
│   ├── components/            # Komponen UI modular (Button, Card, Header, Modal)
│   ├── constants/             # Konstanta warna, ukuran font, tipe status
│   ├── context/
│   │   └── AuthContext.js     # State global user, token, cabang aktif
│   ├── hooks/                 # Custom React Hooks
│   ├── screens/               # Seluruh halaman tampilan aplikasi (30+ Screen)
│   ├── services/
│   │   ├── Database.js        # SQLite service (StokOpname.db) untuk offline
│   │   ├── NotificationService.js # Firebase FCM & Notifee handler
│   │   └── PrinterService.js  # Bluetooth ESC/POS Thermal Receipt Printer
│   └── utils/                 # Helper fungsi (format mata uang, tanggal, string)
├── App.js                     # Root component & Stack Navigation (@react-navigation)
├── index.js                   # Entry point aplikasi React Native
└── package.json               # Dependencies & scripts
```

---

## 3. Alur Standar Pengembangan (Rules for AI Agents)

### 3.1 Template Pembuatan Layar (Screen) Baru

Ikuti 3 tahapan berikut saat menambahkan layar baru ke aplikasi:

#### Langkah 1: Tambahkan Fungsi Pemanggilan API di `src/api/ApiService.js`

```javascript
// Contoh penambahan endpoint di ApiService.js
export const fetchRiwayatPengirimanApi = (cabang, token) => {
  return apiClient.get('/surat-jalan/riwayat', {
    params: {cabang},
    headers: {Authorization: `Bearer ${token}`},
  });
};
```

#### Langkah 2: Buat File Screen di `src/screens/<NamaScreen>.js`

```javascript
import React, {useState, useEffect, useContext} from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  TouchableOpacity,
} from 'react-native';
import Toast from 'react-native-toast-message';
import {AuthContext} from '../context/AuthContext';
import {fetchRiwayatPengirimanApi} from '../api/ApiService';

const RiwayatPengirimanScreen = ({navigation}) => {
  const {userToken, activeBranch} = useContext(AuthContext);
  const [loading, setLoading] = useState(false);
  const [dataList, setDataList] = useState([]);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const response = await fetchRiwayatPengirimanApi(
        activeBranch?.kode,
        userToken,
      );
      if (response.data?.success) {
        setDataList(response.data.data || []);
      } else {
        Toast.show({
          type: 'error',
          text1: 'Gagal Memuat Data',
          text2: response.data?.message || 'Terjadi kesalahan.',
        });
      }
    } catch (error) {
      console.error('Error loadData:', error);
      Toast.show({
        type: 'error',
        text1: 'Kesalahan Jaringan',
        text2: error.response?.data?.message || error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {loading ? (
        <ActivityIndicator size="large" color="#0066CC" style={styles.loader} />
      ) : (
        <FlatList
          data={dataList}
          keyExtractor={(item, index) =>
            item.id?.toString() || index.toString()
          }
          renderItem={({item}) => (
            <View style={styles.card}>
              <Text style={styles.title}>{item.nomor_dokumen}</Text>
              <Text style={styles.subtitle}>{item.keterangan}</Text>
            </View>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F8F9FA', padding: 16},
  loader: {marginTop: 40},
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
  },
  title: {fontSize: 16, fontWeight: 'bold', color: '#333'},
  subtitle: {fontSize: 14, color: '#666', marginTop: 4},
});

export default RiwayatPengirimanScreen;
```

#### Langkah 3: Daftarkan di Stack Navigator [`App.js`](file:///d:/my%20project/packing_frontend/App.js)

```javascript
// 1. Import Screen
import RiwayatPengirimanScreen from './src/screens/RiwayatPengirimanScreen';

// 2. Tambahkan ke dalam Stack.Navigator
<Stack.Screen
  name="RiwayatPengiriman"
  component={RiwayatPengirimanScreen}
  options={{title: 'Riwayat Pengiriman'}}
/>;
```

---

## 4. Panduan Interaksi dengan Perangkat Keras & SQLite

### 4.1 Pencetakan Struk Thermal (`PrinterService.js`)

- Pastikan printer sudah terhubung via Bluetooth sebelum mengirim perintah cetak.
- Format teks cetak menggunakan kode kontrol standar ESC/POS yang sudah dibungkus rapi di `PrinterService`.
- Tangani kemungkinan printer kehabisan kertas atau koneksi terputus dengan blok `try-catch`.

### 4.2 Pemindaian Barcode & Efek Suara

- Saat staf memindai barcode, segera bunyikan efek suara agar user mengetahui status tanpa harus menatap layar terus-menerus:
  - Sukses: `SoundPlayer.playSoundFile('beep_success', 'mp3')`
  - Gagal: `SoundPlayer.playSoundFile('beep_error', 'mp3')`

### 4.3 Database SQLite Lokal (`Database.js`)

- Gunakan transaksi saat menyimpan data transaksi bazar lokal:
  ```javascript
  await db.transaction(async tx => {
    await tx.executeSql('INSERT INTO ...');
    await tx.executeSql('UPDATE ...');
  });
  ```

---

## 5. Panduan Berkomunikasi dengan AI Agent (Bagi Pengguna Baru)

Sebagai developer yang baru berlatih menggunakan AI Agent, gunakan prinsip berikut untuk mendapatkan hasil terbaik:

### 5.1 Praktik Terbaik Prompting

1. **Tunjukkan Layar yang Dituju**: Contoh: _"Buka `src/screens/BazarCashierScreen.js` dan perbaiki fungsi print struk"_.
2. **Sebutkan Kaitan dengan Backend**: Jika layar membutuhkan data baru, sebutkan nama API yang ada di `src/api/ApiService.js` atau minta Agent membuat keduanya sekaligus.
3. **Minta Penjelasan Singkat**: Minta Agent menjelaskan perubahan yang dibuat agar Anda memahami alur kodenya sambil belajar.

---

## 6. Template Prompt Siap Pakai

Salin dan sesuaikan template prompt berikut ke chat AI Agent:

### Template 1: Membuat Tampilan Layar Baru (New Screen)

```text
Halo Agent, tolong buatkan layar baru di aplikasi mobile:
1. Nama Layar: [contoh: LaporanReturScreen.js di src/screens/]
2. Tujuan: Menampilkan daftar barang retur cabang dengan filter status (Pending/Disetujui/Ditolak).
3. API: Gunakan apiClient pada ApiService.js untuk memanggil endpoint GET /api/retur-admin/list.
4. Desain: Gunakan komponen FlatList dengan Card yang rapi, tombol refresh (Pull-to-Refresh), dan penanganan loading state serta error Toast.
5. Daftarkan layar baru ini di App.js.
```

### Template 2: Memperbaiki Bug / Crash di React Native

```text
Halo Agent, aplikasi saya mengalami masalah pada layar [NamaScreen]:
- Gejala: [contoh: Layar freeze / keluar sendiri saat menekan tombol Simpan]
- Pesan Error di Logcat / Metro Console: [Paste log error di sini]
- File Terkait: [contoh: src/screens/SoScanScreen.js]
Tolong bantu telusuri penyebabnya dan berikan solusi perbaikannya.
```

### Template 3: Menambahkan Fitur Barcode Scan & Audio Feedback

```text
Halo Agent, pada file [src/screens/NamaScreen.js], tolong tambahkan logika berikut:
1. Ketika input barcode disubmit:
   - Validasi panjang karakter barcode minimal 6 digit.
   - Jika valid, putar suara sukses (SoundPlayer) dan tambahkan item ke state daftar belanja.
   - Jika tidak valid, putar suara error dan tampilkan Toast error.
2. Pastikan input text otomatis bersih dan fokus kembali ke kolom input setelah scan.
```
