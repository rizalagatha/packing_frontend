import React, {useState, useContext, useEffect, useCallback} from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import {getDefaultCustomerApi, scanProdukPenjualanApi} from '../api/ApiService';
import {usePromoEngine} from '../hooks/usePromoEngine';
import BarcodeScannerModal from '../components/BarcodeScannerModal';

const localDateStr = () => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const rupiah = n => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

const CekHargaScreen = () => {
  const {userToken} = useContext(AuthContext);
  const {loadActivePromos, buildItemDiscountMap} = usePromoEngine();

  const [levelKode, setLevelKode] = useState(undefined);
  const [isCameraVisible, setIsCameraVisible] = useState(false);
  const [cameraStatus, setCameraStatus] = useState(null);
  const [manualBarcode, setManualBarcode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorText, setErrorText] = useState('');
  const [scanCount, setScanCount] = useState(0);

  useEffect(() => {
    const init = async () => {
      try {
        const res = await getDefaultCustomerApi(userToken);
        setLevelKode(res.data?.data?.level_kode);
      } catch (e) {
        console.log('Gagal load customer default', e);
      }
    };
    init();
  }, [userToken]);

  // Mengembalikan {ok, text}; hasil ditampilkan di kartu
  const checkBarcode = useCallback(
    async rawBarcode => {
      const barcode = String(rawBarcode || '').trim();
      if (!barcode) {
        return {ok: false, text: 'Barcode kosong'};
      }

      setIsLoading(true);
      setErrorText('');
      try {
        const response = await scanProdukPenjualanApi(barcode, '', userToken);
        const product = response.data.data;
        const harga = Number(product.harga || 0);

        // Promo dimuat ulang tiap scan supaya selalu terbaru
        const promos = await loadActivePromos(localDateStr(), userToken);
        const map = await buildItemDiscountMap(
          promos,
          [{kode: product.kode, ukuran: product.ukuran, harga, jumlah: 1}],
          userToken,
          levelKode,
        );
        const disc = map.get(`${product.kode}||${product.ukuran}`);

        let persen = 0;
        let diskonRp = 0;
        if (disc) {
          diskonRp =
            Number(disc.rp) > 0
              ? Number(disc.rp)
              : Math.round((harga * Number(disc.persen || 0)) / 100);
          persen = Number(disc.persen) || 0;
        }

        setResult({
          nama: product.nama,
          ukuran: product.ukuran,
          barcode: product.barcode,
          stok: Number(product.stok) || 0,
          harga,
          persen,
          diskonRp,
          hargaAkhir: Math.max(0, harga - diskonRp),
          promoNomor: disc?.nomor || '',
        });
        setScanCount(prev => prev + 1);
        return {ok: true, text: product.nama};
      } catch (error) {
        setResult(null);
        const text = `Barcode ${barcode} tidak ditemukan`;
        setErrorText(text);
        return {ok: false, text};
      } finally {
        setIsLoading(false);
      }
    },
    [userToken, levelKode, loadActivePromos, buildItemDiscountMap],
  );

  const handleCameraScanned = useCallback(
    async code => {
      const res = await checkBarcode(code);
      if (res.ok) {
        setCameraStatus(null);
        setIsCameraVisible(false);
      } else {
        setCameraStatus(res);
      }
    },
    [checkBarcode],
  );

  const handleManual = async () => {
    const code = manualBarcode;
    setManualBarcode('');
    await checkBarcode(code);
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity
          style={styles.scanBtn}
          onPress={() => {
            setCameraStatus(null);
            setIsCameraVisible(true);
          }}>
          <Icon name="camera" size={22} color="#fff" />
          <Text style={styles.scanBtnText}>SCAN BARCODE</Text>
        </TouchableOpacity>

        <View style={styles.manualBox}>
          <TextInput
            style={styles.manualInput}
            placeholder="Atau ketik barcode..."
            value={manualBarcode}
            onChangeText={setManualBarcode}
            onSubmitEditing={handleManual}
            keyboardType="number-pad"
          />
          <TouchableOpacity style={styles.manualBtn} onPress={handleManual}>
            <Icon name="search" size={18} color="#fff" />
          </TouchableOpacity>
        </View>

        {isLoading && (
          <ActivityIndicator
            size="large"
            color="#C62828"
            style={styles.loading}
          />
        )}

        {!isLoading && errorText !== '' && (
          <View style={styles.errorBox}>
            <Icon name="alert-circle" size={20} color="#C62828" />
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}

        {!isLoading && result && (
          <View style={styles.card}>
            <Text style={styles.nama}>{result.nama}</Text>
            <Text style={styles.meta}>
              Ukuran {result.ukuran} | {result.barcode}
            </Text>

            {result.diskonRp > 0 ? (
              <>
                <View style={styles.discRow}>
                  <Text style={styles.hargaCoret}>{rupiah(result.harga)}</Text>
                  <View style={styles.discBadge}>
                    <Text style={styles.discBadgeText}>
                      {result.persen > 0
                        ? `DISKON ${result.persen}%`
                        : 'DISKON'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.hargaAkhir}>
                  {rupiah(result.hargaAkhir)}
                </Text>
                <Text style={styles.hemat}>
                  Hemat {rupiah(result.diskonRp)}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.hargaAkhir}>{rupiah(result.harga)}</Text>
                <Text style={styles.noDisc}>Tidak ada diskon</Text>
              </>
            )}

            <View style={styles.stokRow}>
              <Text style={styles.stokLabel}>Stok SL1</Text>
              <Text
                style={[
                  styles.stokValue,
                  result.stok <= 0 && styles.stokEmpty,
                ]}>
                {result.stok}
              </Text>
            </View>
          </View>
        )}

        {!isLoading && !result && errorText === '' && (
          <View style={styles.placeholder}>
            <Icon name="tag" size={48} color="#E0B4B4" />
            <Text style={styles.placeholderText}>
              Scan barcode untuk melihat harga dan diskon
            </Text>
          </View>
        )}
      </ScrollView>

      <BarcodeScannerModal
        visible={isCameraVisible}
        onClose={() => {
          setIsCameraVisible(false);
          setCameraStatus(null);
        }}
        onScanned={handleCameraScanned}
        status={cameraStatus}
        cartCount={scanCount}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#FBE9E7'},
  content: {padding: 16},
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#C62828',
    paddingVertical: 16,
    borderRadius: 12,
    elevation: 3,
  },
  scanBtnText: {color: '#fff', fontWeight: 'bold', fontSize: 16},
  manualBox: {
    flexDirection: 'row',
    marginTop: 12,
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FFCDD2',
    height: 46,
  },
  manualInput: {flex: 1, paddingHorizontal: 12, fontSize: 14, color: '#333'},
  manualBtn: {
    width: 46,
    backgroundColor: '#8E0000',
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loading: {marginTop: 40},
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
    padding: 14,
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
  },
  errorText: {flex: 1, color: '#C62828', fontWeight: '600'},
  card: {
    marginTop: 20,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FFCDD2',
    elevation: 2,
  },
  nama: {fontSize: 16, fontWeight: 'bold', color: '#333'},
  meta: {fontSize: 12, color: '#888', marginTop: 4, marginBottom: 14},
  discRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  hargaCoret: {
    fontSize: 15,
    color: '#999',
    textDecorationLine: 'line-through',
  },
  discBadge: {
    backgroundColor: '#C62828',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  discBadgeText: {color: '#fff', fontWeight: 'bold', fontSize: 12},
  hargaAkhir: {fontSize: 34, fontWeight: 'bold', color: '#C62828'},
  hemat: {fontSize: 13, color: '#2E7D32', fontWeight: '600', marginTop: 2},
  noDisc: {fontSize: 13, color: '#888', marginTop: 2},
  stokRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F5F5F5',
  },
  stokLabel: {fontSize: 13, color: '#777'},
  stokValue: {fontSize: 15, fontWeight: 'bold', color: '#2E7D32'},
  stokEmpty: {color: '#D32F2F'},
  placeholder: {alignItems: 'center', marginTop: 60},
  placeholderText: {marginTop: 12, color: '#A1887F', textAlign: 'center'},
});

export default CekHargaScreen;
