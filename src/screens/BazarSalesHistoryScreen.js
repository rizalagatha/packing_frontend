import React, {useState, useEffect, useContext, useCallback} from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import Toast from 'react-native-toast-message';
import StrukModal from '../components/StrukModal';
import {AuthContext} from '../context/AuthContext';
import {
  getBazarSalesHistoryApi,
  getBazarSaleDetailApi,
  getBazarSalesSummaryApi,
  getBazarHistoryKasirApi,
} from '../api/ApiService';
import TukarBarangModal from '../components/TukarBarangModal';
import DatePicker from 'react-native-date-picker';

const EMPTY_SUMMARY = {
  jumlahNota: 0,
  totalNominal: 0,
  cash: 0,
  transfer: 0,
  voucher: 0,
};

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
  const rp = n => `Rp ${(Number(n) || 0).toLocaleString('id-ID')}`;
  const parseDate = s => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const onConfirmDate = selected => {
    const target = pickerTarget;
    setPickerTarget(null);
    const picked = fmt(selected);
    if (target === 'start') {
      setStartDate(picked);
      if (picked > endDate) {
        setEndDate(picked);
      }
    } else {
      setEndDate(picked);
      if (picked < startDate) {
        setStartDate(picked);
      }
    }
  };
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);

  const [startDate, setStartDate] = useState(fmt(weekAgo));
  const [endDate, setEndDate] = useState(fmt(today));
  const PAGE_SIZE = 30;

  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [showPayment, setShowPayment] = useState(false);

  const [kasir, setKasir] = useState('');
  const [kasirList, setKasirList] = useState([]);
  const [pickerTarget, setPickerTarget] = useState(null); // 'start' | 'end' | null

  const loadSummary = useCallback(async () => {
    try {
      const res = await getBazarSalesSummaryApi(
        {startDate, endDate, kasir},
        userToken,
      );
      setSummary({...EMPTY_SUMMARY, ...(res.data.data || {})});
    } catch (e) {
      // rekap gagal dimuat tidak fatal, daftar nota tetap tampil
    }
  }, [startDate, endDate, kasir, userToken]);

  const loadHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getBazarSalesHistoryApi(
        {startDate, endDate, kasir, offset: 0, limit: PAGE_SIZE},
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
  }, [userToken, startDate, endDate, kasir, loadSummary]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) {
      return;
    }
    setIsLoadingMore(true);
    try {
      const res = await getBazarSalesHistoryApi(
        {startDate, endDate, kasir, offset: history.length, limit: PAGE_SIZE},
        userToken,
      );
      setHistory(prev => [...prev, ...(res.data.data || [])]);
      setHasMore(!!res.data.hasMore);
    } catch (e) {
      // gagal load more tidak perlu toast, cukup diam — user bisa scroll lagi
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    startDate,
    endDate,
    kasir,
    history.length,
    userToken,
    isLoadingMore,
    hasMore,
  ]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    getBazarHistoryKasirApi({startDate, endDate}, userToken)
      .then(res => setKasirList(res.data.data || []))
      .catch(() => {});
  }, [startDate, endDate, userToken]);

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
    const payRows = [
      {label: 'Tunai', value: item.pay_cash},
      {label: 'Transfer', value: item.pay_transfer},
      {label: 'Voucher', value: item.pay_voucher},
    ].filter(p => p.value > 0);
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
        {payRows.map(p => (
          <Text key={p.label} style={styles.payLine}>
            {p.label} : {rp(p.value)}
          </Text>
        ))}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.filterCard}>
        <View style={styles.dateRow}>
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>Dari</Text>
            <TouchableOpacity
              style={styles.dateBtn}
              onPress={() => setPickerTarget('start')}>
              <Text style={styles.dateText}>{startDate}</Text>
              <Icon name="calendar" size={14} color="#999" />
            </TouchableOpacity>
          </View>
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>Sampai</Text>
            <TouchableOpacity
              style={styles.dateBtn}
              onPress={() => setPickerTarget('end')}>
              <Text style={styles.dateText}>{endDate}</Text>
              <Icon name="calendar" size={14} color="#999" />
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.btnApply} onPress={loadHistory}>
            <Icon name="refresh-cw" size={16} color="#fff" />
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.kasirRow}>
          {['', ...kasirList].map(k => (
            <TouchableOpacity
              key={k || 'semua'}
              style={[styles.chip, kasir === k && styles.chipActive]}
              onPress={() => setKasir(k)}>
              <Text
                style={[styles.chipText, kasir === k && styles.chipTextActive]}>
                {k || 'Semua Kasir'}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <TouchableOpacity
          style={styles.rekapRow}
          activeOpacity={0.7}
          onPress={() => setShowPayment(v => !v)}>
          <Text style={styles.rekapText}>{summary.jumlahNota} Nota</Text>
          <View style={styles.rekapTotalWrap}>
            <Text style={styles.rekapTotal}>{rp(summary.totalNominal)}</Text>
            <Icon
              name={showPayment ? 'chevron-up' : 'chevron-down'}
              size={16}
              color="#E91E63"
            />
          </View>
        </TouchableOpacity>

        {showPayment && (
          <View style={styles.payBox}>
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>CASH</Text>
              <Text style={styles.payValue}>{rp(summary.cash)}</Text>
            </View>
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>TRANSFER</Text>
              <Text style={styles.payValue}>{rp(summary.transfer)}</Text>
            </View>
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>VOUCHER</Text>
              <Text style={styles.payValue}>{rp(summary.voucher)}</Text>
            </View>
          </View>
        )}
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
          isLoading ? (
            <ActivityIndicator
              size="large"
              color="#E91E63"
              style={styles.loader}
            />
          ) : (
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
          )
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

      <DatePicker
        modal
        open={pickerTarget !== null}
        date={parseDate(pickerTarget === 'end' ? endDate : startDate)}
        mode="date"
        locale="id"
        title={pickerTarget === 'end' ? 'Sampai tanggal' : 'Dari tanggal'}
        confirmText="Pilih"
        cancelText="Batal"
        maximumDate={new Date()}
        onConfirm={onConfirmDate}
        onCancel={() => setPickerTarget(null)}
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

  rekapTotalWrap: {flexDirection: 'row', alignItems: 'center', gap: 6},
  payBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#FCE4EC',
    gap: 6,
  },
  payRow: {flexDirection: 'row', justifyContent: 'space-between'},
  payLabel: {fontSize: 12, color: '#666', fontWeight: 'bold'},
  payValue: {fontSize: 12, color: '#333', fontWeight: 'bold'},
  payLine: {fontSize: 12, color: '#333', fontWeight: 'bold', marginTop: 2},
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    height: 38,
    paddingHorizontal: 10,
  },
  dateText: {fontSize: 12, color: '#333'},
  kasirRow: {marginTop: 10},
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    backgroundColor: '#F0F2F5',
    marginRight: 8,
  },
  chipActive: {backgroundColor: '#E91E63'},
  chipText: {fontSize: 11, fontWeight: 'bold', color: '#666'},
  chipTextActive: {color: '#fff'},
});

export default BazarSalesHistoryScreen;
