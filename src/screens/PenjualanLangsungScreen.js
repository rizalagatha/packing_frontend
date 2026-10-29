import React, {
  useState,
  useContext,
  useRef,
  useMemo,
  useEffect,
  useCallback,
} from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  Alert,
  ActivityIndicator,
  Platform,
  BackHandler,
  LayoutAnimation,
  UIManager,
  Vibration,
  Modal,
  Image,
} from 'react-native';
import {AuthContext} from '../context/AuthContext';
import StrukModal from '../components/StrukModal';
import {
  getDefaultCustomerApi,
  scanProdukPenjualanApi,
  searchProdukPenjualanApi,
  savePenjualanApi,
  searchRekeningApi,
  getPrintDataApi,
  sendStrukWaApi,
} from '../api/ApiService';
import {usePromoEngine} from '../hooks/usePromoEngine';
import SearchModal from '../components/SearchModal';
import Icon from 'react-native-vector-icons/Feather';
import Toast from 'react-native-toast-message';
import SoundPlayer from 'react-native-sound-player';
import {useResponsive} from '../hooks/useResponsive';
import PenjualanPaymentModal from '../components/PenjualanPaymentModal';
import BarcodeScannerModal from '../components/BarcodeScannerModal';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const CATALOG_PAGE_SIZE = 60;
const RETAIL_DOMAIN = 'https://retail.kaosanofficial.com';

// Tanggal lokal perangkat (toISOString memakai UTC, salah antara 00:00-07:00 WIB)
const localDateStr = () => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const buildCatalogImageUrl = gambarUrl => {
  if (!gambarUrl) {
    return null;
  }
  if (gambarUrl.startsWith('http')) {
    return gambarUrl;
  }
  const path = gambarUrl.startsWith('/') ? gambarUrl : `/${gambarUrl}`;
  return `${RETAIL_DOMAIN}${path}`;
};

const groupCatalogByKode = (items, columns) => {
  const map = new Map();
  for (const item of items) {
    if (!map.has(item.kode)) {
      map.set(item.kode, {
        kode: item.kode,
        nama: item.nama,
        gambar_url: item.gambar_url,
        kategori: item.kategori,
        sizes: [],
      });
    }
    map.get(item.kode).sizes.push({
      barcode: item.barcode,
      ukuran: item.ukuran,
      harga: item.harga,
      stok: item.stok,
      kategori: item.kategori,
    });
  }
  const groups = Array.from(map.values());

  const remainder = groups.length % columns;
  if (remainder !== 0) {
    const fillersNeeded = columns - remainder;
    for (let i = 0; i < fillersNeeded; i++) {
      groups.push({kode: `__filler_${i}`, isFiller: true, sizes: []});
    }
  }
  return groups;
};

// --- KARTU KATALOG ---
const CatalogCard = React.memo(({group, onPress, cardStyle}) => {
  if (group.isFiller) {
    return (
      <View style={[styles.catalogCard, cardStyle, styles.catalogCardFiller]} />
    );
  }

  const imageUrl = buildCatalogImageUrl(group.gambar_url);
  const prices = group.sizes.map(s => s.harga).filter(p => p > 0);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
  const totalStok = group.sizes.reduce((s, sz) => s + (sz.stok || 0), 0);

  return (
    <TouchableOpacity
      style={[styles.catalogCard, cardStyle]}
      onPress={() => onPress(group)}
      activeOpacity={0.7}>
      <View style={styles.catalogImageBox}>
        {imageUrl ? (
          <Image
            source={{uri: imageUrl}}
            style={styles.catalogImage}
            resizeMode="cover"
            resizeMethod="resize"
          />
        ) : (
          <Icon name="image" size={32} color="#D0D0D0" />
        )}
      </View>
      <View style={styles.catalogInfo}>
        <Text style={styles.catalogName} numberOfLines={2}>
          {group.nama}
        </Text>
        <View style={styles.catalogSizeRow}>
          <View style={styles.catalogSizeBadge}>
            <Text style={styles.catalogSizeText}>
              {group.sizes.length} ukuran
            </Text>
          </View>
          <View
            style={[
              styles.catalogStokBadge,
              totalStok <= 0 && styles.catalogStokBadgeEmpty,
            ]}>
            <Text
              style={[
                styles.catalogStokText,
                totalStok <= 0 && styles.catalogStokTextEmpty,
              ]}>
              Stok {totalStok}
            </Text>
          </View>
        </View>
        <View>
          <Text style={styles.catalogPrice} numberOfLines={1}>
            Rp {minPrice.toLocaleString('id-ID')}
          </Text>
          {maxPrice > minPrice && (
            <Text style={styles.catalogPriceMax} numberOfLines={1}>
              s/d Rp {maxPrice.toLocaleString('id-ID')}
            </Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
});

const EmptyCartState = () => (
  <View style={styles.emptyContainer}>
    <View style={styles.emptyIconBg}>
      <Icon name="shopping-cart" size={40} color="#ccc" />
    </View>
    <Text style={styles.emptyTextTitle}>Keranjang Kosong</Text>
    <Text style={styles.emptyTextSub}>
      Pilih dari katalog atau scan barcode
    </Text>
  </View>
);

const PenjualanLangsungScreen = ({navigation}) => {
  const {userToken} = useContext(AuthContext);
  const {isTablet} = useResponsive();

  const [customer, setCustomer] = useState(null);
  const [items, setItems] = useState([]);
  const [scannedValue, setScannedValue] = useState('');
  const {
    activePromos,
    loadActivePromos,
    buildItemDiscountMap,
    applyItemDiscounts,
    evaluateFakturPromos,
  } = usePromoEngine();
  const [itemDiscountMap, setItemDiscountMap] = useState(new Map());

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const [tunai, setTunai] = useState('');
  const [transfer, setTransfer] = useState('');
  const [bankAccount, setBankAccount] = useState(null);
  const [diskonFaktur, setDiskonFaktur] = useState(0);
  const [promoApplied, setPromoApplied] = useState('');

  const [qris, setQris] = useState('');
  const [qrisAccount, setQrisAccount] = useState(null);
  const [rekeningSearchCaller, setRekeningSearchCaller] = useState('transfer');

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [isRekeningModalVisible, setRekeningModalVisible] = useState(false);
  const [isCartModalVisible, setIsCartModalVisible] = useState(false);

  const [strukData, setStrukData] = useState(null);
  const [isStrukVisible, setStrukVisible] = useState(false);

  // --- KATALOG ---
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(false);
  const [isCatalogLoadingMore, setIsCatalogLoadingMore] = useState(false);
  const [catalogHasMore, setCatalogHasMore] = useState(true);
  const [sizeModalVisible, setSizeModalVisible] = useState(false);
  const [activeGroup, setActiveGroup] = useState(null);

  const scannerInputRef = useRef(null);
  const [isCameraVisible, setIsCameraVisible] = useState(false);
  const [cameraStatus, setCameraStatus] = useState(null);

  const totals = useMemo(() => {
    const subTotalKotor = items.reduce(
      (sum, item) => sum + item.jumlah * item.harga,
      0,
    );
    const totalDiskonItem = items.reduce(
      (sum, item) => sum + item.jumlah * (item.diskonRp || 0),
      0,
    );
    const subTotal = subTotalKotor - totalDiskonItem; // sudah netto diskon item, cocok dgn jumlah totalItem per baris
    const totalDiskonFaktur = diskonFaktur;
    const totalPcs = items.reduce((sum, item) => sum + item.jumlah, 0);

    return {
      subTotalKotor,
      subTotal,
      totalDiskon: totalDiskonItem,
      totalDiskonFaktur,
      grandTotal: subTotal - totalDiskonFaktur,
      totalPcs,
    };
  }, [items, diskonFaktur]);

  const kembalian = useMemo(() => {
    const bayar =
      (parseInt(tunai, 10) || 0) +
      (parseInt(transfer, 10) || 0) +
      (parseInt(qris, 10) || 0);
    return Math.max(bayar - totals.grandTotal, 0);
  }, [tunai, transfer, qris, totals.grandTotal]);

  const playFeedback = type => {
    try {
      const soundName = type === 'success' ? 'beep_success' : 'beep_error';
      SoundPlayer.playSoundFile(soundName, 'mp3');
      if (type === 'success') {
        Vibration.vibrate(50);
      } else {
        Vibration.vibrate([0, 100, 50, 100]);
      }
    } catch (e) {
      console.log('audio err');
    }
  };

  useEffect(() => {
    const initData = async () => {
      try {
        const custRes = await getDefaultCustomerApi(userToken);
        if (custRes.data.data) {
          setCustomer(custRes.data.data);
        }
        const today = localDateStr();
        await loadActivePromos(today, userToken);
      } catch (error) {
        console.log('Init data failed', error);
      }
    };
    initData();
  }, [userToken, loadActivePromos]);

  useEffect(() => {
    const build = async () => {
      if (!activePromos.length) {
        return;
      }
      const map = await buildItemDiscountMap(
        activePromos,
        itemsRef.current,
        userToken,
        customer?.level_kode,
      );
      setItemDiscountMap(map);
    };
    build();
  }, [
    activePromos,
    items.length,
    userToken,
    customer?.level_kode,
    buildItemDiscountMap,
  ]);

  useEffect(() => {
    setItems(prev => {
      const updated = applyItemDiscounts(prev, itemDiscountMap);
      const changed = updated.some((it, i) => it.diskonRp !== prev[i].diskonRp);
      return changed ? updated : prev;
    });
  }, [itemDiscountMap, applyItemDiscounts]);

  useEffect(() => {
    const backAction = () => {
      if (items.length > 0) {
        Alert.alert(
          'Peringatan',
          'Keranjang belanja masih ada isi. Yakin ingin keluar? Data akan hilang.',
          [
            {text: 'Batal', onPress: () => null, style: 'cancel'},
            {text: 'Ya, Keluar', onPress: () => navigation.goBack()},
          ],
        );
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener(
      'hardwareBackPress',
      backAction,
    );
    return () => backHandler.remove();
  }, [items, navigation]);

  // --- HELPER: TAMBAH / INCREMENT ITEM DENGAN VALIDASI STOK ---
  const addItemToCart = (product, finalPrice) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);

    const newItem = {
      kode: product.kode,
      nama: product.nama,
      ukuran: product.ukuran,
      barcode: product.barcode,
      harga: finalPrice,
      jumlah: 1,
      diskonRp: 0,
      stok: product.stok,
      kategori: product.kategori || '',
    };
    setItems(prev => [newItem, ...prev]);
  };

  const processAddOrIncrement = useCallback(product => {
    const existingIndex = itemsRef.current.findIndex(
      i => i.barcode === product.barcode,
    );

    if (existingIndex > -1) {
      const currentItem = itemsRef.current[existingIndex];
      const newQty = currentItem.jumlah + 1;

      if (newQty > currentItem.stok) {
        playFeedback('error');
        Alert.alert(
          'Peringatan Stok Minus',
          `Stok sistem hanya ${currentItem.stok}. Barang fisik ada?\n\nLanjutkan input menjadi ${newQty}?`,
          [
            {text: 'Batal', style: 'cancel'},
            {
              text: 'Ya, Lanjut',
              onPress: () => {
                setItems(prev => {
                  const newItems = [...prev];
                  newItems[existingIndex].jumlah = newQty;
                  return newItems;
                });
                playFeedback('success');
              },
            },
          ],
        );
        return;
      }

      setItems(prev => {
        const newItems = [...prev];
        newItems[existingIndex].jumlah = newQty;
        return newItems;
      });
      playFeedback('success');
      return;
    }

    const finalPrice = Number(product.harga || 0);

    if (product.stok <= 0) {
      playFeedback('error');
      Alert.alert(
        'Stok Kosong (0)',
        `Barang "${product.nama}" stok di sistem 0.\nApakah barang fisik ada dan ingin dijual?`,
        [
          {text: 'Batal', style: 'cancel'},
          {
            text: 'Ya, Jual',
            onPress: () => {
              addItemToCart(product, finalPrice);
              playFeedback('success');
            },
          },
        ],
      );
      return;
    }

    addItemToCart(product, finalPrice);
    playFeedback('success');
  }, []);

  // fromCamera = true: tambah langsung tanpa Alert (Alert tertutup modal kamera)
  const processBarcode = useCallback(
    async (rawBarcode, fromCamera = false) => {
      const barcode = String(rawBarcode || '').trim();
      if (!barcode) {
        return null;
      }

      let product = itemsRef.current.find(i => i.barcode === barcode);

      if (!product) {
        setIsLoading(true);
        try {
          const response = await scanProdukPenjualanApi(barcode, '', userToken);
          product = response.data.data;
        } catch (error) {
          playFeedback('error');
          if (fromCamera) {
            return {ok: false, text: `Barcode ${barcode} tidak ditemukan`};
          }
          Toast.show({
            type: 'error',
            text1: 'Gagal',
            text2: 'Barcode tidak ditemukan',
          });
          return null;
        } finally {
          setIsLoading(false);
        }
      }

      if (!fromCamera) {
        processAddOrIncrement(product);
        return null;
      }

      // Jalur kamera: langsung masuk keranjang, stok minus hanya diberi peringatan
      const existingIndex = itemsRef.current.findIndex(
        i => i.barcode === product.barcode,
      );
      let stokMinus = false;

      if (existingIndex > -1) {
        const current = itemsRef.current[existingIndex];
        stokMinus = current.jumlah + 1 > current.stok;
        setItems(prev =>
          prev.map((it, i) =>
            i === existingIndex ? {...it, jumlah: it.jumlah + 1} : it,
          ),
        );
      } else {
        stokMinus = Number(product.stok) <= 0;
        addItemToCart(product, Number(product.harga || 0));
      }

      playFeedback(stokMinus ? 'error' : 'success');
      return {
        ok: !stokMinus,
        text: stokMinus
          ? `${product.nama} (${product.ukuran}) masuk, stok sistem minus`
          : `${product.nama} (${product.ukuran}) +1`,
      };
    },
    [processAddOrIncrement, userToken],
  );

  // --- SCAN FISIK (tetap ada, di header) ---
  const handleScan = async () => {
    if (!scannedValue) {
      return;
    }
    const barcode = scannedValue;
    setScannedValue('');
    await processBarcode(barcode);
    setTimeout(() => scannerInputRef.current?.focus(), 100);
  };

  // --- SCAN KAMERA ---
  const handleCameraScanned = useCallback(
    async code => {
      const result = await processBarcode(code, true);
      if (result) {
        setCameraStatus(result);
      }
    },
    [processBarcode],
  );

  // --- KATALOG: FETCH ---
  const fetchCatalog = useCallback(async () => {
    setIsCatalogLoading(true);
    try {
      const response = await searchProdukPenjualanApi(
        {
          q: catalogQuery,
          offset: 0,
          limit: CATALOG_PAGE_SIZE,
        },
        userToken,
      );
      const data = response.data.data || [];
      setCatalogProducts(data);
      setCatalogHasMore(data.length === CATALOG_PAGE_SIZE);
    } catch (error) {
      console.log('Gagal load katalog:', error);
    } finally {
      setIsCatalogLoading(false);
    }
  }, [catalogQuery, userToken]);

  const loadMoreCatalog = useCallback(async () => {
    if (isCatalogLoadingMore || isCatalogLoading || !catalogHasMore) {
      return;
    }
    setIsCatalogLoadingMore(true);
    try {
      const response = await searchProdukPenjualanApi(
        {
          q: catalogQuery,
          offset: catalogProducts.length,
          limit: CATALOG_PAGE_SIZE,
        },
        userToken,
      );
      const data = response.data.data || [];
      setCatalogProducts(prev => [...prev, ...data]);
      setCatalogHasMore(data.length === CATALOG_PAGE_SIZE);
    } catch (error) {
      console.log('Gagal load more katalog:', error);
    } finally {
      setIsCatalogLoadingMore(false);
    }
  }, [
    catalogQuery,
    catalogProducts.length,
    isCatalogLoadingMore,
    isCatalogLoading,
    catalogHasMore,
    userToken,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCatalog();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchCatalog]);

  const catalogColumns = isTablet ? 4 : 2;
  const groupedCatalog = useMemo(
    () => groupCatalogByKode(catalogProducts, catalogColumns),
    [catalogProducts, catalogColumns],
  );

  const handleOpenSizePicker = useCallback(group => {
    setActiveGroup(group);
    setSizeModalVisible(true);
  }, []);

  const handleSelectSize = useCallback(
    sizeItem => {
      const product = {
        kode: activeGroup.kode,
        nama: activeGroup.nama,
        kategori: activeGroup.kategori,
        barcode: sizeItem.barcode,
        ukuran: sizeItem.ukuran,
        harga: sizeItem.harga,
        stok: sizeItem.stok,
      };
      setSizeModalVisible(false);
      processAddOrIncrement(product);
    },
    [activeGroup, processAddOrIncrement],
  );

  const handleQtyChange = (index, delta) => {
    const targetItem = items[index];
    const newQty = targetItem.jumlah + delta;

    if (delta > 0 && newQty > targetItem.stok) {
      Alert.alert(
        'Konfirmasi Stok Minus',
        `Stok sistem: ${targetItem.stok}\nPermintaan: ${newQty}\n\nLanjutkan transaksi stok minus?`,
        [
          {text: 'Batal', style: 'cancel'},
          {
            text: 'Ya',
            onPress: () => updateQtyState(index, newQty),
          },
        ],
      );
      return;
    }
    updateQtyState(index, newQty);
  };

  const updateQtyState = (index, newQty) => {
    Vibration.vibrate(10);
    setItems(prev =>
      prev
        .map((item, i) => {
          if (i === index) {
            const val = Math.max(0, newQty);
            return {...item, jumlah: val};
          }
          return item;
        })
        .filter(item => item.jumlah > 0),
    );
  };

  const openTransferSearch = () => {
    setRekeningSearchCaller('transfer');
    setRekeningModalVisible(true);
  };

  const openQrisSearch = () => {
    setRekeningSearchCaller('qris');
    setRekeningModalVisible(true);
  };

  const onRekeningSelected = rekening => {
    if (rekeningSearchCaller === 'transfer') {
      setBankAccount(rekening);
    } else {
      setQrisAccount(rekening);
    }
    setRekeningModalVisible(false);
  };

  const checkPromoAndPay = () => {
    if (items.length === 0) {
      return Toast.show({
        type: 'error',
        text1: 'Error',
        text2: 'Belum ada barang.',
      });
    }

    const {namas, totalDiskon} = evaluateFakturPromos(
      activePromos,
      items,
      customer?.level_kode,
    );

    if (totalDiskon > 0) {
      Alert.alert(
        '🎉 Promo Tersedia!',
        `Anda berhak mendapatkan potongan Rp ${totalDiskon.toLocaleString(
          'id-ID',
        )} (${namas.join(' + ')}).\n\nGunakan promo ini?`,
        [
          {
            text: 'Tidak',
            onPress: () => {
              setDiskonFaktur(0);
              setPromoApplied('');
              setIsCartModalVisible(false);
              setShowPaymentModal(true);
            },
            style: 'cancel',
          },
          {
            text: 'Ya, Gunakan',
            onPress: () => {
              setDiskonFaktur(totalDiskon);
              setPromoApplied(namas.join(' + '));
              setIsCartModalVisible(false);
              setShowPaymentModal(true);
            },
          },
        ],
      );
    } else {
      setDiskonFaktur(0);
      setPromoApplied('');
      setIsCartModalVisible(false);
      setShowPaymentModal(true);
    }
  };

  const handleSave = async () => {
    if (!customer) {
      return Toast.show({
        type: 'error',
        text1: 'Error',
        text2: 'Customer belum dipilih.',
      });
    }

    const nilaiTransfer = parseInt(transfer, 10) || 0;
    const nilaiQris = parseInt(qris, 10) || 0;
    const bayar = (parseInt(tunai, 10) || 0) + nilaiTransfer + nilaiQris;

    if (bayar < totals.grandTotal) {
      return Toast.show({
        type: 'error',
        text1: 'Kurang Bayar',
        text2: 'Pembayaran kurang dari total tagihan.',
      });
    }

    if (nilaiTransfer > 0 && !bankAccount) {
      return Toast.show({
        type: 'error',
        text1: 'Bank Kosong',
        text2: 'Pilih Akun Bank untuk transfer.',
      });
    }

    if (nilaiQris > 0 && !qrisAccount) {
      return Toast.show({
        type: 'error',
        text1: 'Akun QRIS Kosong',
        text2: 'Pilih Akun Rekening QRIS terlebih dahulu.',
      });
    }

    setIsSaving(true);
    try {
      const payload = {
        header: {
          tanggal: localDateStr(),
          nomorPromo: [
            ...new Set(items.map(i => i.diskonPromoNomor).filter(Boolean)),
          ].join(','),
          customer: customer,
          keterangan: 'Penjualan Mobile',
        },
        items: items,
        payment: {
          tunai: parseInt(tunai, 10) || 0,
          transfer: {
            nominal: nilaiTransfer,
            akun: bankAccount
              ? {
                  kode: bankAccount.kode,
                  nama: bankAccount.nama,
                  rekening: bankAccount.rekening,
                }
              : null,
          },
          qris: {
            nominal: nilaiQris,
            akun: qrisAccount
              ? {
                  kode: qrisAccount.kode,
                  nama: qrisAccount.nama,
                  rekening: qrisAccount.rekening,
                }
              : null,
          },
        },
        totals: totals,
      };

      const response = await savePenjualanApi(payload, userToken);
      Toast.show({
        type: 'success',
        text1: 'Berhasil',
        text2: response.data.message,
      });

      setShowPaymentModal(false);
      await handleShowStruk(response.data.data.nomor);

      setItems([]);
      setTunai('');
      setTransfer('');
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gagal',
        text2: 'Gagal menyimpan transaksi.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleShowStruk = async nomorInv => {
    setIsLoading(true);
    try {
      const response = await getPrintDataApi(nomorInv, userToken);
      setStrukData(response.data.data);
      setStrukVisible(true);
    } catch (error) {
      Toast.show({type: 'error', text1: 'Gagal', text2: 'Gagal memuat struk.'});
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendWa = async manualHp => {
    let targetHp = String(manualHp || '').trim();
    targetHp = targetHp.replace(/[^0-9]/g, '');

    if (targetHp.startsWith('0')) {
      targetHp = '62' + targetHp.slice(1);
    } else if (!targetHp.startsWith('62')) {
      targetHp = '62' + targetHp;
    }

    try {
      await sendStrukWaApi(
        {nomor: strukData.header.inv_nomor, hp: targetHp},
        userToken,
      );
      Alert.alert('Berhasil', 'Struk sedang dikirim ke WhatsApp.');
    } catch (error) {
      let pesanError = 'Gagal mengirim pesan.';
      if (error.response && error.response.data) {
        pesanError = error.response.data.message || pesanError;
      }
      Alert.alert('Gagal Kirim', pesanError);
    }
  };

  const handleRemoveItem = index => {
    Alert.alert('Hapus Item', 'Yakin hapus barang ini dari keranjang?', [
      {text: 'Batal', style: 'cancel'},
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          Vibration.vibrate(50);
          setItems(prev => prev.filter((_, i) => i !== index));
        },
      },
    ]);
  };

  const renderItem = ({item, index}) => {
    const isStokLow = item.stok <= 5;
    const isStokMinus = item.jumlah > item.stok;
    const hargaSatuanNetto = item.harga - (item.diskonRp || 0);

    return (
      <View
        style={[
          styles.itemContainer,
          isStokMinus && styles.itemContainerMinus,
        ]}>
        <View style={styles.itemInfo}>
          <Text style={styles.itemName} numberOfLines={2}>
            {item.nama}
          </Text>
          <View style={styles.itemDetailsRow}>
            <Text style={styles.itemDetails}>
              {item.ukuran} | @{item.harga.toLocaleString('id-ID')}
            </Text>

            {item.diskonRp > 0 && (
              <View style={styles.discBadge}>
                <Text style={styles.discBadgeText}>
                  {item.diskonPersenPromo > 0
                    ? `-${Number(item.diskonPersenPromo)}%`
                    : 'Promo'}
                </Text>
              </View>
            )}

            <Text style={styles.itemDetails}> | </Text>

            <Text
              style={[
                styles.itemDetails,
                isStokMinus
                  ? styles.stokTextMinus
                  : isStokLow
                  ? styles.stokTextLow
                  : styles.stokTextOk,
              ]}>
              {isStokMinus
                ? `Stok: ${item.stok} (MINUS)`
                : `Stok: ${item.stok}`}
            </Text>
          </View>
        </View>

        <View style={styles.itemRight}>
          <Text style={styles.totalItem}>
            Rp {(hargaSatuanNetto * item.jumlah).toLocaleString('id-ID')}
          </Text>

          <View style={styles.qtyControl}>
            <TouchableOpacity
              onPress={() => handleQtyChange(index, -1)}
              style={styles.qtyBtn}>
              <Icon name="minus" size={16} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.qtyText}>{item.jumlah}</Text>
            <TouchableOpacity
              onPress={() => handleQtyChange(index, 1)}
              style={styles.qtyBtn}>
              <Icon name="plus" size={16} color="#fff" />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.btnDelete}
            onPress={() => handleRemoveItem(index)}>
            <Icon name="trash-2" size={14} color="#fff" />
            <Text style={styles.btnDeleteText}>Hapus</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // --- HEADER: CUSTOMER + SCAN FISIK ---
  const headerContent = (
    <View style={styles.header}>
      <View style={styles.customerBox}>
        <Icon name="user" size={18} color="#fff" />
        <Text style={styles.customerName}>
          {customer ? customer.nama : 'Memuat Customer...'}
        </Text>
      </View>
      <View style={styles.scanBox}>
        <Icon name="maximize" size={20} color="#888" style={styles.scanIcon} />
        <TextInput
          ref={scannerInputRef}
          style={styles.scanInput}
          placeholder="Scan Barcode Barang..."
          value={scannedValue}
          onChangeText={setScannedValue}
          onSubmitEditing={handleScan}
          blurOnSubmit={false}
          showSoftInputOnFocus={false}
        />
        {isLoading && (
          <ActivityIndicator
            size="small"
            color="blue"
            style={styles.scanLoading}
          />
        )}
        <TouchableOpacity
          style={styles.scanCameraBtn}
          onPress={() => setIsCameraVisible(true)}>
          <Icon name="camera" size={20} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );

  // --- KATALOG ---
  const catalogPane = (
    <View style={styles.catalogPane}>
      <View style={styles.catalogSearchBar}>
        <Icon name="search" size={18} color="#999" />
        <TextInput
          style={styles.catalogSearchInput}
          placeholder="Cari produk katalog..."
          value={catalogQuery}
          onChangeText={setCatalogQuery}
        />
      </View>

      <View style={styles.catalogListWrapper}>
        {isCatalogLoading ? (
          <ActivityIndicator
            size="large"
            color="#1976D2"
            style={styles.catalogLoading}
          />
        ) : (
          <FlatList
            data={groupedCatalog}
            keyExtractor={item => item.kode}
            key={`catalog-${catalogColumns}`}
            numColumns={catalogColumns}
            columnWrapperStyle={styles.catalogColumnWrapper}
            contentContainerStyle={styles.catalogListContent}
            renderItem={({item}) => (
              <CatalogCard group={item} onPress={handleOpenSizePicker} />
            )}
            onEndReached={loadMoreCatalog}
            onEndReachedThreshold={0.5}
            removeClippedSubviews={true}
            windowSize={10}
            maxToRenderPerBatch={10}
            initialNumToRender={12}
            ListFooterComponent={
              isCatalogLoadingMore ? (
                <ActivityIndicator
                  size="small"
                  color="#1976D2"
                  style={styles.catalogFooterLoading}
                />
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Icon name="package" size={40} color="#DDD" />
                <Text style={styles.emptyTextSub}>Produk tidak ditemukan</Text>
              </View>
            }
          />
        )}
      </View>
    </View>
  );

  // --- KERANJANG ---
  const cartPane = (
    <View style={styles.cartPane}>
      <FlatList
        data={items}
        renderItem={renderItem}
        keyExtractor={(item, idx) => `${item.kode}-${idx}`}
        contentContainerStyle={styles.cartListContent}
        ListEmptyComponent={EmptyCartState}
        removeClippedSubviews={true}
        windowSize={10}
      />

      <View style={styles.footer}>
        <View style={styles.footerSummaryRow}>
          <Text style={styles.footerSummaryLabel}>Total Item:</Text>
          <Text style={styles.footerSummaryValue}>
            {items.length} Jenis ({totals.totalPcs} Pcs)
          </Text>
        </View>
        <View style={styles.footerDivider} />

        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Sub Total:</Text>
          <Text style={styles.totalValue}>
            Rp {totals.subTotal.toLocaleString('id-ID')}
          </Text>
        </View>
        {totals.totalDiskon > 0 && (
          <Text style={styles.subTotalNote}>
            (sudah termasuk potongan Rp{' '}
            {totals.totalDiskon.toLocaleString('id-ID')} promo item)
          </Text>
        )}
        {diskonFaktur > 0 && (
          <View style={styles.totalRow}>
            <Text style={styles.totalLabelDiscount}>Diskon Promo:</Text>
            <Text style={styles.totalValueDiscount}>
              - Rp {diskonFaktur.toLocaleString('id-ID')}
            </Text>
          </View>
        )}
        <View style={[styles.totalRow, styles.grandTotalRow]}>
          <Text style={styles.grandTotalLabel}>Grand Total:</Text>
          <Text style={styles.grandTotalValue}>
            Rp {totals.grandTotal.toLocaleString('id-ID')}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.payButton, items.length === 0 && styles.disabledBtn]}
          onPress={() => items.length > 0 && checkPromoAndPay()}
          disabled={items.length === 0}>
          <Text style={styles.payBtnText}>BAYAR SEKARANG</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <SearchModal
        visible={isRekeningModalVisible}
        onClose={() => setRekeningModalVisible(false)}
        onSelect={onRekeningSelected}
        title="Pilih Bank"
        apiSearchFunction={params => searchRekeningApi(params, userToken)}
        keyField="kode"
        renderListItem={item => (
          <View>
            <Text style={styles.rekeningItemName}>{item.nama}</Text>
            <Text style={styles.rekeningItemSub}>
              {item.rekening} ({item.kode})
            </Text>
          </View>
        )}
      />

      {headerContent}

      {isTablet ? (
        <View style={styles.tabletRow}>
          <View style={styles.tabletLeftPane}>{catalogPane}</View>
          <View style={styles.tabletRightPane}>{cartPane}</View>
        </View>
      ) : (
        <>
          {catalogPane}

          <TouchableOpacity
            style={styles.fabCart}
            onPress={() => setIsCartModalVisible(true)}
            activeOpacity={0.85}>
            <Icon name="shopping-cart" size={22} color="#fff" />
            {items.length > 0 && (
              <View style={styles.fabCartBadge}>
                <Text style={styles.fabCartBadgeText}>{items.length}</Text>
              </View>
            )}
          </TouchableOpacity>

          <Modal
            visible={isCartModalVisible}
            animationType="slide"
            transparent={true}
            onRequestClose={() => setIsCartModalVisible(false)}>
            <View style={styles.cartModalOverlay}>
              <View style={styles.cartModalContent}>
                <View style={styles.cartModalHeader}>
                  <Text style={styles.cartModalTitle}>Keranjang</Text>
                  <TouchableOpacity
                    onPress={() => setIsCartModalVisible(false)}>
                    <Icon name="x" size={22} color="#333" />
                  </TouchableOpacity>
                </View>
                {cartPane}
              </View>
            </View>
          </Modal>
        </>
      )}

      {/* MODAL PILIH UKURAN */}
      <Modal
        visible={sizeModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setSizeModalVisible(false)}>
        <View style={styles.sizeModalOverlay}>
          <View style={styles.sizeModalContent}>
            <View style={styles.sizeModalHeader}>
              <Text style={styles.sizeModalTitle} numberOfLines={2}>
                {activeGroup?.nama}
              </Text>
              <TouchableOpacity onPress={() => setSizeModalVisible(false)}>
                <Icon name="x" size={22} color="#333" />
              </TouchableOpacity>
            </View>

            <Text style={styles.sizeModalLabel}>Pilih Ukuran</Text>
            <View style={styles.sizeModalGrid}>
              {activeGroup?.sizes.map(s => (
                <TouchableOpacity
                  key={s.barcode}
                  style={[
                    styles.sizeModalBtn,
                    s.stok <= 0 && styles.sizeModalBtnEmpty,
                  ]}
                  onPress={() => handleSelectSize(s)}>
                  <Text style={styles.sizeModalBtnText}>{s.ukuran}</Text>
                  <Text style={styles.sizeModalBtnPrice}>
                    Rp {s.harga.toLocaleString('id-ID')}
                  </Text>
                  <Text
                    style={[
                      styles.sizeModalBtnStok,
                      s.stok <= 0 && styles.sizeModalBtnStokEmpty,
                    ]}>
                    Stok: {s.stok}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL PEMBAYARAN */}
      <PenjualanPaymentModal
        visible={showPaymentModal}
        grandTotal={totals.grandTotal}
        promoApplied={promoApplied}
        tunai={tunai}
        setTunai={setTunai}
        transfer={transfer}
        setTransfer={setTransfer}
        bankAccount={bankAccount}
        onOpenTransferSearch={openTransferSearch}
        qris={qris}
        setQris={setQris}
        qrisAccount={qrisAccount}
        onOpenQrisSearch={openQrisSearch}
        kembalian={kembalian}
        isSaving={isSaving}
        onCancel={() => setShowPaymentModal(false)}
        onConfirm={handleSave}
      />

      <BarcodeScannerModal
        visible={isCameraVisible}
        onClose={() => {
          setIsCameraVisible(false);
          setCameraStatus(null);
        }}
        onScanned={handleCameraScanned}
        status={cameraStatus}
        cartCount={items.length}
      />

      <StrukModal
        visible={isStrukVisible}
        onClose={() => {
          setStrukVisible(false);
          navigation.goBack();
        }}
        data={strukData}
        onPrint={() => {
          Toast.show({
            type: 'info',
            text1: 'Info',
            text2: 'Fitur Print Bluetooth belum dikonfigurasi',
          });
        }}
        onSendWa={handleSendWa}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#FBE9E7'},

  header: {backgroundColor: '#C62828', padding: 15, elevation: 4},
  customerBox: {flexDirection: 'row', alignItems: 'center', marginBottom: 10},
  customerName: {
    marginLeft: 8,
    fontWeight: 'bold',
    fontSize: 16,
    color: '#fff',
  },
  scanBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 8,
    height: 45,
  },
  scanIcon: {marginLeft: 10},
  scanLoading: {marginRight: 10},
  scanInput: {flex: 1, paddingHorizontal: 10, fontSize: 16, color: '#333'},
  scanCameraBtn: {
    backgroundColor: '#8E0000',
    width: 45,
    height: 45,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // KATALOG
  catalogPane: {flex: 1},
  catalogSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 10,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 10,
    gap: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  catalogSearchInput: {flex: 1, fontSize: 13, color: '#333'},
  catalogListWrapper: {flex: 1},
  catalogLoading: {marginTop: 40},
  catalogListContent: {padding: 6, paddingBottom: 100},
  catalogColumnWrapper: {gap: 6},
  catalogFooterLoading: {marginVertical: 16},
  catalogCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 10,
    margin: 5,
    elevation: 2,
    minHeight: 210,
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  catalogCardFiller: {backgroundColor: 'transparent', elevation: 0},
  catalogImageBox: {
    height: 100,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
    marginBottom: 10,
    overflow: 'hidden',
  },
  catalogImage: {
    width: '100%',
    height: '150%',
    position: 'absolute',
    top: 0,
  },
  catalogInfo: {flex: 1, justifyContent: 'space-between'},
  catalogName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#333',
    lineHeight: 17,
    marginBottom: 6,
    minHeight: 34,
  },
  catalogSizeRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
    flexWrap: 'wrap',
  },
  catalogSizeBadge: {
    backgroundColor: '#F0F0F0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catalogSizeText: {fontSize: 11, fontWeight: 'bold', color: '#555'},
  catalogStokBadge: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catalogStokBadgeEmpty: {backgroundColor: '#FFEBEE'},
  catalogStokText: {fontSize: 11, fontWeight: 'bold', color: '#2E7D32'},
  catalogStokTextEmpty: {color: '#D32F2F'},
  catalogPrice: {fontSize: 15, fontWeight: 'bold', color: '#C62828'},

  // TABLET LAYOUT
  tabletRow: {flex: 1, flexDirection: 'row'},
  tabletLeftPane: {flex: 7, borderRightWidth: 1, borderRightColor: '#E0E0E0'},
  tabletRightPane: {flex: 3, backgroundColor: '#FFF8F7'},

  // KERANJANG
  cartPane: {flex: 1},
  cartListContent: {paddingBottom: 10, flexGrow: 1},
  itemContainer: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    padding: 12,
    borderBottomWidth: 1,
    borderColor: '#FFCDD2',
  },
  itemContainerMinus: {backgroundColor: '#FFF5F5'},
  itemInfo: {flex: 1},
  itemName: {fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 4},
  itemDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  itemDetails: {fontSize: 11, color: '#777'},
  discBadge: {
    backgroundColor: '#FFEBEE',
    paddingHorizontal: 4,
    borderRadius: 4,
    marginHorizontal: 4,
  },
  discBadgeText: {fontSize: 10, color: '#D32F2F', fontWeight: 'bold'},
  stokTextMinus: {color: '#B71C1C', fontWeight: 'bold'},
  stokTextLow: {color: '#D32F2F', fontWeight: 'bold'},
  stokTextOk: {color: '#2E7D32'},
  itemRight: {alignItems: 'flex-end', justifyContent: 'space-between'},
  totalItem: {fontWeight: 'bold', fontSize: 13, color: '#2E7D32'},
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
    backgroundColor: '#eee',
    borderRadius: 20,
  },
  qtyBtn: {backgroundColor: '#C62828', padding: 5, borderRadius: 20},
  qtyText: {
    marginHorizontal: 10,
    fontWeight: 'bold',
    minWidth: 20,
    textAlign: 'center',
  },
  btnDelete: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D32F2F',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 12,
    marginTop: 8,
  },
  btnDeleteText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 4,
  },

  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 40,
  },
  emptyIconBg: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#E0E0E0',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 15,
  },
  emptyTextTitle: {fontSize: 16, fontWeight: 'bold', color: '#555'},
  emptyTextSub: {fontSize: 12, color: '#888', marginTop: 5},

  footer: {
    backgroundColor: '#fff',
    padding: 15,
    borderTopWidth: 2,
    borderColor: '#C62828',
  },
  footerSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  footerSummaryLabel: {fontSize: 12, color: '#777'},
  footerSummaryValue: {fontSize: 12, fontWeight: 'bold', color: '#333'},
  footerDivider: {height: 1, backgroundColor: '#eee', marginBottom: 8},
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  totalLabel: {fontSize: 16, color: '#555'},
  totalValue: {fontSize: 20, fontWeight: 'bold', color: '#333'},
  totalLabelDiscount: {fontSize: 16, color: '#D32F2F'},
  totalValueDiscount: {fontSize: 16, fontWeight: 'bold', color: '#D32F2F'},
  payButton: {
    backgroundColor: '#C62828',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  disabledBtn: {backgroundColor: '#aaa'},
  payBtnText: {color: '#fff', fontWeight: 'bold', fontSize: 16},

  // FAB & MODAL KERANJANG (HP)
  fabCart: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#C62828',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
  },
  fabCartBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#FF5252',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  fabCartBadgeText: {color: '#fff', fontSize: 10, fontWeight: 'bold'},
  cartModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  cartModalContent: {
    backgroundColor: '#FBE9E7',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '85%',
  },
  cartModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  cartModalTitle: {fontSize: 15, fontWeight: 'bold', color: '#333'},

  // MODAL PILIH UKURAN
  sizeModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  sizeModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    width: '100%',
    maxWidth: 420,
  },
  sizeModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  sizeModalTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
    marginRight: 10,
  },
  sizeModalLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#999',
    marginBottom: 8,
  },
  sizeModalGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  sizeModalBtn: {
    borderWidth: 1,
    borderColor: '#C62828',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    minWidth: 90,
  },
  sizeModalBtnEmpty: {borderColor: '#D32F2F'},
  sizeModalBtnText: {fontSize: 14, fontWeight: 'bold', color: '#C62828'},
  sizeModalBtnPrice: {fontSize: 10, color: '#666', marginTop: 2},
  sizeModalBtnStok: {
    fontSize: 10,
    color: '#2E7D32',
    marginTop: 2,
    fontWeight: 'bold',
  },
  sizeModalBtnStokEmpty: {color: '#D32F2F'},

  rekeningItemName: {fontWeight: 'bold', color: '#333'},
  rekeningItemSub: {fontSize: 12, color: '#666'},

  catalogPriceMax: {fontSize: 11, fontWeight: '600', color: '#999'},

  subTotalNote: {
    fontSize: 10,
    color: '#2E7D32',
    marginBottom: 6,
    marginTop: -3,
  },
  grandTotalRow: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  grandTotalLabel: {fontSize: 16, fontWeight: 'bold', color: '#333'},
  grandTotalValue: {fontSize: 22, fontWeight: 'bold', color: '#C62828'},
});

export default PenjualanLangsungScreen;
