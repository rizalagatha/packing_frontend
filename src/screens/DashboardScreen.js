import React, {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  useEffect, // Jangan lupa import useEffect
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Animated,
  TouchableWithoutFeedback,
  Modal,
  ActivityIndicator,
  FlatList,
  ToastAndroid,
  Alert,
  TextInput,
  Platform,
} from 'react-native';
import {AuthContext} from '../context/AuthContext';
import Icon from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import ManagementDashboardScreen from './ManagementDashboardScreen';
import LostOrderWidget from '../components/LostOrderWidget';
import BukuTamuWidget from '../components/BukuTamuWidget';
// Import API yang dibutuhkan untuk otorisasi
import {
  getPendingAuthorizationApi,
  processAuthorizationApi,
  checkMintaBahanUnapprovedApi, // <-- BARU
} from '../api/ApiService';
import {useFocusEffect} from '@react-navigation/native';
import {useResponsive} from '../hooks/useResponsive';

// --- Helper Format Rupiah (Copy dari ManagementDashboardScreen jika belum ada global helper) ---
const formatRupiah = angka => {
  const numberValue = Number(angka);
  if (isNaN(numberValue)) {
    return 'Rp 0';
  }
  const roundedValue = Math.round(numberValue);
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(roundedValue);
};

const STATUS_BAR_H =
  Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 44;

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 11) {
    return 'Selamat pagi,';
  }
  if (h < 15) {
    return 'Selamat siang,';
  }
  if (h < 18) {
    return 'Selamat sore,';
  }
  return 'Selamat malam,';
};

// --- KOMPONEN TERPISAH (Copy dari ManagementDashboardScreen) ---
// 1. Item Request Satuan
const AuthItem = React.memo(
  ({item, onProcess, processingId}) => {
    const isProcessing = processingId === item.o_nomor;

    return (
      <View style={styles.authItemCard}>
        {/* HEADER: Jenis & Tanggal */}
        <View style={styles.authHeaderRow}>
          <View style={styles.authBadgeType}>
            <Text style={styles.authBadgeText}>{item.o_jenis}</Text>
          </View>
          <Text style={styles.authTimeText}>
            {new Date(item.o_created).toLocaleString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
              day: 'numeric',
              month: 'short',
            })}
          </Text>
        </View>

        {/* CONTENT UTAMA */}
        <View style={styles.authContent}>
          {item.o_transaksi ? (
            <View style={styles.authInfoRow}>
              <Icon
                name="file-text"
                size={12}
                color="#555"
                style={styles.authInfoIcon}
              />
              <Text style={styles.authTrxText}>{item.o_transaksi}</Text>
            </View>
          ) : null}

          {item.o_barcode && item.o_barcode !== '' ? (
            <View style={styles.authInfoRow}>
              <Icon
                name="maximize"
                size={12}
                color="#555"
                style={styles.authInfoIcon}
              />
              <Text style={styles.authBarcodeText}>{item.o_barcode}</Text>
            </View>
          ) : null}

          {item.o_nominal > 0 && (
            <Text style={styles.authNominalText}>
              Nominal: {formatRupiah(item.o_nominal)}
            </Text>
          )}

          <View style={styles.infoBox}>
            <Text style={styles.authDescText}>{item.o_ket}</Text>
          </View>

          <Text style={styles.authRequester}>Req by: {item.o_requester}</Text>
        </View>

        <View style={styles.authActionRow}>
          <TouchableOpacity
            style={[styles.btnAuthAction, styles.btnReject]}
            onPress={() => onProcess(item, 'REJECT')}
            disabled={!!processingId}>
            <Text style={styles.btnRejectText}>TOLAK</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btnAuthAction, styles.btnApprove]}
            onPress={() => onProcess(item, 'APPROVE')}
            disabled={!!processingId}>
            {isProcessing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.btnApproveText}>SETUJUI</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.processingId === nextProps.processingId &&
      prevProps.item === nextProps.item
    );
  },
);

// 2. Group Cabang (Accordion) - Disederhanakan untuk User Toko karena biasanya hanya 1 cabang
// Tapi tetap pakai struktur yang sama agar konsisten
const BranchGroup = React.memo(
  ({item, expandedBranch, onToggle, onProcess, processingId}) => {
    const isExpanded = expandedBranch === item.branch;
    const count = item.data.length;

    return (
      <View style={styles.branchGroupContainer}>
        <TouchableOpacity
          style={[styles.branchHeader, isExpanded && styles.branchHeaderActive]}
          onPress={() => onToggle(item.branch)}
          activeOpacity={0.7}>
          <View style={styles.branchHeaderLeft}>
            <View style={styles.branchIconBg}>
              <Icon name="map-pin" size={16} color="#fff" />
            </View>
            <Text style={styles.branchTitle}>CABANG {item.branch}</Text>
          </View>

          <View style={styles.branchHeaderRight}>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{count}</Text>
            </View>
            <Icon
              name={isExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color="#666"
              style={styles.chevronIcon}
            />
          </View>
        </TouchableOpacity>

        {isExpanded && (
          <View style={styles.branchContent}>
            {item.data.map(request => (
              <AuthItem
                key={request.o_nomor}
                item={request}
                onProcess={onProcess}
                processingId={processingId}
              />
            ))}
          </View>
        )}
      </View>
    );
  },
);

// --- BOUNCY BUTTON ---
const BouncyButton = ({onPress, children, style}) => {
  const scaleValue = useRef(new Animated.Value(1)).current;
  const onPressIn = () =>
    Animated.spring(scaleValue, {toValue: 0.96, useNativeDriver: true}).start();
  const onPressOut = () =>
    Animated.spring(scaleValue, {
      toValue: 1,
      friction: 3,
      tension: 40,
      useNativeDriver: true,
    }).start();

  return (
    <TouchableWithoutFeedback
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={onPress}>
      <Animated.View style={[style, {transform: [{scale: scaleValue}]}]}>
        {children}
      </Animated.View>
    </TouchableWithoutFeedback>
  );
};

// --- QUICK ACCESS ITEM (NEW) ---
const QuickAccessItem = ({item, isTablet}) => (
  <BouncyButton
    style={[
      styles.quickItemContainer,
      isTablet && styles.quickItemContainerTablet,
    ]}
    onPress={item.onPress}>
    <View
      style={[
        styles.quickIconBox,
        isTablet && styles.quickIconBoxTablet,
        {backgroundColor: item.bgColor || '#E3F2FD'},
      ]}>
      <Icon
        name={item.iconName}
        size={isTablet ? 30 : 22}
        color={item.iconColor || '#1565C0'}
      />
    </View>
    <Text
      style={[styles.quickTitle, isTablet && styles.quickTitleTablet]}
      numberOfLines={2}>
      {item.title}
    </Text>
  </BouncyButton>
);

// --- MENU ITEM CARD (LIST STYLE) ---
const MenuItem = ({item, isGrid}) => (
  <BouncyButton
    style={[styles.menuItemContainer, isGrid && styles.menuItemContainerGrid]}
    onPress={item.onPress}>
    <View
      style={[styles.iconBox, {backgroundColor: item.bgColor || '#FFEBEE'}]}>
      <Icon
        name={item.iconName}
        size={24}
        color={item.iconColor || '#D32F2F'}
      />
    </View>
    <View style={styles.menuTextContainer}>
      <Text style={styles.menuTitle}>{item.title}</Text>
      <Text style={styles.menuDesc}>{item.desc || 'Akses fitur ini'}</Text>
    </View>
    {item.badgeCount > 0 && (
      <View style={styles.menuBadge}>
        <Text style={styles.menuBadgeText}>{item.badgeCount}</Text>
      </View>
    )}
    <Icon name="chevron-right" size={20} color="#B0BEC5" />
  </BouncyButton>
);

const DashboardScreen = ({navigation}) => {
  const {logout, userInfo, userToken} = useContext(AuthContext);
  const {width, isTablet} = useResponsive();

  // --- STATE OTORISASI --- (tetap sama persis, tidak berubah)
  const [otorisasiVisible, setOtorisasiVisible] = useState(false);
  const [authList, setAuthList] = useState([]);
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [processingAuth, setProcessingAuth] = useState(null);
  const [expandedBranch, setExpandedBranch] = useState(null);
  const [isLostOrderVisible, setIsLostOrderVisible] = useState(false);
  const [isBukuTamuVisible, setIsBukuTamuVisible] = useState(false);

  const [mintaBahanPendingCount, setMintaBahanPendingCount] = useState(0);

  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const isSpecialUser = useMemo(() => {
    if (!userInfo || !userInfo.nama || !userInfo.cabang) {
      return false;
    }
    const userBranch = userInfo.cabang;
    const userName = userInfo.nama.toUpperCase();
    if (userBranch !== 'KDC') {
      return false;
    }
    const allowedNames = ['DARUL', 'HARIS', 'ESTU', 'RIO', 'SETYO', 'ADMIN'];
    return allowedNames.some(name => userName.includes(name));
  }, [userInfo]);

  const isBazarUser = useMemo(() => {
    const branch = userInfo?.cabang;

    // User dianggap user bazar jika:
    // 1. Kode cabangnya dimulai dengan huruf 'B' (B01, B02, dst)
    // 2. Kode cabangnya adalah 'KDB'
    return branch?.startsWith('B') || branch === 'KDB';
  }, [userInfo]);

  // Toko reguler: cabang berawalan K, ditambah SL1 (diperlakukan seperti toko)
  const isStoreBranch = useMemo(() => {
    const branch = userInfo?.cabang;
    return !!branch && (branch.startsWith('K') || branch === 'SL1');
  }, [userInfo]);

  const scrollY = useRef(new Animated.Value(0)).current;
  const [isCompact, setIsCompact] = useState(false);
  const [menuQuery, setMenuQuery] = useState('');

  const handleScroll = useMemo(
    () =>
      Animated.event([{nativeEvent: {contentOffset: {y: scrollY}}}], {
        useNativeDriver: true,
        listener: e => {
          const compact = e.nativeEvent.contentOffset.y > 80;
          setIsCompact(prev => (prev === compact ? prev : compact));
        },
      }),
    [scrollY],
  );

  // User stok opname: kode berawalan SO (SO1, dst). Hanya boleh menu Stok Opname.
  const isSoUser = useMemo(
    () => !!userInfo?.kode && userInfo.kode.toUpperCase().startsWith('SO'),
    [userInfo],
  );

  useLayoutEffect(() => {
    navigation.setOptions({headerShown: false});
  }, [navigation]);

  // --- LOGIC FETCH OTORISASI ---
  const fetchPendingAuth = useCallback(async () => {
    setLoadingAuth(true);
    try {
      const res = await getPendingAuthorizationApi(userToken);
      if (isMounted.current) {
        setAuthList(res.data.data || []);
      }
    } catch (error) {
      console.log('Err Auth:', error);
      // Optional: Alert error jika perlu
    } finally {
      if (isMounted.current) {
        setLoadingAuth(false);
      }
    }
  }, [userToken]);

  const fetchMintaBahanPending = useCallback(async () => {
    if (userInfo?.kode?.toUpperCase() !== 'ANTA') {
      return;
    }
    try {
      const res = await checkMintaBahanUnapprovedApi(userToken);
      if (isMounted.current) {
        setMintaBahanPendingCount(res.data.data?.count || 0);
      }
    } catch (error) {
      console.log('Err MintaBahan Pending:', error);
    }
  }, [userToken, userInfo?.kode]);

  useFocusEffect(
    useCallback(() => {
      fetchMintaBahanPending();
    }, [fetchMintaBahanPending]),
  );

  // --- LOGIC GROUPING & PROCESS ---
  const groupedAuthList = useMemo(() => {
    if (!authList.length) {
      return [];
    }
    const groups = {};
    authList.forEach(item => {
      const cab = item.o_cab || 'LAINNYA';
      if (!groups[cab]) {
        groups[cab] = [];
      }
      groups[cab].push(item);
    });
    return Object.keys(groups)
      .sort()
      .map(key => ({
        branch: key,
        data: groups[key],
      }));
  }, [authList]);

  const toggleBranch = useCallback(branchCode => {
    setExpandedBranch(prev => (prev === branchCode ? null : branchCode));
  }, []);

  const handleProcessAuth = useCallback(
    async (item, action) => {
      setProcessingAuth(item.o_nomor);
      try {
        await processAuthorizationApi(item.o_nomor, action, userToken);
        ToastAndroid.show(
          `Berhasil di-${action === 'APPROVE' ? 'setujui' : 'tolak'}`,
          ToastAndroid.SHORT,
        );
        setAuthList(prev => prev.filter(req => req.o_nomor !== item.o_nomor));
      } catch (error) {
        Alert.alert(
          'Gagal',
          error.response?.data?.message || 'Gagal memproses',
        );
      } finally {
        if (isMounted.current) {
          setProcessingAuth(null);
        }
      }
    },
    [userToken],
  );

  const renderAuthItem = useCallback(
    ({item}) => (
      <BranchGroup
        item={item}
        expandedBranch={expandedBranch}
        onToggle={toggleBranch}
        onProcess={handleProcessAuth}
        processingId={processingAuth}
      />
    ),
    [expandedBranch, processingAuth, toggleBranch, handleProcessAuth],
  );

  const usernameMaxWidthStyle = {maxWidth: width * (isTablet ? 0.5 : 0.7)};

  if (isSpecialUser) {
    return <ManagementDashboardScreen navigation={navigation} />;
  }

  // --- DATA MENU ---
  const allMenus = [
    // BAZAR / PAMERAN (KHUSUS USER KODE B)
    {
      group: 'Bazar / Pameran',
      title: 'Kasir Bazar',
      desc: 'Transaksi penjualan pameran',
      iconName: 'monitor', // Icon seperti mesin kasir
      iconColor: '#E91E63', // Pinkish Red
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('BazarCashier'),
      allowed: isBazarUser,
    },
    // {
    //   group: 'Bazar / Pameran',
    //   title: 'Sinkronisasi',
    //   desc: 'Download harga & Upload nota',
    //   iconName: 'refresh-cw',
    //   iconColor: '#E91E63',
    //   bgColor: '#FCE4EC',
    //   onPress: () => navigation.navigate('BazarSync'),
    //   allowed: isBazarUser,
    // },
    {
      group: 'Bazar / Pameran',
      title: 'Produk & Harga',
      desc: 'Lihat katalog produk bazar',
      iconName: 'tag',
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('BazarProductList'),
      allowed: isBazarUser,
    },
    {
      group: 'Bazar / Pameran',
      title: 'Daftar Pelanggan',
      desc: 'Cek & cari data customer',
      iconName: 'users',
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('BazarCustomerList'),
      allowed: isBazarUser,
    },
    {
      group: 'Bazar / Pameran',
      title: 'Koreksi Stok Bazar',
      desc: 'Penyesuaian stok fisik pameran',
      iconName: 'edit', // Menggunakan icon edit agar beda dengan Kasir
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('BazarOpname'),
      allowed: isBazarUser,
    },
    {
      group: 'Bazar / Pameran',
      title: 'Riwayat Penjualan',
      desc: 'Riwayat nota transaksi bazar',
      iconName: 'file-text',
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('BazarSalesHistory'),
      allowed: isBazarUser,
    },
    {
      group: 'Bazar / Pameran',
      title: 'Buku Tamu',
      desc: 'Catat pengunjung pameran',
      iconName: 'book-open',
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('BukuTamuBrowse'),
      allowed: isBazarUser,
    },
    {
      group: 'Bazar / Pameran',
      title: 'Tautkan WA Bazar',
      desc: 'Nomor WA pengirim struk (semua device)',
      iconName: 'message-circle',
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('LinkWhatsapp'),
      allowed: isBazarUser,
    },
    {
      group: 'Bazar / Pameran',
      title: 'Riwayat Kirim WA',
      desc: 'Struk terkirim / gagal',
      iconName: 'list',
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('WhatsappLog'),
      allowed: isBazarUser,
    },
    // GUDANG
    {
      group: 'Gudang',
      title: 'Packing',
      desc: 'Scan barang keluar',
      iconName: 'box',
      iconColor: '#1976D2',
      bgColor: '#E3F2FD',
      onPress: () => navigation.navigate('Packing'),
      allowed: userInfo?.cabang === 'P04',
    },
    {
      group: 'Gudang',
      title: 'Packing List',
      desc: 'Buat Packing List untuk Store',
      iconName: 'list',
      iconColor: '#1976D2',
      bgColor: '#E3F2FD',
      onPress: () => navigation.navigate('PackingList'),
      allowed: userInfo?.cabang === 'KDC' || userInfo?.cabang === 'KBS',
    },
    {
      group: 'Gudang',
      title: 'Riwayat Packing',
      desc: 'Log aktivitas',
      iconName: 'clock',
      iconColor: '#1976D2',
      bgColor: '#E3F2FD',
      onPress: () => navigation.navigate('PackingHistory'),
      allowed: userInfo?.cabang === 'P04',
    },
    {
      group: 'Gudang',
      title: 'Checker',
      desc: 'Cek STBJ dari Produksi',
      iconName: 'check-square',
      iconColor: '#388E3C',
      bgColor: '#E8F5E9',
      onPress: () => navigation.navigate('Checker'),
      allowed: ['P04', 'KDC', 'KBS'].includes(userInfo?.cabang),
    },
    {
      group: 'Gudang',
      title: 'Ambil Barang',
      desc: 'SJ ke K01 Padokan',
      iconName: 'shopping-cart',
      iconColor: '#E65100', // Oranye Tua
      bgColor: '#FFF3E0',
      onPress: () => navigation.navigate('AmbilBarang'),
      // Khusus user KDC yang bisa melakukan pengambilan barang
      allowed: userInfo?.cabang === 'KDC',
    },
    {
      group: 'Gudang',
      title: 'Terima Retur Store', // Judul Menu Baru
      desc: 'Konfirmasi returan dari toko',
      iconName: 'corner-left-down', // Icon panah masuk
      iconColor: '#1976D2',
      bgColor: '#E3F2FD',
      onPress: () => navigation.navigate('TerimaReturDc'),
      allowed: userInfo?.cabang === 'KDC', // Hanya muncul untuk user DC
    },
    {
      group: 'Toko',
      title: 'Permintaan Bahan/Aksesoris',
      desc: 'Request bahan ke pabrik',
      iconName: 'package',
      iconColor: '#00796B',
      bgColor: '#E0F2F1',
      onPress: () => navigation.navigate('MintaBahanBrowse'),
      allowed: userInfo?.kode?.toUpperCase() === 'ANTA',
      badgeCount: mintaBahanPendingCount,
    },
    // TOKO
    {
      group: 'Toko',
      title: 'Cek Harga',
      desc: 'Scan barcode, lihat harga & diskon',
      iconName: 'tag',
      iconColor: '#C62828',
      bgColor: '#FFEBEE',
      onPress: () => navigation.navigate('CekHarga'),
      allowed: userInfo?.cabang === 'SL1',
    },
    {
      group: 'Toko',
      title: 'Riwayat Lost Order',
      desc: 'Lihat daftar lost order',
      iconName: 'clipboard', // Ganti icon agar melambangkan riwayat/catatan
      iconColor: '#E91E63',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('LostOrder'), // Tetap ke screen, nanti kita rombak screen-nya
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: 'Toko',
      title: 'Scan Ready SO',
      desc: 'Mutasi pesanan otomatis',
      iconName: 'maximize', // Icon mirip frame barcode/scanner
      iconColor: '#00838F',
      bgColor: '#E0F7FA',
      onPress: () => navigation.navigate('SoBrowse'),
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: 'Toko',
      title: 'Penjualan',
      desc: 'Kasir & Transaksi',
      iconName: 'shopping-cart',
      iconColor: '#F57C00',
      bgColor: '#FFF3E0',
      onPress: () => navigation.navigate('PenjualanList'),
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: userInfo?.cabang?.startsWith('B') ? 'Bazar / Pameran' : 'Toko',
      title: 'Stok Real Time',
      desc: 'Cek stok fisik saat ini',
      iconName: 'bar-chart-2',
      iconColor: '#0D47A1',
      bgColor: '#E3F2FD',
      onPress: () => navigation.navigate('RealTimeStock'),
      allowed: isStoreBranch || isBazarUser,
    },
    // [BARU] MENU OTORISASI UNTUK USER TOKO
    {
      group: 'Toko',
      title: 'Otorisasi',
      desc: 'Persetujuan (Approval)',
      iconName: 'check-circle',
      iconColor: '#2E7D32', // Hijau tua
      bgColor: '#E8F5E9',
      onPress: () => {
        setOtorisasiVisible(true);
        fetchPendingAuth();
      },
      // Allowed untuk user cabang Kxx (Toko) selain KDC/KBS
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: 'Toko',
      title: 'Minta Barang',
      desc: 'Request ke pusat',
      iconName: 'shopping-bag',
      iconColor: '#7B1FA2',
      bgColor: '#F3E5F5',
      onPress: () => navigation.navigate('MintaBarang'),
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: 'Toko',
      title: 'Permintaan Otomatis',
      desc: 'Cek stok habis',
      iconName: 'trending-down',
      iconColor: '#D32F2F',
      bgColor: '#FFEBEE',
      onPress: () => navigation.navigate('LowStock'),
      allowed:
        (['KDC', 'KBS'].includes(userInfo?.cabang) ||
          (isStoreBranch && userInfo?.cabang !== 'P04')) &&
        !isBazarUser,
    },

    // ADMIN
    {
      group: 'Admin',
      title: 'Mutasi Kirim',
      desc: 'Kirim antar cabang',
      iconName: 'send',
      iconColor: '#00796B',
      bgColor: '#E0F2F1',
      onPress: () => navigation.navigate('MutasiStore'),
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: 'Admin',
      title: 'Mutasi Terima',
      desc: 'Terima barang',
      iconName: 'download',
      iconColor: '#00796B',
      bgColor: '#E0F2F1',
      onPress: () => navigation.navigate('MutasiTerima'),
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: 'Admin',
      title: 'Retur Admin',
      desc: 'Kembalikan barang ke DC',
      iconName: 'rotate-ccw',
      iconColor: '#C2185B',
      bgColor: '#FCE4EC',
      onPress: () => navigation.navigate('ReturAdmin'),
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    {
      group: 'Admin',
      title: 'Riwayat Packing', // Judul Baru
      desc: 'Arsip Packing List', // Deskripsi Baru
      iconName: 'archive',
      iconColor: '#455A64',
      bgColor: '#ECEFF1',
      // Pastikan nama screen di AppNavigator Anda adalah 'RiwayatPackingList'
      onPress: () => navigation.navigate('RiwayatPackingList'),
      allowed: ['KDC', 'KBS'].includes(userInfo?.cabang),
    },
    {
      group: 'Admin',
      title: 'Terima SJ',
      desc: 'Konfirmasi SJ',
      iconName: 'check-circle',
      iconColor: '#455A64',
      bgColor: '#ECEFF1',
      onPress: () => navigation.navigate('TerimaSj'),
      allowed:
        userInfo?.cabang === 'KDB' ||
        (isStoreBranch &&
          !['KDC', 'KBS'].includes(userInfo?.cabang) &&
          !isBazarUser),
    },
    {
      group: 'Admin',
      title: 'Laporan Pending',
      desc: 'Transaksi gantung',
      iconName: 'alert-circle',
      iconColor: '#E64A19',
      bgColor: '#FBE9E7',
      onPress: () => navigation.navigate('LaporanPending'),
      allowed:
        isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser,
    },
    // LAINNYA
    {
      group: 'Lainnya',
      title: 'Stok Opname',
      desc: 'Audit fisik',
      iconName: 'clipboard',
      iconColor: '#303F9F',
      bgColor: '#E8EAF6',
      onPress: () => navigation.navigate('StokOpname'),
      // [UPDATE] Logika baru: User RIO bisa akses di KDC maupun semua Toko (K01-K11)
      allowed:
        // 1. Pastikan user adalah RIO
        (userInfo?.kode === 'RIO' ||
          userInfo?.nama?.toUpperCase().includes('RIO')) &&
        // 2. Cabang bisa KDC atau Toko (Kxx)
        (userInfo?.cabang === 'KDC' || isStoreBranch),
    },
    {
      group: 'Lainnya',
      title: 'Tautkan WA',
      desc: 'Notifikasi WA',
      iconName: 'message-circle',
      iconColor: '#25D366',
      bgColor: '#E8F5E9',
      onPress: () => navigation.navigate('LinkWhatsapp'),
      allowed: isStoreBranch && !isBazarUser,
    },
  ];

  // User SO: semua menu dimatikan kecuali Stok Opname
  const visibleMenus = allMenus.map(m => ({
    ...m,
    allowed: isSoUser ? m.title === 'Stok Opname' : m.allowed,
  }));

  const q = menuQuery.trim().toLowerCase();
  const allowedCount = visibleMenus.filter(m => m.allowed).length;

  // Logic Quick Access (Ambil 4 menu pertama yang allowed)
  const quickAccessMenus = visibleMenus.filter(m => m.allowed).slice(0, 4);

  // Logic Grouping untuk List di Bawah (ikut filter pencarian)
  const groupedMenus = visibleMenus.reduce((acc, menu) => {
    if (!menu.allowed) {
      return acc;
    }
    if (q && !`${menu.title} ${menu.desc || ''}`.toLowerCase().includes(q)) {
      return acc;
    }
    if (!acc[menu.group]) {
      acc[menu.group] = [];
    }
    acc[menu.group].push(menu);
    return acc;
  }, {});

  const compactOpacity = scrollY.interpolate({
    inputRange: [60, 110],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const compactTranslate = scrollY.interpolate({
    inputRange: [60, 110],
    outputRange: [-12, 0],
    extrapolate: 'clamp',
  });
  const heroOpacity = scrollY.interpolate({
    inputRange: [0, 100],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const leftPaneContent = (
    <>
      <View style={styles.headerContent}>
        <View style={styles.flexShrink}>
          <Text
            style={[
              styles.greetingLight,
              isTablet && styles.greetingLightTablet,
            ]}>
            {getGreeting()}
          </Text>
          <Text
            style={[
              styles.usernameBig,
              isTablet && styles.usernameBigTablet,
              usernameMaxWidthStyle,
            ]}
            numberOfLines={1}>
            {userInfo?.nama || 'User'}
          </Text>
          <View style={styles.branchBadge}>
            <Icon name="map-pin" size={12} color="#fff" />
            <Text style={styles.branchText}>
              {userInfo?.cabang || 'Unknown'}
            </Text>
          </View>
        </View>
        <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
          <Icon name="log-out" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {quickAccessMenus.length > 0 && (
        <View
          style={[
            styles.quickAccessCard,
            isTablet && styles.quickAccessCardTablet,
          ]}>
          <Text style={styles.quickAccessLabel}>Akses Cepat</Text>
          <View
            style={[
              styles.quickAccessRow,
              isTablet && styles.quickAccessRowTablet,
            ]}>
            {quickAccessMenus.map((item, index) => (
              <QuickAccessItem key={index} item={item} isTablet={isTablet} />
            ))}
          </View>
        </View>
      )}
    </>
  );

  const rightPaneContent = (
    <>
      {allowedCount > 6 && (
        <View style={styles.searchBox}>
          <Icon name="search" size={16} color="#78909C" />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari menu..."
            placeholderTextColor="#90A4AE"
            value={menuQuery}
            onChangeText={setMenuQuery}
            returnKeyType="search"
          />
          {menuQuery.length > 0 && (
            <TouchableOpacity onPress={() => setMenuQuery('')}>
              <Icon name="x" size={18} color="#78909C" />
            </TouchableOpacity>
          )}
        </View>
      )}

      {Object.keys(groupedMenus).map(group => (
        <View key={group} style={styles.sectionContainer}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionAccent} />
            <Text style={styles.sectionTitle}>{group}</Text>
            <Text style={styles.sectionCount}>
              {groupedMenus[group].length}
            </Text>
          </View>
          {groupedMenus[group].map(menu => (
            <MenuItem key={menu.title} item={menu} />
          ))}
        </View>
      ))}

      {q !== '' && Object.keys(groupedMenus).length === 0 && (
        <View style={styles.emptySearch}>
          <Icon name="search" size={36} color="#CFD8DC" />
          <Text style={styles.emptySearchText}>
            {`Menu "${menuQuery}" tidak ditemukan`}
          </Text>
        </View>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />

      {isTablet ? (
        // ================= LAYOUT TABLET: KIRI-KANAN =================
        <View style={styles.tabletRow}>
          <LinearGradient
            colors={['#C62828', '#EF5350']}
            start={{x: 0, y: 0}}
            end={{x: 1, y: 1}}
            style={styles.tabletLeftPane}>
            <ScrollView
              contentContainerStyle={styles.tabletLeftScroll}
              showsVerticalScrollIndicator={false}>
              {leftPaneContent}
            </ScrollView>
          </LinearGradient>

          <View style={styles.tabletRightPane}>
            <ScrollView
              contentContainerStyle={styles.tabletRightScroll}
              showsVerticalScrollIndicator={false}>
              {rightPaneContent}
            </ScrollView>
          </View>
        </View>
      ) : (
        // ================= LAYOUT HP: ATAS-BAWAH (LAMA, TIDAK BERUBAH) =================
        <>
          <Animated.ScrollView
            style={styles.phoneScroll}
            contentContainerStyle={styles.phoneScrollContent}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <LinearGradient
              colors={['#C62828', '#EF5350']}
              start={{x: 0, y: 0}}
              end={{x: 1, y: 1}}
              style={styles.heroHeader}>
              <Animated.View style={{opacity: heroOpacity}}>
                <View style={styles.headerContent}>
                  <View style={styles.flexShrink}>
                    <Text style={styles.greetingLight}>{getGreeting()}</Text>
                    <Text
                      style={[styles.usernameBig, usernameMaxWidthStyle]}
                      numberOfLines={1}>
                      {userInfo?.nama || 'User'}
                    </Text>
                    <View style={styles.branchBadge}>
                      <Icon name="map-pin" size={12} color="#fff" />
                      <Text style={styles.branchText}>
                        {userInfo?.cabang || 'Unknown'}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
                    <Icon name="log-out" size={20} color="#fff" />
                  </TouchableOpacity>
                </View>
              </Animated.View>
            </LinearGradient>

            <View style={styles.phoneBody}>
              {quickAccessMenus.length > 0 && q === '' && (
                <View style={styles.quickAccessCard}>
                  <Text style={styles.quickAccessLabel}>Akses Cepat</Text>
                  <View style={styles.quickAccessRow}>
                    {quickAccessMenus.map(item => (
                      <QuickAccessItem
                        key={item.title}
                        item={item}
                        isTablet={false}
                      />
                    ))}
                  </View>
                </View>
              )}

              {rightPaneContent}
            </View>
          </Animated.ScrollView>

          {/* Bar ringkas: muncul saat digulir, menutup area status bar */}
          <Animated.View
            style={[
              styles.compactBar,
              {
                opacity: compactOpacity,
                transform: [{translateY: compactTranslate}],
              },
            ]}
            pointerEvents={isCompact ? 'auto' : 'none'}>
            <LinearGradient
              colors={['#C62828', '#E53935']}
              start={{x: 0, y: 0}}
              end={{x: 1, y: 0}}
              style={styles.compactGradient}>
              <View style={styles.compactInfo}>
                <Text style={styles.compactName} numberOfLines={1}>
                  {userInfo?.nama || 'User'}
                </Text>
                <View style={styles.compactBranch}>
                  <Icon name="map-pin" size={11} color="#fff" />
                  <Text style={styles.compactBranchText}>
                    {userInfo?.cabang || '-'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={logout}
                style={[styles.logoutBtn, styles.compactLogout]}>
                <Icon name="log-out" size={18} color="#fff" />
              </TouchableOpacity>
            </LinearGradient>
          </Animated.View>
        </>
      )}

      {/* --- MODAL OTORISASI, LostOrderWidget, FAB — TIDAK BERUBAH, TETAP DI LUAR CABANG --- */}
      <Modal
        visible={otorisasiVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setOtorisasiVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.modalContentLarge]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Daftar Persetujuan</Text>
              <View style={styles.modalHeaderActions}>
                <TouchableOpacity
                  onPress={fetchPendingAuth}
                  style={styles.refreshIcon}>
                  <Icon name="refresh-cw" size={20} color="#1976D2" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setOtorisasiVisible(false)}>
                  <Icon name="x" size={24} color="#333" />
                </TouchableOpacity>
              </View>
            </View>
            {loadingAuth ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#1976D2" />
                <Text style={styles.loadingText}>Memuat data...</Text>
              </View>
            ) : (
              <FlatList
                data={groupedAuthList}
                keyExtractor={item => item.branch}
                renderItem={renderAuthItem}
                contentContainerStyle={styles.authListContent}
                ListEmptyComponent={
                  <View style={styles.emptyContainer}>
                    <Icon name="check-square" size={48} color="#ddd" />
                    <Text style={styles.emptyText}>
                      Tidak ada permintaan pending.
                    </Text>
                  </View>
                }
              />
            )}
          </View>
        </View>
      </Modal>

      <LostOrderWidget
        visible={isLostOrderVisible}
        onClose={() => setIsLostOrderVisible(false)}
      />

      <BukuTamuWidget
        visible={isBukuTamuVisible}
        onClose={() => setIsBukuTamuVisible(false)}
      />

      {isStoreBranch &&
        !['KDC', 'KBS'].includes(userInfo?.cabang) &&
        !isBazarUser &&
        !isSoUser && (
          <TouchableOpacity
            style={styles.fabLostOrder}
            onPress={() => setIsLostOrderVisible(true)}
            activeOpacity={0.8}>
            <Icon name="user-x" size={24} color="#FFF" />
          </TouchableOpacity>
        )}

      {isBazarUser && !isSoUser && (
        <TouchableOpacity
          style={styles.fabLostOrder}
          onPress={() => setIsBukuTamuVisible(true)}
          activeOpacity={0.8}>
          <Icon name="book-open" size={24} color="#FFF" />
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F5F7FA'},

  // HEADER

  headerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  greetingLight: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
    marginBottom: 4,
  },
  usernameBig: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
    textShadowColor: 'rgba(0, 0, 0, 0.1)',
    textShadowOffset: {width: 0, height: 1},
    textShadowRadius: 2,
  },
  branchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.25)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  branchText: {color: '#fff', fontSize: 12, fontWeight: '700', marginLeft: 6},
  logoutBtn: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    padding: 10,
    borderRadius: 12,
    marginTop: 5,
  },

  // --- STYLE BARU: FLOATING QUICK ACCESS ---
  quickAccessCard: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#B71C1C',
    shadowOffset: {width: 0, height: 8},
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  quickAccessLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#90A4AE',
    marginBottom: 15,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  quickAccessRow: {
    flexDirection: 'row',
    justifyContent: 'space-between', // Sebar 4 item
  },
  quickItemContainer: {
    alignItems: 'center',
    width: '22%', // Agar muat 4 item
  },
  quickIconBox: {
    width: 48,
    height: 48,
    borderRadius: 16, // Sedikit rounded box
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  quickTitle: {
    fontSize: 11,
    color: '#37474F',
    textAlign: 'center',
    fontWeight: '600',
    lineHeight: 14,
  },

  // LIST MENU STYLE
  sectionContainer: {marginBottom: 20},
  sectionTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#455A64',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  menuItemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  menuTextContainer: {flex: 1},
  menuTitle: {fontSize: 16, fontWeight: 'bold', color: '#37474F'},
  menuDesc: {fontSize: 12, color: '#607D8B', marginTop: 2},
  emptyState: {alignItems: 'center', marginTop: 100},

  // --- STYLE MODAL OTORISASI (COPY DARI MANAGEMENT DASHBOARD) ---
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  modalTitle: {fontSize: 16, fontWeight: 'bold', color: '#333'},
  loadingContainer: {flex: 1, justifyContent: 'center', alignItems: 'center'},
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 50,
  },
  emptyText: {
    marginTop: 10,
    color: '#999',
    fontSize: 14,
  },
  authItemCard: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    elevation: 1,
  },
  authHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  authBadgeType: {
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  authBadgeText: {
    color: '#1565C0',
    fontSize: 12,
    fontWeight: 'bold',
  },
  authTimeText: {
    fontSize: 11,
    color: '#999',
  },
  authContent: {
    marginBottom: 12,
  },
  authTrxText: {
    fontSize: 13,
    color: '#555',
    fontWeight: '600',
    marginBottom: 2,
  },
  authNominalText: {
    fontSize: 14,
    color: '#333',
    fontWeight: 'bold',
    marginBottom: 4,
  },
  authDescText: {
    fontSize: 13,
    color: '#333',
    lineHeight: 18,
  },
  authRequester: {
    fontSize: 12,
    color: '#757575',
  },
  authActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#F5F5F5',
    paddingTop: 12,
  },
  btnAuthAction: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    minWidth: 100,
    alignItems: 'center',
  },
  btnReject: {
    backgroundColor: '#FFEBEE',
  },
  btnApprove: {
    backgroundColor: '#1976D2',
  },
  btnRejectText: {
    color: '#D32F2F',
    fontSize: 13,
    fontWeight: 'bold',
  },
  btnApproveText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  infoBox: {
    backgroundColor: '#F5F5F5',
    padding: 8,
    borderRadius: 6,
    marginVertical: 4,
    borderLeftWidth: 3,
    borderLeftColor: '#1976D2',
  },
  branchGroupContainer: {
    marginBottom: 12,
    backgroundColor: '#fff',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  branchHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 15,
    backgroundColor: '#F5F5F5',
  },
  branchHeaderActive: {
    backgroundColor: '#E3F2FD',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  branchIconBg: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#1976D2',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  branchTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  countBadge: {
    backgroundColor: '#FF5252',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    minWidth: 24,
    alignItems: 'center',
  },
  countText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  branchContent: {
    padding: 10,
    backgroundColor: '#FAFAFA',
  },

  // --- FLOATING ACTION BUTTON ---
  fabLostOrder: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#E91E63', // Warna Pink/Merah khas Lost Order
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#E91E63',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.3,
    shadowRadius: 5,
    zIndex: 100, // Pastikan selalu berada di paling atas
  },
  authInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },

  authInfoIcon: {
    marginRight: 4,
  },

  authBarcodeText: {
    fontSize: 12,
    color: '#555',
  },

  branchHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  branchHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  chevronIcon: {
    marginLeft: 10,
  },

  modalContentLarge: {
    height: '80%',
  },

  modalHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  refreshIcon: {
    marginRight: 15,
  },

  loadingText: {
    marginTop: 10,
    color: '#666',
  },

  authListContent: {
    padding: 16,
  },

  menuBadge: {
    backgroundColor: '#FF5252',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  menuBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },

  menuGridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  menuItemContainerGrid: {
    width: '48.5%',
  },

  flexShrink: {
    flexShrink: 1,
  },

  // --- LAYOUT TABLET KIRI-KANAN ---
  tabletRow: {
    flex: 1,
    flexDirection: 'row',
  },
  tabletLeftPane: {
    flex: 4,
  },
  tabletLeftScroll: {
    flexGrow: 1,
    paddingTop: 60,
    paddingHorizontal: 32,
    paddingBottom: 40,
    justifyContent: 'center',
  },
  tabletRightPane: {
    flex: 6,
    backgroundColor: '#F5F7FA',
  },
  tabletRightScroll: {
    paddingTop: 60,
    paddingHorizontal: 24,
    paddingBottom: 50,
  },

  // --- QUICK ACCESS TABLET ---
  quickAccessCardTablet: {
    backgroundColor: 'rgba(255,255,255,0.18)', // naik dari 0.15
    marginTop: 32,
    marginBottom: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  quickAccessRowTablet: {
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    gap: 20,
  },
  quickItemContainerTablet: {
    width: '30%',
  },
  quickIconBoxTablet: {
    width: 68,
    height: 68,
    borderRadius: 20,
  },
  quickTitleTablet: {
    fontSize: 13,
    color: '#fff',
  },

  // --- TEKS HEADER TABLET (LEBIH BESAR) ---
  greetingLightTablet: {
    fontSize: 20,
  },
  usernameBigTablet: {
    fontSize: 34,
  },

  quickAccessLabelTablet: {
    color: 'rgba(255,255,255,0.9)',
  },

  // --- HP: HEADER IKUT SCROLL + BAR RINGKAS ---
  heroHeader: {
    paddingTop: STATUS_BAR_H + 30,
    paddingBottom: 70,
    paddingHorizontal: 24,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  phoneScroll: {flex: 1},
  phoneScrollContent: {paddingBottom: 110},
  phoneBody: {marginTop: -48, paddingHorizontal: 20},
  compactBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 50,
    elevation: 10,
  },
  compactGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: STATUS_BAR_H + 6,
    paddingBottom: 12,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  compactInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 10,
  },
  compactName: {
    flexShrink: 1,
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },
  compactBranch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.25)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  compactBranchText: {color: '#fff', fontSize: 11, fontWeight: '700'},
  compactLogout: {marginTop: 0, padding: 9},

  // --- PENCARIAN MENU & JUDUL BAGIAN ---
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#ECEFF1',
    elevation: 1,
  },
  searchInput: {flex: 1, fontSize: 14, color: '#37474F', padding: 0},
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    marginLeft: 4,
  },
  sectionAccent: {
    width: 4,
    height: 16,
    borderRadius: 2,
    backgroundColor: '#C62828',
    marginRight: 8,
  },
  sectionCount: {
    marginLeft: 8,
    fontSize: 11,
    fontWeight: 'bold',
    color: '#C62828',
    backgroundColor: '#FFEBEE',
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  emptySearch: {alignItems: 'center', marginTop: 40},
  emptySearchText: {marginTop: 10, color: '#78909C', fontSize: 14},
});

export default DashboardScreen;
