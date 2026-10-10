import React, {useState, useEffect, useContext, useCallback} from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  SafeAreaView,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import Toast from 'react-native-toast-message';
import {AuthContext} from '../context/AuthContext';
import {getWhatsappLogApi} from '../api/ApiService';
import {useResponsive} from '../hooks/useResponsive';

const WhatsappLogScreen = () => {
  const {userToken} = useContext(AuthContext);
  const {isTablet} = useResponsive();
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadLogs = useCallback(async () => {
    try {
      const res = await getWhatsappLogApi({limit: 100}, userToken);
      setLogs(res.data.data || []);
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2:
          error.response?.data?.message || 'Gagal memuat riwayat kirim WA.',
      });
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [userToken]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const onRefresh = () => {
    setRefreshing(true);
    loadLogs();
  };

  const renderItem = ({item}) => {
    const isOk = item.status === 'OK';
    return (
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.target}>+{item.target}</Text>
          <View
            style={[styles.badge, isOk ? styles.badgeOk : styles.badgeFail]}>
            <Text
              style={[
                styles.badgeText,
                isOk ? styles.badgeTextOk : styles.badgeTextFail,
              ]}>
              {isOk ? 'TERKIRIM' : 'GAGAL'}
            </Text>
          </View>
        </View>
        <Text style={styles.meta}>
          {new Date(item.created_at).toLocaleString('id-ID')} |{' '}
          {String(item.session_key || '').startsWith('BAZAR2')
            ? 'Nomor 2'
            : 'Nomor 1'}{' '}
          | {item.cabang || '-'}
          {item.user_kode ? ` | ${item.user_kode}` : ''} | {item.jenis}
        </Text>
        {item.caption ? (
          <Text style={styles.caption} numberOfLines={2}>
            {item.caption}
          </Text>
        ) : null}
        {!isOk && item.error_msg ? (
          <Text style={styles.errorText}>{item.error_msg}</Text>
        ) : null}
      </View>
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
      <FlatList
        data={logs}
        keyExtractor={item => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={[
          styles.listContent,
          isTablet && styles.listContentTablet,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#E91E63']}
          />
        }
        ListEmptyComponent={
          <Text style={styles.emptyText}>Belum ada pengiriman.</Text>
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F5F7FA'},
  loader: {marginTop: 50},
  listContent: {padding: 12, paddingBottom: 40},
  listContentTablet: {maxWidth: 900, alignSelf: 'center', width: '100%'},
  card: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  target: {fontSize: 14, fontWeight: 'bold', color: '#333'},
  badge: {paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4},
  badgeOk: {backgroundColor: '#E8F5E9'},
  badgeFail: {backgroundColor: '#FFEBEE'},
  badgeText: {fontSize: 10, fontWeight: 'bold'},
  badgeTextOk: {color: '#2E7D32'},
  badgeTextFail: {color: '#D32F2F'},
  meta: {fontSize: 11, color: '#999', marginTop: 4},
  caption: {fontSize: 12, color: '#555', marginTop: 6},
  errorText: {fontSize: 12, color: '#D32F2F', marginTop: 4},
  emptyText: {textAlign: 'center', marginTop: 40, color: '#999', fontSize: 12},
});

export default WhatsappLogScreen;
