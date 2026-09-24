import React, {useState, useContext, useCallback, useEffect} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import {
  getBukuTamuSesiListApi,
  saveBukuTamuSesiApi,
  getBukuTamuSesiDetailApi,
  addBukuTamuApi,
  updateBukuTamuApi,
  toggleBukuTamuPotentialApi,
  deleteBukuTamuApi,
} from '../api/ApiService';
import Toast from 'react-native-toast-message';
import {useResponsive} from '../hooks/useResponsive';

const BukuTamuWidget = ({visible, onClose}) => {
  const {userToken} = useContext(AuthContext);
  const {isTablet} = useResponsive();

  // --- SESI ---
  const [sesiList, setSesiList] = useState([]);
  const [isLoadingSesi, setIsLoadingSesi] = useState(false);
  const [selectedSesi, setSelectedSesi] = useState(null);

  const [isCreatingSesi, setIsCreatingSesi] = useState(false);
  const [newSesiNama, setNewSesiNama] = useState('');
  const [isSavingSesi, setIsSavingSesi] = useState(false);

  // --- TAMU ---
  const [tamuList, setTamuList] = useState([]);
  const [isLoadingTamu, setIsLoadingTamu] = useState(false);

  const [editingIdrec, setEditingIdrec] = useState(null);
  const [nama, setNama] = useState('');
  const [alamat, setAlamat] = useState('');
  const [hp, setHp] = useState('');
  const [potential, setPotential] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const resetTamuForm = () => {
    setEditingIdrec(null);
    setNama('');
    setAlamat('');
    setHp('');
    setPotential(false);
  };

  const fetchSesiList = useCallback(async () => {
    setIsLoadingSesi(true);
    try {
      const res = await getBukuTamuSesiListApi({status: 'OPEN'}, userToken);
      const list = res.data.data || [];
      setSesiList(list);
      // Auto-select sesi pertama kalau belum ada yang dipilih
      if (list.length > 0) {
        setSelectedSesi(prev => prev || list[0]);
      } else {
        setSelectedSesi(null);
      }
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: 'Gagal memuat daftar sesi.',
      });
    } finally {
      setIsLoadingSesi(false);
    }
  }, [userToken]);

  const fetchTamuList = useCallback(
    async nomor => {
      if (!nomor) {
        setTamuList([]);
        return;
      }
      setIsLoadingTamu(true);
      try {
        const res = await getBukuTamuSesiDetailApi(nomor, userToken);
        setTamuList(res.data.data.tamu || []);
      } catch (error) {
        Toast.show({
          type: 'error',
          text1: 'Gagal',
          text2: 'Gagal memuat daftar tamu.',
        });
      } finally {
        setIsLoadingTamu(false);
      }
    },
    [userToken],
  );

  useEffect(() => {
    if (visible) {
      fetchSesiList();
    }
  }, [visible, fetchSesiList]);

  useEffect(() => {
    if (selectedSesi?.nomor) {
      fetchTamuList(selectedSesi.nomor);
    } else {
      setTamuList([]);
    }
    resetTamuForm();
  }, [selectedSesi, fetchTamuList]);

  const handleSelectSesi = sesi => {
    setIsCreatingSesi(false);
    setSelectedSesi(sesi);
  };

  const handleCreateSesi = async () => {
    if (!newSesiNama.trim()) {
      Alert.alert('Perhatian', 'Nama acara/sesi wajib diisi.');
      return;
    }
    setIsSavingSesi(true);
    try {
      const response = await saveBukuTamuSesiApi(
        {namaAcara: newSesiNama.trim()},
        userToken,
      );
      const newNomor = response.data.data.nomor;
      Toast.show({
        type: 'success',
        text1: 'Berhasil',
        text2: 'Sesi baru dibuat.',
      });
      setNewSesiNama('');
      setIsCreatingSesi(false);
      await fetchSesiList();
      setSelectedSesi({nomor: newNomor, namaAcara: newSesiNama.trim()});
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: error.response?.data?.message || 'Gagal membuat sesi.',
      });
    } finally {
      setIsSavingSesi(false);
    }
  };

  const handleEditTamu = item => {
    setEditingIdrec(item.idrec);
    setNama(item.nama);
    setAlamat(item.alamat || '');
    setHp(item.hp || '');
    setPotential(item.potential === 1);
  };

  const handleSubmitTamu = async () => {
    if (!selectedSesi?.nomor) {
      Alert.alert('Perhatian', 'Pilih atau buat sesi terlebih dahulu.');
      return;
    }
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
        await addBukuTamuApi(selectedSesi.nomor, payload, userToken);
        Toast.show({
          type: 'success',
          text1: 'Berhasil',
          text2: 'Tamu ditambahkan.',
        });
      }

      resetTamuForm();
      fetchTamuList(selectedSesi.nomor);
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
      fetchTamuList(selectedSesi.nomor);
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
            fetchTamuList(selectedSesi.nomor);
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

  const handleResetAndClose = () => {
    setSelectedSesi(null);
    setSesiList([]);
    setTamuList([]);
    setIsCreatingSesi(false);
    setNewSesiNama('');
    resetTamuForm();
    onClose();
  };

  const renderTamuItem = ({item}) => (
    <View style={styles.tamuCard}>
      <View style={styles.tamuInfo}>
        <Text style={styles.tamuNama}>{item.nama}</Text>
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
            size={11}
            color={item.potential === 1 ? '#fff' : '#999'}
          />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.tamuActionBtn}
          onPress={() => handleEditTamu(item)}>
          <Icon name="edit-2" size={13} color="#1976D2" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.tamuActionBtn}
          onPress={() => handleDeleteTamu(item.idrec)}>
          <Icon name="trash-2" size={13} color="#D32F2F" />
        </TouchableOpacity>
      </View>
    </View>
  );

  // --- SESI: chips pilih/buat sesi ---
  const sesiSection = (
    <>
      <Text style={styles.sectionLabel}>SESI PAMERAN (OPEN)</Text>

      {isLoadingSesi ? (
        <ActivityIndicator color="#E91E63" style={styles.sesiLoading} />
      ) : (
        <View style={styles.chipsContainer}>
          {sesiList.map(sesi => {
            const isSelected = selectedSesi?.nomor === sesi.nomor;
            return (
              <TouchableOpacity
                key={sesi.nomor}
                style={[styles.chip, isSelected && styles.chipActive]}
                onPress={() => handleSelectSesi(sesi)}>
                <Text
                  style={[
                    styles.chipText,
                    isSelected && styles.chipTextActive,
                  ]}>
                  {sesi.namaAcara}
                </Text>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            style={[styles.chip, styles.chipNew]}
            onPress={() => setIsCreatingSesi(prev => !prev)}>
            <Icon name="plus" size={13} color="#E91E63" />
            <Text style={styles.chipNewText}>Sesi Baru</Text>
          </TouchableOpacity>
        </View>
      )}

      {isCreatingSesi && (
        <View style={styles.newSesiBox}>
          <TextInput
            style={styles.inputLight}
            placeholder="Nama acara/pameran..."
            placeholderTextColor="#999"
            value={newSesiNama}
            onChangeText={setNewSesiNama}
          />
          <TouchableOpacity
            style={[styles.btnCreateSesi, isSavingSesi && styles.btnDisabled]}
            onPress={handleCreateSesi}
            disabled={isSavingSesi}>
            {isSavingSesi ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.btnCreateSesiText}>Buat Sesi</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {!isLoadingSesi && sesiList.length === 0 && !isCreatingSesi && (
        <Text style={styles.emptyText}>
          Belum ada sesi OPEN. Tekan "Sesi Baru" untuk membuat sesi.
        </Text>
      )}
    </>
  );

  // --- FORM: tambah/edit tamu (hanya muncul kalau sesi sudah dipilih) ---
  const formSection = selectedSesi ? (
    <View style={styles.highlightBox}>
      <Text style={styles.sectionLabelYellow}>
        <Icon name="user-plus" size={12} color="#F57C00" />{' '}
        {editingIdrec ? 'EDIT TAMU' : 'TAMBAH TAMU'}
      </Text>

      <TextInput
        style={[styles.inputLight, styles.inputWhite]}
        placeholder="Nama tamu"
        placeholderTextColor="#999"
        value={nama}
        onChangeText={setNama}
      />
      <TextInput
        style={[styles.inputLight, styles.inputWhite, styles.inputArea]}
        placeholder="Alamat (opsional)"
        placeholderTextColor="#999"
        value={alamat}
        onChangeText={setAlamat}
        multiline={true}
      />
      <TextInput
        style={[styles.inputLight, styles.inputWhite]}
        placeholder="No. HP (opsional)"
        placeholderTextColor="#999"
        keyboardType="phone-pad"
        value={hp}
        onChangeText={setHp}
      />

      <View style={styles.potentialToggleRow}>
        <TouchableOpacity
          style={[
            styles.potentialToggleBtn,
            potential && styles.potentialToggleBtnActive,
          ]}
          onPress={() => setPotential(true)}>
          <Icon name="star" size={13} color={potential ? '#fff' : '#2E7D32'} />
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

      <View style={styles.formActionsRow}>
        {editingIdrec ? (
          <TouchableOpacity
            style={styles.btnCancelInline}
            onPress={resetTamuForm}>
            <Text style={styles.btnCancelInlineText}>Batal</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.btnSubmitTamu, isSaving && styles.btnDisabled]}
          onPress={handleSubmitTamu}
          disabled={isSaving}>
          {isSaving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.btnSubmitTamuText}>
              {editingIdrec ? 'Simpan Perubahan' : 'Tambah Tamu'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  ) : null;

  // --- LIST: daftar tamu sesi terpilih ---
  const tamuListSection = selectedSesi ? (
    <>
      <Text style={styles.sectionLabel}>
        TAMU DI SESI INI ({tamuList.length})
      </Text>
      {isLoadingTamu ? (
        <ActivityIndicator color="#E91E63" />
      ) : (
        <FlatList
          data={tamuList}
          renderItem={renderTamuItem}
          keyExtractor={item => item.idrec}
          scrollEnabled={false}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Belum ada tamu tercatat.</Text>
          }
        />
      )}
    </>
  ) : null;

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={handleResetAndClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.overlay, isTablet && styles.overlayTablet]}>
        <View
          style={[styles.modalContent, isTablet && styles.modalContentTablet]}>
          {/* HEADER WIDGET */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconBg}>
                <Icon name="book-open" size={20} color="#E91E63" />
              </View>
              <Text style={styles.title}>Buku Tamu</Text>
            </View>
            <TouchableOpacity
              onPress={handleResetAndClose}
              style={styles.closeBtn}>
              <Icon name="x" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          {isTablet ? (
            <View style={styles.tabletRow}>
              <ScrollView
                style={styles.tabletLeftPane}
                contentContainerStyle={styles.tabletLeftScroll}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {sesiSection}
                {formSection}
              </ScrollView>
              <ScrollView
                style={styles.tabletRightPane}
                contentContainerStyle={styles.tabletRightScroll}
                showsVerticalScrollIndicator={false}>
                {tamuListSection}
              </ScrollView>
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {sesiSection}
              {formSection}
              {tamuListSection}
            </ScrollView>
          )}

          {/* FOOTER */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.btnClose}
              onPress={handleResetAndClose}>
              <Text style={styles.btnCloseText}>Tutup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  headerLeft: {flexDirection: 'row', alignItems: 'center'},
  iconBg: {
    backgroundColor: '#FCE4EC',
    padding: 8,
    borderRadius: 12,
    marginRight: 12,
  },
  title: {fontSize: 18, fontWeight: 'bold', color: '#333'},
  closeBtn: {padding: 4},
  scrollContent: {padding: 20, paddingBottom: 40},

  sectionLabel: {
    color: '#757575',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 15,
  },
  sectionLabelYellow: {
    color: '#F57C00',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 0.5,
    marginBottom: 10,
  },

  sesiLoading: {marginVertical: 10},
  chipsContainer: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    maxWidth: 220,
  },
  chipActive: {borderColor: '#E91E63', backgroundColor: '#FCE4EC'},
  chipText: {
    color: '#666',
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  chipTextActive: {color: '#E91E63'},
  chipNew: {borderColor: '#E91E63', borderStyle: 'dashed', gap: 4},
  chipNewText: {color: '#E91E63', fontSize: 13, fontWeight: '700'},

  newSesiBox: {flexDirection: 'row', gap: 8, marginTop: 10},
  btnCreateSesi: {
    backgroundColor: '#E91E63',
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnCreateSesiText: {color: '#fff', fontWeight: 'bold', fontSize: 13},

  inputLight: {
    backgroundColor: '#F5F7FA',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    color: '#333',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 48,
    fontSize: 14,
  },
  inputWhite: {backgroundColor: '#FFF', marginBottom: 8},
  inputArea: {height: 60, paddingTop: 10, textAlignVertical: 'top'},

  highlightBox: {
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFCA28',
    borderRadius: 12,
    padding: 16,
    marginTop: 12,
    marginBottom: 8,
  },

  potentialToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
    marginBottom: 12,
  },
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

  formActionsRow: {flexDirection: 'row', gap: 8},
  btnCancelInline: {
    flex: 1,
    padding: 12,
    alignItems: 'center',
    backgroundColor: '#eee',
    borderRadius: 8,
  },
  btnCancelInlineText: {color: '#333', fontWeight: 'bold', fontSize: 12},
  btnSubmitTamu: {
    flex: 2,
    padding: 12,
    alignItems: 'center',
    backgroundColor: '#E91E63',
    borderRadius: 8,
  },
  btnSubmitTamuText: {color: '#fff', fontWeight: 'bold', fontSize: 12},
  btnDisabled: {opacity: 0.7},

  tamuCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  tamuInfo: {flex: 1, marginRight: 8},
  tamuNama: {fontSize: 13, fontWeight: '700', color: '#333'},
  tamuHp: {fontSize: 11, color: '#1976D2', marginTop: 2},
  tamuActions: {flexDirection: 'row', gap: 6},
  potentialBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  potentialBadgeActive: {backgroundColor: '#2E7D32'},
  potentialBadgeInactive: {backgroundColor: '#F0F0F0'},
  tamuActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },

  emptyText: {textAlign: 'center', marginTop: 12, color: '#999', fontSize: 12},

  footer: {
    flexDirection: 'row',
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: '#F0F0F0',
  },
  btnClose: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    height: 50,
  },
  btnCloseText: {color: '#666', fontWeight: 'bold', fontSize: 15},

  overlayTablet: {
    justifyContent: 'center',
    alignItems: 'center',
  },

  modalContentTablet: {
    width: '92%',
    maxWidth: 900,
    height: '85%',
    borderRadius: 20,
  },

  tabletRow: {
    flex: 1,
    flexDirection: 'row',
  },
  tabletLeftPane: {
    flex: 4,
    borderRightWidth: 1,
    borderRightColor: '#E0E0E0',
  },
  tabletLeftScroll: {
    padding: 16,
  },
  tabletRightPane: {
    flex: 6,
  },
  tabletRightScroll: {
    padding: 16,
    paddingBottom: 24,
  },
});

export default BukuTamuWidget;
