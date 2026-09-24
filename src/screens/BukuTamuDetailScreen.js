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
  Alert,
} from 'react-native';
import {AuthContext} from '../context/AuthContext';
import {
  getBukuTamuSesiDetailApi,
  addBukuTamuApi,
  updateBukuTamuApi,
  toggleBukuTamuPotentialApi,
  deleteBukuTamuApi,
  closeBukuTamuSesiApi,
} from '../api/ApiService';
import Icon from 'react-native-vector-icons/Feather';
import Toast from 'react-native-toast-message';
import {useResponsive} from '../hooks/useResponsive';

const BukuTamuDetailScreen = ({route, navigation}) => {
  const {nomor} = route.params;
  const {userToken} = useContext(AuthContext);
  const {isTablet} = useResponsive();

  const [header, setHeader] = useState(null);
  const [tamuList, setTamuList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [editingIdrec, setEditingIdrec] = useState(null);
  const [nama, setNama] = useState('');
  const [alamat, setAlamat] = useState('');
  const [hp, setHp] = useState('');
  const [potential, setPotential] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const fetchDetail = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await getBukuTamuSesiDetailApi(nomor, userToken);
      setHeader(response.data.data.header);
      setTamuList(response.data.data.tamu || []);
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: 'Gagal memuat detail sesi.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [nomor, userToken]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const resetForm = () => {
    setEditingIdrec(null);
    setNama('');
    setAlamat('');
    setHp('');
    setPotential(false);
  };

  const handleEditTamu = item => {
    setEditingIdrec(item.idrec);
    setNama(item.nama);
    setAlamat(item.alamat || '');
    setHp(item.hp || '');
    setPotential(item.potential === 1);
  };

  const handleSubmit = async () => {
    if (!nama.trim()) {
      Alert.alert('Perhatian', 'Nama tamu wajib diisi.');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        nama: nama.trim(),
        alamat: alamat.trim(),
        hp: hp.trim(),
        potential,
      };

      if (editingIdrec) {
        await updateBukuTamuApi(editingIdrec, payload, userToken);
        Toast.show({
          type: 'success',
          text1: 'Berhasil',
          text2: 'Data tamu diperbarui.',
        });
      } else {
        await addBukuTamuApi(nomor, payload, userToken);
        Toast.show({
          type: 'success',
          text1: 'Berhasil',
          text2: 'Tamu ditambahkan.',
        });
      }

      resetForm();
      fetchDetail();
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: error.response?.data?.message || 'Gagal menyimpan data tamu.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePotential = async idrec => {
    try {
      await toggleBukuTamuPotentialApi(idrec, userToken);
      fetchDetail();
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: 'Gagal mengubah status.',
      });
    }
  };

  const handleDeleteTamu = idrec => {
    Alert.alert('Hapus Tamu', 'Yakin hapus data tamu ini?', [
      {text: 'Batal', style: 'cancel'},
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteBukuTamuApi(idrec, userToken);
            Toast.show({
              type: 'success',
              text1: 'Berhasil',
              text2: 'Data tamu dihapus.',
            });
            fetchDetail();
          } catch (error) {
            Toast.show({
              type: 'error',
              text1: 'Gagal',
              text2: 'Gagal menghapus data.',
            });
          }
        },
      },
    ]);
  };

  const handleCloseSesi = () => {
    Alert.alert(
      'Tutup Sesi',
      'Sesi pameran akan ditutup. Tetap bisa dilihat sebagai riwayat. Lanjutkan?',
      [
        {text: 'Batal', style: 'cancel'},
        {
          text: 'Ya, Tutup',
          onPress: async () => {
            try {
              await closeBukuTamuSesiApi(nomor, userToken);
              Toast.show({
                type: 'success',
                text1: 'Berhasil',
                text2: 'Sesi ditutup.',
              });
              navigation.goBack();
            } catch (error) {
              Toast.show({
                type: 'error',
                text1: 'Gagal',
                text2: error.response?.data?.message || 'Gagal menutup sesi.',
              });
            }
          },
        },
      ],
    );
  };

  const isOpen = header?.status === 'OPEN';

  const renderTamuItem = ({item}) => (
    <View style={styles.tamuCard}>
      <View style={styles.tamuInfo}>
        <Text style={styles.tamuNama}>{item.nama}</Text>
        {item.alamat ? (
          <Text style={styles.tamuAlamat} numberOfLines={2}>
            {item.alamat}
          </Text>
        ) : null}
        {item.hp ? <Text style={styles.tamuHp}>{item.hp}</Text> : null}
      </View>

      <View style={styles.tamuActions}>
        <TouchableOpacity
          style={[
            styles.potentialBadge,
            item.potential === 1
              ? styles.potentialBadgeActive
              : styles.potentialBadgeInactive,
          ]}
          onPress={() => handleTogglePotential(item.idrec)}>
          <Icon
            name="star"
            size={12}
            color={item.potential === 1 ? '#fff' : '#999'}
          />
          <Text
            style={[
              styles.potentialBadgeText,
              item.potential === 1 && styles.potentialBadgeTextActive,
            ]}>
            {item.potential === 1 ? 'Potential' : 'Not Potential'}
          </Text>
        </TouchableOpacity>

        {isOpen && (
          <View style={styles.tamuActionButtons}>
            <TouchableOpacity
              style={styles.tamuActionBtn}
              onPress={() => handleEditTamu(item)}>
              <Icon name="edit-2" size={14} color="#1976D2" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.tamuActionBtn}
              onPress={() => handleDeleteTamu(item.idrec)}>
              <Icon name="trash-2" size={14} color="#D32F2F" />
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator
          size="large"
          color="#E91E63"
          style={styles.loadingIndicator}
        />
      </SafeAreaView>
    );
  }

  const formContent = isOpen ? (
    <View style={[styles.formCard, isTablet && styles.formCardTablet]}>
      <Text style={styles.formTitle}>
        {editingIdrec ? 'Edit Tamu' : 'Tambah Tamu'}
      </Text>

      <TextInput
        style={styles.formInput}
        placeholder="Nama tamu"
        value={nama}
        onChangeText={setNama}
      />
      <TextInput
        style={[styles.formInput, styles.formInputMulti]}
        placeholder="Alamat"
        value={alamat}
        onChangeText={setAlamat}
        multiline={true}
      />
      <TextInput
        style={styles.formInput}
        placeholder="No. HP (opsional)"
        value={hp}
        onChangeText={setHp}
        keyboardType="phone-pad"
      />

      <View style={styles.potentialToggleRow}>
        <TouchableOpacity
          style={[
            styles.potentialToggleBtn,
            potential && styles.potentialToggleBtnActive,
          ]}
          onPress={() => setPotential(true)}>
          <Icon name="star" size={14} color={potential ? '#fff' : '#2E7D32'} />
          <Text
            style={[
              styles.potentialToggleText,
              potential && styles.potentialToggleTextActive,
            ]}>
            Potential
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.potentialToggleBtnNot,
            !potential && styles.potentialToggleBtnNotActive,
          ]}
          onPress={() => setPotential(false)}>
          <Text
            style={[
              styles.potentialToggleTextNot,
              !potential && styles.potentialToggleTextNotActive,
            ]}>
            Not Potential
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.formActions}>
        {editingIdrec ? (
          <TouchableOpacity style={styles.formCancelBtn} onPress={resetForm}>
            <Text style={styles.formCancelText}>Batal</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.formSubmitBtn, isSaving && styles.formSubmitBtnSaving]}
          onPress={handleSubmit}
          disabled={isSaving}>
          {isSaving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.formSubmitText}>
              {editingIdrec ? 'Simpan Perubahan' : 'Tambah Tamu'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  ) : null;

  const listContent = (
    <FlatList
      data={tamuList}
      renderItem={renderTamuItem}
      keyExtractor={item => item.idrec}
      contentContainerStyle={styles.tamuListContent}
      ListEmptyComponent={
        <Text style={styles.emptyText}>Belum ada tamu tercatat.</Text>
      }
    />
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerInfo}>
        <View style={styles.headerInfoRow}>
          <View style={styles.flex1}>
            <Text style={styles.headerNomor}>{header.nomor}</Text>
            <Text style={styles.headerAcara}>{header.namaAcara}</Text>
          </View>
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
              {header.status}
            </Text>
          </View>
        </View>
        {isOpen && (
          <TouchableOpacity
            style={styles.closeSesiBtn}
            onPress={handleCloseSesi}>
            <Icon name="lock" size={12} color="#D32F2F" />
            <Text style={styles.closeSesiText}>Tutup Sesi</Text>
          </TouchableOpacity>
        )}
      </View>

      {isTablet ? (
        <View style={styles.tabletRow}>
          <View style={styles.tabletLeftPane}>{formContent}</View>
          <View style={styles.tabletRightPane}>{listContent}</View>
        </View>
      ) : (
        <FlatList
          data={tamuList}
          renderItem={renderTamuItem}
          keyExtractor={item => item.idrec}
          contentContainerStyle={styles.tamuListContent}
          ListHeaderComponent={formContent}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Belum ada tamu tercatat.</Text>
          }
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F2F2F2'},
  loadingIndicator: {marginTop: 50},
  flex1: {flex: 1},

  headerInfo: {
    backgroundColor: '#fff',
    padding: 14,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  headerInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerNomor: {fontSize: 12, fontWeight: 'bold', color: '#E91E63'},
  headerAcara: {fontSize: 16, fontWeight: '700', color: '#333', marginTop: 2},

  statusBadge: {paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6},
  statusBadgeOpen: {backgroundColor: '#E8F5E9'},
  statusBadgeClose: {backgroundColor: '#EEEEEE'},
  statusBadgeText: {fontSize: 10, fontWeight: 'bold'},
  statusTextOpen: {color: '#2E7D32'},
  statusTextClose: {color: '#757575'},

  closeSesiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: '#FFEBEE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    gap: 5,
  },
  closeSesiText: {fontSize: 11, color: '#D32F2F', fontWeight: 'bold'},

  tabletRow: {flex: 1, flexDirection: 'row'},
  tabletLeftPane: {
    flex: 4,
    borderRightWidth: 1,
    borderRightColor: '#E0E0E0',
    padding: 14,
  },
  tabletRightPane: {flex: 6},

  formCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    margin: 10,
    elevation: 1,
  },
  formCardTablet: {margin: 0},
  formTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  formInput: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 13,
    color: '#333',
    marginBottom: 8,
  },
  formInputMulti: {height: 60, paddingTop: 10, textAlignVertical: 'top'},

  potentialToggleRow: {flexDirection: 'row', gap: 8, marginBottom: 14},
  potentialToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#2E7D32',
    borderRadius: 20,
    paddingVertical: 9,
  },
  potentialToggleBtnActive: {backgroundColor: '#2E7D32'},
  potentialToggleText: {fontSize: 12, fontWeight: 'bold', color: '#2E7D32'},
  potentialToggleTextActive: {color: '#fff'},
  potentialToggleBtnNot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D32F2F',
    borderRadius: 20,
    paddingVertical: 9,
  },
  potentialToggleBtnNotActive: {backgroundColor: '#D32F2F'},
  potentialToggleTextNot: {fontSize: 12, fontWeight: 'bold', color: '#D32F2F'},
  potentialToggleTextNotActive: {color: '#fff'},

  formActions: {flexDirection: 'row', gap: 8},
  formCancelBtn: {
    flex: 1,
    padding: 12,
    alignItems: 'center',
    backgroundColor: '#eee',
    borderRadius: 8,
  },
  formCancelText: {color: '#333', fontWeight: 'bold', fontSize: 12},
  formSubmitBtn: {
    flex: 2,
    padding: 12,
    alignItems: 'center',
    backgroundColor: '#E91E63',
    borderRadius: 8,
  },
  formSubmitBtnSaving: {opacity: 0.7},
  formSubmitText: {color: '#fff', fontWeight: 'bold', fontSize: 12},

  tamuListContent: {padding: 10, paddingBottom: 40},
  tamuCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  tamuInfo: {marginBottom: 10},
  tamuNama: {fontSize: 14, fontWeight: '700', color: '#333'},
  tamuAlamat: {fontSize: 12, color: '#666', marginTop: 2},
  tamuHp: {fontSize: 12, color: '#1976D2', marginTop: 2},

  tamuActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  potentialBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 15,
  },
  potentialBadgeActive: {backgroundColor: '#2E7D32'},
  potentialBadgeInactive: {backgroundColor: '#F0F0F0'},
  potentialBadgeText: {fontSize: 11, fontWeight: 'bold', color: '#999'},
  potentialBadgeTextActive: {color: '#fff'},

  tamuActionButtons: {flexDirection: 'row', gap: 8},
  tamuActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },

  emptyText: {textAlign: 'center', marginTop: 30, color: '#999', fontSize: 12},
});

export default BukuTamuDetailScreen;
