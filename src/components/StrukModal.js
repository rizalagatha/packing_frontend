import React, {useMemo, useState, useEffect, useContext, useRef} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  Image,
  Platform,
  ActivityIndicator,
  Alert,
  PermissionsAndroid,
  TextInput,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import PrinterService from '../services/PrinterService';
import ViewShot from 'react-native-view-shot';
import {sendStrukWaImageApi, getStoreDirectoryApi} from '../api/ApiService';
import {AuthContext} from '../context/AuthContext';
import {useResponsive} from '../hooks/useResponsive';

const kaosanLogo = require('../assets/logo.png');
const kf1Logo = require('../assets/logo_kf1.png');

const formatRupiah = angka => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka || 0);
};

const StrukModal = ({
  visible,
  onClose,
  data,
  onSendWa,
  isBazar = false,
  defaultHp = '',
  onTukarBarang, // BARU — opsional, cuma dipakai Riwayat Nota Bazar
}) => {
  const viewShotRef = useRef();
  const connectingRef = useRef(false);
  const {userToken, userInfo} = useContext(AuthContext);
  const hideLogo = userInfo?.cabang === 'SL1';
  const appLogo = userInfo?.cabang === 'KF1' ? kf1Logo : kaosanLogo;
  const {isTablet} = useResponsive();

  // --- STATE ---
  const [isPrinting, setIsPrinting] = useState(false);
  const [printers, setPrinters] = useState([]);
  const [showPrinterList, setShowPrinterList] = useState(false);
  const [currentPrinter, setCurrentPrinter] = useState(null);
  const [inputHp, setInputHp] = useState('');
  const [isSendingWa, setIsSendingWa] = useState(false);
  const [storeDirectory, setStoreDirectory] = useState('');

  // --- HOOKS: PINDAHKAN KE ATAS (SEBELUM EARLY RETURN) ---

  const savedHp = data?.header?.so_hp
    ? String(data.header.so_hp).replace(/^62/, '')
    : '';
  const initialHp = defaultHp || savedHp;

  // 1. Reset saat modal dibuka
  useEffect(() => {
    if (visible) {
      setInputHp(initialHp);
      setIsSendingWa(false);
      if (!storeDirectory) {
        getStoreDirectoryApi(userToken)
          .then(res => setStoreDirectory(res.data?.data?.text || ''))
          .catch(error =>
            console.log('Gagal load daftar toko:', error.message),
          );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialHp, userToken]);

  // 2. Mapping Data (displayData) - Menangani Bazar vs Reguler
  const displayData = useMemo(() => {
    if (!data || !data.header) {
      return null;
    }

    if (isBazar) {
      // Fungsi pembantu untuk menentukan nama customer jika data cus_nama kosong
      const getCustomerName = () => {
        if (data.header.cus_nama) {
          return data.header.cus_nama;
        }
        if (data.header.so_customer_nama) {
          return data.header.so_customer_nama;
        }

        // Fallback manual berdasarkan kode (B0100000 -> BAZAR SOLO)
        const kode = data.header.so_customer || '';
        if (kode === 'B0100000') {
          return 'BAZAR SOLO';
        }
        if (kode.endsWith('00000')) {
          return `BAZAR ${kode.substring(0, 3)}`;
        }

        return 'UMUM';
      };

      // Hitung ulang rincian barang untuk tampilan "Harga Ecer"
      let subTotalGross = 0;
      let totalDiskon = 0;

      const displayItems = data.details.map(d => {
        const currentQty = parseFloat(d.qty || d.sod_qty || 0);
        const hargaNota = parseFloat(d.harga || d.sod_harga || 0);
        const diskonSatuan = parseFloat(d.diskon) || 0;

        subTotalGross += currentQty * hargaNota;
        totalDiskon += currentQty * diskonSatuan;

        return {
          nama: d.nama || 'Barang',
          ukuran: d.ukuran || d.sod_ukuran || '',
          qty: currentQty,
          // render menampilkan (harga + diskon) sebagai harga satuan,
          // jadi harga di sini adalah harga setelah diskon
          harga: hargaNota - diskonSatuan,
          diskon: diskonSatuan,
          total: currentQty * hargaNota,
        };
      });

      const grandTotalBayar = parseFloat(data.header.so_total) || 0;

      return {
        perush_nama: userInfo?.perush_nama || 'KAOSAN BAZAR STORE',
        perush_alamat: '',
        perush_telp: userInfo?.perush_telp || '',
        nomor: data.header.so_nomor,
        tanggal: data.header.so_tanggal,
        kasir: data.header.so_user_nama || data.header.so_user_kasir || 'Kasir',
        customer: getCustomerName(),
        items: displayItems,
        subTotal: subTotalGross,
        totalHemat: totalDiskon,
        grandTotal: grandTotalBayar,
        bayar: data.header.so_bayar,
        kembali: data.header.so_kembali,
        donation:
          data.details.reduce((s, i) => s + (i.qty || i.sod_qty || 0), 0) * 500,
      };
    } else {
      // Mapping Reguler (Tetap seperti semula)
      return {
        perush_nama: data.header.perush_nama,
        perush_alamat: data.header.perush_alamat,
        perush_telp: data.header.perush_telp,
        nomor: data.header.inv_nomor,
        tanggal: data.header.inv_tanggal,
        kasir: data.header.user_create,
        customer: 'Customer',
        items: data.details.map(d => ({
          nama: d.nama_barang,
          ukuran: d.invd_ukuran,
          qty: d.invd_jumlah,
          harga: d.invd_harga,
          diskon: d.invd_diskon,
          total: d.total,
        })),
        subTotal: data.header.subTotal,
        diskon_faktur: data.header.diskon_faktur,
        grandTotal: data.header.grandTotal,
        bayar: data.header.inv_bayar,
        kembali: data.header.inv_kembali,
        donation:
          data.details.reduce((s, i) => s + (Number(i.invd_jumlah) || 0), 0) *
          500,
      };
    }
  }, [data, isBazar, userInfo]);

  // --- EARLY RETURN DI SINI (SETELAH SEMUA HOOK DIPANGGIL) ---
  if (!data || !displayData) {
    return null;
  }

  // Info metode bayar: hanya tampil di layar, tidak masuk struk cetak / gambar WA
  const payInfo = isBazar
    ? [
        {
          label: 'CASH',
          value:
            (Number(data.header.so_cash) || 0) -
            (Number(data.header.so_kembali) || 0),
        },
        {label: 'TRANSFER', value: Number(data.header.so_card) || 0},
        {label: 'VOUCHER', value: Number(data.header.so_voucher) || 0},
      ].filter(p => p.value > 0)
    : [];
  // --- LOGIC PRINTER ---
  const requestBluetoothPermission = async () => {
    if (Platform.OS === 'android') {
      try {
        if (Platform.Version >= 31) {
          const result = await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          ]);
          return (
            result['android.permission.BLUETOOTH_CONNECT'] ===
              PermissionsAndroid.RESULTS.GRANTED &&
            result['android.permission.BLUETOOTH_SCAN'] ===
              PermissionsAndroid.RESULTS.GRANTED
          );
        } else {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          );
          return granted === PermissionsAndroid.RESULTS.GRANTED;
        }
      } catch (err) {
        return false;
      }
    }
    return true;
  };

  const safeClose = async () => {
    try {
      await PrinterService.Printer.closeConn();
    } catch (e) {
      console.log('closeConn diabaikan:', e?.message);
    }
  };

  const handlePrint = async () => {
    if (connectingRef.current) {
      return;
    }
    connectingRef.current = true; // kunci SEBELUM await apa pun
    setIsPrinting(true);
    try {
      const hasPermission = await requestBluetoothPermission();
      if (!hasPermission) {
        Alert.alert(
          'Izin Bluetooth',
          'Izinkan Bluetooth/Perangkat Sekitar untuk mencetak.',
        );
        return;
      }

      if (currentPrinter) {
        try {
          // Cetak langsung tanpa sambung ulang
          await executePrint();
        } catch (printErr) {
          await safeClose();
          await PrinterService.Printer.connectPrinter(
            currentPrinter.inner_mac_address,
          );
          await executePrint();
        }
        return;
      }

      await loadPrinters();
    } catch (err) {
      await safeClose();
      setCurrentPrinter(null);
      Alert.alert('Printer', 'Koneksi printer terputus. Pilih printer lagi.');
    } finally {
      connectingRef.current = false;
      setIsPrinting(false);
    }
  };

  // Dipanggil dari dalam handlePrint (kunci sudah dipegang)
  const loadPrinters = async () => {
    try {
      await PrinterService.Printer.init();
      const results = (await PrinterService.Printer.getDeviceList()) || [];
      const uniquePrinters = results.filter(
        (v, i, a) =>
          a.findIndex(v2 => v2.inner_mac_address === v.inner_mac_address) === i,
      );
      setPrinters(uniquePrinters);
      setShowPrinterList(true);
    } catch (err) {
      Alert.alert(
        'Gagal Scan',
        'Pastikan Bluetooth aktif dan printer sudah dipasangkan.',
      );
    }
  };

  const connectAndPrint = async printer => {
    if (connectingRef.current) {
      return;
    }
    connectingRef.current = true;
    setIsPrinting(true);
    setShowPrinterList(false);
    try {
      await safeClose();
      await PrinterService.Printer.connectPrinter(printer.inner_mac_address);
      setCurrentPrinter(printer);
      await executePrint();
    } catch (err) {
      await safeClose();
      setCurrentPrinter(null);
      Alert.alert('Gagal Connect', 'Tidak dapat terhubung ke printer ini.');
    } finally {
      connectingRef.current = false;
      setIsPrinting(false);
    }
  };

  const executePrint = async () => {
    try {
      if (isBazar) {
        await PrinterService.printStrukBazar(data, userInfo?.cabang);
      } else {
        await PrinterService.printStruk(data, userInfo?.cabang);
      }
      // printBill tidak mengembalikan Promise: beri waktu data terkirim
      await new Promise(resolve => setTimeout(resolve, 800));
    } catch (error) {
      Alert.alert('Gagal Cetak', 'Koneksi printer terputus.');
      setCurrentPrinter(null);
    }
  };

  const handleSendWaImage = async () => {
    if (!inputHp) {
      Alert.alert('Perhatian', 'Isi nomor HP dulu.');
      return;
    }
    setIsSendingWa(true);
    let step = 'capture';
    try {
      let uri;
      try {
        uri = await viewShotRef.current.capture();
      } catch (captureError) {
        console.log('Capture pertama gagal, ulangi:', captureError.message);
        await new Promise(resolve => setTimeout(resolve, 400));
        uri = await viewShotRef.current.capture();
      }

      step = 'upload';
      let targetHp = inputHp.replace(/[^0-9]/g, '');
      if (targetHp.startsWith('0')) {
        targetHp = '62' + targetHp.slice(1);
      } else if (!targetHp.startsWith('62')) {
        targetHp = '62' + targetHp;
      }

      // FormData dibuat ulang tiap percobaan, karena isinya bisa sudah terpakai
      const buildForm = () => {
        const formData = new FormData();
        formData.append('image', {
          uri: Platform.OS === 'android' ? uri : uri.replace('file://', ''),
          type: 'image/jpeg',
          name: 'struk-belanja.jpg',
        });
        formData.append('hp', targetHp);
        const captionText =
          storeDirectory || `Struk Belanja No: ${displayData.nomor}`;
        formData.append('caption', captionText);
        return formData;
      };

      try {
        await sendStrukWaImageApi(buildForm(), userToken);
      } catch (firstError) {
        // Ulangi hanya kalau request tidak sampai (tanpa respons dan bukan timeout).
        // Timeout tidak diulang karena server mungkin sudah mengirim.
        const neverReached =
          !firstError.response && firstError.code !== 'ECONNABORTED';
        if (!neverReached) {
          throw firstError;
        }
        console.log('Upload pertama gagal, ulangi:', firstError.message);
        await new Promise(resolve => setTimeout(resolve, 800));
        await sendStrukWaImageApi(buildForm(), userToken);
      }

      Alert.alert('Berhasil', 'Struk Gambar terkirim!');
    } catch (error) {
      console.log('Kirim struk gagal:', {
        step,
        message: error.message,
        code: error.code,
        status: error.response?.status,
        data: error.response?.data,
      });
      const timedOut =
        error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '');
      let message = 'Gagal mengirim gambar.';
      if (error.response?.data?.message) {
        message = error.response.data.message;
      } else if (step === 'capture') {
        message = 'Gagal membuat gambar struk. Coba lagi.';
      } else if (timedOut) {
        message =
          'Pengiriman memakan waktu lama (antrean penuh). Cek Riwayat Kirim WA sebelum mengirim ulang supaya tidak terkirim dobel.';
      }
      Alert.alert('Gagal', message);
    } finally {
      setIsSendingWa(false);
    }
  };

  return (
    <Modal
      animationType="slide"
      transparent={true}
      visible={visible}
      onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.container, isTablet && styles.containerTablet]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Struk Penjualan</Text>
            <TouchableOpacity onPress={onClose} disabled={isSendingWa}>
              <Icon name="x" size={24} color={isSendingWa ? '#ccc' : '#333'} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.receiptScroll}>
            <ViewShot ref={viewShotRef} options={{format: 'jpg', quality: 0.9}}>
              <View style={styles.paper}>
                <View style={styles.centerContent}>
                  {!hideLogo && (
                    <Image
                      source={appLogo}
                      style={styles.logo}
                      resizeMode="contain"
                    />
                  )}
                  <Text style={styles.storeName}>
                    {displayData.perush_nama}
                  </Text>
                  {displayData.perush_alamat !== '' && (
                    <Text style={styles.storeAddress}>
                      {displayData.perush_alamat}
                    </Text>
                  )}
                  {displayData.perush_telp ? (
                    <Text style={styles.storeContact}>
                      {displayData.perush_telp}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.dashedLine} />

                <Text style={styles.textSmall}>No: {displayData.nomor}</Text>
                <Text style={styles.textSmall}>
                  Tgl: {new Date(displayData.tanggal).toLocaleString('id-ID')}
                </Text>
                <Text style={styles.textSmall}>Kasir: {displayData.kasir}</Text>
                {isBazar && (
                  <Text style={styles.textSmall}>
                    Pelanggan: {displayData.customer}
                  </Text>
                )}

                <View style={styles.dashedLine} />

                {displayData.items.map((item, index) => (
                  <View key={index} style={styles.itemRow}>
                    <Text style={styles.itemName}>
                      {item.nama} {item.ukuran ? `(${item.ukuran})` : ''}
                    </Text>
                    <View style={styles.priceRow}>
                      <Text style={styles.textSmall}>
                        {item.qty} x{' '}
                        {formatRupiah(item.harga + (item.diskon || 0))}
                      </Text>
                      <Text style={styles.textSmall}>
                        {formatRupiah(item.total)}
                      </Text>
                    </View>
                    {item.diskon > 0 && (
                      <Text style={[styles.promoText, styles.textRight]}>
                        Disc: -{formatRupiah(item.diskon * item.qty)}
                      </Text>
                    )}
                  </View>
                ))}

                <View style={styles.dashedLine} />

                <View style={styles.summaryRow}>
                  <Text style={styles.textSmall}>Total</Text>
                  <Text style={styles.textSmall}>
                    {formatRupiah(displayData.subTotal)}
                  </Text>
                </View>
                {displayData.diskon_faktur > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.textSmall, styles.promoText]}>
                      Diskon Faktur
                    </Text>
                    <Text style={[styles.textSmall, styles.promoText]}>
                      -{formatRupiah(displayData.diskon_faktur)}
                    </Text>
                  </View>
                )}
                {displayData.totalHemat > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.textSmall, styles.totalHematText]}>
                      TOTAL HEMAT
                    </Text>
                    <Text style={[styles.textSmall, styles.totalHematText]}>
                      -{formatRupiah(displayData.totalHemat)}
                    </Text>
                  </View>
                )}
                <View style={styles.summaryRow}>
                  <Text style={styles.textBold}>Grand Total</Text>
                  <Text style={styles.textBold}>
                    {formatRupiah(displayData.grandTotal)}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.textSmall}>Bayar</Text>
                  <Text style={styles.textSmall}>
                    {formatRupiah(displayData.bayar)}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.textSmall}>Kembali</Text>
                  <Text style={styles.textSmall}>
                    {formatRupiah(displayData.kembali)}
                  </Text>
                </View>

                <View style={styles.dashedLine} />

                <View style={styles.centerContent}>
                  <View style={styles.donationBox}>
                    <Text style={styles.donationText}>
                      Donasi Peduli Sesama: {formatRupiah(displayData.donation)}
                    </Text>
                  </View>
                  <Text style={styles.footerNote}>
                    TERIMAKASIH ATAS KUNJUNGAN ANDA
                  </Text>
                </View>
              </View>
            </ViewShot>

            {payInfo.length > 0 && (
              <View style={styles.payInfoBox}>
                <Text style={styles.payInfoTitle}>Metode Pembayaran</Text>
                {payInfo.map(p => (
                  <View key={p.label} style={styles.payInfoRow}>
                    <Text style={styles.payInfoLabel}>{p.label}</Text>
                    <Text style={styles.payInfoValue}>
                      {formatRupiah(p.value)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.waInputContainer}>
              <Text style={styles.waLabel}>Kirim Struk WhatsApp:</Text>
              <View style={styles.inputBox}>
                <View style={styles.prefixView}>
                  <Text style={styles.prefixText}>+62</Text>
                </View>
                <TextInput
                  style={styles.textInput}
                  placeholder="8123xxxxxxx"
                  keyboardType="phone-pad"
                  value={inputHp}
                  onChangeText={setInputHp}
                  editable={!isSendingWa}
                />
              </View>
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.btn, styles.btnPrint]}
              onPress={handlePrint}
              disabled={isPrinting}>
              {isPrinting ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Icon name="printer" size={20} color="#fff" />
              )}
              <Text style={styles.btnText}>
                {currentPrinter ? 'Cetak' : 'Cari Printer'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btn, styles.btnWa]}
              onPress={handleSendWaImage}
              disabled={isSendingWa}>
              {isSendingWa ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Icon name="image" size={20} color="#fff" />
              )}
              <Text style={styles.btnText}>Kirim Gambar</Text>
            </TouchableOpacity>
          </View>

          {onTukarBarang && (
            <TouchableOpacity style={styles.btnTukar} onPress={onTukarBarang}>
              <Icon name="refresh-cw" size={18} color="#1976D2" />
              <Text style={styles.btnTukarText}>Tukar Barang</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* MODAL PILIH PRINTER (Sama seperti sebelumnya) */}
        <Modal
          visible={showPrinterList}
          transparent={true}
          animationType="fade">
          <View style={styles.printerOverlay}>
            <View
              style={[
                styles.printerContainer,
                isTablet && styles.printerContainerTablet,
              ]}>
              <Text style={styles.printerTitle}>Pilih Printer Bluetooth</Text>
              <ScrollView style={styles.printerScroll}>
                {printers.map((p, i) => (
                  <TouchableOpacity
                    key={i}
                    style={styles.printerItem}
                    onPress={() => connectAndPrint(p)}>
                    <Icon name="printer" size={24} color="#333" />
                    <View style={styles.printerInfo}>
                      <Text style={styles.printerDeviceName}>
                        {p.device_name}
                      </Text>
                      <Text style={styles.printerMac}>
                        {p.inner_mac_address}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity
                style={styles.closePrinterBtn}
                onPress={() => setShowPrinterList(false)}>
                <Text style={styles.cancelPrinterText}>BATAL</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  container: {
    backgroundColor: '#fff',
    borderRadius: 10,
    maxHeight: '95%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 15,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  modalTitle: {fontSize: 18, fontWeight: 'bold', color: '#333'},
  receiptScroll: {padding: 15, backgroundColor: '#f0f0f0'},
  paper: {backgroundColor: '#fff', padding: 15, elevation: 2, marginBottom: 15},
  centerContent: {alignItems: 'center', marginBottom: 10},
  logo: {width: 60, height: 60, marginBottom: 10},
  storeName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#000',
    textAlign: 'center',
  },
  storeAddress: {fontSize: 10, color: '#444', textAlign: 'center'},
  storeContact: {fontSize: 10, color: '#444', textAlign: 'center'},
  dashedLine: {
    height: 1,
    borderWidth: 1,
    borderColor: '#ccc',
    borderStyle: 'dashed',
    marginVertical: 8,
    borderRadius: 1,
  },
  itemRow: {marginBottom: 8},
  itemName: {fontSize: 12, fontWeight: 'bold', color: '#000', marginBottom: 2},
  priceRow: {flexDirection: 'row', justifyContent: 'space-between'},
  textSmall: {
    fontSize: 11,
    color: '#333',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  textBold: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#000',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  promoText: {color: '#D32F2F', fontSize: 10},
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  donationBox: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#ccc',
    borderStyle: 'dashed',
    paddingVertical: 5,
    marginVertical: 5,
  },
  donationText: {
    fontSize: 9,
    textAlign: 'center',
    color: '#333',
    fontStyle: 'italic',
  },
  footerNote: {fontSize: 9, textAlign: 'center', color: '#333', marginTop: 2},
  waInputContainer: {
    backgroundColor: '#E3F2FD',
    padding: 15,
    borderRadius: 8,
    marginBottom: 10,
  },
  waLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1565C0',
    marginBottom: 5,
  },
  inputBox: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#90CAF9',
    overflow: 'hidden',
    height: 40,
  },
  prefixView: {
    backgroundColor: '#BBDEFB',
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderRightWidth: 1,
    borderColor: '#90CAF9',
  },
  prefixText: {fontWeight: 'bold', color: '#1565C0', fontSize: 12},
  textInput: {flex: 1, paddingHorizontal: 10, fontSize: 14, color: '#333'},
  actions: {
    flexDirection: 'row',
    padding: 15,
    borderTopWidth: 1,
    borderColor: '#eee',
    gap: 10,
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 8,
    gap: 8,
  },
  btnWa: {backgroundColor: '#25D366'},
  btnPrint: {backgroundColor: '#1976D2'},
  btnText: {color: '#fff', fontWeight: 'bold'},
  printerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 30,
  },
  printerContainer: {backgroundColor: '#fff', borderRadius: 8, padding: 20},
  printerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    textAlign: 'center',
    color: '#333',
  },
  printerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  closePrinterBtn: {marginTop: 15, alignItems: 'center', padding: 10},
  textRight: {
    textAlign: 'right',
  },

  totalHematText: {
    color: '#2E7D32',
    fontWeight: 'bold',
  },

  printerScroll: {
    maxHeight: 300,
  },

  printerInfo: {
    marginLeft: 10,
  },

  printerDeviceName: {
    fontWeight: 'bold',
  },

  printerMac: {
    fontSize: 12,
    color: '#666',
  },

  cancelPrinterText: {
    color: 'red',
    fontWeight: 'bold',
  },

  containerTablet: {
    width: 420,
    alignSelf: 'center',
    maxHeight: '85%',
  },

  printerContainerTablet: {
    width: 380,
    alignSelf: 'center',
  },

  btnTukar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 15,
    marginBottom: 15,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1976D2',
    backgroundColor: '#E3F2FD',
  },
  btnTukarText: {color: '#1976D2', fontWeight: 'bold'},

  payInfoBox: {
    backgroundColor: '#FCE4EC',
    padding: 12,
    borderRadius: 8,
    marginBottom: 10,
    gap: 4,
  },
  payInfoTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#C2185B',
    marginBottom: 2,
  },
  payInfoRow: {flexDirection: 'row', justifyContent: 'space-between'},
  payInfoLabel: {fontSize: 12, color: '#666', fontWeight: 'bold'},
  payInfoValue: {fontSize: 12, color: '#333', fontWeight: 'bold'},
});

export default StrukModal;
