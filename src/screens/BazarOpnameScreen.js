import React, {
  useState,
  useEffect,
  useRef,
  useContext,
  useCallback,
} from 'react'; // Tambah useContext
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  Alert,
  SafeAreaView,
  ActivityIndicator, // Tambah ini
} from 'react-native';
import {
  getBazarProductApi,
  getBazarKoreksiHistoryApi,
  uploadKoreksiBazarApi,
} from '../api/ApiService';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext'; // Tambah ini

const BazarOpnameScreen = () => {
  const {userToken, userInfo} = useContext(AuthContext);

  const [mode, setMode] = useState('LIST');
  const [history, setHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const attemptRef = useRef({signature: '', noKoreksi: ''});

  const [form, setForm] = useState({
    barcode: '',
    nama: '',
    stokSistem: 0,
    fisik: '',
  });

  const inputFisikRef = useRef(null);

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const res = await getBazarKoreksiHistoryApi(userToken);
      setHistory(res.data.data || []);
    } catch (error) {
      Alert.alert('Gagal', 'Gagal memuat riwayat koreksi.');
    } finally {
      setIsLoadingHistory(false);
    }
  }, [userToken]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSearchBarcode = async code => {
    const barcode = String(code || '').trim();
    if (!barcode) {
      return;
    }
    try {
      const res = await getBazarProductApi(barcode, userToken);
      const item = res.data.data;
      setForm(prev => ({
        ...prev,
        barcode: item.barcode,
        nama: `${item.nama} (${item.ukuran})`,
        stokSistem: item.stok,
      }));
      inputFisikRef.current?.focus();
    } catch (error) {
      if (error.response?.status === 404) {
        Alert.alert('Eror', 'Barang tidak ditemukan di database bazar.');
      } else {
        Alert.alert('Eror', 'Gagal menghubungi server.');
      }
    }
  };

  const handleSave = async () => {
    if (isSaving) {
      return;
    }
    if (!form.barcode || !form.fisik) {
      return Alert.alert('Pesan', 'Data belum lengkap');
    }
    const qtyFisik = parseFloat(form.fisik);
    if (isNaN(qtyFisik) || qtyFisik < 0) {
      return Alert.alert('Pesan', 'Jumlah fisik tidak valid');
    }

    // Nomor koreksi dipertahankan selama input sama, jadi retry setelah
    // sinyal putus tidak membuat koreksi ganda.
    const signature = `${form.barcode}|${qtyFisik}`;
    if (attemptRef.current.signature !== signature) {
      attemptRef.current = {signature, noKoreksi: `KOR-BZR-${Date.now()}`};
    }

    setIsSaving(true);
    try {
      // Ambil stok terbaru: penjualan di tablet lain bisa mengubah stok
      // sejak barcode dicari.
      const fresh = await getBazarProductApi(form.barcode, userToken);
      const stokSistem = fresh.data.data.stok;
      const selisih = qtyFisik - stokSistem;

      await uploadKoreksiBazarApi(
        {
          header: {
            no_koreksi: attemptRef.current.noKoreksi,
            tanggal: new Date().toISOString(),
            operator: userInfo?.kode || 'ADMIN',
          },
          details: [
            {
              barcode: form.barcode,
              qty_sistem: stokSistem,
              qty_fisik: qtyFisik,
              selisih,
            },
          ],
          targetCabang: userInfo.cabang,
        },
        userToken,
      );

      attemptRef.current = {signature: '', noKoreksi: ''};
      setForm({barcode: '', nama: '', stokSistem: 0, fisik: ''});
      setMode('LIST');
      await loadHistory();
    } catch (error) {
      Alert.alert(
        'Gagal',
        error.response?.data?.message ||
          'Koneksi bermasalah. Tekan Simpan lagi untuk mencoba ulang.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            onPress={() => (mode === 'FORM' ? setMode('LIST') : null)}>
            <Icon
              name={mode === 'FORM' ? 'arrow-left' : 'clipboard'}
              size={24}
              color="#fff"
            />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {mode === 'LIST' ? 'Riwayat Koreksi Bazar' : 'Input Koreksi Stok'}
          </Text>
        </View>

        {/* Tombol Upload (Hanya muncul di mode LIST) */}
        {mode === 'LIST' && (
          <TouchableOpacity onPress={loadHistory} disabled={isLoadingHistory}>
            {isLoadingHistory ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Icon name="refresh-cw" size={24} color="#fff" />
            )}
          </TouchableOpacity>
        )}
      </View>

      {mode === 'LIST' ? (
        <View style={styles.flex1}>
          <FlatList
            data={history}
            keyExtractor={it => it.no_koreksi + it.barcode}
            renderItem={({item}) => (
              <View style={styles.historyCard}>
                <View style={styles.flex1}>
                  <Text style={styles.histName}>{item.nama}</Text>
                  <Text style={styles.histDetail}>
                    Sistem: {item.qty_sistem} | Fisik: {item.qty_fisik} |
                    Selisih: {item.selisih}
                  </Text>
                  <Text style={styles.histDate}>
                    {new Date(item.tanggal).toLocaleDateString()}
                  </Text>
                </View>
              </View>
            )}
          />
          <TouchableOpacity style={styles.fab} onPress={() => setMode('FORM')}>
            <Icon name="plus" size={30} color="#fff" />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.formContainer}>
          <Text style={styles.label}>Barcode Barang</Text>
          <View style={styles.searchRow}>
            <TextInput
              style={styles.input}
              placeholder="Scan/Ketik Barcode..."
              value={form.barcode}
              onChangeText={t =>
                setForm(prev => ({
                  ...prev,
                  barcode: t,
                }))
              }
              onSubmitEditing={() => handleSearchBarcode(form.barcode)}
            />
            <TouchableOpacity
              style={styles.btnSearch}
              onPress={() => handleSearchBarcode(form.barcode)}>
              <Icon name="search" size={20} color="#fff" />
            </TouchableOpacity>
          </View>

          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Nama Barang:</Text>
            <Text style={styles.infoValue}>{form.nama || '-'}</Text>
            <Text style={styles.infoLabel}>Stok Sistem: {form.stokSistem}</Text>
          </View>

          <Text style={styles.label}>Jumlah Fisik di Meja</Text>
          <TextInput
            ref={inputFisikRef}
            style={styles.inputBig}
            keyboardType="numeric"
            placeholder="0"
            value={form.fisik}
            onChangeText={t =>
              setForm(prev => ({
                ...prev,
                fisik: t,
              }))
            }
          />

          <TouchableOpacity
            style={styles.btnSave}
            onPress={handleSave}
            disabled={isSaving}>
            {isSaving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.btnText}>SIMPAN KOREKSI</Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F5F7FA'},
  header: {
    backgroundColor: '#E91E63',
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between', // Agar tombol upload ke kanan
  },
  headerTitle: {color: '#fff', fontSize: 18, fontWeight: 'bold'},
  formContainer: {padding: 20},
  label: {fontSize: 14, fontWeight: 'bold', color: '#555', marginBottom: 5},
  searchRow: {flexDirection: 'row', gap: 10, marginBottom: 20},
  input: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 15,
    height: 50,
    borderWidth: 1,
    borderColor: '#DDD',
    color: '#333',
  },
  btnSearch: {
    backgroundColor: '#E91E63',
    width: 50,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoBox: {
    backgroundColor: '#FFF4F7',
    padding: 15,
    borderRadius: 10,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#F8BBD0',
  },
  infoLabel: {fontSize: 12, color: '#C2185B'},
  infoValue: {fontSize: 16, fontWeight: 'bold', color: '#333'},
  inputBig: {
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 15,
    height: 70,
    fontSize: 30,
    fontWeight: 'bold',
    textAlign: 'center',
    borderWidth: 1,
    borderColor: '#DDD',
    marginBottom: 30,
    color: '#333',
  },
  btnSave: {
    backgroundColor: '#4CAF50',
    height: 60,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 3,
  },
  btnText: {color: '#fff', fontWeight: 'bold', fontSize: 16},
  historyCard: {
    backgroundColor: '#fff',
    padding: 15,
    marginHorizontal: 20,
    marginTop: 10,
    borderRadius: 10,
    elevation: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardUploaded: {
    backgroundColor: '#F0F0F0',
  },
  histName: {fontWeight: 'bold', fontSize: 14},
  histDetail: {fontSize: 12, color: '#666', marginTop: 5},
  histDate: {fontSize: 10, color: '#999', marginTop: 5},
  fab: {
    position: 'absolute',
    bottom: 30,
    right: 30,
    backgroundColor: '#E91E63',
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
  },

  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
  },
  flex1: {
    flex: 1,
  },
});

export default BazarOpnameScreen;
