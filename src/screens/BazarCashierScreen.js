import React, {
  useState,
  useEffect,
  useRef,
  useContext,
  useCallback,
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
  SafeAreaView,
  Vibration,
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
} from 'react-native';
import * as DB from '../services/Database';
import {getHargaEcerAsli} from '../services/Database';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import PaymentModal from '../components/PaymentModal';
import StrukModal from '../components/StrukModal';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SoundPlayer from 'react-native-sound-player';
import DeviceInfo from 'react-native-device-info';
import {useResponsive} from '../hooks/useResponsive';
import {createBazarCustomerApi} from '../api/ApiService';
import Toast from 'react-native-toast-message';
const RETAIL_DOMAIN = 'https://retail.kaosanofficial.com';

const formatRupiah = val => `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

const buildCatalogImageUrl = gambarUrl => {
  if (!gambarUrl) {
    return null;
  }
  // gambar_url dari DB sudah berupa path lengkap: /images/katalog/xxx.jpg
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
        tipe_produk: item.tipe_produk,
        sizes: [],
      });
    }
    map.get(item.kode).sizes.push({
      barcode: item.barcode,
      ukuran: item.ukuran,
      harga_jual: item.harga_jual,
      harga_spesial: item.harga_spesial,
      promo_qty: item.promo_qty,
      keterangan: item.keterangan,
    });
  }
  const groups = Array.from(map.values());

  // Tambahkan filler transparan supaya baris terakhir tidak melebar aneh
  const remainder = groups.length % columns;
  if (remainder !== 0) {
    const fillersNeeded = columns - remainder;
    for (let i = 0; i < fillersNeeded; i++) {
      groups.push({kode: `__filler_${i}`, isFiller: true, sizes: []});
    }
  }

  return groups;
};

// --- KARTU KATALOG (grid, persegi) ---
const CatalogCard = React.memo(({group, onPress, cardStyle}) => {
  if (group.isFiller) {
    return (
      <View style={[styles.catalogCard, cardStyle, styles.catalogCardFiller]} />
    );
  }

  const imageUrl = buildCatalogImageUrl(group.gambar_url);
  const prices = group.sizes
    .map(s => (s.harga_spesial > 0 ? s.harga_spesial : s.harga_jual))
    .filter(p => p > 0);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;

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
        </View>
        <Text style={styles.catalogPrice}>
          {minPrice === maxPrice
            ? formatRupiah(minPrice)
            : `${formatRupiah(minPrice)} - ${formatRupiah(maxPrice)}`}
        </Text>
      </View>
    </TouchableOpacity>
  );
});

const BazarCashierScreen = ({navigation, route}) => {
  const {isTablet} = useResponsive();
  const {userInfo, userToken} = useContext(AuthContext);

  const [cart, setCart] = useState([]);
  const [scanInput, setScanInput] = useState('');
  const [deviceSuffix, setDeviceSuffix] = useState('');

  const [customer, setCustomer] = useState({kode: '-', nama: 'Memuat...'});
  const [isPaymentVisible, setIsPaymentVisible] = useState(false);
  const [isStrukVisible, setIsStrukVisible] = useState(false);
  const [isCartModalVisible, setIsCartModalVisible] = useState(false);
  const [lastTransactionData, setLastTransactionData] = useState(null);
  const [operator, setOperator] = useState('');

  const [newCustomerNama, setNewCustomerNama] = useState('');
  const [newCustomerHp, setNewCustomerHp] = useState('');
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(false);
  const [isCatalogLoadingMore, setIsCatalogLoadingMore] = useState(false);
  const [catalogHasMore, setCatalogHasMore] = useState(true);
  const CATALOG_PAGE_SIZE = 60;

  const [sizeModalVisible, setSizeModalVisible] = useState(false);
  const [activeGroup, setActiveGroup] = useState(null);

  const [jenisKainList, setJenisKainList] = useState(['SEMUA']);
  const [activeJenisKain, setActiveJenisKain] = useState('SEMUA');

  const scanInputRef = useRef(null);

  useEffect(() => {
    const initDevice = async () => {
      const deviceId = await DeviceInfo.getUniqueId();
      setDeviceSuffix(deviceId.substring(0, 5).toLowerCase());
    };
    initDevice();
  }, []);

  // --- SET DEFAULT CUSTOMER SESUAI CABANG ---
  useEffect(() => {
    const setDefaultCustomer = async () => {
      if (userInfo?.cabang) {
        const defaultCus = await DB.getDefaultCustomerByCabang(userInfo.cabang);
        if (defaultCus) {
          setCustomer(defaultCus);
        } else {
          setCustomer({
            kode: `${userInfo.cabang}00000`,
            nama: `BAZAR ${userInfo.nama_cabang || userInfo.cabang}`,
          });
        }
      }
    };
    setDefaultCustomer();
  }, [userInfo]);

  useEffect(() => {
    const loadJenisKain = async () => {
      try {
        const kains = await DB.getBazarJenisKain();
        setJenisKainList(['SEMUA', ...kains]);
      } catch (error) {
        console.log('Gagal load jenis kain:', error);
      }
    };
    loadJenisKain();
  }, []);

  // --- KATALOG: FETCH DENGAN DEBOUNCE ---
  const fetchCatalog = useCallback(async () => {
    setIsCatalogLoading(true);
    try {
      const data = await DB.searchBazarProductsOptimized(
        catalogQuery,
        'SEMUA',
        'SEMUA',
        0,
        CATALOG_PAGE_SIZE,
        activeJenisKain,
      );
      setCatalogProducts(data || []);
      setCatalogHasMore((data || []).length === CATALOG_PAGE_SIZE);
    } catch (error) {
      console.log('Gagal load katalog:', error);
    } finally {
      setIsCatalogLoading(false);
    }
  }, [catalogQuery, activeJenisKain]);

  const loadMoreCatalog = useCallback(async () => {
    if (isCatalogLoadingMore || isCatalogLoading || !catalogHasMore) {
      return;
    }
    setIsCatalogLoadingMore(true);
    try {
      const data = await DB.searchBazarProductsOptimized(
        catalogQuery,
        'SEMUA',
        'SEMUA',
        catalogProducts.length,
        CATALOG_PAGE_SIZE,
        activeJenisKain,
      );
      setCatalogProducts(prev => [...prev, ...(data || [])]);
      setCatalogHasMore((data || []).length === CATALOG_PAGE_SIZE);
    } catch (error) {
      console.log('Gagal load more katalog:', error);
    } finally {
      setIsCatalogLoadingMore(false);
    }
  }, [
    catalogQuery,
    activeJenisKain,
    catalogProducts.length,
    isCatalogLoadingMore,
    isCatalogLoading,
    catalogHasMore,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCatalog();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchCatalog]);

  const playSound = useCallback(
    type => {
      try {
        if (type === 'success') {
          const customSound = `beep_success_${deviceSuffix}`;
          try {
            SoundPlayer.playSoundFile(customSound, 'mp3');
          } catch (innerError) {
            SoundPlayer.playSoundFile('beep_success', 'mp3');
          }
        } else {
          SoundPlayer.playSoundFile('beep_error', 'mp3');
        }
      } catch (e) {
        console.log('Tidak bisa memutar suara', e);
      }
    },
    [deviceSuffix],
  );

  const refreshCartPrices = useCallback(currentCart => currentCart, []);

  const processAddToCart = useCallback(
    (product, qty, manualPrice = null) => {
      setCart(prev => {
        let newCart;
        const existing = prev.find(it => it.barcode === product.barcode);
        const initialPrice =
          manualPrice ||
          (product.harga_spesial > 0
            ? product.harga_spesial
            : product.harga_jual);

        if (existing) {
          newCart = prev.map(it =>
            it.barcode === product.barcode
              ? {...it, qty: it.qty + qty, harga: initialPrice}
              : it,
          );
        } else {
          newCart = [
            ...prev,
            {...product, qty, harga: initialPrice, unit: 'PCS'},
          ];
        }
        return refreshCartPrices(newCart);
      });
    },
    [refreshCartPrices],
  );

  // --- TAMBAH DARI KATALOG (tap card) ---
  const handleAddFromCatalog = useCallback(
    product => {
      if (product.harga_jual <= 1 && product.promo_qty <= 1) {
        Alert.prompt(
          'Harga Manual',
          `Masukkan harga untuk ${product.nama}:`,
          val => {
            const finalPrice = parseFloat(val) || 1;
            processAddToCart(product, 1, finalPrice);
            playSound('success');
            Vibration.vibrate(80);
          },
          'plain-text',
          '',
          'number-pad',
        );
      } else {
        processAddToCart(product, 1);
        playSound('success');
        Vibration.vibrate(80);
      }
    },
    [processAddToCart, playSound],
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
        tipe_produk: activeGroup.tipe_produk,
        gambar_url: activeGroup.gambar_url,
        barcode: sizeItem.barcode,
        ukuran: sizeItem.ukuran,
        harga_jual: sizeItem.harga_jual,
        harga_spesial: sizeItem.harga_spesial,
        promo_qty: sizeItem.promo_qty,
        keterangan: sizeItem.keterangan,
      };
      setSizeModalVisible(false);
      handleAddFromCatalog(product);
    },
    [activeGroup, handleAddFromCatalog],
  );

  // --- TANGKAP CUSTOMER YANG DIPILIH DARI LIST ---
  useEffect(() => {
    if (route.params?.selectedCustomer) {
      setCustomer(route.params.selectedCustomer);
    }
  }, [route.params?.selectedCustomer]);

  useEffect(() => {
    if (route.params?.selectedProduct) {
      const product = route.params.selectedProduct;
      processAddToCart(product, 1);
      playSound('success');
      Vibration.vibrate(100);
      navigation.setParams({selectedProduct: null});
    }
  }, [route.params?.selectedProduct, navigation, playSound, processAddToCart]);

  const totalBelanja = cart.reduce(
    (sum, item) => sum + item.harga * item.qty,
    0,
  );

  useEffect(() => {
    const loadOperator = async () => {
      const saved = await AsyncStorage.getItem('@bazar_operator');
      if (saved) {
        setOperator(saved);
      } else if (userInfo?.nama_lengkap) {
        setOperator(userInfo.nama_lengkap);
      }
    };
    loadOperator();
  }, [userInfo]);

  const handleOperatorChange = async text => {
    setOperator(text);
    await AsyncStorage.setItem('@bazar_operator', text);
  };

  const handleScan = async () => {
    if (!scanInput) {
      return;
    }
    let qty = 1;
    let barcode = scanInput.trim().toUpperCase();

    if (barcode.includes('*')) {
      const parts = barcode.split('*');
      qty = parseFloat(parts[0]) || 1;
      barcode = parts[1];
    }

    const product = await DB.getBarangBazarByBarcode(barcode);
    if (product) {
      if (product.harga_jual <= 1 && product.promo_qty <= 1) {
        Alert.prompt(
          'Harga Manual',
          `Masukkan harga untuk ${product.nama}:`,
          val => {
            const finalPrice = parseFloat(val) || 1;
            processAddToCart(product, qty, finalPrice);
            playSound('success');
            Vibration.vibrate(100);
          },
          'plain-text',
          '',
          'number-pad',
        );
      } else {
        processAddToCart(product, qty);
        playSound('success');
        Vibration.vibrate(100);
      }
    } else {
      playSound('error');
      Vibration.vibrate([0, 500]);
      Alert.alert('Gagal', 'Barang tidak ditemukan');
    }
    setScanInput('');
    setTimeout(() => scanInputRef.current?.focus(), 100);
  };

  const handleSubmitNewCustomer = async () => {
    if (!newCustomerNama.trim()) {
      return Alert.alert('Perhatian', 'Nama pelanggan wajib diisi.');
    }
    setIsSavingCustomer(true);
    try {
      const response = await createBazarCustomerApi(
        newCustomerNama.trim(),
        newCustomerHp.trim(),
        userInfo.cabang,
        userToken,
      );
      const newCustomer = response.data.data;
      setCustomer({kode: newCustomer.cus_kode, nama: newCustomer.cus_nama});
      setNewCustomerNama('');
      setNewCustomerHp('');
      Toast.show({
        type: 'success',
        text1: 'Berhasil',
        text2: 'Pelanggan baru tersimpan dan langsung dipilih.',
      });
    } catch (error) {
      Alert.alert(
        'Gagal',
        error.response?.data?.message || 'Gagal menyimpan pelanggan.',
      );
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const updateItemQty = useCallback(
    (barcode, delta) => {
      setCart(prev => {
        const newCart = prev.map(item => {
          if (item.barcode === barcode) {
            const nextQty = item.qty + delta;
            return nextQty > 0 ? {...item, qty: nextQty} : item;
          }
          return item;
        });
        return refreshCartPrices(newCart);
      });
    },
    [refreshCartPrices],
  );

  const removeItem = barcode =>
    setCart(cart.filter(it => it.barcode !== barcode));

  const resetCashier = () => {
    setCart([]);
    const defaultKode = `${userInfo?.cabang || ''}00000`;
    let defaultNama = `BAZAR ${
      userInfo?.nama_cabang || userInfo?.cabang || ''
    }`;
    if (userInfo?.cabang === 'B01') {
      defaultNama = 'BAZAR SOLO';
    }
    setCustomer({kode: defaultKode, nama: defaultNama});
    setIsPaymentVisible(false);
    setIsStrukVisible(false);
    setIsCartModalVisible(false);
    setLastTransactionData(null);
  };

  const handleFinishPayment = async paymentData => {
    if (!operator.trim()) {
      return Alert.alert('Perhatian', 'Nama/ID Operator harus diisi!');
    }
    const kodeKasir = userInfo?.user_kodekasir || '000';

    try {
      const receiptNo = await DB.getNextBazarReceiptNumber(
        userInfo.cabang,
        kodeKasir,
      );

      const header = {
        so_nomor: receiptNo,
        so_tanggal: new Date().toISOString(),
        so_customer: customer.kode,
        cus_nama: customer.nama,
        so_total: totalBelanja,
        so_hemat: totalHemat,
        so_bayar: paymentData.bayar,
        so_cash: paymentData.metode === 'CASH' ? paymentData.bayar : 0,
        so_card: paymentData.metode === 'CARD' ? paymentData.bayar : 0,
        so_voucher: paymentData.metode === 'VOUCHER' ? paymentData.bayar : 0,
        so_kembali: paymentData.kembali,
        so_bank_card: paymentData.bank_card,
        so_bank_name: paymentData.bank_name,
        so_user_kasir: kodeKasir,
        so_user_nama: operator.trim(),
      };

      await DB.saveBazarTransaction(header, cart);
      setLastTransactionData({header, details: cart});
      setIsPaymentVisible(false);
      setIsCartModalVisible(false);
      setIsStrukVisible(true);
      Vibration.vibrate(200);
    } catch (error) {
      console.error(error);
      Alert.alert('Eror', 'Gagal menyimpan transaksi.');
    }
  };

  const subTotalEcer = cart.reduce(
    (sum, item) => sum + getHargaEcerAsli(item) * item.qty,
    0,
  );
  const grandTotal = cart.reduce((sum, item) => sum + item.harga * item.qty, 0);
  const totalHemat = subTotalEcer - grandTotal;

  // --- ITEM KERANJANG (panel kanan / modal) ---
  const renderCartItem = ({item}) => {
    const hargaEcer = getHargaEcerAsli(item);
    return (
      <View style={styles.cartItem}>
        <View style={styles.leftInfo}>
          <Text style={styles.itemTitle} numberOfLines={2}>
            {item.nama}
          </Text>
          <View style={styles.detailRow}>
            <View style={styles.sizeBadge}>
              <Text style={styles.sizeText}>{item.ukuran || '-'}</Text>
            </View>
          </View>
          <Text style={styles.itemSub}>Ecer: {formatRupiah(hargaEcer)}</Text>
        </View>

        <View style={styles.rightSection}>
          <TouchableOpacity
            onPress={() => removeItem(item.barcode)}
            style={styles.btnTrashTop}>
            <Icon name="trash-2" size={14} color="#FF5252" />
          </TouchableOpacity>

          <Text style={styles.itemTotal}>
            {formatRupiah(item.qty * hargaEcer)}
          </Text>

          <View style={styles.qtyContainer}>
            <TouchableOpacity
              onPress={() => updateItemQty(item.barcode, -1)}
              style={styles.qtyControl}>
              <Icon name="minus-circle" size={20} color="#E91E63" />
            </TouchableOpacity>
            <Text style={styles.qtyText}>{item.qty}</Text>
            <TouchableOpacity
              onPress={() => updateItemQty(item.barcode, 1)}
              style={styles.qtyControl}>
              <Icon name="plus-circle" size={20} color="#4CAF50" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  // --- HEADER: CUSTOMER (selalu tampil, side-by-side di tablet) ---
  const headerContent = (
    <View style={styles.headerCard}>
      <View style={styles.activeCustomerRow}>
        <View style={styles.iconCircle}>
          <Icon name="user" size={14} color="#E91E63" />
        </View>
        <View style={styles.customerInfoWrapper}>
          <Text style={styles.customerText} numberOfLines={1}>
            {customer.nama}
          </Text>
          <Text style={styles.customerSubText} numberOfLines={1}>
            {customer.kode}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.btnGantiCustomer}
          onPress={() => navigation.navigate('BazarCustomerList')}>
          <Text style={styles.btnGantiText}>Ganti</Text>
        </TouchableOpacity>
      </View>

      <View
        style={[
          styles.newCustomerRowWrapper,
          isTablet && styles.newCustomerRowWrapperTablet,
        ]}>
        <View style={[styles.flex1, isTablet && styles.marginRight8]}>
          <TextInput
            style={styles.inputCompact}
            placeholder="Nama pelanggan baru..."
            value={newCustomerNama}
            onChangeText={setNewCustomerNama}
          />
        </View>
        <View style={[styles.flex1, isTablet && styles.marginRight8]}>
          <TextInput
            style={styles.inputCompact}
            placeholder="No. HP (opsional)"
            value={newCustomerHp}
            onChangeText={setNewCustomerHp}
            keyboardType="phone-pad"
          />
        </View>
        <TouchableOpacity
          style={[
            styles.btnSaveNewCustomerCompact,
            isSavingCustomer && styles.btnDisabled,
          ]}
          onPress={handleSubmitNewCustomer}
          disabled={isSavingCustomer}>
          {isSavingCustomer ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Icon name="user-plus" size={16} color="#fff" />
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.rowInputs}>
        <View style={styles.flex1}>
          <TextInput
            style={styles.inputCompact}
            placeholder="Operator..."
            value={operator}
            onChangeText={handleOperatorChange}
          />
        </View>
        <View style={styles.flex2}>
          <View style={styles.scanWrapper}>
            <TextInput
              ref={scanInputRef}
              style={styles.inputScanCompact}
              placeholder="Scan Barcode / Qty*Barcode"
              value={scanInput}
              onChangeText={setScanInput}
              onSubmitEditing={handleScan}
              showSoftInputOnFocus={false}
            />
            <TouchableOpacity
              style={styles.btnScanCompact}
              onPress={handleScan}>
              <Icon name="maximize" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );

  // --- KATALOG ---
  const catalogColumns = isTablet ? 4 : 2;
  const groupedCatalog = useMemo(
    () => groupCatalogByKode(catalogProducts, catalogColumns),
    [catalogProducts, catalogColumns],
  );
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

      <View style={styles.jenisKainWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.jenisKainScrollContent}>
          {jenisKainList.map((kain, index) => (
            <TouchableOpacity
              key={kain}
              onPress={() => setActiveJenisKain(kain)}
              style={[
                styles.jenisKainChip,
                index !== jenisKainList.length - 1 &&
                  styles.jenisKainChipSpacing,
                activeJenisKain === kain && styles.jenisKainChipActive,
              ]}>
              <Text
                style={[
                  styles.jenisKainChipText,
                  activeJenisKain === kain && styles.jenisKainChipTextActive,
                ]}>
                {kain}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <View style={styles.catalogListWrapper}>
        {isCatalogLoading ? (
          <ActivityIndicator
            size="large"
            color="#E91E63"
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
            ListFooterComponent={
              isCatalogLoadingMore ? (
                <ActivityIndicator
                  size="small"
                  color="#E91E63"
                  style={styles.catalogFooterLoading}
                />
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Icon name="package" size={40} color="#DDD" />
                <Text style={styles.emptyText}>Produk tidak ditemukan</Text>
              </View>
            }
          />
        )}
      </View>
    </View>
  );

  // --- KERANJANG (panel tablet / isi modal HP) ---
  const cartPane = (
    <View style={styles.cartPane}>
      <Text style={styles.cartPaneTitle}>Keranjang ({cart.length})</Text>
      <FlatList
        data={cart}
        keyExtractor={(item, index) => `${item.barcode}-${index}`}
        renderItem={renderCartItem}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Icon name="shopping-cart" size={50} color="#DDD" />
            <Text style={styles.emptyText}>Keranjang masih kosong</Text>
          </View>
        }
      />

      <View style={styles.cartFooter}>
        {totalHemat > 0 && (
          <View style={styles.hematBadge}>
            <Text style={styles.hematText}>
              TOTAL HEMAT: -{formatRupiah(totalHemat)}
            </Text>
          </View>
        )}
        <Text style={styles.totalLabel}>GRAND TOTAL</Text>
        <Text style={styles.totalValue}>{formatRupiah(grandTotal)}</Text>

        <TouchableOpacity
          style={[styles.btnPay, cart.length === 0 && styles.btnDisabled]}
          onPress={() => {
            if (cart.length === 0) {
              return;
            }
            setIsCartModalVisible(false);
            setIsPaymentVisible(true);
          }}
          disabled={cart.length === 0}>
          <Text style={styles.btnPayText}>LANJUT PEMBAYARAN</Text>
          <Icon name="arrow-right" size={18} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      {headerContent}

      {isTablet ? (
        // ================= LAYOUT TABLET: KATALOG KIRI, KERANJANG KANAN =================
        <View style={styles.tabletRow}>
          <View style={styles.tabletLeftPane}>{catalogPane}</View>
          <View style={styles.tabletRightPane}>{cartPane}</View>
        </View>
      ) : (
        // ================= LAYOUT HP: KATALOG PENUH + FAB KERANJANG =================
        <>
          {catalogPane}

          <TouchableOpacity
            style={styles.fabCart}
            onPress={() => setIsCartModalVisible(true)}
            activeOpacity={0.85}>
            <Icon name="shopping-cart" size={22} color="#fff" />
            {cart.length > 0 && (
              <View style={styles.fabCartBadge}>
                <Text style={styles.fabCartBadgeText}>{cart.length}</Text>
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
              {activeGroup?.sizes.map(s => {
                const price =
                  s.harga_spesial > 0 ? s.harga_spesial : s.harga_jual;
                return (
                  <TouchableOpacity
                    key={s.barcode}
                    style={styles.sizeModalBtn}
                    onPress={() => handleSelectSize(s)}>
                    <Text style={styles.sizeModalBtnText}>{s.ukuran}</Text>
                    <Text style={styles.sizeModalBtnPrice}>
                      {formatRupiah(price)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      <PaymentModal
        visible={isPaymentVisible}
        total={totalBelanja}
        onClose={() => setIsPaymentVisible(false)}
        onFinish={handleFinishPayment}
      />

      <StrukModal
        visible={isStrukVisible}
        data={lastTransactionData}
        isBazar={true}
        onClose={resetCashier}
        onSendWa={hp => console.log(hp)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F4F7F9'},

  // --- HEADER ---
  headerCard: {
    backgroundColor: '#fff',
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  activeCustomerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FCE4EC',
    justifyContent: 'center',
    alignItems: 'center',
  },
  customerInfoWrapper: {flex: 1, marginLeft: 8},
  customerText: {fontSize: 13, fontWeight: 'bold', color: '#333'},
  customerSubText: {fontSize: 10, color: '#E91E63'},
  btnGantiCustomer: {
    backgroundColor: '#F0F2F5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  btnGantiText: {fontSize: 11, fontWeight: 'bold', color: '#555'},

  newCustomerRowWrapper: {marginBottom: 8},
  newCustomerRowWrapperTablet: {flexDirection: 'row', alignItems: 'center'},
  flex1: {flex: 1},
  flex2: {flex: 2},
  marginRight8: {marginRight: 8, marginBottom: 0},

  inputCompact: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    height: 38,
    paddingHorizontal: 10,
    fontSize: 12,
    color: '#333',
    marginBottom: 8,
  },
  btnSaveNewCustomerCompact: {
    backgroundColor: '#4CAF50',
    width: 38,
    height: 38,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },

  rowInputs: {flexDirection: 'row', gap: 8},
  scanWrapper: {flexDirection: 'row', alignItems: 'center', gap: 5},
  inputScanCompact: {
    flex: 1,
    backgroundColor: '#E3F2FD',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
    borderWidth: 1,
    borderColor: '#2196F3',
    fontSize: 12,
    color: '#333',
  },
  btnScanCompact: {
    backgroundColor: '#2196F3',
    width: 38,
    height: 38,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // --- KATALOG ---
  catalogPane: {
    flex: 1,
    flexDirection: 'column',
  },
  jenisKainWrapper: {
    height: 44,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    backgroundColor: '#fff',
  },
  catalogListWrapper: {
    flex: 1,
  },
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
    elevation: 1,
  },
  catalogSearchInput: {flex: 1, fontSize: 13, color: '#333'},
  catalogLoading: {marginTop: 40},
  catalogListContent: {padding: 8, paddingBottom: 100},
  catalogColumnWrapper: {gap: 10},
  catalogCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 10,
    margin: 5,
    elevation: 2,
    minHeight: 210,
  },
  catalogImageBox: {
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FAFAFA',
    borderRadius: 10,
    marginBottom: 10,
    overflow: 'hidden', // wajib, supaya kelebihan gambar terpotong rapi
  },
  catalogImage: {
    width: '100%',
    height: '150%', // gambar dibuat lebih tinggi dari box
    position: 'absolute',
    top: 0, // dan ditempel ke atas, jadi bagian BAWAH yang terpotong, bukan atas/wajah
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
  catalogSizeRow: {flexDirection: 'row', marginBottom: 6},
  catalogSizeBadge: {
    backgroundColor: '#F0F0F0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catalogSizeText: {fontSize: 11, fontWeight: 'bold', color: '#555'},
  catalogPrice: {fontSize: 15, fontWeight: 'bold', color: '#E91E63'},
  catalogCardFiller: {
    backgroundColor: 'transparent',
    elevation: 0,
  },
  catalogFooterLoading: {marginVertical: 16},
  jenisKainScrollContent: {
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  jenisKainChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    backgroundColor: '#F0F2F5',
  },
  jenisKainChipSpacing: {
    marginRight: 6,
  },
  jenisKainChipActive: {
    backgroundColor: '#00796B',
  },
  jenisKainChipText: {
    fontSize: 11,
    color: '#666',
    fontWeight: 'bold',
  },
  jenisKainChipTextActive: {
    color: '#fff',
  },

  // --- TABLET LAYOUT ---
  tabletRow: {flex: 1, flexDirection: 'row'},
  tabletLeftPane: {
    flex: 7,
    borderRightWidth: 1,
    borderRightColor: '#E0E0E0',
  },
  tabletRightPane: {flex: 3, backgroundColor: '#fff'},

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
    maxWidth: 400,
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
    borderColor: '#E91E63',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    minWidth: 80,
  },
  sizeModalBtnText: {fontSize: 14, fontWeight: 'bold', color: '#E91E63'},
  sizeModalBtnPrice: {fontSize: 10, color: '#666', marginTop: 2},

  // --- KERANJANG PANE ---
  cartPane: {flex: 1},
  cartPaneTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#333',
    padding: 12,
    paddingBottom: 4,
  },
  listContent: {paddingBottom: 10},

  cartItem: {
    flexDirection: 'row',
    padding: 10,
    backgroundColor: '#fff',
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F0F0F0',
    minHeight: 80,
  },
  leftInfo: {flex: 1, justifyContent: 'center', paddingRight: 8},
  rightSection: {
    width: 100,
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  btnTrashTop: {
    padding: 4,
    backgroundColor: '#FFF1F1',
    borderRadius: 4,
    marginBottom: 2,
  },
  itemTotal: {fontWeight: 'bold', color: '#333', fontSize: 13, marginBottom: 5},
  qtyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  qtyControl: {padding: 4},
  qtyText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#333',
    minWidth: 22,
    textAlign: 'center',
  },
  itemTitle: {
    fontWeight: '800',
    fontSize: 12,
    color: '#333',
    lineHeight: 16,
    marginBottom: 4,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 6,
  },
  sizeBadge: {
    backgroundColor: '#F0F0F0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DDD',
  },
  sizeText: {color: '#444', fontSize: 10, fontWeight: 'bold'},
  itemSub: {fontSize: 10, color: '#666', fontWeight: '500'},

  cartFooter: {
    backgroundColor: '#fff',
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
  },
  hematBadge: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 20,
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  hematText: {fontSize: 10, color: '#2E7D32', fontWeight: 'bold'},
  totalLabel: {fontSize: 10, color: '#999', fontWeight: 'bold'},
  totalValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  btnPay: {
    backgroundColor: '#4CAF50',
    height: 50,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  btnDisabled: {backgroundColor: '#CCC'},
  btnPayText: {color: '#fff', fontWeight: 'bold', fontSize: 14},

  // --- FAB & MODAL KERANJANG (HP) ---
  fabCart: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#E91E63',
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
    backgroundColor: '#F4F7F9',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '80%',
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

  emptyContainer: {alignItems: 'center', marginTop: 40},
  emptyText: {marginTop: 10, color: '#AAA', fontSize: 12},
});

export default BazarCashierScreen;
