import React, {useState, useContext, useCallback, useEffect} from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  RefreshControl,
  Alert,
  Modal,
} from 'react-native';
import {AuthContext} from '../context/AuthContext';
import {getBukuTamuSesiListApi, saveBukuTamuSesiApi} from '../api/ApiService';
import Icon from 'react-native-vector-icons/Feather';
import Toast from 'react-native-toast-message';
import {useResponsive} from '../hooks/useResponsive';

const BukuTamuBrowseScreen = ({navigation}) => {
  const {userToken} = useContext(AuthContext);
  const {isTablet} = useResponsive();

  const [list, setList] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('OPEN');

  const [isNewModalVisible, setIsNewModalVisible] = useState(false);
  const [namaAcara, setNamaAcara] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fetchData = useCallback(
    async (isRefresh = false) => {
      if (!isRefresh) {
        setIsLoading(true);
      }
      try {
        const params = statusFilter === 'SEMUA' ? {} : {status: statusFilter};
        const response = await getBukuTamuSesiListApi(params, userToken);
        setList(response.data.data || []);
      } catch (error) {
        Toast.show({
          type: 'error',
          text1: 'Gagal',
          text2: 'Gagal memuat data sesi.',
        });
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [statusFilter, userToken],
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = () => {
    setIsRefreshing(true);
    fetchData(true);
  };

  const handleOpenDetail = nomor => {
    navigation.navigate('BukuTamuDetail', {nomor});
  };

  const handleCreateSesi = async () => {
    if (!namaAcara.trim()) {
      Alert.alert('Perhatian', 'Nama acara/lokasi wajib diisi.');
      return;
    }
    setIsSaving(true);
    try {
      const response = await saveBukuTamuSesiApi(
        {namaAcara: namaAcara.trim()},
        userToken,
      );
      setIsNewModalVisible(false);
      setNamaAcara('');
      Toast.show({
        type: 'success',
        text1: 'Berhasil',
        text2: 'Sesi baru dibuat.',
      });
      navigation.navigate('BukuTamuDetail', {
        nomor: response.data.data.nomor,
      });
      fetchData(true);
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: error.response?.data?.message || 'Gagal membuat sesi.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const renderItem = ({item}) => {
    const isOpen = item.status === 'OPEN';
    const dateStr = new Date(item.tanggalMulai).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    return (
      <TouchableOpacity
        style={[styles.card, isTablet && styles.cardTablet]}
        onPress={() => handleOpenDetail(item.nomor)}
        activeOpacity={0.7}>
        <View style={styles.cardHeader}>
          <Text style={styles.nomorText}>{item.nomor}</Text>
          <View
            style={[
              styles.statusBadge,
              isOpen ? styles.statusBadgeOpen : styles.statusBadgeClose,
            ]}>
            <Text
              style={[
                styles.statusBadgeText,
                isOpen ? styles.statusTextOpen : styles.statusTextClose,
              ]}>
              {item.status}
            </Text>
          </View>
        </View>

        <Text style={styles.namaAcara} numberOfLines={1}>
          {item.namaAcara}
        </Text>
        <Text style={styles.dateText}>{dateStr}</Text>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Icon name="users" size={14} color="#555" />
            <Text style={styles.statText}>{item.totalTamu} Tamu</Text>
          </View>
          <View style={styles.statBox}>
            <Icon name="star" size={14} color="#E65100" />
            <Text style={styles.statTextPotential}>
              {item.totalPotential} Potential
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.filterRow}>
        {['OPEN', 'CLOSE', 'SEMUA'].map(status => (
          <TouchableOpacity
            key={status}
            style={[
              styles.filterChip,
              statusFilter === status && styles.filterChipActive,
            ]}
            onPress={() => setStatusFilter(status)}>
            <Text
              style={[
                styles.filterChipText,
                statusFilter === status && styles.filterChipTextActive,
              ]}>
              {status}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <ActivityIndicator
          size="large"
          color="#E91E63"
          style={styles.loadingIndicator}
        />
      ) : (
        <FlatList
          data={list}
          renderItem={renderItem}
          keyExtractor={item => item.nomor}
          key={isTablet ? 'grid' : 'list'}
          numColumns={isTablet ? 2 : 1}
          columnWrapperStyle={isTablet ? styles.columnWrapper : undefined}
          contentContainerStyle={[
            styles.listContent,
            isTablet && styles.listContentTablet,
          ]}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
          }
          ListEmptyComponent={
            <Text style={styles.emptyText}>Belum ada sesi pameran.</Text>
          }
        />
      )}

      <TouchableOpacity
        style={styles.fabAdd}
        onPress={() => setIsNewModalVisible(true)}
        activeOpacity={0.8}>
        <Icon name="plus" size={24} color="#fff" />
      </TouchableOpacity>

      <Modal
        visible={isNewModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setIsNewModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              isTablet && styles.modalContentTablet,
            ]}>
            <Text style={styles.modalTitle}>Sesi Pameran Baru</Text>
            <Text style={styles.modalLabel}>Nama Acara / Lokasi</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Contoh: Bazar Solo Sept 2026"
              value={namaAcara}
              onChangeText={setNamaAcara}
              autoFocus={true}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setIsNewModalVisible(false);
                  setNamaAcara('');
                }}>
                <Text style={styles.modalCancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalConfirmBtn,
                  isSaving && styles.modalConfirmBtnSaving,
                ]}
                onPress={handleCreateSesi}
                disabled={isSaving}>
                {isSaving ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.modalConfirmText}>Buat Sesi</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F2F2F2'},

  filterRow: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    padding: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#F0F0F0',
  },
  filterChipActive: {backgroundColor: '#E91E63'},
  filterChipText: {fontSize: 12, fontWeight: 'bold', color: '#666'},
  filterChipTextActive: {color: '#fff'},

  loadingIndicator: {marginTop: 50},
  listContent: {padding: 10, paddingBottom: 90},
  listContentTablet: {maxWidth: 900, alignSelf: 'center', width: '100%'},
  columnWrapper: {gap: 8},

  card: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  cardTablet: {flex: 1},
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  nomorText: {fontSize: 12, fontWeight: 'bold', color: '#E91E63'},
  statusBadge: {paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4},
  statusBadgeOpen: {backgroundColor: '#E8F5E9'},
  statusBadgeClose: {backgroundColor: '#EEEEEE'},
  statusBadgeText: {fontSize: 10, fontWeight: 'bold'},
  statusTextOpen: {color: '#2E7D32'},
  statusTextClose: {color: '#757575'},

  namaAcara: {fontSize: 15, fontWeight: '700', color: '#333', marginBottom: 2},
  dateText: {fontSize: 11, color: '#999', marginBottom: 10},

  statsRow: {flexDirection: 'row', gap: 16},
  statBox: {flexDirection: 'row', alignItems: 'center', gap: 5},
  statText: {fontSize: 12, color: '#555', fontWeight: '600'},
  statTextPotential: {fontSize: 12, color: '#E65100', fontWeight: '600'},

  emptyText: {textAlign: 'center', marginTop: 50, color: '#999', fontSize: 12},

  fabAdd: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#E91E63',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 20,
    width: '100%',
  },
  modalContentTablet: {maxWidth: 420},
  modalTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 14,
  },
  modalLabel: {fontSize: 12, color: '#666', marginBottom: 6},
  modalInput: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 14,
    color: '#333',
    marginBottom: 18,
  },
  modalActions: {flexDirection: 'row', gap: 10},
  modalCancelBtn: {
    flex: 1,
    padding: 13,
    alignItems: 'center',
    backgroundColor: '#eee',
    borderRadius: 8,
  },
  modalCancelText: {color: '#333', fontWeight: 'bold'},
  modalConfirmBtn: {
    flex: 1,
    padding: 13,
    alignItems: 'center',
    backgroundColor: '#E91E63',
    borderRadius: 8,
  },
  modalConfirmBtnSaving: {opacity: 0.7},
  modalConfirmText: {color: '#fff', fontWeight: 'bold'},
});

export default BukuTamuBrowseScreen;
