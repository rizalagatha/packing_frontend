import React, {
  useState,
  useEffect,
  useContext,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  Alert,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  Platform,
  Animated,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import SearchModal from '../components/SearchModal';
import Toast from 'react-native-toast-message';
import SoundPlayer from 'react-native-sound-player';
import {
  savePackingListApi,
  getPackingListDetailApi,
  loadItemsFromRequestApi,
  findProductByBarcodeApi,
  searchStoresApi,
  searchPermintaanOpenApi,
  getItemsFromPackingApi,
  findUnitBySerialApi,
} from '../api/ApiService';

// --- KOMPONEN ANIMASI GLOWING API ---
const AnimatedPriorityWrapper = ({isPriorityAuto, children}) => {
  const glowAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isPriorityAuto) {
      // Menjalankan animasi berkedip secara terus-menerus (loop)
      Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: 700, // Kecepatan nyala
            useNativeDriver: false, // Harus false karena kita menganimasi warna
          }),
          Animated.timing(glowAnim, {
            toValue: 0,
            duration: 700, // Kecepatan redup
            useNativeDriver: false,
          }),
        ]),
      ).start();
    }
  }, [isPriorityAuto, glowAnim]);

  if (!isPriorityAuto) {
    return <View style={styles.normalSearchItem}>{children}</View>;
  }

  // Interpolasi warna merah ke kuning emas (Efek Api)
  const borderColorAnim = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['#FF3D00', '#FFD600'],
  });

  // Interpolasi background overlay agar ikutan "bernapas"
  const bgOpacityAnim = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.05, 0.15],
  });

  return (
    <Animated.View
      style={[
        styles.priorityCardWrapper,
        {
          borderColor: borderColorAnim,
          // Shadow dihapus agar menyatu dan tidak terlihat mengambang
        },
      ]}>
      {/* Overlay background yang berkedip tipis */}
      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          styles.priorityOverlay,
          {opacity: bgOpacityAnim},
        ]}
      />
      {children}
    </Animated.View>
  );
};

const PackingListScreen = ({navigation, route}) => {
  const {userToken} = useContext(AuthContext);
  const {nomor} = route.params || {};
  const isEditMode = !!nomor;
  const scannerInputRef = useRef(null);

  // --- STATE ---
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isScanningPack, setIsScanningPack] = useState(false);

  // Header Data
  const [header, setHeader] = useState({
    nomor: '',
    tanggal: new Date().toISOString().split('T')[0],
    store: {kode: '', nama: ''},
    permintaan: '',
    keterangan: '',
  });

  const [items, setItems] = useState([]);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [lastScannedBarcode, setLastScannedBarcode] = useState(null);

  // [MODE SCAN]
  const [scanMode, setScanMode] = useState('packing');
  const [scannedPacks, setScannedPacks] = useState(new Set());

  const [permintaanKeys, setPermintaanKeys] = useState(new Set());

  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const [searchMode, setSearchMode] = useState('STORE');

  // --- COMPUTED ---
  const totalScan = useMemo(
    () => items.reduce((acc, curr) => acc + curr.jumlah, 0),
    [items],
  );
  const totalMinta = useMemo(
    () => items.reduce((acc, curr) => acc + (curr.minta || 0), 0),
    [items],
  );

  const playSound = type => {
    try {
      const soundName = type === 'success' ? 'beep_success' : 'beep_error';
      SoundPlayer.playSoundFile(soundName, 'mp3');
    } catch (e) {
      console.log('Error playing sound:', e);
    }
  };

  // --- INITIAL LOAD ---
  const loadDataForEdit = useCallback(
    async nomorPl => {
      setLoading(true);
      try {
        const res = await getPackingListDetailApi(nomorPl, userToken);
        const data = res.data;

        setHeader({
          nomor: data.header.nomor,
          tanggal: data.header.tanggal.split('T')[0],
          store: {kode: data.header.store_kode, nama: data.header.store_nama},
          permintaan: data.header.permintaan || '',
          keterangan: data.header.keterangan || '',
        });

        const mappedItems = data.items.map(item => ({
          id: item.kode + item.ukuran,
          kode: item.kode,
          nama: item.nama,
          ukuran: item.ukuran,
          stok: Number(item.stok),
          minta: 0,
          jumlah: Number(item.jumlah),
          barcode: item.barcode,
          keterangan: item.keterangan || '',
        }));
        setItems(mappedItems);
        setScanMode('barang');
      } catch (error) {
        Alert.alert('Error', 'Gagal memuat data packing list.');
        navigation.goBack();
      } finally {
        setLoading(false);
      }
    },
    [userToken, navigation],
  );

  const handleLoadRequest = useCallback(
    async nomorPermintaan => {
      setLoading(true);
      try {
        const res = await loadItemsFromRequestApi(nomorPermintaan, userToken);
        let rawItems = [];

        if (Array.isArray(res.data)) {
          rawItems = res.data;
        } else if (res.data && Array.isArray(res.data.data)) {
          rawItems = res.data.data;
        }

        if (rawItems.length === 0) {
          Alert.alert('Info', 'Permintaan ini tidak memiliki item detail.');
          setItems([]);
          setPermintaanKeys(new Set());
        } else {
          const newItems = rawItems.map(item => ({
            id: (item.kode || 'NO_KODE') + (item.ukuran || 'NO_SIZE'),
            kode: item.kode,
            nama: item.nama,
            ukuran: item.ukuran,
            stok: Number(item.stok) || 0,
            minta: Number(item.minta) || 0,
            jumlah: 0,
            barcode: item.barcode || '',
            keterangan: '',
          }));

          setItems(newItems);
          setPermintaanKeys(
            new Set(rawItems.map(item => `${item.kode}_${item.ukuran}`)),
          );
          setHeader(prev => ({...prev, permintaan: nomorPermintaan}));
          Toast.show({
            type: 'success',
            text1: 'Sukses',
            text2: `Memuat ${newItems.length} item. Silakan Scan Barang.`,
          });
        }
      } catch (error) {
        console.error(error);
        Alert.alert('Error', 'Gagal memuat detail permintaan.');
      } finally {
        setLoading(false);
      }
    },
    [userToken],
  );

  useEffect(() => {
    if (isEditMode) {
      loadDataForEdit(nomor);
    } else if (route.params?.autoLoadRequest) {
      const {nomor: requestNomor, store} = route.params.autoLoadRequest;
      setHeader(prev => ({
        ...prev,
        store: store,
        permintaan: requestNomor,
      }));
      setScanMode('barang');
      handleLoadRequest(requestNomor);
    }
  }, [nomor, isEditMode, loadDataForEdit, route.params, handleLoadRequest]);

  // --- LOGIC GANTI MODE ---
  const handleChangeMode = newMode => {
    if (scanMode === newMode) {
      return;
    }

    const confirmChange = () => {
      setItems([]);
      setHeader(prev => ({...prev, permintaan: ''}));
      setScannedPacks(new Set());
      setPermintaanKeys(new Set());
      setScanMode(newMode);
    };

    if (items.length > 0) {
      Alert.alert('Ganti Mode?', 'Daftar item saat ini akan dikosongkan.', [
        {text: 'Batal'},
        {text: 'Ya, Ganti', onPress: confirmChange},
      ]);
    } else {
      confirmChange();
    }
  };

  // --- LOGIC SCAN PACKING (FIXED STOK) ---
  const handleScanPackNomor = async packNomor => {
    if (scannedPacks.has(packNomor)) {
      Toast.show({
        type: 'info',
        text1: 'Info',
        text2: `Packing ${packNomor} sudah di-scan.`,
      });
      return;
    }

    if (!packNomor.toUpperCase().startsWith('PACK')) {
      Toast.show({
        type: 'error',
        text1: 'Format Salah',
        text2: 'Scan barcode Packing (PACK...)',
      });
      playSound('error');
      return;
    }

    setIsScanningPack(true);
    try {
      const exclude = items
        .filter(i => i.unitSerial)
        .map(i => i.unitSerial)
        .join(',');
      const response = await getItemsFromPackingApi(
        packNomor,
        userToken,
        exclude,
      );
      const newUnits = response.data.data; // sekarang array per-unit fisik

      if (!newUnits || newUnits.length === 0) {
        throw new Error('Data packing kosong.');
      }
      setItems(prevItems => {
        const merged = [...prevItems];
        const fresh = [];

        newUnits.forEach(u => {
          const qty = u.jumlah || 1;

          // Unit berserial: satu baris per unit, dedup per serial
          if (u.unitSerial) {
            const dup =
              merged.some(i => i.unitSerial === u.unitSerial) ||
              fresh.some(i => i.unitSerial === u.unitSerial);
            if (!dup) {
              fresh.push({
                id: u.unitSerial,
                unitSerial: u.unitSerial,
                kode: u.kode,
                nama: u.nama,
                ukuran: u.ukuran,
                spk: u.spk,
                barcode: u.barcode,
                jumlah: qty,
                minta: 0,
                keterangan: u.keterangan || `From ${packNomor}`,
              });
            }
            return;
          }

          // Legacy (tanpa serial): gabung per kode + ukuran + spk, qty dijumlahkan
          const isSameRow = row =>
            !row.unitSerial &&
            row.kode === u.kode &&
            row.ukuran === u.ukuran &&
            (row.spk || '') === (u.spk || '');

          const idxMerged = merged.findIndex(isSameRow);
          if (idxMerged >= 0) {
            merged[idxMerged] = {
              ...merged[idxMerged],
              jumlah: merged[idxMerged].jumlah + qty,
            };
            return;
          }

          const idxFresh = fresh.findIndex(isSameRow);
          if (idxFresh >= 0) {
            fresh[idxFresh] = {
              ...fresh[idxFresh],
              jumlah: fresh[idxFresh].jumlah + qty,
            };
            return;
          }

          fresh.push({
            id: `LEGACY_${u.kode}_${u.ukuran}_${u.spk || ''}`,
            unitSerial: null,
            kode: u.kode,
            nama: u.nama,
            ukuran: u.ukuran,
            spk: u.spk,
            barcode: u.barcode,
            jumlah: qty,
            minta: 0,
            keterangan: u.keterangan || `From ${packNomor}`,
          });
        });

        return [...fresh, ...merged];
      });

      setScannedPacks(prev => new Set(prev).add(packNomor));
      Toast.show({
        type: 'success',
        text1: 'Sukses',
        text2: `Packing ${packNomor} ditambahkan (${newUnits.length} pcs).`,
      });
      playSound('success');
    } catch (error) {
      const msg = error.response?.data?.message || 'Gagal memuat data packing.';
      Toast.show({type: 'error', text1: 'Error Scan', text2: msg});
      playSound('error');
    } finally {
      setIsScanningPack(false);
    }
  };

  // permintaanKeys kosong artinya tidak sedang dikunci ke permintaan tertentu
  // (mode packing, atau mode barang tanpa memuat permintaan)
  const isItemAllowed = (kode, ukuran) =>
    permintaanKeys.size === 0 || permintaanKeys.has(`${kode}_${ukuran}`);

  const handleScanBarang = async scannedCode => {
    // Kalau sudah ada unit dengan serial sama di list, tolak dobel
    const alreadyScanned = items.find(i => i.unitSerial === scannedCode);
    if (alreadyScanned) {
      Toast.show({
        type: 'info',
        text1: 'Sudah Discan',
        text2: 'Unit ini sudah ada di daftar.',
      });
      playSound('error');
      return;
    }

    try {
      // 1. Coba sebagai QR unit baru (barang sudah diserialisasi)
      const res = await findUnitBySerialApi(scannedCode, userToken);
      const unit = res.data;

      if (!isItemAllowed(unit.kode, unit.ukuran)) {
        Toast.show({
          type: 'error',
          text1: 'Bukan Barang Permintaan',
          text2: `${unit.nama} (${unit.ukuran}) tidak ada di daftar permintaan ini.`,
        });
        playSound('error');
        return;
      }

      if (header.permintaan) {
        const existingForKode = items.filter(
          i => i.kode === unit.kode && i.ukuran === unit.ukuran,
        ).length;
        const mintaItem = items.find(
          i => i.kode === unit.kode && i.ukuran === unit.ukuran,
        );
        if (mintaItem && existingForKode + 1 > mintaItem.minta) {
          Toast.show({
            type: 'info',
            text1: 'Info',
            text2: 'Jumlah scan melebihi permintaan.',
          });
        }
      }

      const newItem = {
        id: unit.unitSerial,
        unitSerial: unit.unitSerial,
        kode: unit.kode,
        nama: unit.nama,
        ukuran: unit.ukuran,
        spk: unit.spk,
        barcode: unit.barcode,
        jumlah: 1,
        minta: 0,
        keterangan: '',
      };
      setItems([newItem, ...items]);
      setLastScannedBarcode(scannedCode);
      playSound('success');
      return;
    } catch (unitError) {
      // Selain 404 (bukan sekadar "bukan QR unit"), itu error beneran
      if (unitError.response?.status !== 404) {
        Toast.show({
          type: 'error',
          text1: 'Gagal Scan',
          text2: unitError.response?.data?.message || 'Terjadi kesalahan.',
        });
        playSound('error');
        return;
      }
    }

    // 2. Fallback: barcode SKU-level lama (stok belum diserialisasi) —
    //    perilaku qty-agregat seperti sebelum serialisasi, tanpa unitSerial
    const existingLegacy = items.find(
      i => !i.unitSerial && i.barcode === scannedCode,
    );
    if (existingLegacy) {
      if (!isItemAllowed(existingLegacy.kode, existingLegacy.ukuran)) {
        Toast.show({
          type: 'error',
          text1: 'Bukan Barang Permintaan',
          text2: `${existingLegacy.nama} tidak ada di daftar permintaan ini.`,
        });
        playSound('error');
        return;
      }
      const updatedItem = {
        ...existingLegacy,
        jumlah: existingLegacy.jumlah + 1,
      };
      setItems([updatedItem, ...items.filter(i => i !== existingLegacy)]);
      setLastScannedBarcode(scannedCode);
      playSound('success');
      return;
    }

    try {
      const res = await findProductByBarcodeApi(scannedCode, userToken);
      const product = res.data;

      if (!isItemAllowed(product.kode, product.ukuran)) {
        Toast.show({
          type: 'error',
          text1: 'Bukan Barang Permintaan',
          text2: `${product.nama} (${product.ukuran}) tidak ada di daftar permintaan ini.`,
        });
        playSound('error');
        return;
      }

      const newItem = {
        id: product.kode + product.ukuran + Date.now(),
        kode: product.kode,
        nama: product.nama,
        ukuran: product.ukuran,
        stok: Number(product.stok) || 0,
        minta: 0,
        jumlah: 1,
        barcode: product.barcode,
        keterangan: '(barcode lama)',
        unitSerial: null,
      };
      setItems([newItem, ...items]);
      setLastScannedBarcode(scannedCode);
      playSound('success');
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Tidak Ditemukan',
        text2: 'QR/Barcode tidak valid.',
      });
      playSound('error');
    }
  };

  const handleScan = async () => {
    if (!header.store.kode) {
      Toast.show({
        type: 'error',
        text1: 'Error',
        text2: 'Pilih Store Tujuan dulu!',
      });
      playSound('error');
      setBarcodeInput('');
      return;
    }
    if (!barcodeInput) {
      return;
    }

    const scannedCode = barcodeInput.trim();
    if (scanMode === 'packing') {
      await handleScanPackNomor(scannedCode);
    } else {
      await handleScanBarang(scannedCode);
    }
    setBarcodeInput('');
    setTimeout(() => scannerInputRef.current?.focus(), 200);
  };

  const handleDecreaseQty = id => {
    setItems(currentItems =>
      currentItems.map(item => {
        if (item.id === id && item.jumlah > 0) {
          return {...item, jumlah: item.jumlah - 1};
        }
        return item;
      }),
    );
  };

  const deleteItem = id => {
    Alert.alert('Hapus Item', 'Hapus item ini?', [
      {text: 'Batal'},
      {
        text: 'Hapus',
        onPress: () => setItems(prev => prev.filter(i => i.id !== id)),
      },
    ]);
  };

  const handleSave = async () => {
    if (!header.store.kode) {
      return Alert.alert('Validasi', 'Store tujuan harus diisi.');
    }
    const validItems = items.filter(i => i.jumlah > 0);
    if (validItems.length === 0) {
      return Alert.alert('Validasi', 'Belum ada barang yang discan.');
    }

    Alert.alert('Simpan Packing List?', 'Pastikan data benar.', [
      {text: 'Batal', style: 'cancel'},
      {
        text: 'Simpan',
        onPress: async () => {
          setSaving(true);
          try {
            const payload = {header, items: validItems, isNew: !isEditMode};
            await savePackingListApi(payload, userToken);
            Toast.show({
              type: 'success',
              text1: 'Berhasil',
              text2: 'Data tersimpan.',
            });
            navigation.goBack();
          } catch (error) {
            const msg = error.response?.data?.message || error.message;
            Alert.alert('Gagal', msg);
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const renderItem = ({item}) => {
    const isCompleted =
      header.permintaan && item.jumlah >= item.minta && item.minta > 0;
    const isLastScanned = item.barcode === lastScannedBarcode;

    return (
      <View
        style={[
          styles.itemCard,
          isCompleted && styles.itemCardCompleted,
          isLastScanned && styles.itemCardLastScanned,
        ]}>
        <View style={styles.itemHeader}>
          <View style={styles.flex1}>
            <Text style={styles.itemName}>{item.nama}</Text>
            <View style={styles.rowInfo}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{item.kode}</Text>
              </View>
              <View style={[styles.badge, styles.badgeSize]}>
                <Text style={[styles.badgeText, styles.badgeSizeText]}>
                  {item.ukuran}
                </Text>
              </View>
            </View>
            <Text style={styles.barcodeText}>
              <Icon name="maximize" size={10} /> {item.barcode}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => deleteItem(item.id)}
            style={styles.deleteBtn}>
            <Icon name="x" size={18} color="#999" />
          </TouchableOpacity>
        </View>

        <View style={styles.itemFooter}>
          <View>
            <Text style={styles.label}>
              Stok DC: <Text style={styles.boldValue}>{item.stok}</Text>
            </Text>
            {header.permintaan ? (
              <Text style={styles.label}>
                Minta: <Text style={styles.boldValue}>{item.minta}</Text>
              </Text>
            ) : null}
          </View>

          <View style={styles.qtyContainer}>
            <TouchableOpacity
              style={styles.btnMinus}
              onPress={() => handleDecreaseQty(item.id)}
              disabled={item.jumlah <= 0}>
              <Icon
                name="minus"
                size={20}
                color={item.jumlah > 0 ? '#D32F2F' : '#CCC'}
              />
            </TouchableOpacity>

            <View style={styles.qtyDisplay}>
              <Text style={styles.qtyNumber}>{item.jumlah}</Text>
              {header.permintaan && (
                <Text style={styles.qtyTarget}> / {item.minta}</Text>
              )}
            </View>
          </View>
        </View>

        {item.jumlah > item.stok && (
          <Text style={styles.warningText}>
            ⚠️ Jumlah melebihi stok gudang!
          </Text>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />

      {/* MODAL SEARCH */}
      <SearchModal
        visible={isSearchVisible}
        onClose={() => setIsSearchVisible(false)}
        title={
          searchMode === 'STORE'
            ? 'Cari Store Tujuan'
            : `Permintaan ${header.store.nama}`
        }
        keyField={searchMode === 'STORE' ? 'kode' : 'nomor'}
        apiSearchFunction={
          searchMode === 'STORE'
            ? params => searchStoresApi({...params}, userToken)
            : async params => {
                const res = await searchPermintaanOpenApi(
                  {...params, storeKode: header.store.kode},
                  userToken,
                );
                if (Array.isArray(res.data)) {
                  return {...res, data: {data: {items: res.data}}};
                }
                return res;
              }
        }
        renderListItem={item => {
          const isAuto = item.otomatis === 'Y' || item.otomatis === '1';
          const isPriorityAuto =
            isAuto &&
            String(item.keterangan || '')
              .toUpperCase()
              .includes('PRIORITAS');

          let badgeStyle = styles.badgeManual;
          let badgeTextStyle = styles.badgeTextManual;
          let badgeLabel = 'MANUAL';
          if (isPriorityAuto) {
            badgeStyle = styles.badgePriority;
            badgeTextStyle = styles.badgeTextPriority;
            badgeLabel = 'PRIORITAS AUTO';
          } else if (isAuto) {
            badgeStyle = styles.badgeAuto;
            badgeTextStyle = styles.badgeTextAuto;
            badgeLabel = 'AUTO';
          }

          return (
            <AnimatedPriorityWrapper isPriorityAuto={isPriorityAuto}>
              {searchMode === 'STORE' ? (
                <>
                  <Text style={styles.itemKode}>
                    {item.kode || item.gdg_kode}
                  </Text>
                  <Text style={styles.itemNama}>
                    {item.nama || item.gdg_nama}
                  </Text>
                </>
              ) : (
                <View>
                  <View style={styles.searchRowHeader}>
                    <Text
                      style={[
                        styles.itemKode,
                        isPriorityAuto && styles.itemKodePriority,
                      ]}>
                      {item.nomor}
                    </Text>
                    <View style={[styles.badge, badgeStyle]}>
                      <Text style={[styles.badgeText, badgeTextStyle]}>
                        {badgeLabel}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.itemNama}>
                    Tgl: {item.tanggal ? item.tanggal.split('T')[0] : '-'}
                  </Text>
                  <Text style={[styles.itemNama, styles.searchDate]}>
                    Dibuat: {item.date_create || '-'}
                  </Text>
                  <Text
                    style={[
                      styles.searchKet,
                      isPriorityAuto && styles.searchKetPriority,
                    ]}>
                    {item.keterangan || 'Tanpa Keterangan'}
                  </Text>
                </View>
              )}
            </AnimatedPriorityWrapper>
          );
        }}
        onSelect={item => {
          if (searchMode === 'STORE') {
            setHeader(prev => ({
              ...prev,
              store: {
                kode: item.kode || item.gdg_kode,
                nama: item.nama || item.gdg_nama,
              },
              permintaan: '',
            }));
            setItems([]);
            setPermintaanKeys(new Set());
          } else {
            handleLoadRequest(item.nomor || item.mt_nomor);
          }
        }}
      />

      {/* HEADER FORM */}
      <View style={styles.headerSection}>
        <View style={styles.modeContainer}>
          <TouchableOpacity
            style={[
              styles.modeBtn,
              scanMode === 'packing' && styles.modeBtnActive,
            ]}
            onPress={() => handleChangeMode('packing')}>
            <Icon
              name="package"
              size={16}
              color={scanMode === 'packing' ? '#fff' : '#666'}
            />
            <Text
              style={[
                styles.modeText,
                scanMode === 'packing' && styles.modeTextActive,
              ]}>
              {' '}
              Scan Packing
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.modeBtn,
              scanMode === 'barang' && styles.modeBtnActive,
            ]}
            onPress={() => handleChangeMode('barang')}>
            <Icon
              name="list"
              size={16}
              color={scanMode === 'barang' ? '#fff' : '#666'}
            />
            <Text
              style={[
                styles.modeText,
                scanMode === 'barang' && styles.modeTextActive,
              ]}>
              {' '}
              Scan Barang
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.inputBox, styles.storeInput]}
            onPress={() => {
              setSearchMode('STORE');
              setIsSearchVisible(true);
            }}
            disabled={isEditMode}>
            <Text style={styles.labelInput}>Store Tujuan</Text>
            <Text
              style={[
                styles.valueInput,
                !header.store.kode && styles.placeholderValue,
              ]}>
              {header.store.nama || 'Pilih Store...'}
            </Text>
          </TouchableOpacity>

          {/* INPUT NO PERMINTAAN: Hanya muncul jika Mode = Barang */}
          {scanMode === 'barang' && (
            <TouchableOpacity
              style={[styles.inputBox, styles.permintaanInput]}
              onPress={() => {
                if (!header.store.kode) {
                  return Toast.show({type: 'error', text1: 'Pilih Store Dulu'});
                }
                setSearchMode('PERMINTAAN');
                setIsSearchVisible(true);
              }}
              disabled={isEditMode || !header.store.kode}>
              <Text style={styles.labelInput}>No. Permintaan</Text>
              <Text
                style={[
                  styles.valueInput,
                  !header.permintaan && styles.placeholderValue,
                ]}
                numberOfLines={1}>
                {header.permintaan || 'Load...'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.scanContainer}>
          <Icon
            name={scanMode === 'packing' ? 'package' : 'maximize'}
            size={20}
            color="#666"
            style={styles.scanIcon}
          />
          <TextInput
            ref={scannerInputRef}
            style={styles.scanInput}
            placeholder={
              scanMode === 'packing'
                ? 'Scan No. Packing (PACK...)'
                : 'Scan Barcode Barang...'
            }
            value={barcodeInput}
            onChangeText={setBarcodeInput}
            onSubmitEditing={handleScan}
            autoCapitalize="none"
            blurOnSubmit={false}
            autoFocus={true}
          />
          {barcodeInput.length > 0 && (
            <TouchableOpacity
              onPress={() => setBarcodeInput('')}
              style={styles.deleteBtn}>
              <Icon name="x" size={18} color="#999" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Icon name="layers" size={48} color="#DDD" />
            <Text style={styles.emptyText}>
              {scanMode === 'packing'
                ? 'Scan Kardus Packing dari Produksi'
                : 'Load Permintaan lalu Scan Barang'}
            </Text>
          </View>
        }
      />

      <View style={styles.footer}>
        <View style={styles.footerLeft}>
          <Text style={styles.footerLabel}>Total Scan / Minta</Text>
          <View style={styles.footerRow}>
            <Text style={styles.totalScanText}>{totalScan}</Text>
            {totalMinta > 0 ? (
              <Text style={styles.totalMintaText}>/ {totalMinta} Pcs</Text>
            ) : (
              <Text style={styles.totalPcsText}>Pcs</Text>
            )}
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.btnSave,
            (items.length === 0 || saving) && styles.btnSaveDisabled,
          ]}
          onPress={handleSave}
          disabled={items.length === 0 || saving}>
          {saving ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Icon
                name="save"
                size={18}
                color="#FFF"
                style={styles.saveIcon}
              />
              <Text style={styles.saveText}>SIMPAN</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {(isScanningPack || loading) && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.loadingText}>
            {isScanningPack ? 'Memuat Data Packing...' : 'Memuat Data...'}
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F5F5F5'},
  headerSection: {
    backgroundColor: '#FFF',
    padding: 16,
    borderBottomWidth: 1,
    borderColor: '#EEE',
  },
  row: {flexDirection: 'row', marginBottom: 12},
  inputBox: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    padding: 10,
    backgroundColor: '#FAFAFA',
  },
  labelInput: {fontSize: 10, color: '#888', marginBottom: 2},
  valueInput: {fontSize: 14, color: '#333', fontWeight: '600'},

  modeContainer: {
    flexDirection: 'row',
    backgroundColor: '#F0F2F5',
    borderRadius: 8,
    padding: 4,
    marginBottom: 12,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 6,
  },
  modeBtnActive: {
    backgroundColor: '#1976D2',
    elevation: 2,
  },
  modeText: {fontSize: 13, fontWeight: '600', color: '#666', marginLeft: 6},
  modeTextActive: {color: '#fff'},

  scanContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F2F5',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 50,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  scanInput: {flex: 1, fontSize: 16, color: '#333', height: 50},

  itemCard: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderColor: '#EEE',
  },
  itemCardCompleted: {
    backgroundColor: '#E8F5E9',
    borderColor: '#A5D6A7',
    borderWidth: 1,
  },
  itemCardLastScanned: {
    borderLeftWidth: 5,
    borderLeftColor: '#1976D2',
    backgroundColor: '#E3F2FD',
  },

  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  itemName: {fontSize: 14, fontWeight: 'bold', color: '#333', marginBottom: 4},
  rowInfo: {flexDirection: 'row', marginBottom: 4},
  badge: {
    backgroundColor: '#F5F5F5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: 6,
  },
  badgeText: {fontSize: 11, color: '#555', fontWeight: 'bold'},
  barcodeText: {
    fontSize: 12,
    color: '#666',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },

  itemFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: '#F5F5F5',
  },
  label: {fontSize: 11, color: '#888'},
  qtyContainer: {flexDirection: 'row', alignItems: 'center'},
  btnMinus: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFEBEE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  qtyDisplay: {alignItems: 'flex-end'},
  qtyNumber: {fontSize: 20, fontWeight: 'bold', color: '#1976D2'},
  qtyTarget: {fontSize: 12, color: '#888', marginTop: -2},
  warningText: {
    color: '#D32F2F',
    fontSize: 10,
    marginTop: 4,
    fontStyle: 'italic',
  },
  emptyState: {alignItems: 'center', marginTop: 80},

  footer: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    padding: 16,
    elevation: 10,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: '#EEE',
  },
  btnSave: {
    backgroundColor: '#1976D2',
    flexDirection: 'row',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  itemKode: {fontWeight: 'bold', color: '#212121', fontSize: 15},
  itemNama: {color: '#555', fontSize: 13},
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },

  // --- Tambahkan ini di dalam StyleSheet.create ---
  normalSearchItem: {
    paddingVertical: 4,
  },
  priorityCardWrapper: {
    backgroundColor: '#FFF',
    borderWidth: 2,
    paddingHorizontal: 15,
    paddingVertical: 12,
    width: '100%',
  },
  priorityOverlay: {backgroundColor: '#FF3D00'},
  flex1: {flex: 1},
  deleteBtn: {padding: 5},
  badgeSize: {backgroundColor: '#FFF3E0'},
  badgeSizeText: {color: '#E65100'},
  boldValue: {fontWeight: 'bold', color: '#333'},

  searchRowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemKodePriority: {color: '#E65100'},
  badgePriority: {backgroundColor: '#FF3D00'},
  badgeAuto: {backgroundColor: '#E8F5E9'},
  badgeManual: {backgroundColor: '#E3F2FD'},
  badgeTextPriority: {color: '#FFF'},
  badgeTextAuto: {color: '#2E7D32'},
  badgeTextManual: {color: '#1565C0'},
  searchDate: {fontSize: 11, color: '#999', marginTop: 2},
  searchKet: {fontSize: 12, fontStyle: 'italic', color: '#666', marginTop: 4},
  searchKetPriority: {color: '#BF360C', fontWeight: 'bold'},

  storeInput: {flex: 1, marginRight: 8},
  permintaanInput: {flex: 0.8},
  placeholderValue: {color: '#999'},
  scanIcon: {marginRight: 10},

  listContent: {padding: 16, paddingBottom: 100},
  emptyText: {color: '#999', marginTop: 10},

  footerLeft: {flex: 1},
  footerLabel: {fontSize: 11, color: '#666'},
  footerRow: {flexDirection: 'row', alignItems: 'flex-end'},
  totalScanText: {fontSize: 20, fontWeight: 'bold', color: '#1976D2'},
  totalMintaText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#757575',
    marginBottom: 2,
    marginLeft: 4,
  },
  totalPcsText: {fontSize: 14, color: '#666', marginBottom: 2, marginLeft: 4},
  btnSaveDisabled: {backgroundColor: '#CCC'},
  saveIcon: {marginRight: 8},
  saveText: {color: '#FFF', fontWeight: 'bold'},
  loadingText: {color: '#fff', marginTop: 10, fontWeight: 'bold'},
});

export default PackingListScreen;
