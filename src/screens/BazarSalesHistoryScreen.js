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
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import Toast from 'react-native-toast-message';
import StrukModal from '../components/StrukModal';
import {AuthContext} from '../context/AuthContext';
import {
  getBazarSalesHistoryApi,
  getBazarSaleDetailApi,
} from '../api/ApiService';

const BazarSalesHistoryScreen = ({navigation}) => {
  const {userToken} = useContext(AuthContext);
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOpening, setIsOpening] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedData, setSelectedData] = useState(null);
  const [isModalVisible, setIsModalVisible] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const res = await getBazarSalesHistoryApi({}, userToken);
      setHistory(res.data.data || []);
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
  }, [userToken]);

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

  const renderItem = ({item}) => (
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
      <Text style={styles.cusName}>
        Customer: {item.cus_nama || item.so_customer}
        {item.so_hp ? ` | ${item.so_hp}` : ''}
      </Text>
    </TouchableOpacity>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#E91E63" style={styles.loader} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        data={history}
        keyExtractor={it => it.so_nomor}
        renderItem={renderItem}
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
});

export default BazarSalesHistoryScreen;
