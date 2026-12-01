import React, {
  useState,
  useContext,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  Vibration,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import SoundPlayer from 'react-native-sound-player';
import {AuthContext} from '../context/AuthContext';
import {getDefaultCustomerApi, scanProdukPenjualanApi} from '../api/ApiService';
import {usePromoEngine} from '../hooks/usePromoEngine';
import BarcodeScannerModal from '../components/BarcodeScannerModal';

const MAX_HISTORY = 5;

const localDateStr = () => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const rupiah = n => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

const playFeedback = type => {
  try {
    SoundPlayer.playSoundFile(
      type === 'success' ? 'beep_success' : 'beep_error',
      'mp3',
    );
    if (type === 'success') {
      Vibration.vibrate(50);
    } else {
      Vibration.vibrate([0, 100, 50, 100]);
    }
  } catch (e) {
    console.log('audio err');
  }
};

// Stok dijelaskan dengan kata, bukan hanya warna
const stokInfo = stok => {
  if (stok <= 0) {
    return {text: 'Stok habis', style: styles.stokEmpty};
  }
  if (stok <= 3) {
    return {text: `Stok tinggal ${stok}`, style: styles.stokLow};
  }
  return {text: `Stok ${stok}`, style: styles.stokOk};
};

// --- KARTU HASIL (dipakai di layar dan di atas kamera) ---
const ResultCard = ({
  result,
  errorText,
  loading,
  compact,
  onClear,
  onRetry,
}) => {
  if (errorText) {
    return (
      <View style={[styles.errorBox, compact && styles.cardCompact]}>
        <Icon name="alert-triangle" size={22} color="#E65100" />
        <Text style={styles.errorText}>{errorText}</Text>
        {onRetry && (
          <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
            <Text style={styles.retryBtnText}>Scan lagi</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  if (!result) {
    return null;
  }

  const adaDiskon = result.diskonRp > 0;
  const stok = stokInfo(result.stok);

  return (
    <View
      style={[
        styles.card,
        compact && styles.cardCompact,
        loading && styles.dimmed,
      ]}>
      {loading && (
        <ActivityIndicator
          size="large"
          color="#C62828"
          style={styles.cardLoader}
        />
      )}

      <View style={styles.cardHeader}>
        <Text style={styles.nama} numberOfLines={compact ? 2 : 3}>
          {result.nama}
        </Text>
        {onClear && (
          <TouchableOpacity onPress={onClear} style={styles.clearBtn}>
            <Icon name="x" size={18} color="#666" />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.metaRow}>
        <View style={styles.sizeChip}>
          <Text style={styles.sizeChipText}>{result.ukuran}</Text>
        </View>
        <Text style={styles.meta}>{result.barcode}</Text>
      </View>

      {adaDiskon ? (
        <>
          <Text style={styles.labelKecil}>Harga normal</Text>
          <View style={styles.discRow}>
            <Text style={styles.hargaCoret}>{rupiah(result.harga)}</Text>
            <View style={styles.discBadge}>
              <Text style={styles.discBadgeText}>
                {result.persen > 0 ? `DISKON ${result.persen}%` : 'DISKON'}
              </Text>
            </View>
          </View>
          <Text style={[styles.hargaAkhir, styles.hargaDiskon]}>
            {rupiah(result.hargaAkhir)}
          </Text>
          <Text style={styles.hemat}>Hemat {rupiah(result.diskonRp)}</Text>
        </>
      ) : (
        <>
          <Text style={styles.hargaAkhir}>{rupiah(result.harga)}</Text>
          <Text style={styles.noDisc}>Tidak ada diskon</Text>
        </>
      )}

      {result.promoGagal && (
        <View style={styles.warnBox}>
          <Icon name="alert-circle" size={14} color="#E65100" />
          <Text style={styles.warnText}>
            Diskon tidak dapat dimuat. Harga di atas belum tentu final.
          </Text>
        </View>
      )}

      <View style={styles.stokRow}>
        <Text style={styles.stokLabel}>Stok SL1</Text>
        <Text style={[styles.stokValue, stok.style]}>{stok.text}</Text>
      </View>
    </View>
  );
};

const CekHargaScreen = () => {
  const {userToken} = useContext(AuthContext);
  const {loadActivePromos, buildItemDiscountMap} = usePromoEngine();

  const [levelKode, setLevelKode] = useState(undefined);
  const [isCameraVisible, setIsCameraVisible] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorText, setErrorText] = useState('');
  const [history, setHistory] = useState([]);
  const requestIdRef = useRef(0);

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

  const checkBarcode = useCallback(
    async rawBarcode => {
      const barcode = String(rawBarcode || '').trim();
      if (!barcode) {
        return;
      }

      requestIdRef.current += 1;
      const reqId = requestIdRef.current;
      setIsLoading(true);
      setErrorText('');

      try {
        // 1. Data barang
        let product;
        try {
          const response = await scanProdukPenjualanApi(barcode, '', userToken);
          product = response.data.data;
        } catch (e) {
          if (reqId === requestIdRef.current) {
            setResult(null);
            setErrorText(`Barcode ${barcode} tidak ditemukan`);
            playFeedback('error');
          }
          return;
        }

        const harga = Number(product.harga || 0);

        // 2. Diskon (kalau gagal, harga tetap tampil dengan peringatan)
        let persen = 0;
        let diskonRp = 0;
        let promoGagal = false;
        try {
          const promos = await loadActivePromos(localDateStr(), userToken);
          const map = await buildItemDiscountMap(
            promos,
            [{kode: product.kode, ukuran: product.ukuran, harga, jumlah: 1}],
            userToken,
            levelKode,
          );
          const disc = map.get(`${product.kode}||${product.ukuran}`);
          if (disc) {
            diskonRp =
              Number(disc.rp) > 0
                ? Number(disc.rp)
                : Math.round((harga * Number(disc.persen || 0)) / 100);
            persen = Number(disc.persen) || 0;
          }
        } catch (e) {
          promoGagal = true;
        }

        // Abaikan hasil lama kalau sudah ada scan yang lebih baru
        if (reqId !== requestIdRef.current) {
          return;
        }

        const item = {
          nama: product.nama,
          ukuran: product.ukuran,
          barcode: product.barcode,
          stok: Number(product.stok) || 0,
          harga,
          persen,
          diskonRp,
          hargaAkhir: Math.max(0, harga - diskonRp),
          promoGagal,
        };
        setResult(item);
        setHistory(prev =>
          [item, ...prev.filter(h => h.barcode !== item.barcode)].slice(
            0,
            MAX_HISTORY,
          ),
        );
        playFeedback('success');
      } finally {
        if (reqId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [userToken, levelKode, loadActivePromos, buildItemDiscountMap],
  );

  const handleManual = async () => {
    const code = manualBarcode;
    if (!code.trim()) {
      return;
    }
    setManualBarcode('');
    await checkBarcode(code);
  };

  const handleClear = () => {
    requestIdRef.current += 1;
    setResult(null);
    setErrorText('');
    setIsLoading(false);
  };

  const showHistoryItem = item => {
    requestIdRef.current += 1;
    setErrorText('');
    setIsLoading(false);
    setResult(item);
  };

  const openCamera = () => setIsCameraVisible(true);

  const hasResult = !!result || errorText !== '';

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.scanBtn} onPress={openCamera}>
          <Icon name="camera" size={28} color="#fff" />
          <Text style={styles.scanBtnText}>SCAN BARCODE</Text>
        </TouchableOpacity>

        <View style={styles.manualBox}>
          <TextInput
            style={styles.manualInput}
            placeholder="Atau ketik barcode..."
            value={manualBarcode}
            onChangeText={setManualBarcode}
            onSubmitEditing={handleManual}
            returnKeyType="search"
          />
          <TouchableOpacity
            style={[
              styles.manualBtn,
              !manualBarcode.trim() && styles.manualBtnDisabled,
            ]}
            onPress={handleManual}
            disabled={!manualBarcode.trim()}>
            <Icon name="search" size={18} color="#fff" />
          </TouchableOpacity>
        </View>

        {isLoading && !result && (
          <ActivityIndicator
            size="large"
            color="#C62828"
            style={styles.loading}
          />
        )}

        {hasResult && (
          <View style={styles.resultWrap}>
            <ResultCard
              result={result}
              errorText={errorText}
              loading={isLoading}
              onClear={handleClear}
              onRetry={openCamera}
            />
          </View>
        )}

        {!hasResult && !isLoading && (
          <View style={styles.placeholder}>
            <Icon name="tag" size={48} color="#E0B4B4" />
            <Text style={styles.placeholderText}>
              Scan barcode untuk melihat harga dan diskon
            </Text>
          </View>
        )}

        {history.length > 0 && (
          <View style={styles.historyBox}>
            <Text style={styles.historyTitle}>BARU DICEK</Text>
            {history.map(h => (
              <TouchableOpacity
                key={h.barcode}
                style={styles.historyRow}
                onPress={() => showHistoryItem(h)}>
                <View style={styles.historyInfo}>
                  <Text style={styles.historyName} numberOfLines={1}>
                    {h.nama}
                  </Text>
                  <Text style={styles.historyMeta}>Ukuran {h.ukuran}</Text>
                </View>
                <Text style={styles.historyPrice}>{rupiah(h.hargaAkhir)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      <BarcodeScannerModal
        visible={isCameraVisible}
        onClose={() => setIsCameraVisible(false)}
        onScanned={checkBarcode}
        resultContent={
          hasResult || isLoading ? (
            <ResultCard
              result={result}
              errorText={errorText}
              loading={isLoading}
              compact
            />
          ) : null
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#FBE9E7'},
  content: {padding: 16, paddingBottom: 40},
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#C62828',
    height: 68,
    borderRadius: 14,
    elevation: 4,
  },
  scanBtnText: {color: '#fff', fontWeight: 'bold', fontSize: 18},
  manualBox: {
    flexDirection: 'row',
    marginTop: 12,
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FFCDD2',
    height: 48,
  },
  manualInput: {flex: 1, paddingHorizontal: 12, fontSize: 14, color: '#333'},
  manualBtn: {
    width: 48,
    backgroundColor: '#8E0000',
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  manualBtnDisabled: {backgroundColor: '#BCAAA4'},
  loading: {marginTop: 40},
  resultWrap: {marginTop: 20},

  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FFCDD2',
    elevation: 2,
  },
  cardCompact: {padding: 12, marginBottom: 10},
  dimmed: {opacity: 0.4},
  cardLoader: {
    position: 'absolute',
    top: '40%',
    alignSelf: 'center',
    zIndex: 5,
  },
  cardHeader: {flexDirection: 'row', alignItems: 'flex-start'},
  nama: {flex: 1, fontSize: 16, fontWeight: 'bold', color: '#212121'},
  clearBtn: {padding: 6, marginLeft: 8},
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    marginBottom: 14,
  },
  sizeChip: {
    backgroundColor: '#212121',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 8,
  },
  sizeChipText: {color: '#fff', fontWeight: 'bold', fontSize: 16},
  meta: {fontSize: 12, color: '#666'},
  labelKecil: {fontSize: 11, color: '#666'},
  discRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  hargaCoret: {
    fontSize: 15,
    color: '#757575',
    textDecorationLine: 'line-through',
  },
  discBadge: {
    backgroundColor: '#C62828',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  discBadgeText: {color: '#fff', fontWeight: 'bold', fontSize: 12},
  hargaAkhir: {fontSize: 34, fontWeight: 'bold', color: '#212121'},
  hargaDiskon: {color: '#C62828'},
  hemat: {fontSize: 13, color: '#2E7D32', fontWeight: '600', marginTop: 2},
  noDisc: {fontSize: 13, color: '#666', marginTop: 2},
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    padding: 8,
    backgroundColor: '#FFF3E0',
    borderRadius: 8,
  },
  warnText: {flex: 1, fontSize: 12, color: '#E65100'},
  stokRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F5F5F5',
  },
  stokLabel: {fontSize: 13, color: '#666'},
  stokValue: {fontSize: 14, fontWeight: 'bold'},
  stokOk: {color: '#2E7D32'},
  stokLow: {color: '#E65100'},
  stokEmpty: {color: '#C62828'},

  errorBox: {
    alignItems: 'center',
    gap: 8,
    padding: 18,
    backgroundColor: '#FFF3E0',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FFCC80',
  },
  errorText: {
    fontSize: 15,
    color: '#E65100',
    fontWeight: '700',
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 4,
    backgroundColor: '#E65100',
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 20,
  },
  retryBtnText: {color: '#fff', fontWeight: 'bold'},

  placeholder: {alignItems: 'center', marginTop: 50},
  placeholderText: {marginTop: 12, color: '#795548', textAlign: 'center'},

  historyBox: {
    marginTop: 24,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  historyTitle: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#795548',
    letterSpacing: 1,
    marginBottom: 6,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F5F5F5',
    minHeight: 48,
  },
  historyInfo: {flex: 1, marginRight: 10},
  historyName: {fontSize: 13, fontWeight: '600', color: '#212121'},
  historyMeta: {fontSize: 11, color: '#666', marginTop: 2},
  historyPrice: {fontSize: 14, fontWeight: 'bold', color: '#212121'},
});

export default CekHargaScreen;
