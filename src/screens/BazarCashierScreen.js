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
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import PaymentModal from '../components/PaymentModal';
import StrukModal from '../components/StrukModal';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SoundPlayer from 'react-native-sound-player';
import {useResponsive} from '../hooks/useResponsive';
import {getHargaEcerAsli} from '../utils/bazarPrice';
import {
  createBazarCustomerApi,
  checkoutBazarApi,
  searchBazarCatalogApi,
  getBazarProductApi,
  getBazarDefaultCustomerApi,
  getBazarFilterOptionsApi,
  getBazarProductImagesApi,
  getBazarPromoDiscountsApi,
  getActivePromosApi,
} from '../api/ApiService';
import Toast from 'react-native-toast-message';
const RETAIL_DOMAIN = 'https://retail.kaosanofficial.com';
import BarcodeScannerModal from '../components/BarcodeScannerModal';

const formatRupiah = val => `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

// Mengembalikan format 62812xxxxxxx, atau null kalau bukan nomor seluler yang valid
const normalizePhone = raw => {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  return /^628\d{8,11}$/.test(digits) ? digits : null;
};

const makeClientToken = () =>
  `${Date.now()}${Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, '0')}`;

const keyOf = barcode => String(barcode).toUpperCase();

const unitDiscount = (harga, disc) => {
  if (!disc) {
    return 0;
  }
  const raw = disc.rp > 0 ? disc.rp : Math.round((harga * disc.persen) / 100);
  return Math.max(0, Math.min(raw, harga));
};

// Promo hadiah: ada minimal belanja tapi tanpa potongan (mis. gantungan kunci)
const isGiftPromo = p =>
  p.pro_mode_barang !== 'DISCOUNT' &&
  p.pro_jenis !== 4 &&
  Number(p.pro_totalrp) > 0 &&
  !(Number(p.pro_disrp) > 0) &&
  !(Number(p.pro_dispersen) > 0);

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
      stok: item.stok,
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
  const totalStok = group.sizes.reduce((sum, s) => sum + (s.stok || 0), 0);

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
          <View style={styles.catalogStokBadge}>
            <Text style={styles.catalogStokText}>Stok {totalStok}</Text>
          </View>
        </View>
        <View>
          <Text style={styles.catalogPrice} numberOfLines={1}>
            {formatRupiah(minPrice)}
          </Text>
          {maxPrice > minPrice && (
            <Text style={styles.catalogPriceMax} numberOfLines={1}>
              s/d {formatRupiah(maxPrice)}
            </Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
});

const BazarCashierScreen = ({navigation, route}) => {
  const {isTablet, width, height} = useResponsive();
  const {userInfo, userToken} = useContext(AuthContext);

  const [cart, setCart] = useState([]);
  const [scanInput, setScanInput] = useState('');
  const [customer, setCustomer] = useState({kode: '-', nama: 'Memuat...'});
  const [isPaymentVisible, setIsPaymentVisible] = useState(false);
  const [isStrukVisible, setIsStrukVisible] = useState(false);
  const [isCartModalVisible, setIsCartModalVisible] = useState(false);
  const [lastTransactionData, setLastTransactionData] = useState(null);
  const [operator, setOperator] = useState('');

  const [newCustomerNama, setNewCustomerNama] = useState('');
  const [customerHp, setCustomerHp] = useState('');
  const [hpError, setHpError] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const hpInputRef = useRef(null);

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

  const [isSubmitting, setIsSubmitting] = useState(false);

  const attemptRef = useRef({signature: '', token: ''});

  const [discountMap, setDiscountMap] = useState({});
  const [promoError, setPromoError] = useState(null);
  const [promoRetry, setPromoRetry] = useState(0);
  const [giftPromos, setGiftPromos] = useState([]);
  const resolvedRef = useRef(new Set());

  const cartBarcodes = useMemo(
    () => Array.from(new Set(cart.map(item => keyOf(item.barcode)))).sort(),
    [cart],
  );

  useEffect(() => {
    const pending = cartBarcodes.filter(b => !resolvedRef.current.has(b));
    if (pending.length === 0) {
      return undefined;
    }
    let active = true;
    const resolvePromo = async () => {
      try {
        const res = await getBazarPromoDiscountsApi(pending, userToken);
        if (!active) {
          return;
        }
        const found = res.data.data || {};
        const fresh = {};
        pending.forEach(b => {
          resolvedRef.current.add(b);
          fresh[b] = found[b] || {persen: 0, rp: 0};
        });
        setDiscountMap(prev => ({...prev, ...fresh}));
        setPromoError(null);
      } catch (error) {
        console.log('Gagal load promo diskon:', {
          status: error.response?.status,
          data: error.response?.data,
          message: error.message,
        });
        if (active) {
          setPromoError(
            error.response
              ? `kode ${error.response.status}`
              : error.message || 'tidak diketahui',
          );
        }
      }
    };
    resolvePromo();
    return () => {
      active = false;
    };
  }, [cartBarcodes, userToken, promoRetry]);

  useEffect(() => {
    setCart(prev => {
      let changed = false;
      const next = prev.map(item => {
        const disc = discountMap[keyOf(item.barcode)];
        const diskonRp = unitDiscount(item.harga, disc);
        if ((item.diskonRp || 0) !== diskonRp) {
          changed = true;
          return {...item, diskonRp, diskonPersen: disc ? disc.persen : 0};
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [discountMap, cartBarcodes]);

  useEffect(() => {
    const loadGiftPromos = async () => {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        '0',
      )}-${String(now.getDate()).padStart(2, '0')}`;
      try {
        const res = await getActivePromosApi({tanggal: today}, userToken);
        setGiftPromos(
          (res.data.data || [])
            .filter(isGiftPromo)
            .map(p => ({...p, pro_judul: String(p.pro_judul || '').trim()})),
        );
      } catch (error) {
        console.log('Gagal load promo hadiah:', error);
      }
    };
    loadGiftPromos();
  }, [userToken]);

  const scanInputRef = useRef(null);
  const catalogReqRef = useRef(0);

  const [modalImages, setModalImages] = useState([]);
  const [imageIndex, setImageIndex] = useState(0);
  const [imageBoxWidth, setImageBoxWidth] = useState(0);
  const activeKodeRef = useRef('');
  const imageListRef = useRef(null);
  const [isViewerVisible, setIsViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [isCameraVisible, setIsCameraVisible] = useState(false);
  const [scanStatus, setScanStatus] = useState(null);

  // --- SET DEFAULT CUSTOMER SESUAI CABANG ---
  useEffect(() => {
    const setDefaultCustomer = async () => {
      if (!userInfo?.cabang) {
        return;
      }
      try {
        const res = await getBazarDefaultCustomerApi(userToken);
        if (res.data.data) {
          setCustomer(res.data.data);
          return;
        }
      } catch (error) {
        console.log('Gagal load customer default:', error);
      }
      setCustomer({
        kode: `${userInfo.cabang}00000`,
        nama: `BAZAR ${userInfo.nama_cabang || userInfo.cabang}`,
      });
    };
    setDefaultCustomer();
  }, [userInfo, userToken]);

  useEffect(() => {
    const loadJenisKain = async () => {
      try {
        const res = await getBazarFilterOptionsApi(userToken, {onlyStock: 1});
        setJenisKainList(['SEMUA', ...(res.data.data.jenisKain || [])]);
      } catch (error) {
        console.log('Gagal load jenis kain:', error);
      }
    };
    loadJenisKain();
  }, [userToken]);

  // --- KATALOG: FETCH DENGAN DEBOUNCE ---
  const fetchCatalog = useCallback(async () => {
    catalogReqRef.current += 1;
    const reqId = catalogReqRef.current;
    setIsCatalogLoading(true);
    try {
      const res = await searchBazarCatalogApi(
        {
          q: catalogQuery,
          jenisKain: activeJenisKain,
          onlyStock: 1,
          offset: 0,
          limit: CATALOG_PAGE_SIZE,
        },
        userToken,
      );
      if (reqId !== catalogReqRef.current) {
        return;
      }
      const data = res.data.data || [];
      setCatalogProducts(data);
      setCatalogHasMore(data.length === CATALOG_PAGE_SIZE);
    } catch (error) {
      console.log('Gagal load katalog:', error);
    } finally {
      if (reqId === catalogReqRef.current) {
        setIsCatalogLoading(false);
      }
    }
  }, [catalogQuery, activeJenisKain, userToken]);

  const loadMoreCatalog = useCallback(async () => {
    if (isCatalogLoadingMore || isCatalogLoading || !catalogHasMore) {
      return;
    }
    const reqId = catalogReqRef.current;
    setIsCatalogLoadingMore(true);
    try {
      const res = await searchBazarCatalogApi(
        {
          q: catalogQuery,
          jenisKain: activeJenisKain,
          onlyStock: 1,
          offset: catalogProducts.length,
          limit: CATALOG_PAGE_SIZE,
        },
        userToken,
      );
      if (reqId !== catalogReqRef.current) {
        return;
      }
      const data = res.data.data || [];
      setCatalogProducts(prev => [...prev, ...data]);
      setCatalogHasMore(data.length === CATALOG_PAGE_SIZE);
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
    userToken,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCatalog();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchCatalog]);

  const playSound = useCallback(type => {
    try {
      const soundName = type === 'success' ? 'beep_success' : 'beep_error';
      SoundPlayer.playSoundFile(soundName, 'mp3');
    } catch (e) {
      console.log('Tidak bisa memutar suara', e);
    }
  }, []);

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

  const handleOpenSizePicker = useCallback(
    async group => {
      activeKodeRef.current = group.kode;
      setActiveGroup(group);
      setImageIndex(0);
      const firstImage = buildCatalogImageUrl(group.gambar_url);
      setModalImages(firstImage ? [firstImage] : []);
      setSizeModalVisible(true);

      try {
        const res = await getBazarProductImagesApi(group.kode, userToken);
        if (activeKodeRef.current !== group.kode) {
          return;
        }
        const urls = (res.data.data || [])
          .map(url => buildCatalogImageUrl(url))
          .filter(Boolean);
        if (urls.length > 0) {
          setModalImages(urls);
        }
      } catch (error) {
        console.log('Gagal load gambar produk:', error);
      }
    },
    [userToken],
  );

  const goToImage = useCallback(
    index => {
      if (index < 0 || index >= modalImages.length) {
        return;
      }
      imageListRef.current?.scrollToIndex({index, animated: true});
      setImageIndex(index);
    },
    [modalImages.length],
  );

  const openViewer = () => {
    if (modalImages.length === 0) {
      return;
    }
    setViewerIndex(imageIndex);
    setIsViewerVisible(true);
  };

  const closeViewer = () => {
    setIsViewerVisible(false);
    setImageIndex(viewerIndex);
    imageListRef.current?.scrollToIndex({index: viewerIndex, animated: false});
  };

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
        stok: sizeItem.stok,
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
    (sum, item) => sum + (item.harga - (item.diskonRp || 0)) * item.qty,
    0,
  );

  const reachedGifts = giftPromos.filter(
    p => totalBelanja >= Number(p.pro_totalrp),
  );
  const nextGift = giftPromos
    .filter(p => totalBelanja > 0 && totalBelanja < Number(p.pro_totalrp))
    .sort((a, b) => Number(a.pro_totalrp) - Number(b.pro_totalrp))[0];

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

  const addByBarcode = useCallback(
    async (rawInput, fromCamera = false) => {
      let qty = 1;
      let barcode = String(rawInput || '')
        .trim()
        .toUpperCase();

      if (barcode.includes('*')) {
        const parts = barcode.split('*');
        qty = parseFloat(parts[0]) || 1;
        barcode = parts[1];
      }
      if (!barcode) {
        return;
      }

      try {
        const res = await getBazarProductApi(barcode, userToken);
        const product = res.data.data;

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

        if (fromCamera) {
          setScanStatus({
            ok: true,
            text: `${product.nama} (${product.ukuran})`,
          });
        }
      } catch (error) {
        playSound('error');
        Vibration.vibrate([0, 500]);
        const notFound = error.response?.status === 404;
        const message = notFound
          ? 'Barang tidak ditemukan'
          : 'Tidak bisa menghubungi server. Coba scan ulang.';
        if (fromCamera) {
          setScanStatus({ok: false, text: message});
        } else {
          Alert.alert(notFound ? 'Gagal' : 'Koneksi Bermasalah', message);
        }
      }
    },
    [userToken, processAddToCart, playSound],
  );

  const handleScan = async () => {
    if (!scanInput) {
      return;
    }
    const rawInput = scanInput;
    setScanInput('');
    await addByBarcode(rawInput);
    setTimeout(() => scanInputRef.current?.focus(), 100);
  };

  const handleCameraScanned = useCallback(
    code => addByBarcode(code, true),
    [addByBarcode],
  );

  const openCamera = () => {
    setScanStatus(null);
    setIsCameraVisible(true);
  };

  const closeCamera = () => {
    setIsCameraVisible(false);
    setTimeout(() => scanInputRef.current?.focus(), 100);
  };

  const saveNewCustomer = async () => {
    setIsSavingCustomer(true);
    try {
      const response = await createBazarCustomerApi(
        newCustomerNama.trim(),
        customerHp.trim(),
        userInfo.cabang,
        userToken,
      );
      const newCustomer = response.data.data;
      setCustomer({kode: newCustomer.cus_kode, nama: newCustomer.cus_nama});
      setNewCustomerNama('');
      return true;
    } catch (error) {
      Alert.alert(
        'Gagal',
        error.response?.data?.message || 'Gagal menyimpan pelanggan.',
      );
      return false;
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const handleSubmitNewCustomer = async () => {
    if (!newCustomerNama.trim()) {
      return Alert.alert(
        'Perhatian',
        'Isi nama untuk menyimpannya sebagai pelanggan baru. Kalau tidak perlu, cukup isi No. HP lalu lanjut pembayaran.',
      );
    }
    if (!normalizePhone(customerHp)) {
      setHpError(true);
      return Alert.alert(
        'Perhatian',
        'No. HP tidak valid. Contoh yang benar: 0812xxxxxxx.',
      );
    }
    const saved = await saveNewCustomer();
    if (saved) {
      Toast.show({
        type: 'success',
        text1: 'Berhasil',
        text2: 'Pelanggan baru tersimpan dan langsung dipilih.',
      });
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
    setCustomerHp('');
    setNewCustomerNama('');
    setHpError(false);
    setCart([]);
    fetchCatalog();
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
    if (isSubmitting) {
      return;
    }
    if (!operator.trim()) {
      return Alert.alert('Perhatian', 'Nama/ID Operator harus diisi!');
    }
    const kodeKasir = userInfo?.user_kodekasir || '000';

    const signature = JSON.stringify([
      customer.kode,
      paymentData.cash,
      paymentData.card,
      paymentData.voucher,
      paymentData.bank_card,
      cart.map(i => [i.barcode, i.qty, i.harga, i.diskonRp || 0]),
    ]);
    if (attemptRef.current.signature !== signature) {
      attemptRef.current = {signature, token: makeClientToken()};
    }

    setIsSubmitting(true);
    try {
      const header = {
        so_customer: customer.kode,
        cus_nama: customer.nama,
        so_total: totalBelanja,
        so_hemat: totalHemat,
        so_bayar: paymentData.bayar,
        so_cash: paymentData.cash,
        so_card: paymentData.card,
        so_voucher: paymentData.voucher,
        so_kembali: paymentData.kembali,
        so_bank_card: paymentData.bank_card,
        so_bank_name: paymentData.bank_name,
        so_user_kasir: kodeKasir,
        so_hp: normalizePhone(customerHp) || '',
        so_user_nama: operator.trim(),
      };

      const response = await checkoutBazarApi(
        {
          clientToken: attemptRef.current.token,
          kodeKasir,
          cabang: userInfo.cabang,
          header,
          details: cart.map(item => ({
            barcode: item.barcode,
            ukuran: item.ukuran || '',
            qty: item.qty,
            harga: item.harga,
            diskonRp: item.diskonRp || 0,
          })),
        },
        userToken,
      );

      const {nomor, tanggal} = response.data.data;
      const savedHeader = {...header, so_nomor: nomor, so_tanggal: tanggal};

      attemptRef.current = {signature: '', token: ''};
      setLastTransactionData({
        header: savedHeader,
        details: cart.map(item => ({
          ...item,
          diskon: item.diskonRp || 0,
        })),
      });
      setIsPaymentVisible(false);
      setIsCartModalVisible(false);
      setIsStrukVisible(true);
      Vibration.vibrate(200);
    } catch (error) {
      if (error.response?.status === 409) {
        resolvedRef.current.clear();
        setPromoRetry(n => n + 1);
        setIsPaymentVisible(false);
        Alert.alert(
          'Promo Berubah',
          error.response.data?.message ||
            'Promo berubah. Cek total keranjang lalu ulangi pembayaran.',
        );
        return;
      }
      Alert.alert(
        'Transaksi Belum Tersimpan',
        error.response?.data?.message ||
          'Koneksi bermasalah. Tekan Konfirmasi Pembayaran lagi untuk mencoba ulang (nota tidak akan tercatat dobel).',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const subTotalEcer = cart.reduce(
    (sum, item) => sum + getHargaEcerAsli(item) * item.qty,
    0,
  );
  const grandTotal = totalBelanja;
  const totalHemat = subTotalEcer - grandTotal;

  // --- ITEM KERANJANG (panel kanan / modal) ---
  const renderCartItem = ({item}) => {
    const hargaEcer = getHargaEcerAsli(item);
    const diskon = item.diskonRp || 0;
    const netto = item.harga - diskon;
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
          {diskon > 0 && (
            <Text style={styles.itemPromo}>
              Promo{' '}
              {item.diskonPersen > 0
                ? `${item.diskonPersen}%`
                : formatRupiah(diskon)}
              : {formatRupiah(netto)}/pcs
            </Text>
          )}
        </View>

        <View style={styles.rightSection}>
          <TouchableOpacity
            onPress={() => removeItem(item.barcode)}
            style={styles.btnTrashTop}>
            <Icon name="trash-2" size={14} color="#FF5252" />
          </TouchableOpacity>

          <Text style={styles.itemTotal}>{formatRupiah(item.qty * netto)}</Text>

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
        <View
          style={[
            isTablet ? styles.flex1 : styles.fullWidth,
            isTablet && styles.marginRight8,
          ]}>
          <TextInput
            style={styles.inputCompact}
            placeholder="Nama pelanggan (opsional)"
            value={newCustomerNama}
            onChangeText={setNewCustomerNama}
          />
        </View>
        <View
          style={[
            isTablet ? styles.flex1 : styles.fullWidth,
            isTablet && styles.marginRight8,
          ]}>
          <TextInput
            ref={hpInputRef}
            style={[styles.inputCompact, hpError && styles.inputCompactError]}
            placeholder="No. HP pelanggan (wajib)"
            value={customerHp}
            onChangeText={text => {
              setCustomerHp(text);
              setHpError(false);
            }}
            keyboardType="phone-pad"
          />
        </View>
        <TouchableOpacity
          style={[
            styles.btnSaveNewCustomerCompact,
            !isTablet && styles.btnSaveNewCustomerFull,
            (isSavingCustomer || !newCustomerNama.trim()) && styles.btnDisabled,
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

      <View style={[styles.rowInputs, !isTablet && styles.rowInputsPhone]}>
        <View style={isTablet ? styles.flex1 : styles.fullWidth}>
          <TextInput
            style={[
              styles.inputCompact,
              !isTablet && styles.inputOperatorPhone,
            ]}
            placeholder="Operator..."
            value={operator}
            onChangeText={handleOperatorChange}
          />
        </View>
        <View style={isTablet ? styles.flex2 : styles.fullWidth}>
          <View style={styles.scanWrapper}>
            <TextInput
              ref={scanInputRef}
              style={[
                styles.inputScanCompact,
                !isTablet && styles.inputScanPhone,
              ]}
              placeholder="Scan Barcode / Qty*Barcode"
              value={scanInput}
              onChangeText={setScanInput}
              onSubmitEditing={handleScan}
              showSoftInputOnFocus={false}
            />
            <TouchableOpacity
              style={[styles.btnScanCompact, !isTablet && styles.btnScanPhone]}
              onPress={handleScan}>
              <Icon name="maximize" size={isTablet ? 16 : 26} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.btnCameraCompact,
                !isTablet && styles.btnScanPhone,
              ]}
              onPress={openCamera}>
              <Icon name="camera" size={isTablet ? 16 : 26} color="#fff" />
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

  const handleProceedToPayment = async () => {
    if (cart.length === 0 || isSavingCustomer) {
      return;
    }
    if (!normalizePhone(customerHp)) {
      setHpError(true);
      setIsCartModalVisible(false);
      Alert.alert(
        'No. HP Wajib Diisi',
        'Isi nomor HP pelanggan yang valid (contoh 0812xxxxxxx) sebelum pembayaran, supaya struk bisa dikirim ke WhatsApp.',
        [
          {
            text: 'OK',
            onPress: () => setTimeout(() => hpInputRef.current?.focus(), 200),
          },
        ],
      );
      return;
    }

    // Nama sudah diketik tapi belum disimpan: simpan dulu agar tidak hilang
    if (newCustomerNama.trim()) {
      const saved = await saveNewCustomer();
      if (!saved) {
        return;
      }
    }

    const openPayment = () => {
      setIsCartModalVisible(false);
      setIsPaymentVisible(true);
    };

    if (reachedGifts.length > 0) {
      Alert.alert(
        'Pengingat Hadiah',
        `${reachedGifts
          .map(p => `• ${p.pro_judul}`)
          .join('\n')}\n\nSerahkan ke pelanggan sebelum transaksi selesai.`,
        [
          {text: 'Batal', style: 'cancel'},
          {text: 'Lanjut Bayar', onPress: openPayment},
        ],
      );
      return;
    }
    openPayment();
  };

  // --- KERANJANG (panel tablet / isi modal HP) ---
  const cartPane = (
    <View style={styles.cartPane}>
      <Text style={styles.cartPaneTitle}>Keranjang ({cart.length})</Text>
      {promoError && (
        <TouchableOpacity
          style={styles.promoWarn}
          onPress={() => setPromoRetry(n => n + 1)}>
          <Icon name="alert-triangle" size={14} color="#E65100" />
          <Text style={styles.promoWarnText}>
            Promo gagal dimuat ({promoError}), diskon belum diterapkan. Ketuk
            untuk muat ulang.
          </Text>
        </TouchableOpacity>
      )}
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
        {reachedGifts.map(p => (
          <View key={p.pro_nomor} style={styles.giftBanner}>
            <Icon name="gift" size={14} color="#E65100" />
            <Text style={styles.giftText}>{p.pro_judul}</Text>
          </View>
        ))}
        {nextGift && (
          <Text style={styles.giftHint}>
            Belanja {formatRupiah(Number(nextGift.pro_totalrp) - totalBelanja)}{' '}
            lagi: {nextGift.pro_judul}
          </Text>
        )}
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
          onPress={handleProceedToPayment}
          disabled={cart.length === 0}>
          <Text style={styles.btnPayText}>LANJUT PEMBAYARAN</Text>
          <Icon name="arrow-right" size={18} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );

  const imageBoxHeight = Math.round(height * (isTablet ? 0.5 : 0.42));
  const imageBoxStyle = {height: imageBoxHeight};
  const slideImageStyle = {width: imageBoxWidth, height: imageBoxHeight};
  const viewerSlideStyle = {width, height};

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
          <View
            style={[
              styles.sizeModalContent,
              isTablet && styles.sizeModalContentTablet,
            ]}>
            <View style={styles.sizeModalHeader}>
              <Text style={styles.sizeModalTitle} numberOfLines={2}>
                {activeGroup?.nama}
              </Text>
              <TouchableOpacity onPress={() => setSizeModalVisible(false)}>
                <Icon name="x" size={22} color="#333" />
              </TouchableOpacity>
            </View>

            <View
              style={[styles.sizeModalImageBox, imageBoxStyle]}
              onLayout={e => setImageBoxWidth(e.nativeEvent.layout.width)}>
              {modalImages.length > 0 && imageBoxWidth > 0 ? (
                <FlatList
                  ref={imageListRef}
                  scrollEnabled={modalImages.length > 1}
                  nestedScrollEnabled={true}
                  data={modalImages}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  style={styles.sizeModalImageList}
                  keyExtractor={(url, idx) => `${idx}-${url}`}
                  getItemLayout={(_, index) => ({
                    length: imageBoxWidth,
                    offset: imageBoxWidth * index,
                    index,
                  })}
                  onMomentumScrollEnd={e =>
                    setImageIndex(
                      Math.round(e.nativeEvent.contentOffset.x / imageBoxWidth),
                    )
                  }
                  renderItem={({item}) => (
                    <TouchableOpacity activeOpacity={1} onPress={openViewer}>
                      <Image
                        source={{uri: item}}
                        style={slideImageStyle}
                        resizeMode="contain"
                        resizeMethod="resize"
                      />
                    </TouchableOpacity>
                  )}
                />
              ) : (
                <Icon name="image" size={48} color="#D0D0D0" />
              )}
              {modalImages.length > 1 && (
                <>
                  {imageIndex > 0 && (
                    <TouchableOpacity
                      style={[styles.sizeModalArrow, styles.sizeModalArrowLeft]}
                      onPress={() => goToImage(imageIndex - 1)}>
                      <Icon name="chevron-left" size={22} color="#fff" />
                    </TouchableOpacity>
                  )}
                  {imageIndex < modalImages.length - 1 && (
                    <TouchableOpacity
                      style={[
                        styles.sizeModalArrow,
                        styles.sizeModalArrowRight,
                      ]}
                      onPress={() => goToImage(imageIndex + 1)}>
                      <Icon name="chevron-right" size={22} color="#fff" />
                    </TouchableOpacity>
                  )}
                  <View style={styles.sizeModalCounter}>
                    <Text style={styles.sizeModalCounterText}>
                      {imageIndex + 1}/{modalImages.length}
                    </Text>
                  </View>
                  <View style={styles.sizeModalDots}>
                    {modalImages.map((url, idx) => (
                      <View
                        key={`${idx}-${url}`}
                        style={[
                          styles.sizeModalDot,
                          idx === imageIndex && styles.sizeModalDotActive,
                        ]}
                      />
                    ))}
                  </View>
                </>
              )}
            </View>

            <Text style={styles.sizeModalLabel}>Pilih Ukuran</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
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
                      <Text style={styles.sizeModalBtnStok}>
                        Stok: {s.stok}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          <Modal
            visible={isViewerVisible}
            animationType="fade"
            statusBarTranslucent={true}
            onRequestClose={closeViewer}>
            <View style={styles.viewerContainer}>
              <FlatList
                data={modalImages}
                horizontal
                pagingEnabled
                initialScrollIndex={viewerIndex}
                showsHorizontalScrollIndicator={false}
                keyExtractor={(url, idx) => `v-${idx}-${url}`}
                getItemLayout={(_, index) => ({
                  length: width,
                  offset: width * index,
                  index,
                })}
                onMomentumScrollEnd={e =>
                  setViewerIndex(
                    Math.round(e.nativeEvent.contentOffset.x / width),
                  )
                }
                renderItem={({item}) => (
                  <ScrollView
                    style={viewerSlideStyle}
                    maximumZoomScale={3}
                    minimumZoomScale={1}
                    centerContent={true}
                    showsHorizontalScrollIndicator={false}
                    showsVerticalScrollIndicator={false}>
                    <Image
                      source={{uri: item}}
                      style={viewerSlideStyle}
                      resizeMode="contain"
                      resizeMethod="resize"
                    />
                  </ScrollView>
                )}
              />

              <TouchableOpacity
                style={styles.viewerClose}
                onPress={closeViewer}>
                <Icon name="x" size={24} color="#fff" />
              </TouchableOpacity>

              {modalImages.length > 1 && (
                <View style={styles.viewerCounter}>
                  <Text style={styles.viewerCounterText}>
                    {viewerIndex + 1}/{modalImages.length}
                  </Text>
                </View>
              )}
            </View>
          </Modal>
        </View>
      </Modal>

      <PaymentModal
        visible={isPaymentVisible}
        total={totalBelanja}
        onClose={() => setIsPaymentVisible(false)}
        onFinish={handleFinishPayment}
        isSubmitting={isSubmitting}
      />

      <StrukModal
        visible={isStrukVisible}
        data={lastTransactionData}
        isBazar={true}
        defaultHp={normalizePhone(customerHp)?.slice(2) || ''}
        onClose={resetCashier}
        onSendWa={hp => console.log(hp)}
      />

      <BarcodeScannerModal
        visible={isCameraVisible}
        onClose={closeCamera}
        onScanned={handleCameraScanned}
        status={scanStatus}
        cartCount={cart.length}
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
  catalogSizeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  catalogStokBadge: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catalogStokText: {fontSize: 11, fontWeight: 'bold', color: '#2E7D32'},
  sizeModalBtnStok: {
    fontSize: 10,
    color: '#2E7D32',
    marginTop: 2,
    fontWeight: 'bold',
  },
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
    padding: 12,
  },
  sizeModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    width: '100%',
    maxWidth: 480,
    maxHeight: '94%',
  },
  sizeModalContentTablet: {maxWidth: 760},
  sizeModalImageBox: {
    width: '100%',
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    marginBottom: 12,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  sizeModalImageList: {width: '100%'},
  sizeModalDots: {
    position: 'absolute',
    bottom: 8,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  sizeModalDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  sizeModalDotActive: {backgroundColor: '#E91E63'},
  sizeModalImage: {width: '100%', height: '100%'},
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

  sizeModalArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sizeModalArrowLeft: {left: 8},
  sizeModalArrowRight: {right: 8},
  sizeModalCounter: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  sizeModalCounterText: {color: '#fff', fontSize: 11, fontWeight: 'bold'},
  viewerContainer: {flex: 1, backgroundColor: '#000'},
  viewerClose: {
    position: 'absolute',
    top: 40,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewerCounter: {
    position: 'absolute',
    top: 48,
    left: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  viewerCounterText: {color: '#fff', fontSize: 12, fontWeight: 'bold'},
  catalogPriceMax: {fontSize: 11, fontWeight: '600', color: '#999'},
  btnCameraCompact: {
    backgroundColor: '#E91E63',
    width: 38,
    height: 38,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inputCompactError: {borderColor: '#D32F2F', backgroundColor: '#FFF5F5'},

  itemPromo: {fontSize: 10, color: '#2E7D32', fontWeight: 'bold'},
  giftBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF3E0',
    borderWidth: 1,
    borderColor: '#FFB74D',
    borderRadius: 8,
    padding: 8,
    marginBottom: 6,
  },
  giftText: {flex: 1, fontSize: 12, fontWeight: 'bold', color: '#E65100'},
  giftHint: {fontSize: 11, color: '#777', marginBottom: 6},
  promoWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF3E0',
    marginHorizontal: 10,
    marginBottom: 6,
    padding: 8,
    borderRadius: 8,
  },
  promoWarnText: {flex: 1, fontSize: 11, color: '#E65100'},

  fullWidth: {width: '100%'},
  btnSaveNewCustomerFull: {
    width: '100%',
    height: 40,
    flexDirection: 'row',
    marginBottom: 8,
  },
  rowInputsPhone: {flexDirection: 'column', gap: 0},
  inputOperatorPhone: {height: 50, fontSize: 16, paddingHorizontal: 14},
  inputScanPhone: {height: 56, fontSize: 16, paddingHorizontal: 14},
  btnScanPhone: {width: 56, height: 56, borderRadius: 10},
});

export default BazarCashierScreen;
