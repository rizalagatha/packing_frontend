import React, {useState, useEffect} from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {
  getBazarProductApi,
  getBazarPromoDiscountsApi,
  getBazarRekeningApi,
  tukarBarangBazarApi,
} from '../api/ApiService';
import {useResponsive} from '../hooks/useResponsive';
import BarcodeScannerModal from './BarcodeScannerModal';
import SoundPlayer from 'react-native-sound-player';

const formatRupiah = val => `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

const TukarBarangModal = ({
  visible,
  invoice,
  userToken,
  onClose,
  onSuccess,
}) => {
  const [itemLama, setItemLama] = useState(null);
  const [qty, setQty] = useState(1);

  const [barcodeBaru, setBarcodeBaru] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [barangBaru, setBarangBaru] = useState(null);
  const [diskonBaruPersen, setDiskonBaruPersen] = useState(0);

  const [metode, setMetode] = useState('CASH');
  const [rekeningList, setRekeningList] = useState([]);
  const [selectedRek, setSelectedRek] = useState(null);
  const [nominalBayar, setNominalBayar] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {isTablet, width} = useResponsive();
  const [isCameraVisible, setIsCameraVisible] = useState(false);
  const [scanStatus, setScanStatus] = useState(null);

  useEffect(() => {
    if (visible) {
      setItemLama(null);
      setQty(1);
      setBarcodeBaru('');
      setBarangBaru(null);
      setDiskonBaruPersen(0);
      setMetode('CASH');
      setNominalBayar('');
      setSelectedRek(null);
    }
  }, [visible]);

  useEffect(() => {
    if (visible) {
      getBazarRekeningApi(userToken)
        .then(res => setRekeningList(res.data.data || []))
        .catch(() => setRekeningList([]));
    }
  }, [visible, userToken]);

  const hargaLamaNetto = itemLama
    ? Number(itemLama.harga) - (Number(itemLama.diskon) || 0)
    : 0;
  const hargaBaruAsli = barangBaru
    ? Number(barangBaru.harga_spesial) > 0
      ? Number(barangBaru.harga_spesial)
      : Number(barangBaru.harga_jual)
    : 0;
  const diskonBaruRp = Math.round((hargaBaruAsli * diskonBaruPersen) / 100);
  const hargaBaruNetto = hargaBaruAsli - diskonBaruRp;

  const totalLama = hargaLamaNetto * qty;
  const totalBaru = hargaBaruNetto * qty;
  const selisih = totalBaru - totalLama;

  const nominal = parseFloat(nominalBayar) || 0;
  const kembalian = Math.max(0, nominal - selisih);
  const cukupBayar = selisih <= 0 || nominal >= selisih;

  const playSound = type => {
    try {
      const soundName = type === 'success' ? 'beep_success' : 'beep_error';
      SoundPlayer.playSoundFile(soundName, 'mp3');
    } catch (e) {
      console.log('Tidak bisa memutar suara', e);
    }
  };

  const handleSearchBarang = async () => {
    if (!barcodeBaru.trim()) {
      return;
    }
    setIsSearching(true);
    setBarangBaru(null);
    setDiskonBaruPersen(0);
    try {
      const res = await getBazarProductApi(barcodeBaru.trim(), userToken);
      setBarangBaru(res.data.data);
      playSound('success');
      try {
        const discRes = await getBazarPromoDiscountsApi(
          [barcodeBaru.trim()],
          userToken,
        );
        const found = discRes.data.data?.[barcodeBaru.trim().toUpperCase()];
        setDiskonBaruPersen(found?.persen || 0);
      } catch (e) {
        // preview diskon gagal dimuat, tidak fatal — perhitungan final tetap di server
      }
    } catch (error) {
      playSound('error');
      Alert.alert(
        'Tidak Ditemukan',
        error.response?.data?.message || 'Barang pengganti tidak ditemukan.',
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleCameraScanned = async code => {
    setBarcodeBaru(code);
    setBarangBaru(null);
    setDiskonBaruPersen(0);
    try {
      const res = await getBazarProductApi(code, userToken);
      setBarangBaru(res.data.data);
      setScanStatus({
        ok: true,
        text: `${res.data.data.nama} (${res.data.data.ukuran})`,
      });
      playSound('success');
      try {
        const discRes = await getBazarPromoDiscountsApi([code], userToken);
        const found = discRes.data.data?.[code.toUpperCase()];
        setDiskonBaruPersen(found?.persen || 0);
      } catch (e) {
        // preview diskon gagal, tidak fatal
      }
    } catch (error) {
      setScanStatus({
        ok: false,
        text: error.response?.data?.message || 'Barang tidak ditemukan.',
      });
      playSound('error');
    }
  };

  const openCamera = () => {
    setScanStatus(null);
    setIsCameraVisible(true);
  };

  const closeCamera = () => {
    setIsCameraVisible(false);
  };

  const handleSubmit = async () => {
    if (!itemLama || !barangBaru) {
      return;
    }
    if (selisih > 0 && !cukupBayar) {
      return Alert.alert(
        'Pembayaran Kurang',
        `Selisih ${formatRupiah(selisih)} belum tercukupi.`,
      );
    }

    setIsSubmitting(true);
    try {
      const payload = {
        inv_nomor: invoice.header.so_nomor,
        barcode_lama: itemLama.barcode,
        ukuran_lama: itemLama.ukuran || '',
        barcode_baru: barangBaru.barcode,
        ukuran_baru: barangBaru.ukuran || '',
        qty,
      };
      if (selisih > 0) {
        if (metode === 'CARD' && !selectedRek) {
          Alert.alert('Perhatian', 'Pilih rekening/mesin EDC terlebih dahulu.');
          setIsSubmitting(false);
          return;
        }
        payload.pembayaran_tambahan = {
          metode,
          nominal,
          rek_nomor: metode === 'CARD' ? selectedRek?.rek_nomor : '',
          rek_nama: metode === 'CARD' ? selectedRek?.rek_nama : '',
        };
      }
      const res = await tukarBarangBazarApi(payload, userToken);
      Alert.alert(
        'Berhasil',
        `Tukar barang berhasil.${
          res.data.data?.kembalian > 0
            ? ` Kembalian: ${formatRupiah(res.data.data.kembalian)}`
            : ''
        }\n\nJangan lupa cetak/kirim ulang struk ke customer.`,
      );
      onSuccess();
    } catch (error) {
      if (error.response?.data?.code === 'ALREADY_KLEREK') {
        Alert.alert('Gagal', error.response.data.message);
        onClose();
        return;
      }
      Alert.alert(
        'Gagal',
        error.response?.data?.message || 'Gagal memproses tukar barang.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const items = invoice?.details || [];

  return (
    <Modal visible={visible} animationType="slide" transparent={true}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          style={[
            styles.container,
            isTablet && [
              styles.containerTablet,
              {width: Math.min(width * 0.7, 700)},
            ],
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <Text style={styles.title}>Tukar Barang</Text>
            <TouchableOpacity onPress={onClose} disabled={isSubmitting}>
              <Icon name="x" size={24} color="#333" />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled">
            {/* 1. Pilih barang lama */}
            <Text style={styles.sectionLabel}>1. Pilih Barang Lama</Text>
            {items.map((it, idx) => {
              const selected = itemLama?.barcode === it.barcode;
              return (
                <TouchableOpacity
                  key={`${it.barcode}-${idx}`}
                  style={[styles.itemRow, selected && styles.itemRowActive]}
                  onPress={() => {
                    setItemLama(it);
                    setQty(1);
                  }}>
                  <View style={styles.flex1}>
                    <Text style={styles.itemNama} numberOfLines={1}>
                      {it.nama} ({it.ukuran})
                    </Text>
                    <Text style={styles.itemSub}>
                      {it.qty} pcs x {formatRupiah(it.harga - (it.diskon || 0))}
                    </Text>
                  </View>
                  {selected && (
                    <Icon name="check-circle" size={18} color="#E91E63" />
                  )}
                </TouchableOpacity>
              );
            })}

            {itemLama && (
              <>
                <View style={styles.qtyRow}>
                  <Text style={styles.sectionLabel}>Qty Ditukar</Text>
                  <View style={styles.qtyControl}>
                    <TouchableOpacity
                      onPress={() => setQty(q => Math.max(1, q - 1))}>
                      <Icon name="minus-circle" size={22} color="#E91E63" />
                    </TouchableOpacity>
                    <Text style={styles.qtyValue}>{qty}</Text>
                    <TouchableOpacity
                      onPress={() =>
                        setQty(q => Math.min(itemLama.qty, q + 1))
                      }>
                      <Icon name="plus-circle" size={22} color="#4CAF50" />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 2. Barang pengganti */}
                <Text style={styles.sectionLabel}>2. Barang Pengganti</Text>
                <View style={styles.searchRow}>
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Scan/ketik barcode..."
                    value={barcodeBaru}
                    onChangeText={setBarcodeBaru}
                    onSubmitEditing={handleSearchBarang}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    style={styles.btnSearch}
                    onPress={handleSearchBarang}
                    disabled={isSearching}>
                    {isSearching ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Icon name="search" size={18} color="#fff" />
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.btnCamera}
                    onPress={openCamera}>
                    <Icon name="camera" size={18} color="#fff" />
                  </TouchableOpacity>
                </View>

                {barangBaru && (
                  <View style={styles.previewBox}>
                    <Text style={styles.previewNama}>
                      {barangBaru.nama} ({barangBaru.ukuran})
                    </Text>
                    <Text style={styles.previewHarga}>
                      {formatRupiah(hargaBaruNetto)}/pcs
                      {diskonBaruPersen > 0
                        ? ` (promo ${diskonBaruPersen}%)`
                        : ''}
                    </Text>

                    <View style={styles.compareBox}>
                      <View style={styles.compareRow}>
                        <Text style={styles.compareLabel}>Total Lama</Text>
                        <Text style={styles.compareValue}>
                          {formatRupiah(totalLama)}
                        </Text>
                      </View>
                      <View style={styles.compareRow}>
                        <Text style={styles.compareLabel}>Total Baru</Text>
                        <Text style={styles.compareValue}>
                          {formatRupiah(totalBaru)}
                        </Text>
                      </View>
                      <View style={styles.compareRow}>
                        <Text style={styles.compareLabelBold}>
                          {selisih > 0
                            ? 'Selisih (Kurang Bayar)'
                            : selisih < 0
                            ? 'Selisih (Tidak Dikembalikan)'
                            : 'Selisih'}
                        </Text>
                        <Text
                          style={[
                            styles.compareValueBold,
                            selisih > 0
                              ? styles.textRed
                              : selisih < 0
                              ? styles.textGreen
                              : null,
                          ]}>
                          {selisih > 0 ? '+' : ''}
                          {formatRupiah(selisih)}
                        </Text>
                      </View>
                    </View>

                    {selisih < 0 && (
                      <Text style={styles.infoNote}>
                        Barang baru lebih murah. Selisih{' '}
                        {formatRupiah(Math.abs(selisih))} TIDAK dikembalikan
                        (tercatat di struk sebagai penyesuaian).
                      </Text>
                    )}
                    {selisih === 0 && (
                      <Text style={styles.infoNote}>
                        Harga sama, tidak ada pembayaran tambahan.
                      </Text>
                    )}
                  </View>
                )}

                {/* 3. Pembayaran selisih (hanya kalau customer nambah) */}
                {barangBaru && selisih > 0 && (
                  <>
                    <Text style={styles.sectionLabel}>
                      3. Bayar Selisih {formatRupiah(selisih)}
                    </Text>
                    <View style={styles.metodeRow}>
                      {['CASH', 'CARD', 'VOUCHER'].map(m => (
                        <TouchableOpacity
                          key={m}
                          style={[
                            styles.metodeBtn,
                            metode === m && styles.metodeBtnActive,
                          ]}
                          onPress={() => {
                            setMetode(m);
                            setSelectedRek(null);
                          }}>
                          <Text
                            style={[
                              styles.metodeText,
                              metode === m && styles.metodeTextActive,
                            ]}>
                            {m}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    {metode === 'CARD' && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.rekScroll}>
                        {rekeningList.map(rek => (
                          <TouchableOpacity
                            key={rek.rek_nomor}
                            onPress={() => setSelectedRek(rek)}
                            style={[
                              styles.rekCard,
                              selectedRek?.rek_nomor === rek.rek_nomor &&
                                styles.rekCardActive,
                            ]}>
                            <Text
                              style={[
                                styles.rekNama,
                                selectedRek?.rek_nomor === rek.rek_nomor &&
                                  styles.rekTextActive,
                              ]}>
                              {rek.rek_nama}
                            </Text>
                            <Text
                              style={[
                                styles.rekNomor,
                                selectedRek?.rek_nomor === rek.rek_nomor &&
                                  styles.rekTextActive,
                              ]}>
                              {rek.rek_nomor}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    )}
                    <TextInput
                      style={styles.nominalInput}
                      placeholder="Nominal diterima"
                      keyboardType="numeric"
                      value={nominalBayar}
                      onChangeText={setNominalBayar}
                    />
                    {nominal > 0 && (
                      <Text
                        style={[
                          styles.statusBayarText,
                          nominal < selisih ? styles.textRed : styles.textGreen,
                        ]}>
                        {nominal < selisih
                          ? `Kurang Bayar: ${formatRupiah(selisih - nominal)}`
                          : `Lebih Bayar / Kembalian: ${formatRupiah(
                              kembalian,
                            )}`}
                      </Text>
                    )}
                  </>
                )}
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              style={[
                styles.btnSubmit,
                (!itemLama ||
                  !barangBaru ||
                  (selisih > 0 && !cukupBayar) ||
                  (selisih > 0 && metode === 'CARD' && !selectedRek) ||
                  isSubmitting) &&
                  styles.btnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={
                !itemLama ||
                !barangBaru ||
                (selisih > 0 && !cukupBayar) ||
                (selisih > 0 && metode === 'CARD' && !selectedRek) ||
                isSubmitting
              }>
              {isSubmitting ? (
                <ActivityIndicator color="#c93a3a" />
              ) : (
                <Text style={styles.btnSubmitText}>SIMPAN TUKAR BARANG</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>

      <BarcodeScannerModal
        visible={isCameraVisible}
        onClose={closeCamera}
        onScanned={handleCameraScanned}
        status={scanStatus}
        cartCount={0}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#fff',
    width: '100%',
    height: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    display: 'flex',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  title: {fontSize: 16, fontWeight: 'bold', color: '#333'},
  body: {flex: 1},
  bodyContent: {padding: 16, paddingBottom: 30},
  flex1: {flex: 1},
  sectionLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#999',
    marginTop: 14,
    marginBottom: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    borderColor: '#EEE',
    borderRadius: 8,
    marginBottom: 6,
  },
  itemRowActive: {borderColor: '#E91E63', backgroundColor: '#FCE4EC'},
  itemNama: {fontSize: 13, fontWeight: '600', color: '#333'},
  itemSub: {fontSize: 11, color: '#777', marginTop: 2},
  qtyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  qtyControl: {flexDirection: 'row', alignItems: 'center', gap: 10},
  qtyValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    minWidth: 24,
    textAlign: 'center',
  },
  searchRow: {flexDirection: 'row', gap: 8},
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    height: 42,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  btnSearch: {
    backgroundColor: '#E91E63',
    width: 42,
    height: 42,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewBox: {
    backgroundColor: '#F8F9FA',
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  previewNama: {fontSize: 13, fontWeight: 'bold', color: '#333'},
  previewHarga: {
    fontSize: 12,
    color: '#2E7D32',
    marginTop: 2,
    fontWeight: '600',
  },
  compareBox: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
    paddingTop: 8,
  },
  compareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  compareLabel: {fontSize: 12, color: '#777'},
  compareValue: {fontSize: 12, color: '#333'},
  compareLabelBold: {fontSize: 13, fontWeight: 'bold', color: '#333'},
  compareValueBold: {fontSize: 13, fontWeight: 'bold', color: '#333'},
  textRed: {color: '#D32F2F'},
  textGreen: {color: '#2E7D32'},
  infoNote: {fontSize: 11, color: '#E65100', marginTop: 8, fontStyle: 'italic'},
  metodeRow: {flexDirection: 'row', gap: 8, marginBottom: 10},
  metodeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F0F2F5',
    alignItems: 'center',
  },
  metodeBtnActive: {backgroundColor: '#E91E63'},
  metodeText: {fontSize: 12, fontWeight: 'bold', color: '#666'},
  metodeTextActive: {color: '#fff'},
  nominalInput: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    height: 44,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: 'bold',
  },
  statusBayarText: {fontSize: 13, fontWeight: 'bold', marginTop: 8},
  footer: {padding: 16, borderTopWidth: 1, borderTopColor: '#EEE'},
  btnSubmit: {
    backgroundColor: '#4CAF50',
    height: 50,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnDisabled: {backgroundColor: '#CCC'},
  btnSubmitText: {color: '#fff', fontWeight: 'bold', fontSize: 14},

  rekScroll: {marginBottom: 10},
  rekCard: {
    width: 120,
    padding: 10,
    backgroundColor: '#FFF0F5',
    borderRadius: 10,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#FFC1E3',
  },
  rekCardActive: {backgroundColor: '#E91E63', borderColor: '#C2185B'},
  rekNama: {fontSize: 12, fontWeight: 'bold', color: '#333'},
  rekNomor: {fontSize: 10, color: '#666', marginTop: 2},
  rekTextActive: {color: '#fff'},
  containerTablet: {
    alignSelf: 'center',
    height: '85%',
    borderRadius: 20,
    marginBottom: 'auto',
    marginTop: 'auto',
  },
  btnCamera: {
    backgroundColor: '#1976D2',
    width: 42,
    height: 42,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default TukarBarangModal;
