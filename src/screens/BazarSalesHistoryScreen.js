import React, {useState, useEffect, useContext, useCallback} from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import Toast from 'react-native-toast-message';
import StrukModal from '../components/StrukModal';
import {AuthContext} from '../context/AuthContext';
import {
  getBazarSalesHistoryApi,
  getBazarSaleDetailApi,
  getBazarSalesSummaryApi,
} from '../api/ApiService';
import TukarBarangModal from '../components/TukarBarangModal';

const BazarSalesHistoryScreen = ({navigation}) => {
  const {userToken} = useContext(AuthContext);
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOpening, setIsOpening] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedData, setSelectedData] = useState(null);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isTukarVisible, setIsTukarVisible] = useState(false);

  const fmt = d => {
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);

  const [startDate, setStartDate] = useState(fmt(weekAgo));
  const [endDate, setEndDate] = useState(fmt(today));
  const PAGE_SIZE = 30;

  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const [summary, setSummary] = useState({jumlahNota: 0, totalNominal: 0});

  const loadSummary = useCallback(async () => {
    try {
      const res = await getBazarSalesSummaryApi(
        {startDate, endDate},
        userToken,
      );
      setSummary(res.data.data || {jumlahNota: 0, totalNominal: 0});
    } catch (e) {
      // rekap gagal dimuat tidak fatal, daftar nota tetap tampil
    }
  }, [startDate, endDate, userToken]);

  const loadHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getBazarSalesHistoryApi(
        {startDate, endDate, offset: 0, limit: PAGE_SIZE},
        userToken,
      );
      setHistory(res.data.data || []);
      setHasMore(!!res.data.hasMore);
    } catch (e) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: 'Gagal memuat riwayat penjualan.',
      });
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
    loadSummary();
  }, [userToken, startDate, endDate, loadSummary]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) {
      return;
    }
    setIsLoadingMore(true);
    try {
      const res = await getBazarSalesHistoryApi(
        {startDate, endDate, offset: history.length, limit: PAGE_SIZE},
        userToken,
      );
      setHistory(prev => [...prev, ...(res.data.data || [])]);
      setHasMore(!!res.data.hasMore);
    } catch (e) {
      // gagal load more tidak perlu toast, cukup diam — user bisa scroll lagi
    } finally {
      setIsLoadingMore(false);
    }
  }, [startDate, endDate, history.length, userToken, isLoadingMore, hasMore]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleOpenDetail = async soNomor => {
    if (isOpening) {
      return;
    }
    setIsOpening(true);
    try {
      const res = await getBazarSaleDetailApi(soNomor, userToken);

      setSelectedData(res.data.data);
      setIsModalVisible(true);
    } catch (e) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: 'Gagal memuat detail nota.',
      });
    } finally {
      setIsOpening(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadHistory();
  };

  const applyPreset = days => {
    const now = new Date();
    const from = new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    setStartDate(fmt(from));
    setEndDate(fmt(now));
  };

  const renderItem = ({item}) => {
    const lainnya =
      item.jml_jenis > 1 ? ` dan ${item.jml_jenis - 1} lainnya` : '';
    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => handleOpenDetail(item.so_nomor)}>
        <View style={styles.row}>
          <Text style={styles.noNota}>{item.so_nomor}</Text>
          <Text style={styles.total}>
            Rp {(parseFloat(item.so_total) || 0).toLocaleString('id-ID')}
          </Text>
        </View>
        <Text style={styles.date}>
          {new Date(item.so_tanggal).toLocaleString('id-ID')} | Kasir:{' '}
          {item.so_user_kasir}
        </Text>
        {item.nama_item_pertama ? (
          <Text style={styles.itemRingkas} numberOfLines={1}>
            {item.nama_item_pertama}
            {lainnya} · {item.total_qty} pcs
          </Text>
        ) : null}
        <Text style={styles.cusName}>
          Customer: {item.cus_nama || item.so_customer}
          {item.so_hp ? ` | ${item.so_hp}` : ''}
        </Text>
      </TouchableOpacity>
    );
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#E91E63" style={styles.loader} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.filterCard}>
        <View style={styles.dateRow}>
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>Dari</Text>
            <TextInput
              style={styles.dateInput}
              value={startDate}
              onChangeText={setStartDate}
              placeholder="YYYY-MM-DD"
            />
          </View>
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>Sampai</Text>
            <TextInput
              style={styles.dateInput}
              value={endDate}
              onChangeText={setEndDate}
              placeholder="YYYY-MM-DD"
            />
          </View>
          <TouchableOpacity style={styles.btnApply} onPress={loadHistory}>
            <Icon name="search" size={16} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={styles.presetRow}>
          <TouchableOpacity
            style={styles.presetBtn}
            onPress={() => applyPreset(1)}>
            <Text style={styles.presetText}>Hari Ini</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.presetBtn}
            onPress={() => applyPreset(7)}>
            <Text style={styles.presetText}>7 Hari</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.presetBtn}
            onPress={() => applyPreset(30)}>
            <Text style={styles.presetText}>30 Hari</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.rekapRow}>
          <Text style={styles.rekapText}>{summary.jumlahNota} Nota</Text>
          <Text style={styles.rekapTotal}>
            Rp {summary.totalNominal.toLocaleString('id-ID')}
          </Text>
        </View>
      </View>

      <FlatList
        data={history}
        keyExtractor={it => it.so_nomor}
        renderItem={renderItem}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          isLoadingMore ? (
            <ActivityIndicator
              size="small"
              color="#E91E63"
              style={styles.footerLoading}
            />
          ) : null
        }
        contentContainerStyle={
          history.length === 0 ? styles.listEmpty : styles.listContent
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#E91E63']}
          />
        }
        // --- INI BAGIAN EMPTY STATE ---
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View style={styles.iconCircle}>
              <Icon name="shopping-bag" size={50} color="#E91E63" />
            </View>
            <Text style={styles.emptyTitle}>Belum Ada Nota</Text>
            <Text style={styles.emptySub}>
              Transaksi yang Anda simpan di HP ini akan muncul di sini sebelum
              di-upload.
            </Text>
            <TouchableOpacity
              style={styles.btnGoToCashier}
              onPress={() => navigation.navigate('BazarCashier')}>
              <Text style={styles.btnText}>BUKA KASIR</Text>
            </TouchableOpacity>
          </View>
        }
      />
      <StrukModal
        visible={isModalVisible}
        data={selectedData}
        isBazar={true}
        onClose={() => {
          setIsModalVisible(false);
          setSelectedData(null);
        }}
        onSendWa={hp => console.log('Kirim ulang WA ke:', hp)}
        onTukarBarang={
          selectedData?.header?.inv_klerek === '0'
            ? () => {
                setIsModalVisible(false);
                setIsTukarVisible(true);
              }
            : undefined
        }
      />

      <TukarBarangModal
        visible={isTukarVisible}
        invoice={selectedData}
        userToken={userToken}
        onClose={() => {
          setIsTukarVisible(false);
          setIsModalVisible(true); // kembali ke struk kalau dibatalkan
        }}
        onSuccess={async () => {
          setIsTukarVisible(false);
          const nomor = selectedData.header.so_nomor;
          try {
            const res = await getBazarSaleDetailApi(nomor, userToken);
            setSelectedData(res.data.data);
          } catch (e) {
            setSelectedData(null);
          }
          setIsModalVisible(true); // buka ulang struk dengan data terbaru
          loadHistory();
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 12,
    marginBottom: 10,
    elevation: 2,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noNota: {fontWeight: 'bold', color: '#333', fontSize: 14},
  date: {fontSize: 11, color: '#999', marginTop: 2},
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    paddingTop: 8,
  },
  cusName: {fontSize: 12, color: '#666'},
  total: {fontWeight: 'bold', color: '#E91E63'},
  badge: {paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4},
  badgeText: {fontSize: 10, fontWeight: 'bold'},

  // Styles untuk Empty State
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  iconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#FCE4EC',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  emptySub: {fontSize: 14, color: '#888', textAlign: 'center', lineHeight: 20},
  btnGoToCashier: {
    marginTop: 25,
    backgroundColor: '#E91E63',
    paddingHorizontal: 30,
    paddingVertical: 12,
    borderRadius: 25,
    elevation: 3,
  },
  btnText: {color: '#fff', fontWeight: 'bold', fontSize: 14},
  container: {flex: 1, backgroundColor: '#F5F7FA'},
  badgeUploaded: {backgroundColor: '#E8F5E9'},
  badgeLocal: {backgroundColor: '#FFF3E0'},
  badgeTextUploaded: {color: '#2E7D32'},
  badgeTextLocal: {color: '#E65100'},
  listEmpty: {flex: 1},
  listContent: {padding: 15},
  loader: {marginTop: 50},

  fabTukar: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    backgroundColor: '#1976D2',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    elevation: 6,
  },
  fabTukarText: {color: '#fff', fontWeight: 'bold', fontSize: 13},

  filterCard: {
    backgroundColor: '#fff',
    marginHorizontal: 15,
    marginTop: 15,
    padding: 12,
    borderRadius: 12,
    elevation: 2,
  },
  dateRow: {flexDirection: 'row', alignItems: 'flex-end', gap: 8},
  dateField: {flex: 1},
  dateLabel: {fontSize: 10, color: '#999', marginBottom: 4},
  dateInput: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    height: 38,
    paddingHorizontal: 10,
    fontSize: 12,
  },
  btnApply: {
    backgroundColor: '#E91E63',
    width: 38,
    height: 38,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  presetRow: {flexDirection: 'row', gap: 8, marginTop: 10},
  presetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    backgroundColor: '#F0F2F5',
  },
  presetText: {fontSize: 11, fontWeight: 'bold', color: '#666'},
  rekapRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  rekapText: {fontSize: 12, color: '#666'},
  rekapTotal: {fontSize: 16, fontWeight: 'bold', color: '#E91E63'},
  footerLoading: {marginVertical: 16},

  itemRingkas: {fontSize: 12, color: '#555', marginTop: 4, fontStyle: 'italic'},
});

export default BazarSalesHistoryScreen;
