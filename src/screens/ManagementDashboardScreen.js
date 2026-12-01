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
  ScrollView,
  RefreshControl,
  Dimensions,
  ActivityIndicator,
  StatusBar,
  TouchableOpacity,
  Modal,
  FlatList,
  Alert,
  Animated, // Import Animated
  PanResponder, // Import PanResponder untuk Swipe
  Easing,
  ToastAndroid,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import DeviceInfo from 'react-native-device-info';
import EmptyStockModal from '../components/EmptyStockModal';
import {useRoute} from '@react-navigation/native';
import {useResponsive} from '../hooks/useResponsive';

import {
  getDashboardTodayStatsApi,
  getDashboardPiutangApi,
  getDashboardBranchPerformanceApi,
  getDashboardSalesChartApi,
  getDashboardTargetSummaryApi,
  getDashboardPiutangPerCabangApi,
  getDashboardPiutangDetailApi,
  getDashboardTopSellingApi,
  getDashboardStockSpreadApi,
  getDashboardProductSalesSpreadApi,
  getDashboardTrendsApi,
  getEmptyStockRegulerApi,
  getCabangListApi,
  getPendingAuthorizationApi,
  processAuthorizationApi,
  getDashboardNegativeStockApi,
  getTodayLostOrdersApi,
} from '../api/ApiService';

const SCREEN_WIDTH = Dimensions.get('window').width;
const DRAWER_WIDTH = Math.min(SCREEN_WIDTH * 0.75, 320); // Cap di 320 supaya tidak kebesaran di tablet
const C = {
  navy: '#0B2559',
  blue: '#1F5FD6',
  paper: '#F2F5FA',
  ink: '#0F1E36',
  muted: '#5B6B85',
  line: '#DCE4F0',
  track: '#E4EAF5',
  tint: '#E6EEFB',
  onNavyMuted: '#9FB6E3',
  bad: '#C62828',
  toneBlue: {fg: '#1F5FD6', bg: '#E6EEFB'},
  toneWarn: {fg: '#B45309', bg: '#FEF3C7'},
  toneBad: {fg: '#C62828', bg: '#FDECEA'},
  toneGood: {fg: '#15803D', bg: '#E7F5EC'},
};

const formatCompact = n => {
  const v = Number(n) || 0;
  if (v >= 1e9) {
    return `${(v / 1e9).toFixed(1).replace('.', ',')} M`;
  }
  if (v >= 1e6) {
    return `${(v / 1e6).toFixed(1).replace('.', ',')} jt`;
  }
  if (v >= 1e3) {
    return `${Math.round(v / 1e3)} rb`;
  }
  return String(Math.round(v));
};

const pctText = v => (Number(v) || 0).toFixed(1).replace('.', ',');

// Posisi hari ini dalam bulan berjalan (0-100), patokan linear
const getMonthPace = () => {
  const d = new Date();
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return (d.getDate() / daysInMonth) * 100;
};

// Helper Format Rupiah (Updated: Tanpa Desimal)
const formatRupiah = angka => {
  // 1. Pastikan input dikonversi jadi Angka (Number)
  const numberValue = Number(angka);

  // 2. Cek validasi, jika bukan angka kembalikan Rp 0
  if (isNaN(numberValue)) {
    return 'Rp 0';
  }

  // 3. Lakukan Pembulatan (Math.round)
  // Ini akan membulatkan 990,33 -> 990 | 990,80 -> 991
  const roundedValue = Math.round(numberValue);

  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0, // Minimal 0 digit desimal
    maximumFractionDigits: 0, // Maksimal 0 digit desimal (Wajib)
  }).format(roundedValue);
};

// 2. HELPER COMPONENTS (CountUp & AnimatedBar)
// Taruh di sini (Antara Import dan Main Component)

const CountUp = ({value, formatter, style}) => {
  const animatedValue = useRef(new Animated.Value(0)).current;
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    Animated.timing(animatedValue, {
      toValue: value,
      duration: 1500,
      useNativeDriver: false,
      easing: Easing.out(Easing.exp),
    }).start();

    const listenerId = animatedValue.addListener(({value: v}) => {
      setDisplayValue(v);
    });

    return () => {
      animatedValue.removeListener(listenerId);
    };
  }, [value, animatedValue]);

  return (
    <Text style={style}>
      {formatter ? formatter(displayValue) : Math.round(displayValue)}
    </Text>
  );
};

// Bar progres dengan garis patokan opsional
const PaceBar = ({value, pace, color, height = 8}) => {
  const w = useRef(new Animated.Value(0)).current;
  const safe = Math.min(Math.max(Number(value) || 0, 0), 100);

  useEffect(() => {
    Animated.timing(w, {
      toValue: safe,
      duration: 900,
      useNativeDriver: false,
      easing: Easing.out(Easing.cubic),
    }).start();
  }, [safe, w]);

  return (
    <View style={[styles.mdTrack, {height, borderRadius: height / 2}]}>
      <Animated.View
        style={[
          styles.mdFill,
          {
            backgroundColor: color,
            borderRadius: height / 2,
            width: w.interpolate({
              inputRange: [0, 100],
              outputRange: ['0%', '100%'],
            }),
          },
        ]}
      />
      {pace != null && <View style={[styles.mdPaceTick, {left: `${pace}%`}]} />}
    </View>
  );
};

// Batang 7 hari untuk di dalam hero
const WeekBars = ({labels, data}) => {
  const max = Math.max(...data, 1);
  return (
    <View style={styles.mdWeekRow}>
      {data.map((v, i) => {
        const isToday = i === data.length - 1;
        return (
          <View key={i} style={styles.mdWeekCol}>
            <View style={styles.mdWeekBarArea}>
              <View
                style={[
                  styles.mdWeekBar,
                  isToday && styles.mdWeekBarToday,
                  {height: `${Math.max((v / max) * 100, 4)}%`},
                ]}
              />
            </View>
            <Text
              style={[styles.mdWeekLabel, isToday && styles.mdWeekLabelToday]}>
              {labels[i] || ''}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

const AttentionRow = ({
  icon,
  tone,
  title,
  value,
  loading,
  onPress,
  divider,
}) => {
  const Wrap = onPress ? TouchableOpacity : View;
  const wrapProps = onPress ? {onPress, activeOpacity: 0.6} : {};
  return (
    <Wrap style={[styles.mdRow, divider && styles.mdRowDivider]} {...wrapProps}>
      <View style={[styles.mdRowIcon, {backgroundColor: tone.bg}]}>
        <Icon name={icon} size={16} color={tone.fg} />
      </View>
      <View style={styles.mdRowBody}>
        <Text style={styles.mdRowTitle}>{title}</Text>
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={tone.fg} />
      ) : (
        <Text style={[styles.mdRowValue, {color: tone.fg}]}>{value}</Text>
      )}
      {onPress ? (
        <Icon
          name="chevron-right"
          size={18}
          color={C.muted}
          style={styles.marginLeft4}
        />
      ) : null}
    </Wrap>
  );
};

// --- KOMPONEN TERPISAH (MEMOIZED) ---

// 1. Item Request Satuan
const AuthItem = React.memo(
  ({item, onProcess, processingId}) => {
    const isProcessing = processingId === item.o_nomor;
    const isBorrowing = item.o_jenis === 'PEMINJAMAN_BARANG';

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
          {/* 1. NOMOR INVOICE (o_transaksi) */}
          {item.o_transaksi ? (
            <View style={styles.rowCenterMb4}>
              <Icon
                name="file-text"
                size={12}
                color="#555"
                style={styles.marginRight4}
              />
              <Text style={styles.authTrxText}>{item.o_transaksi}</Text>
            </View>
          ) : null}

          {/* 2. BARCODE (o_barcode) - Jika Ada */}
          {item.o_barcode && item.o_barcode !== '' ? (
            <View style={styles.rowCenterMb4}>
              <Icon
                name="maximize"
                size={12}
                color="#555"
                style={styles.marginRight4}
              />
              <Text style={styles.textGray12}>{item.o_barcode}</Text>
            </View>
          ) : null}

          {/* 3. NOMINAL */}
          {item.o_nominal > 0 && (
            <Text style={styles.authNominalText}>
              Nominal: {formatRupiah(item.o_nominal)}
            </Text>
          )}

          {isBorrowing ? (
            <Text style={[styles.authNominalText, styles.textSuccess]}>
              Total Pinjam: {item.o_nominal} Pcs
            </Text>
          ) : (
            item.o_nominal > 0 && (
              <Text style={styles.authNominalText}>
                Nominal: {formatRupiah(item.o_nominal)}
              </Text>
            )
          )}

          {/* 4. KETERANGAN (Cust Name + Item Name) */}
          {/* Karena kita menyimpan "Cust: Budi \n Item: Kaos" di o_ket, text ini akan muncul multi-line */}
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
    // Hanya render ulang jika processingId berubah (sedang loading item ini)
    return (
      prevProps.processingId === nextProps.processingId &&
      prevProps.item === nextProps.item
    );
  },
);

// 2. Group Cabang (Accordion)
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
          <View style={styles.rowCenter}>
            <View style={styles.branchIconBg}>
              <Icon name="map-pin" size={16} color="#fff" />
            </View>
            <Text style={styles.branchTitle}>{item.branchName}</Text>
          </View>

          <View style={styles.rowCenter}>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{count}</Text>
            </View>
            <Icon
              name={isExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color="#666"
              style={styles.marginLeft10}
            />
          </View>
        </TouchableOpacity>

        {isExpanded && (
          <View style={styles.branchContent}>
            {item.data.map(request => (
              <AuthItem
                key={request.o_nomor} // Key unik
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

// --- KOMPONEN BARU: BRANCH SELECTOR MODAL (Bottom Sheet Style) ---
const BranchSelectorModal = ({
  visible,
  onClose,
  branches,
  selected,
  onSelect,
  isTablet,
}) => {
  const tabletStyle = isTablet ? styles.bottomSheetTablet : null;
  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      statusBarTranslucent={true}
      onRequestClose={onClose}>
      <TouchableOpacity
        style={styles.modalOverlay}
        activeOpacity={1}
        onPress={onClose}>
        <View style={[styles.bottomSheetContent, tabletStyle]}>
          <View style={styles.bottomSheetHeader}>
            <View style={styles.bottomSheetHandle} />
            <Text style={styles.bottomSheetTitle}>Pilih Cabang</Text>
          </View>

          <ScrollView contentContainerStyle={styles.padding20}>
            {/* Opsi SEMUA */}
            <TouchableOpacity
              style={[
                styles.branchOption,
                selected === 'ALL' && styles.branchOptionActive,
              ]}
              onPress={() => onSelect('ALL')}>
              <View style={styles.rowCenter}>
                <View
                  style={[
                    styles.branchIcon,
                    selected === 'ALL' ? styles.bgWhite : styles.bgBlue50,
                  ]}>
                  <Icon
                    name="grid"
                    size={18}
                    color={selected === 'ALL' ? '#1565C0' : '#1565C0'}
                  />
                </View>
                <Text
                  style={[
                    styles.branchOptionText,
                    selected === 'ALL' && styles.branchOptionTextActive,
                  ]}>
                  Semua Cabang
                </Text>
              </View>
              {selected === 'ALL' && (
                <Icon name="check-circle" size={20} color="#fff" />
              )}
            </TouchableOpacity>

            {/* List Cabang */}
            {branches.map((cab, index) => {
              // 1. Logika Fallback Properti yang Kuat
              // Cek berbagai kemungkinan nama kolom dari database
              const kode =
                cab.gdg_kode ||
                cab.kode ||
                cab.kode_cabang ||
                cab.cabang_kode ||
                '?';
              const nama =
                cab.gdg_nama ||
                cab.nama ||
                cab.nama_cabang ||
                cab.cabang_nama ||
                'Cabang';

              const isSelected = selected === kode;
              return (
                <TouchableOpacity
                  key={index}
                  style={[
                    styles.branchOption,
                    isSelected && styles.branchOptionActive,
                  ]}
                  onPress={() => onSelect(kode)}>
                  <View style={styles.rowCenter}>
                    <View
                      style={[
                        styles.branchIcon,
                        isSelected ? styles.bgWhite : styles.bgGray100,
                      ]}>
                      <Text style={styles.branchCodeText}>{kode}</Text>
                    </View>
                    <View style={styles.marginLeft12}>
                      <Text
                        style={[
                          styles.branchOptionText,
                          isSelected && styles.branchOptionTextActive,
                        ]}>
                        {nama}
                      </Text>
                      <Text
                        style={[
                          styles.branchOptionSub,
                          isSelected && styles.textWhite80,
                        ]}>
                        Kode: {kode}
                      </Text>
                    </View>
                  </View>
                  {isSelected && (
                    <Icon name="check-circle" size={20} color="#fff" />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

const ManagementDashboardScreen = ({navigation}) => {
  const route = useRoute();
  const {isTablet} = useResponsive();
  const {userInfo, userToken, logout} = useContext(AuthContext);
  const [refreshing, setRefreshing] = useState(false);

  // --- 1. AMBIL VERSI DINAMIS ---
  const appVersion = DeviceInfo.getVersion();

  // --- 2. LOGIC AKSES (Otorisasi Dinamis Berdasarkan Tanggal) ---
  const {showSidebar, canAuthorize} = useMemo(() => {
    if (!userInfo || !userInfo.nama) {
      return {showSidebar: false, canAuthorize: false};
    }

    const name = userInfo.nama.toUpperCase();

    // Ambil Waktu Sekarang
    const today = new Date();
    // Tentukan Batas Tanggal (Tahun, Bulan-1, Tanggal) -> Bulan Januari adalah 0
    const startTransfer = new Date(2026, 0, 12); // 12 Jan 2026
    const endTransfer = new Date(2026, 0, 17); // 17 Jan 2026 (Jam 00:00)
    const isEstuManagerPeriod = today >= startTransfer && today < endTransfer;

    // 1. Sidebar Access: Haris, Darul, Estu, Rio tetap bisa buka menu sidebar
    const sidebarAccess = [
      'HARIS',
      'DARUL',
      'ESTU',
      'RIO',
      'SETYO',
      'ADMIN',
    ].some(allowed => name.includes(allowed));

    // 2. Authorization Logic:
    let authAccess = false;

    if (name.includes('ESTU')) {
      // ESTU selalu punya akses menu (karena handle Peminjaman Barang)
      authAccess = true;
    } else if (name.includes('DARUL') || name.includes('ADMIN')) {
      authAccess = true; // User ADMIN & DARUL mendapatkan akses penuh otorisasi
    } else if (name.includes('RIO')) {
      // --- TAMBAHKAN INI ---
      authAccess = true;
    } else if (name.includes('HARIS')) {
      // HARIS punya akses menu, KECUALI saat masa pengalihan ke Estu
      authAccess = !isEstuManagerPeriod;
    }

    return {showSidebar: sidebarAccess, canAuthorize: authAccess};
  }, [userInfo]);

  // --- STATE DASHBOARD ---
  const [todayStats, setTodayStats] = useState({
    sales: 0,
    qty: 0,
    trx: 0,
    visits: 0,
  });
  const [piutang, setPiutang] = useState(0);
  const [branchPerformance, setBranchPerformance] = useState([]);
  const [salesChart, setSalesChart] = useState({labels: [], data: [0]});
  const [targetSummary, setTargetSummary] = useState({nominal: 0, target: 0});

  // --- STATE MONITORING PIUTANG ---
  const [piutangList, setPiutangList] = useState([]);
  const [loadingPiutangList, setLoadingPiutangList] = useState(true);
  const [branchModalVisible, setBranchModalVisible] = useState(false);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [detailInvoices, setDetailInvoices] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // --- STATE KHUSUS OTORISASI (UPDATED) ---
  const [otorisasiVisible, setOtorisasiVisible] = useState(false);
  const [authList, setAuthList] = useState([]); // List of pending requests
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [processingAuth, setProcessingAuth] = useState(null); // ID of item being processed
  const [expandedBranch, setExpandedBranch] = useState(null);

  // --- ANIMATED DRAWER STATE ---
  // Posisi awal di luar layar sebelah kiri (-DRAWER_WIDTH)
  const drawerTranslateX = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // --- LOADING FLAGS ---
  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingPiutang, setLoadingPiutang] = useState(true);
  const [loadingChart, setLoadingChart] = useState(true);
  const [loadingTarget, setLoadingTarget] = useState(true);
  const [loadingBranch, setLoadingBranch] = useState(true);

  // --- STATE TOP PRODUCTS (BARU) ---
  const [topProducts, setTopProducts] = useState([]);
  const [loadingTopProducts, setLoadingTopProducts] = useState(true);

  // --- STATE MODAL STOK (INTERAKTIF) ---
  const [stockModalVisible, setStockModalVisible] = useState(false);
  const [selectedProductItem, setSelectedProductItem] = useState(null); // Menyimpan info barang yg diklik
  const [stockSpreadList, setStockSpreadList] = useState([]); // Menyimpan list stok per cabang
  const [loadingStockSpread, setLoadingStockSpread] = useState(false);

  const [trends, setTrends] = useState({kain: [], lengan: []});
  const [loadingTrends, setLoadingTrends] = useState(true);

  // --- STATE STOK KOSONG ---
  const [emptyStockModalVisible, setEmptyStockModalVisible] = useState(false);
  const [emptyStockList, setEmptyStockList] = useState([]);
  const [loadingEmptyStock, setLoadingEmptyStock] = useState(false);
  // const [emptyStockSearch, setEmptyStockSearch] = useState('');
  // const [setEmptyStockBranchFilter] = useState(''); // Untuk filter KDC

  const [modalType, setModalType] = useState('SALES');

  // State untuk menyimpan daftar cabang dari database
  const [branchList, setBranchList] = useState([]);

  const [dashboardBranchFilter, setDashboardBranchFilter] = useState('ALL'); // Default ALL
  const [branchSelectorVisible, setBranchSelectorVisible] = useState(false); // Modal visibility

  // STATE BARU UNTUK STOK MINUS
  const [negativeStockList, setNegativeStockList] = useState([]);
  const [loadingNegativeStock, setLoadingNegativeStock] = useState(false);

  const [visitorModalVisible, setVisitorModalVisible] = useState(false);
  const [visitorData, setVisitorData] = useState([]);
  const [attrTab, setAttrTab] = useState('kain');
  const [showAllMinus, setShowAllMinus] = useState(false);
  const [loadingVisitor, setLoadingVisitor] = useState(false);

  const isMounted = useRef(true);
  // const isHaris = userInfo?.kode?.toUpperCase() === 'HARIS';

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  // --- LOGIC ANIMASI DRAWER (SWIPE) ---

  const openDrawer = useCallback(() => {
    setIsDrawerOpen(true);
    Animated.spring(drawerTranslateX, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 4, // Sedikit memantul agar organik
    }).start();
  }, [drawerTranslateX]);

  const closeDrawer = useCallback(() => {
    Animated.timing(drawerTranslateX, {
      toValue: -DRAWER_WIDTH,
      duration: 300,
      useNativeDriver: true,
      easing: Easing.out(Easing.poly(4)),
    }).start(() => setIsDrawerOpen(false));
  }, [drawerTranslateX]);

  // PanResponder untuk menangani geseran jari
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Gunakan showSidebar agar Estu bisa swipe
        if (!showSidebar) {
          return false;
        }

        const {dx, moveX} = gestureState;
        if (!isDrawerOpen && moveX < 40 && dx > 10) {
          return true;
        }
        if (isDrawerOpen && dx < -10) {
          return true;
        }
        return false;
      },
      onPanResponderGrant: () => {
        // Saat sentuhan dimulai, kita set state open agar view ter-render
        if (!isDrawerOpen) {
          setIsDrawerOpen(true);
        }
      },
      onPanResponderMove: (_, gestureState) => {
        const {dx} = gestureState;
        // Hitung posisi baru berdasarkan geseran
        // Jika tertutup: posisi = -DRAWER_WIDTH + geseran kanan
        // Jika terbuka: posisi = 0 + geseran kiri (negatif)
        let newPos = isDrawerOpen ? dx : -DRAWER_WIDTH + dx;

        // Batasi posisi agar tidak lewat batas
        if (newPos > 0) {
          newPos = 0;
        }
        if (newPos < -DRAWER_WIDTH) {
          newPos = -DRAWER_WIDTH;
        }

        drawerTranslateX.setValue(newPos);
      },
      onPanResponderRelease: (_, gestureState) => {
        const {dx, vx} = gestureState;

        // Logika "Snap" (melepas jari)
        // Jika swipe cepat (velocity tinggi) atau geseran lebih dari 30% lebar drawer
        if (dx > DRAWER_WIDTH * 0.3 || vx > 0.5) {
          openDrawer(); // Snap buka
        } else if (dx < -DRAWER_WIDTH * 0.3 || vx < -0.5) {
          closeDrawer(); // Snap tutup
        } else {
          // Jika nanggung, kembalikan ke kondisi semula
          if (isDrawerOpen) {
            openDrawer();
          } else {
            closeDrawer();
          }
        }
      },
    }),
  ).current;

  // Background Opacity Animasi (0 -> 0.5)
  const backdropOpacity = drawerTranslateX.interpolate({
    inputRange: [-DRAWER_WIDTH, 0],
    outputRange: [0, 0.5],
    extrapolate: 'clamp',
  });

  // --- HEADER SETUP ---
  React.useLayoutEffect(() => {
    navigation.setOptions({
      // [FIX] Gunakan showSidebar, bukan isHaris
      headerLeft: showSidebar
        ? () => (
            <TouchableOpacity onPress={openDrawer} style={styles.marginLeft15}>
              <Icon name="menu" size={24} color="#333" />
            </TouchableOpacity>
          )
        : undefined,
      headerTitle: 'Dashboard',
      headerTitleAlign: 'center',
    });
  }, [navigation, showSidebar, openDrawer]); // [FIX] Update dependency

  const handleOpenDetail = async branch => {
    setSelectedBranch({kode: branch.cabang_kode, nama: branch.cabang_nama});
    setDetailModalVisible(true);
    setLoadingDetail(true);
    setDetailInvoices([]);

    try {
      const res = await getDashboardPiutangDetailApi(
        branch.cabang_kode,
        userToken,
      );
      if (isMounted.current) {
        setDetailInvoices(res.data || []);
      }
    } catch (error) {
      console.log('Err Detail Piutang:', error.message);
    } finally {
      if (isMounted.current) {
        setLoadingDetail(false);
      }
    }
  };

  const fetchChart = useCallback(
    async (filter = 'ALL') => {
      try {
        const endDate = new Date().toISOString().split('T')[0];
        const startDate = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split('T')[0];

        const res = await getDashboardSalesChartApi(
          {
            startDate,
            endDate,
            groupBy: 'day',
            cabang: filter,
          },
          userToken,
        );

        if (!isMounted.current) {
          return;
        }
        if (res.data?.length > 0) {
          setSalesChart({
            labels: res.data.map(d => {
              const dt = new Date(d.tanggal);
              return `${dt.getDate()}/${dt.getMonth() + 1}`;
            }),
            data: res.data.map(d => Number(d.total) || 0),
          });
        } else {
          setSalesChart({labels: [], data: [0]});
        }
        setLoadingChart(false);
      } catch (e) {
        if (isMounted.current) {
          setLoadingChart(false);
        }
      }
    },
    [userToken], // Dependency aman
  );

  const fetchBranches = useCallback(async () => {
    try {
      const res = await getCabangListApi(userToken);

      console.log('--- DEBUG BRANCH RESPONSE ---');
      // console.log(JSON.stringify(res.data, null, 2)); // Uncomment jika ingin lihat semua

      // Cek struktur response (apakah di res.data atau res.data.data)
      let listData = [];
      if (Array.isArray(res.data)) {
        listData = res.data; // Backend return langsung array: [{}, {}]
      } else if (res.data && Array.isArray(res.data.data)) {
        listData = res.data.data; // Backend return object: { success: true, data: [] }
      } else if (res.data && Array.isArray(res.data.rows)) {
        listData = res.data.rows; // Kadang backend pakai 'rows'
      }

      console.log('Jumlah Cabang Ditemukan:', listData.length);

      if (isMounted.current) {
        setBranchList(listData);
      }
    } catch (e) {
      console.log('Gagal load cabang:', e);
    }
  }, [userToken]);

  const fetchNegativeStock = useCallback(
    async (filter = 'ALL') => {
      // Logic mapping filter frontend ke backend
      // Backend mengharapkan kode cabang, atau 'ALL'/'KDC'
      let branchParam = filter;

      // Jika user KDC dan filter 'ALL', kita kirim 'ALL' biar backend handle logic "Semua Cabang DC"
      if (userInfo.cabang === 'KDC' && filter === 'ALL') {
        branchParam = 'ALL';
      }

      try {
        // Panggil API (Pastikan getDashboardNegativeStockApi sudah ada di ApiService)
        const res = await getDashboardNegativeStockApi(userToken, branchParam);

        if (isMounted.current) {
          // Validasi data array
          const data = Array.isArray(res.data.data) ? res.data.data : [];
          setNegativeStockList(data);
          setLoadingNegativeStock(false);
        }
      } catch (error) {
        console.log('Err Negative Stock:', error);
        if (isMounted.current) {
          setLoadingNegativeStock(false);
        }
      }
    },
    [userToken, userInfo.cabang],
  );

  const loadAllData = useCallback(
    filterOverride => {
      // LOGIC: Jika ada override (dari pull refresh), pakai itu.
      // Jika tidak, pakai state dashboardBranchFilter yang sedang aktif.
      const currentFilter =
        filterOverride !== undefined ? filterOverride : dashboardBranchFilter;

      // Reset Loading
      setLoadingStats(true);
      setLoadingPiutang(true);
      setLoadingChart(true);
      setLoadingTarget(true);
      setLoadingTopProducts(true);
      setLoadingTrends(true);
      setLoadingNegativeStock(true);

      // 1. Fetch Performance (PORT 8000) - INI TERSANGKA
      // Call APIs with Filter
      const filterParam = currentFilter === 'ALL' ? '' : currentFilter; // Backend handle 'ALL' or empty string

      // 1. Stats
      getDashboardTodayStatsApi(userToken, filterParam)
        .then(res => {
          if (isMounted.current) {
            setTodayStats({
              sales: res.data.todaySales || 0,
              qty: Number(res.data.todayQty || 0),
              trx: Number(res.data.todayTransactions || 0),
              visits: Number(res.data.todayVisits || 0),
            });
            setLoadingStats(false);
          }
        })
        .catch(() => setLoadingStats(false));

      // 2. Piutang (Total Sisa) - Tetap dipanggil biar angkanya update sesuai cabang
      getDashboardPiutangApi(userToken, filterParam)
        .then(res => {
          if (isMounted.current) {
            setPiutang(res.data.totalSisaPiutang || 0);
            setLoadingPiutang(false);
          }
        })
        .catch(() => setLoadingPiutang(false));

      // 3. Chart
      fetchChart(currentFilter);

      // 4. Target
      getDashboardTargetSummaryApi(userToken, filterParam)
        .then(res => {
          if (isMounted.current) {
            setTargetSummary({
              nominal: Number(res.data.nominal || 0),
              target: Number(res.data.target || 0),
            });
            setLoadingTarget(false);
          }
        })
        .catch(() => setLoadingTarget(false));

      // 5. Top Products
      getDashboardTopSellingApi(userToken, currentFilter)
        .then(res => {
          if (isMounted.current) {
            setTopProducts(res.data.data || []);
            setLoadingTopProducts(false);
          }
        })
        .catch(() => setLoadingTopProducts(false));

      // 6. Trends
      getDashboardTrendsApi(userToken, currentFilter)
        .then(res => {
          if (isMounted.current) {
            setTrends(res.data.data || {kain: [], lengan: []});
            setLoadingTrends(false);
          }
        })
        .catch(() => setLoadingTrends(false));

      fetchNegativeStock(currentFilter);

      // 7. Data KDC Only (Ranking & List Piutang)
      // HANYA JIKA FILTER = ALL
      if (userInfo.cabang === 'KDC') {
        // Panggil fetchBranches agar list cabang terisi
        fetchBranches();

        if (currentFilter === 'ALL') {
          setLoadingBranch(true);
          getDashboardBranchPerformanceApi(userToken).then(res => {
            if (isMounted.current) {
              setBranchPerformance(res.data || []);
              setLoadingBranch(false);
            }
          });

          setLoadingPiutangList(true);
          getDashboardPiutangPerCabangApi(userToken).then(res => {
            if (isMounted.current) {
              setPiutangList(res.data || []);
              setLoadingPiutangList(false);
            }
          });

          setLoadingBranch(true);
          getDashboardBranchPerformanceApi(userToken)
            .then(res => {
              if (isMounted.current) {
                setBranchPerformance(res.data || []);
                setLoadingBranch(false);
              }
            })
            .catch(() => setLoadingBranch(false));

          setLoadingPiutangList(true);
          getDashboardPiutangPerCabangApi(userToken)
            .then(res => {
              if (isMounted.current) {
                setPiutangList(res.data || []);
                setLoadingPiutangList(false);
              }
            })
            .catch(() => setLoadingPiutangList(false));
        }
      }
    },
    [
      userToken,
      userInfo.cabang,
      fetchChart,
      fetchNegativeStock,
      // TAMBAHKAN DUA INI UNTUK HILANGKAN WARNING:
      dashboardBranchFilter,
      fetchBranches,
    ],
  );

  useEffect(() => {
    if (userToken) {
      loadAllData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userToken, dashboardBranchFilter]);

  const handleFilterChange = branchCode => {
    // Cukup update state.
    // useEffect akan mendeteksi perubahan ini dan memanggil loadAllData() otomatis.
    setDashboardBranchFilter(branchCode);
    setBranchSelectorVisible(false);
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadAllData(dashboardBranchFilter);
    // loadAllData tidak mengembalikan promise; spinner per-section yang menunjukkan progres
    setTimeout(() => {
      if (isMounted.current) {
        setRefreshing(false);
      }
    }, 800);
  }, [loadAllData, dashboardBranchFilter]);

  // 1. Fetch Pending Requests
  const fetchPendingAuth = useCallback(async () => {
    setLoadingAuth(true);
    try {
      const res = await getPendingAuthorizationApi(userToken);
      if (isMounted.current) {
        setAuthList(res.data.data || []); // Pastikan akses .data.data sesuai struktur JSON backend
      }
    } catch (error) {
      console.log('Err Auth List FULL:', error);
      if (error.response) {
        // Cek status code
        console.log('Status:', error.response.status);
        console.log('Data:', error.response.data);

        // Jika 401/403, berarti token masalah atau middleware menolak
        // Jika 404, berarti URL API salah/belum terdaftar di index.js
        // Jika 500, berarti query SQL salah

        if (error.response.status !== 401) {
          // Jangan logout jika errornya bukan 401 (Unauthorized)
          Alert.alert('Error', `Gagal memuat: ${error.response.status}`);
        }
      }
    } finally {
      if (isMounted.current) {
        setLoadingAuth(false);
      }
    }
  }, [userToken]);

  useEffect(() => {
    if (canAuthorize && userToken) {
      fetchPendingAuth();
    }
  }, [canAuthorize, userToken, fetchPendingAuth]);

  const handleOpenVisitorStats = async () => {
    setVisitorModalVisible(true);
    setLoadingVisitor(true);
    setVisitorData([]);

    try {
      // Masukkan filter cabang aktif saat ini secara dinamis
      const targetFilter =
        dashboardBranchFilter === 'ALL' ? '' : dashboardBranchFilter;

      const res = await getTodayLostOrdersApi(userToken, targetFilter);
      if (isMounted.current) {
        setVisitorData(res.data?.data || []);
      }
    } catch (e) {
      console.log('Error Load Visitor:', e);
      ToastAndroid.show('Gagal memuat detail visitor', ToastAndroid.SHORT);
    } finally {
      if (isMounted.current) {
        setLoadingVisitor(false);
      }
    }
  };

  // [BARU] Listener untuk menangkap klik Notifikasi
  useEffect(() => {
    // Gunakan Optional Chaining ganda agar aman
    if (route?.params?.openApproval) {
      console.log('Membuka Approval dari Notifikasi');

      setOtorisasiVisible(true);
      fetchPendingAuth();

      // Reset params
      navigation.setParams({openApproval: null});
    }
  }, [route, fetchPendingAuth, navigation]);

  // Tambahkan ini di deretan useMemo Anda
  const branchNameMap = useMemo(() => {
    const map = {};
    branchList.forEach(cab => {
      const kode = cab.gdg_kode || cab.kode;
      const nama = cab.gdg_nama || cab.nama;
      if (kode) {
        map[kode] = nama;
      }
    });
    return map;
  }, [branchList]);

  // [BARU] Logic Pengelompokan Data per Cabang
  const groupedAuthList = useMemo(() => {
    if (!authList.length) {
      return [];
    }

    const groups = {};
    authList.forEach(item => {
      const cab = item.o_cab || 'LAINNYA'; // Fallback jika null
      if (!groups[cab]) {
        groups[cab] = [];
      }
      groups[cab].push(item);
    });

    // Ubah ke array agar bisa dirender FlatList: [{ branch: 'K01', data: [...] }, ...]
    return Object.keys(groups)
      .sort()
      .map(key => ({
        branch: key,
        // AMBIL NAMA DARI MAP, JIKA TIDAK ADA PAKAI KODE
        branchName: branchNameMap[key] || `CABANG ${key}`,
        data: groups[key],
      }));
  }, [authList, branchNameMap]);

  // [BARU] Toggle Expand/Collapse Cabang
  const toggleBranch = useCallback(branchCode => {
    setExpandedBranch(prev => (prev === branchCode ? null : branchCode));
  }, []);

  // 2. Process Request (Approve/Reject)
  const handleProcessAuth = useCallback(
    async (item, action) => {
      setProcessingAuth(item.o_nomor);
      try {
        await processAuthorizationApi(item.o_nomor, action, userToken);

        ToastAndroid.show(
          `Otorisasi berhasil di-${action === 'APPROVE' ? 'setujui' : 'tolak'}`,
          ToastAndroid.SHORT,
        );

        // Update list lokal
        setAuthList(prev => prev.filter(req => req.o_nomor !== item.o_nomor));
      } catch (error) {
        console.log('Err Process Auth:', error);
        const msg =
          error.response?.data?.message || 'Gagal memproses otorisasi';
        Alert.alert('Gagal', msg);
      } finally {
        if (isMounted.current) {
          setProcessingAuth(null);
        }
      }
    },
    [userToken],
  );

  // Handler Saat Produk Diklik
  // const handleCheckStock = async item => {
  //   setSelectedProductItem(item);
  //   setStockModalVisible(true);
  //   setLoadingStockSpread(true);
  //   setStockSpreadList([]);

  //   try {
  //     // Panggil API Cek Stok (Kirim Kode & Ukuran)
  //     const res = await getDashboardStockSpreadApi(
  //       item.KODE,
  //       item.UKURAN,
  //       userToken,
  //     );
  //     if (isMounted.current) {
  //       setStockSpreadList(res.data.data || []);
  //     }
  //   } catch (error) {
  //     Alert.alert('Gagal', 'Gagal memuat data stok.');
  //   } finally {
  //     if (isMounted.current) {
  //       setLoadingStockSpread(false);
  //     }
  //   }
  // };

  // Handler 1: Untuk Top Product (Melihat Penjualan - HIJAU)
  const handleCheckSalesDetail = async item => {
    setModalType('SALES'); // Set tipe ke SALES
    setSelectedProductItem(item);
    setStockModalVisible(true);
    setLoadingStockSpread(true);
    setStockSpreadList([]);

    try {
      const res = await getDashboardProductSalesSpreadApi(
        item.KODE,
        item.UKURAN,
        userToken,
      );
      if (isMounted.current) {
        setStockSpreadList(res.data.data || []);
      }
    } catch (error) {
      console.log('Err Sales Spread:', error);
    } finally {
      if (isMounted.current) {
        setLoadingStockSpread(false);
      }
    }
  };

  // Handler 2: Untuk Stok Kosong (Melihat Stok Real - BIRU) -> TAMBAHKAN INI
  const handleCheckRealStock = async item => {
    setModalType('STOCK'); // Set tipe ke STOCK
    setSelectedProductItem(item);
    setStockModalVisible(true);
    setLoadingStockSpread(true);
    setStockSpreadList([]);

    try {
      // Panggil API Stok (tmasterstok)
      const res = await getDashboardStockSpreadApi(
        item.kode || item.KODE, // Sesuaikan casing properti dari list empty stock
        item.ukuran || item.UKURAN,
        userToken,
      );
      if (isMounted.current) {
        setStockSpreadList(res.data.data || []);
      }
    } catch (error) {
      console.log('Err Stock Spread:', error);
    } finally {
      if (isMounted.current) {
        setLoadingStockSpread(false);
      }
    }
  };

  // Function Fetch
  // const fetchTrends = useCallback(
  //   async (filter = 'ALL') => {
  //     try {
  //       const res = await getDashboardTrendsApi(userToken, filter);
  //       if (isMounted.current) {
  //         setTrends(res.data.data || {kain: [], lengan: []});
  //         setLoadingTrends(false);
  //       }
  //     } catch (error) {
  //       console.log('Err Trends:', error.message);
  //       if (isMounted.current) {
  //         setLoadingTrends(false);
  //       }
  //     }
  //   },
  //   [userToken],
  // );

  // Function Load Data
  // 1. Fetch Stok Kosong (Dipanggil oleh Modal)
  // Bungkus dengan useCallback
  const fetchEmptyStock = useCallback(
    async (search = '', branch = '') => {
      setLoadingEmptyStock(true);
      try {
        const target =
          branch || (userInfo.cabang === 'KDC' ? 'K01' : userInfo.cabang);

        // Debug log untuk memastikan tidak looping
        // console.log(`Fetching Empty Stock...`);

        const res = await getEmptyStockRegulerApi(userToken, search, target);
        if (isMounted.current) {
          setEmptyStockList(res.data.data || []);
        }
      } catch (error) {
        console.log('Err Empty Stock:', error);
      } finally {
        if (isMounted.current) {
          setLoadingEmptyStock(false);
        }
      }
    },
    [userToken, userInfo.cabang],
  );

  // Handler Buka Menu
  // const handleOpenEmptyStock = () => {
  //   closeDrawer();
  //   setEmptyStockModalVisible(true);
  //   // Reset Filter & Load awal (Default ke K01 jika KDC)
  //   setEmptyStockBranchFilter(
  //     userInfo.cabang === 'KDC' ? 'K01' : userInfo.cabang,
  //   );
  //   fetchEmptyStock('', userInfo.cabang === 'KDC' ? 'K01' : userInfo.cabang);
  // };

  // --- RENDER COMPONENTS ---
  const scrollContentWrapperStyle = isTablet
    ? styles.contentWrapperTablet
    : null;

  const modalContentTabletStyle = isTablet ? styles.modalContentTablet : null;

  const renderItem = useCallback(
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

  const isKdc = userInfo.cabang === 'KDC';
  const pace = getMonthPace();
  const targetPct =
    targetSummary.target > 0
      ? (targetSummary.nominal / targetSummary.target) * 100
      : 0;

  const handlePiutangPress = () => {
    if (dashboardBranchFilter !== 'ALL') {
      handleOpenDetail({
        cabang_kode: dashboardBranchFilter,
        cabang_nama: `Cabang ${dashboardBranchFilter}`,
      });
    } else {
      setBranchModalVisible(true);
    }
  };

  const renderHero = () => (
    <View style={styles.mdHero}>
      <View style={styles.mdHeroTop}>
        <View style={styles.flex1}>
          <Text style={styles.mdHeroName} numberOfLines={1}>
            {userInfo.nama}
          </Text>
          <Text style={styles.mdHeroRole}>
            {isKdc ? 'Head Office' : userInfo.cabang}
          </Text>
        </View>
        {showSidebar && (
          <TouchableOpacity onPress={openDrawer} style={styles.mdMenuBtn}>
            <Icon name="menu" size={20} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {isKdc && (
        <TouchableOpacity
          style={styles.mdFilterPill}
          onPress={() => setBranchSelectorVisible(true)}
          activeOpacity={0.7}>
          <Icon name="map-pin" size={13} color="#fff" />
          <Text style={styles.mdFilterText}>
            {dashboardBranchFilter === 'ALL'
              ? 'Semua cabang'
              : dashboardBranchFilter}
          </Text>
          <Icon name="chevron-down" size={14} color="#fff" />
        </TouchableOpacity>
      )}

      <Text style={styles.mdHeroLabel}>Omset hari ini</Text>
      {loadingStats ? (
        <ActivityIndicator color="#fff" style={styles.mdHeroSpinner} />
      ) : (
        <CountUp
          value={todayStats.sales}
          formatter={formatRupiah}
          style={styles.mdHeroValue}
        />
      )}

      <View style={styles.mdStatsRow}>
        <View style={styles.mdStat}>
          <CountUp value={todayStats.qty} style={styles.mdStatValue} />
          <Text style={styles.mdStatLabel}>Pcs terjual</Text>
        </View>
        <View style={styles.mdStatDivider} />
        <View style={styles.mdStat}>
          <CountUp value={todayStats.trx} style={styles.mdStatValue} />
          <Text style={styles.mdStatLabel}>Transaksi</Text>
        </View>
        <View style={styles.mdStatDivider} />
        <TouchableOpacity
          style={styles.mdStat}
          onPress={handleOpenVisitorStats}
          activeOpacity={0.7}>
          <CountUp value={todayStats.visits || 0} style={styles.mdStatValue} />
          <View style={styles.mdStatLabelRow}>
            <Text style={styles.mdStatLabel}>Visitor</Text>
            <Icon name="chevron-right" size={12} color={C.onNavyMuted} />
          </View>
        </TouchableOpacity>
      </View>

      <View style={styles.mdWeekWrap}>
        <View style={styles.mdWeekHead}>
          <Text style={styles.mdWeekTitle}>7 hari terakhir</Text>
          <Text style={styles.mdWeekTitle}>
            Tertinggi {formatCompact(Math.max(...salesChart.data, 0))}
          </Text>
        </View>
        {loadingChart ? (
          <View style={styles.mdWeekLoading}>
            <ActivityIndicator size="small" color={C.onNavyMuted} />
          </View>
        ) : (
          <WeekBars labels={salesChart.labels} data={salesChart.data} />
        )}
      </View>
    </View>
  );

  const renderAttention = () => {
    const minusCount = (negativeStockList || []).length;
    const authCount = authList.length;
    const rows = [];

    if (canAuthorize) {
      rows.push({
        key: 'auth',
        icon: 'check-circle',
        tone: authCount > 0 ? C.toneWarn : C.toneGood,
        title: 'Menunggu otorisasi',
        value: authCount > 0 ? `${authCount} permintaan` : 'Tidak ada',
        loading: loadingAuth && authCount === 0,
        onPress: () => {
          setOtorisasiVisible(true);
          fetchPendingAuth();
        },
      });
    }
    if (isKdc) {
      rows.push({
        key: 'piutang',
        icon: 'clock',
        tone: C.toneWarn,
        title: 'Piutang berjalan',
        value: formatRupiah(piutang),
        loading: loadingPiutang,
        onPress: handlePiutangPress,
      });
    }
    rows.push({
      key: 'minus',
      icon: 'alert-triangle',
      tone: minusCount > 0 ? C.toneBad : C.toneGood,
      title: 'Stok minus',
      value: minusCount > 0 ? `${minusCount} item` : 'Aman',
      loading: loadingNegativeStock,
    });

    return (
      <View style={styles.mdSection}>
        <View style={styles.mdSectionHead}>
          <Text style={styles.mdSectionTitle}>Perlu perhatian</Text>
        </View>
        <View style={styles.mdPanel}>
          {rows.map((r, i) => (
            <AttentionRow key={r.key} {...r} divider={i > 0} />
          ))}
        </View>
      </View>
    );
  };

  const renderTarget = () => {
    const gap = targetPct - pace;
    const tone =
      targetPct >= 100 ? C.toneGood : gap >= 0 ? C.toneBlue : C.toneWarn;
    let status = 'Target tercapai';
    if (targetPct < 100) {
      status =
        gap >= 0
          ? `Di depan patokan ${pctText(gap)} poin`
          : `Tertinggal ${pctText(Math.abs(gap))} poin`;
    }
    const sisa = Math.max(targetSummary.target - targetSummary.nominal, 0);

    return (
      <View style={styles.mdSection}>
        <View style={styles.mdSectionHead}>
          <Text style={styles.mdSectionTitle}>Pencapaian bulan ini</Text>
          <Text style={styles.mdSectionNote}>
            Target {formatCompact(targetSummary.target)}
          </Text>
        </View>
        <View style={[styles.mdPanel, styles.mdPanelPad]}>
          {loadingTarget ? (
            <ActivityIndicator size="small" color={C.blue} />
          ) : (
            <>
              <View style={styles.mdTargetTop}>
                <Text style={[styles.mdTargetPct, {color: tone.fg}]}>
                  {pctText(targetPct)}%
                </Text>
                <View>
                  <CountUp
                    value={targetSummary.nominal}
                    formatter={formatRupiah}
                    style={styles.mdTargetNominal}
                  />
                  <Text style={styles.mdTargetSub}>
                    Sisa {formatCompact(sisa)}
                  </Text>
                </View>
              </View>
              <View style={styles.mdTrackWrap}>
                <PaceBar value={targetPct} pace={pace} color={tone.fg} />
              </View>
              <View style={styles.mdTargetFoot}>
                <Text style={styles.mdTargetFootText}>
                  Patokan hari ini {pctText(pace)}%
                </Text>
                <Text style={[styles.mdStatusText, {color: tone.fg}]}>
                  {status}
                </Text>
              </View>
            </>
          )}
        </View>
      </View>
    );
  };

  const renderBranchRanking = () => {
    if (!isKdc) {
      return null;
    }
    return (
      <View style={styles.mdSection}>
        <View style={styles.mdSectionHead}>
          <Text style={styles.mdSectionTitle}>Performa cabang</Text>
          <Text style={styles.mdSectionNote}>
            Garis hitam = patokan hari ini
          </Text>
        </View>
        <View style={styles.mdPanel}>
          {loadingBranch ? (
            <ActivityIndicator
              size="small"
              color={C.blue}
              style={styles.margin20}
            />
          ) : branchPerformance.length === 0 ? (
            <View style={styles.mdEmptyRow}>
              <Text style={styles.mdEmptyText}>Belum ada data cabang.</Text>
            </View>
          ) : (
            branchPerformance.map((b, i) => {
              const ach = Number(b.ach) || 0;
              const tone =
                ach >= 100 ? C.toneGood : ach >= pace ? C.toneBlue : C.toneWarn;
              return (
                <View
                  key={b.kode_cabang}
                  style={[styles.mdBranchRow, i > 0 && styles.mdRowDivider]}>
                  <View style={styles.mdBranchTop}>
                    <Text style={styles.mdBranchRank}>{i + 1}</Text>
                    <View style={styles.flex1}>
                      <Text style={styles.mdBranchName} numberOfLines={1}>
                        {b.nama_cabang}
                      </Text>
                      <Text style={styles.mdBranchMeta}>
                        {formatCompact(b.nominal)} dari{' '}
                        {formatCompact(b.target)}
                      </Text>
                    </View>
                    <Text style={[styles.mdBranchPct, {color: tone.fg}]}>
                      {pctText(ach)}%
                    </Text>
                  </View>
                  <View style={styles.mdBranchBar}>
                    <PaceBar
                      value={ach}
                      pace={pace}
                      color={tone.fg}
                      height={6}
                    />
                  </View>
                </View>
              );
            })
          )}
        </View>
      </View>
    );
  };

  const renderTopProducts = () => {
    const maxQty =
      topProducts.length > 0 ? Number(topProducts[0].TOTAL) || 1 : 1;
    const isFiltered = dashboardBranchFilter !== 'ALL';
    return (
      <View style={styles.mdSection}>
        <View style={styles.mdSectionHead}>
          <Text style={styles.mdSectionTitle}>Produk terlaris</Text>
          <Text style={styles.mdSectionNote}>
            {isFiltered ? 'Bulan ini' : 'Bulan ini, ketuk untuk per cabang'}
          </Text>
        </View>
        <View style={styles.mdPanel}>
          {loadingTopProducts ? (
            <ActivityIndicator
              size="small"
              color={C.blue}
              style={styles.margin20}
            />
          ) : topProducts.length === 0 ? (
            <View style={styles.mdEmptyRow}>
              <Text style={styles.mdEmptyText}>
                Belum ada penjualan bulan ini.
              </Text>
            </View>
          ) : (
            topProducts.map((item, i) => (
              <TouchableOpacity
                key={`${item.KODE}-${item.UKURAN}-${i}`}
                style={[styles.mdProdRow, i > 0 && styles.mdRowDivider]}
                activeOpacity={0.6}
                disabled={isFiltered}
                onPress={() => handleCheckSalesDetail(item)}>
                <Text style={styles.mdBranchRank}>{i + 1}</Text>
                <View style={styles.mdProdBody}>
                  <Text style={styles.mdBranchName} numberOfLines={1}>
                    {item.NAMA}
                  </Text>
                  <Text style={styles.mdBranchMeta}>
                    Ukuran {item.UKURAN}, kode {item.KODE}
                  </Text>
                  <View style={styles.mdProdBar}>
                    <PaceBar
                      value={((Number(item.TOTAL) || 0) / maxQty) * 100}
                      color={i === 0 ? C.blue : '#9DB7E8'}
                      height={4}
                    />
                  </View>
                </View>
                <View>
                  <Text style={styles.mdProdQty}>{item.TOTAL}</Text>
                  <Text style={styles.mdProdUnit}>pcs</Text>
                </View>
                {!isFiltered && (
                  <Icon
                    name="chevron-right"
                    size={18}
                    color={C.muted}
                    style={styles.marginLeft4}
                  />
                )}
              </TouchableOpacity>
            ))
          )}
        </View>
      </View>
    );
  };

  const renderAttributes = () => {
    const items = trends[attrTab] || [];
    const total = items.reduce((s, it) => s + Number(it.total_qty || 0), 0);
    const rows = items
      .map(it => {
        const qty = Number(it.total_qty || 0);
        return {
          label: it.kategori || 'Lainnya',
          qty,
          pct: total > 0 ? (qty / total) * 100 : 0,
        };
      })
      .filter(r => r.pct >= 1);

    return (
      <View style={styles.mdSection}>
        <View style={styles.mdSectionHead}>
          <Text style={styles.mdSectionTitle}>Komposisi penjualan</Text>
          <Text style={styles.mdSectionNote}>Berdasarkan qty</Text>
        </View>
        <View style={styles.mdPanel}>
          <View style={styles.mdSeg}>
            {[
              {key: 'kain', label: 'Jenis kain'},
              {key: 'lengan', label: 'Tipe lengan'},
            ].map(t => (
              <TouchableOpacity
                key={t.key}
                style={[
                  styles.mdSegBtn,
                  attrTab === t.key && styles.mdSegBtnOn,
                ]}
                onPress={() => setAttrTab(t.key)}
                activeOpacity={0.8}>
                <Text
                  style={[
                    styles.mdSegText,
                    attrTab === t.key && styles.mdSegTextOn,
                  ]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {loadingTrends ? (
            <ActivityIndicator
              size="small"
              color={C.blue}
              style={styles.margin20}
            />
          ) : rows.length === 0 ? (
            <View style={styles.mdEmptyRow}>
              <Text style={styles.mdEmptyText}>Belum ada data.</Text>
            </View>
          ) : (
            rows.map((r, i) => (
              <View key={`${r.label}-${i}`} style={styles.mdAttrRow}>
                <View style={styles.mdAttrTop}>
                  <Text
                    style={[
                      styles.mdBranchName,
                      i > 0 && styles.mdAttrLabelRest,
                    ]}
                    numberOfLines={1}>
                    {r.label}
                  </Text>
                  <Text style={styles.mdBranchMeta}>
                    {r.qty} pcs {Math.round(r.pct)}%
                  </Text>
                </View>
                <PaceBar
                  value={r.pct}
                  color={i === 0 ? C.blue : '#9DB7E8'}
                  height={6}
                />
              </View>
            ))
          )}
        </View>
      </View>
    );
  };

  const renderNegativeStock = () => {
    const data = negativeStockList || [];
    const shown = showAllMinus ? data : data.slice(0, 8);
    const showBranch = dashboardBranchFilter === 'ALL';
    return (
      <View style={styles.mdSection}>
        <View style={styles.mdSectionHead}>
          <Text style={styles.mdSectionTitle}>Stok minus</Text>
          {data.length > 0 && (
            <Text style={[styles.mdSectionNote, {color: C.bad}]}>
              {data.length} item
            </Text>
          )}
        </View>
        <View style={styles.mdPanel}>
          {loadingNegativeStock ? (
            <ActivityIndicator
              size="small"
              color={C.bad}
              style={styles.margin20}
            />
          ) : data.length === 0 ? (
            <View style={styles.mdEmptyRow}>
              <Icon name="check" size={16} color={C.toneGood.fg} />
              <Text style={styles.mdEmptyText}>Tidak ada stok minus.</Text>
            </View>
          ) : (
            <>
              {shown.map((item, i) => (
                <View
                  key={`${item.kode}-${item.ukuran}-${i}`}
                  style={[styles.mdProdRow, i > 0 && styles.mdRowDivider]}>
                  <View style={styles.flex1}>
                    <Text style={styles.mdBranchName} numberOfLines={2}>
                      {item.nama}
                    </Text>
                    <Text style={styles.mdBranchMeta}>
                      Ukuran {item.ukuran}, kode {item.kode}
                    </Text>
                    {showBranch ? (
                      <View style={styles.mdChip}>
                        <Text style={styles.mdChipText}>
                          {item.cabang_nama || item.cabang_kode}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.mdMinusQty}>{item.stok}</Text>
                </View>
              ))}
              {data.length > 8 && (
                <TouchableOpacity
                  style={styles.mdMore}
                  onPress={() => setShowAllMinus(v => !v)}>
                  <Text style={styles.mdMoreText}>
                    {showAllMinus
                      ? 'Tampilkan lebih sedikit'
                      : `Tampilkan ${data.length - 8} lainnya`}
                  </Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
        {data.length > 0 && (
          <Text style={styles.mdFootNote}>
            Sesuaikan lewat stok opname agar stok sistem sama dengan fisik.
          </Text>
        )}
      </View>
    );
  };

  return (
    <View
      style={styles.screenContainer}
      {...(showSidebar ? panResponder.panHandlers : {})}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />
      <ScrollView
        style={styles.mdScroll}
        contentContainerStyle={styles.mdScrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#fff"
            colors={[C.blue]}
            progressBackgroundColor="#fff"
          />
        }>
        {renderHero()}
        <View style={scrollContentWrapperStyle}>
          <View style={styles.mdBody}>
            {renderAttention()}
            {renderTarget()}
            {dashboardBranchFilter === 'ALL' && renderBranchRanking()}
            {renderTopProducts()}
            {renderAttributes()}
            {renderNegativeStock()}
          </View>
        </View>
      </ScrollView>

      {/* --- SIDEBAR DRAWER --- */}
      {showSidebar && (
        <>
          {/* Backdrop */}
          {isDrawerOpen && (
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={closeDrawer}>
              <Animated.View
                style={[styles.backdrop, {opacity: backdropOpacity}]}
              />
            </TouchableOpacity>
          )}

          {/* Drawer Content */}
          <Animated.View
            style={[
              styles.drawerContainer,
              {transform: [{translateX: drawerTranslateX}]},
            ]}>
            <View style={styles.flex1}>
              <View style={styles.drawerHeader}>
                <View style={styles.drawerAvatar}>
                  <Text style={styles.avatarText}>
                    {userInfo.nama.charAt(0)}
                  </Text>
                </View>
                <View>
                  <Text style={styles.drawerName}>{userInfo.nama}</Text>
                  <Text style={styles.drawerRole}>
                    {userInfo?.nama?.toUpperCase().includes('RIO')
                      ? 'Audit'
                      : userInfo?.nama?.toUpperCase().includes('ESTU')
                      ? 'Supervisor'
                      : 'Manager'}
                  </Text>
                </View>
              </View>

              <View style={styles.marginTop20}>
                <Text style={styles.drawerSectionTitle}>Aplikasi</Text>

                {/* MENU OTORISASI: Hanya muncul jika canAuthorize = true (Haris/Darul) */}
                {canAuthorize && (
                  <TouchableOpacity
                    style={styles.drawerItem}
                    onPress={() => {
                      closeDrawer();
                      setOtorisasiVisible(true);
                      fetchPendingAuth(); // [NEW] Fetch data when opening
                    }}>
                    <Icon
                      name="check-circle" // Changed icon to match 'Approval'
                      size={20}
                      color="#546E7A"
                      style={styles.marginRight15}
                    />
                    <Text style={styles.drawerItemText}>
                      Otorisasi (Approval)
                    </Text>
                  </TouchableOpacity>
                )}

                {/* MENU LAIN: Muncul untuk semua yang punya akses sidebar (termasuk Estu) */}
                <TouchableOpacity
                  style={styles.drawerItem}
                  onPress={() => {
                    closeDrawer();
                    setEmptyStockModalVisible(true);
                  }}>
                  <Icon
                    name="alert-octagon"
                    size={20}
                    color="#546E7A"
                    style={styles.marginRight15}
                  />
                  <Text style={styles.drawerItemText}>Laporan Stok Kosong</Text>
                </TouchableOpacity>

                {/* --- MENU STOK OPNAME (KHUSUS RIO & ADMIN) --- */}
                {(userInfo?.kode === 'RIO' ||
                  userInfo?.nama?.toUpperCase().includes('RIO') ||
                  userInfo?.nama?.toUpperCase().includes('ADMIN') ||
                  userInfo?.kode === 'ADMIN') && (
                  <TouchableOpacity
                    style={styles.drawerItem}
                    onPress={() => {
                      closeDrawer();
                      navigation.navigate('StokOpname');
                    }}>
                    <Icon
                      name="clipboard"
                      size={20}
                      color="#546E7A"
                      style={styles.marginRight15}
                    />
                    <Text style={styles.drawerItemText}>Stok Opname</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <View style={styles.drawerFooter}>
              <TouchableOpacity style={styles.logoutButton} onPress={logout}>
                <Icon
                  name="log-out"
                  size={20}
                  color="#D32F2F"
                  style={styles.marginRight10}
                />
                <Text style={[styles.drawerItemText, styles.dangerText]}>
                  Keluar
                </Text>
              </TouchableOpacity>
              <Text style={styles.versionText}>Versi {appVersion}</Text>
            </View>
          </Animated.View>
        </>
      )}

      <BranchSelectorModal
        visible={branchSelectorVisible}
        onClose={() => setBranchSelectorVisible(false)}
        branches={branchList}
        selected={dashboardBranchFilter}
        onSelect={handleFilterChange}
        isTablet={isTablet}
      />

      {/* --- MODAL OTORISASI (Hanya dirender jika punya akses, untuk keamanan extra) --- */}
      {canAuthorize && (
        <Modal
          visible={otorisasiVisible}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setOtorisasiVisible(false)}>
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalContent,
                styles.height80,
                modalContentTabletStyle,
              ]}>
              {/* Taller modal */}
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Daftar Persetujuan</Text>
                <View style={styles.rowCenter}>
                  {/* Refresh Button */}
                  <TouchableOpacity
                    onPress={fetchPendingAuth}
                    style={styles.marginRight15}>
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
                  <Text style={styles.textGrayMt10}>Memuat data...</Text>
                </View>
              ) : (
                <FlatList
                  data={groupedAuthList}
                  keyExtractor={item => item.branch}
                  renderItem={renderItem}
                  // [OPTIMASI FLATLIST WAJIB]
                  initialNumToRender={5} // Render 5 item pertama saja agar cepat muncul
                  windowSize={5} // Kurangi memori window render (default 21)
                  maxToRenderPerBatch={5} // Batasi render per batch
                  removeClippedSubviews={true} // Hapus view yang tidak terlihat dari memori (Android)
                  updateCellsBatchingPeriod={50}
                  contentContainerStyle={styles.padding16}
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
      )}

      {/* --- MODAL PIUTANG LIST & DETAIL (TETAP SAMA) --- */}
      <Modal
        visible={branchModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setBranchModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Piutang Per Cabang</Text>
              <TouchableOpacity onPress={() => setBranchModalVisible(false)}>
                <Icon name="x" size={24} color="#333" />
              </TouchableOpacity>
            </View>
            {loadingPiutangList ? (
              <ActivityIndicator
                size="large"
                color="#1976D2"
                style={styles.marginTop20}
              />
            ) : (
              <FlatList
                data={piutangList}
                keyExtractor={item => item.cabang_kode}
                contentContainerStyle={styles.padding16}
                renderItem={({item}) => (
                  <TouchableOpacity
                    style={styles.piutangItem}
                    onPress={() => handleOpenDetail(item)}>
                    <View>
                      <Text style={styles.piutangCabangName}>
                        {item.cabang_nama}
                      </Text>
                      <Text style={styles.piutangCabangCode}>
                        {item.cabang_kode}
                      </Text>
                    </View>
                    <View style={styles.alignEnd}>
                      <Text style={styles.piutangAmount}>
                        {formatRupiah(item.sisa_piutang)}
                      </Text>
                      <Text style={styles.detailLink}>Lihat Detail</Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      <Modal
        visible={detailModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setDetailModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Invoice: {selectedBranch?.nama}
              </Text>
              <TouchableOpacity onPress={() => setDetailModalVisible(false)}>
                <Icon name="x" size={24} color="#333" />
              </TouchableOpacity>
            </View>
            {loadingDetail ? (
              <ActivityIndicator
                size="large"
                color="#1976D2"
                style={styles.marginTop20}
              />
            ) : (
              <FlatList
                data={detailInvoices}
                keyExtractor={(item, index) => `${item.invoice}-${index}`}
                contentContainerStyle={styles.padding16}
                renderItem={({item}) => (
                  <View style={styles.invoiceItem}>
                    {/* Bagian Kiri: Info Customer & Invoice */}
                    <View style={styles.flex1Mr10}>
                      {/* TAMPILKAN NAMA CUSTOMER */}
                      <Text style={styles.customerName} numberOfLines={1}>
                        {item.nama_customer}
                      </Text>

                      <View style={styles.modalHeight}>
                        <Text style={styles.invoiceNo}>{item.invoice}</Text>
                        <Text style={styles.dotSeparator}>•</Text>
                        <Text style={styles.invoiceDate}>{item.tanggal}</Text>
                      </View>
                    </View>

                    {/* Bagian Kanan: Nominal */}
                    <View style={styles.alignEnd}>
                      <Text style={styles.invoiceLabel}>Sisa:</Text>
                      <Text style={styles.invoiceAmount}>
                        {formatRupiah(item.sisa_piutang)}
                      </Text>
                    </View>
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* --- MODAL RINCIAN PENJUALAN (DULU CEK STOK) --- */}
      <Modal
        visible={stockModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setStockModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.modalHeight]}>
            <View style={styles.modalHeader}>
              <View style={styles.flex1}>
                {/* JUDUL DINAMIS */}
                <Text style={styles.modalTitle}>
                  {modalType === 'SALES'
                    ? 'Rincian Penjualan Cabang'
                    : 'Sebaran Stok Real'}
                </Text>
                <Text style={styles.subText}>
                  {selectedProductItem?.NAMA ||
                    selectedProductItem?.nama_barang}{' '}
                  ({selectedProductItem?.UKURAN || selectedProductItem?.ukuran})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setStockModalVisible(false)}>
                <Icon name="x" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            {loadingStockSpread ? (
              <ActivityIndicator
                size="large"
                color={modalType === 'SALES' ? '#2E7D32' : '#1976D2'} // Warna Spinner Dinamis
                style={styles.margin30}
              />
            ) : (
              <ScrollView contentContainerStyle={styles.padding20}>
                {stockSpreadList.length === 0 ? (
                  <View style={styles.centerPadding20}>
                    <Icon name="info" size={40} color="#ccc" />
                    <Text style={styles.emptyText}>
                      {modalType === 'SALES'
                        ? 'Belum ada data penjualan.'
                        : 'Stok kosong di semua cabang.'}
                    </Text>
                  </View>
                ) : (
                  stockSpreadList.map((stok, i) => (
                    <View key={i} style={styles.stockRow}>
                      <View style={styles.rowCenter}>
                        <Icon
                          name="map-pin"
                          size={14}
                          color={modalType === 'SALES' ? '#2E7D32' : '#1976D2'}
                          style={styles.marginRight8}
                        />
                        <Text style={styles.stockBranchName}>
                          {stok.nama_cabang || stok.cabang}
                        </Text>
                      </View>

                      {/* BADGE DINAMIS (HIJAU UNTUK SALES, BIRU UNTUK STOK) */}
                      <View
                        style={[
                          styles.stockBadge,
                          modalType === 'SALES'
                            ? styles.stockBadgeSales
                            : styles.stockBadgeStock,
                        ]}>
                        <Text
                          style={[
                            styles.stockBadgeText,
                            modalType === 'SALES'
                              ? styles.stockBadgeTextSales
                              : styles.stockBadgeTextStock,
                          ]}>
                          {stok.qty}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            )}

            <View style={styles.stockFooter}>
              <Text style={styles.footerNote}>
                {modalType === 'SALES'
                  ? 'Total qty terjual bulan ini per cabang'
                  : 'Sisa stok fisik di masing-masing cabang'}
              </Text>
            </View>
          </View>
        </View>
      </Modal>

      {/* Gunakan Component EmptyStockModal yang sudah dipisah */}
      <EmptyStockModal
        visible={emptyStockModalVisible}
        onClose={() => setEmptyStockModalVisible(false)}
        branchList={branchList}
        userBranch={userInfo.cabang}
        onFetchData={fetchEmptyStock}
        dataList={emptyStockList}
        loading={loadingEmptyStock}
        // GANTI DARI handleCheckSalesDetail KE handleCheckRealStock
        onItemPress={handleCheckRealStock}
      />

      {/* --- MODAL DAFTAR LOST ORDER (VISITOR) --- */}
      <Modal
        visible={visitorModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setVisitorModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.height80]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Detail Visitor Gagal Beli</Text>
              <TouchableOpacity onPress={() => setVisitorModalVisible(false)}>
                <Icon name="x" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            {loadingVisitor ? (
              <ActivityIndicator
                size="large"
                color="#1976D2"
                style={styles.marginTop50}
              />
            ) : visitorData.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Icon name="user-check" size={48} color="#4CAF50" />
                <Text style={styles.centerGrayText}>
                  Semua pengunjung sukses belanja hari ini.{'\n'}Belum ada Lost
                  Order!
                </Text>
              </View>
            ) : (
              <FlatList
                data={visitorData}
                keyExtractor={item => item.lo_id.toString()}
                contentContainerStyle={styles.padding16}
                renderItem={({item}) => (
                  <View style={styles.invoiceItem}>
                    <View style={styles.flex1Mr10}>
                      <Text style={styles.customerName} numberOfLines={1}>
                        {item.lo_produk_nama} ({item.lo_ukuran})
                      </Text>
                      <Text style={styles.labelSmall}>
                        <Icon name="user-x" size={10} color="#D32F2F" />{' '}
                        {item.lo_customer_nama || 'Tanpa Nama'} - Cab:{' '}
                        {item.lo_cabang}
                      </Text>
                    </View>
                    <View style={styles.alignEnd}>
                      <Text
                        style={[styles.invoiceAmount, styles.dangerTextSmall]}>
                        {item.lo_alasan}
                      </Text>
                      <Text style={styles.invoiceLabel}>
                        Qty: {item.lo_qty} Pcs
                      </Text>
                    </View>
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  // --- STYLES DRAWER BARU ---
  // --- MANAGEMENT DASHBOARD (md*) ---
  mdScroll: {flex: 1, backgroundColor: C.paper},
  mdScrollContent: {paddingBottom: 40},
  mdBody: {paddingHorizontal: 16},

  mdHero: {
    backgroundColor: C.navy,
    paddingTop: (StatusBar.currentHeight || 24) + 16,
    paddingHorizontal: 20,
    paddingBottom: 22,
  },
  mdHeroTop: {flexDirection: 'row', alignItems: 'center'},
  mdHeroName: {color: '#fff', fontSize: 17, fontWeight: '600'},
  mdHeroRole: {color: C.onNavyMuted, fontSize: 13, marginTop: 2},
  mdMenuBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  mdFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 16,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  mdFilterText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    marginHorizontal: 6,
  },
  mdHeroLabel: {color: C.onNavyMuted, fontSize: 13, marginTop: 22},
  mdHeroValue: {
    color: '#fff',
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -0.8,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  mdHeroSpinner: {alignSelf: 'flex-start', height: 44, marginTop: 4},
  mdStatsRow: {
    flexDirection: 'row',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  mdStat: {flex: 1},
  mdStatDivider: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.14)',
    marginHorizontal: 14,
  },
  mdStatValue: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  mdStatLabelRow: {flexDirection: 'row', alignItems: 'center', marginTop: 2},
  mdStatLabel: {color: C.onNavyMuted, fontSize: 12, marginTop: 2},

  mdWeekWrap: {marginTop: 24},
  mdWeekHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  mdWeekTitle: {color: C.onNavyMuted, fontSize: 12},
  mdWeekRow: {flexDirection: 'row'},
  mdWeekCol: {flex: 1, marginHorizontal: 3},
  mdWeekBarArea: {height: 56, justifyContent: 'flex-end'},
  mdWeekBar: {
    width: '100%',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  mdWeekBarToday: {backgroundColor: '#fff'},
  mdWeekLabel: {
    fontSize: 10,
    color: C.onNavyMuted,
    textAlign: 'center',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  mdWeekLabelToday: {color: '#fff', fontWeight: '700'},
  mdWeekLoading: {height: 78, justifyContent: 'center'},

  mdSection: {marginTop: 24},
  mdSectionHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  mdSectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: C.ink,
    letterSpacing: -0.2,
  },
  mdSectionNote: {fontSize: 12, color: C.muted},
  mdPanel: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
    overflow: 'hidden',
  },
  mdPanelPad: {padding: 16},

  mdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  mdRowDivider: {borderTopWidth: 1, borderTopColor: C.line},
  mdRowIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  mdRowBody: {flex: 1},
  mdRowTitle: {fontSize: 14, fontWeight: '600', color: C.ink},
  mdRowValue: {fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums']},

  mdTargetTop: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  mdTargetPct: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  mdTargetNominal: {
    fontSize: 15,
    fontWeight: '600',
    color: C.ink,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  mdTargetSub: {fontSize: 12, color: C.muted, textAlign: 'right', marginTop: 2},
  mdTrackWrap: {marginTop: 16, marginBottom: 14, paddingVertical: 4},
  mdTrack: {backgroundColor: C.track, width: '100%'},
  mdFill: {height: '100%'},
  mdPaceTick: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    width: 2,
    marginLeft: -1,
    borderRadius: 1,
    backgroundColor: C.ink,
  },
  mdTargetFoot: {flexDirection: 'row', justifyContent: 'space-between'},
  mdTargetFootText: {fontSize: 12, color: C.muted},
  mdStatusText: {fontSize: 12, fontWeight: '600'},

  mdBranchRow: {paddingVertical: 14, paddingHorizontal: 14},
  mdBranchTop: {flexDirection: 'row', alignItems: 'center'},
  mdBranchRank: {
    width: 22,
    fontSize: 13,
    color: C.muted,
    fontVariant: ['tabular-nums'],
  },
  mdBranchName: {fontSize: 14, fontWeight: '600', color: C.ink},
  mdBranchMeta: {
    fontSize: 12,
    color: C.muted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  mdBranchPct: {fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums']},
  mdBranchBar: {marginTop: 14, marginLeft: 22, paddingVertical: 4},

  mdProdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  mdProdBody: {flex: 1, marginHorizontal: 10},
  mdProdBar: {marginTop: 8},
  mdProdQty: {
    fontSize: 15,
    fontWeight: '700',
    color: C.ink,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  mdProdUnit: {fontSize: 11, color: C.muted, textAlign: 'right'},

  mdSeg: {
    flexDirection: 'row',
    backgroundColor: C.tint,
    borderRadius: 10,
    padding: 3,
    margin: 14,
    marginBottom: 6,
  },
  mdSegBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  mdSegBtnOn: {backgroundColor: '#fff'},
  mdSegText: {fontSize: 13, fontWeight: '600', color: C.muted},
  mdSegTextOn: {color: C.blue},
  mdAttrRow: {paddingHorizontal: 14, paddingVertical: 10},
  mdAttrTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  mdAttrLabelRest: {fontWeight: '500'},

  mdMinusQty: {
    fontSize: 15,
    fontWeight: '700',
    color: C.bad,
    marginLeft: 12,
    fontVariant: ['tabular-nums'],
  },
  mdChip: {
    alignSelf: 'flex-start',
    backgroundColor: C.tint,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 6,
  },
  mdChipText: {fontSize: 11, color: C.blue, fontWeight: '600'},
  mdMore: {
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  mdMoreText: {fontSize: 13, fontWeight: '600', color: C.blue},
  mdEmptyRow: {flexDirection: 'row', alignItems: 'center', padding: 14},
  mdEmptyText: {fontSize: 14, color: C.muted, marginLeft: 8},
  mdFootNote: {
    fontSize: 12,
    color: C.muted,
    marginTop: 8,
    paddingHorizontal: 2,
  },

  stockBadgeSales: {backgroundColor: '#E8F5E9'},
  stockBadgeStock: {backgroundColor: '#E3F2FD'},
  stockBadgeTextSales: {color: '#2E7D32'},
  stockBadgeTextStock: {color: '#1565C0'},

  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
    zIndex: 999,
  },
  drawerContainer: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    backgroundColor: '#fff',
    zIndex: 1000,
    elevation: 20,
    shadowColor: '#000',
    shadowOffset: {width: 2, height: 0},
    shadowOpacity: 0.5,
    shadowRadius: 10,
    paddingTop: 50, // Status bar
    paddingHorizontal: 20,
  },
  drawerHeader: {
    paddingBottom: 20,
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  drawerAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#1565C0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
  },
  avatarText: {color: '#fff', fontSize: 20, fontWeight: 'bold'},
  drawerName: {fontSize: 18, fontWeight: 'bold', color: '#37474F'},
  drawerRole: {fontSize: 12, color: '#90A4AE'},

  drawerSectionTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#B0BEC5',
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  drawerItem: {flexDirection: 'row', alignItems: 'center', paddingVertical: 15},
  drawerItemText: {fontSize: 16, color: '#455A64', fontWeight: '500'},

  drawerFooter: {
    marginBottom: 30,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
  },
  versionText: {
    fontSize: 11,
    color: '#CFD8DC',
    textAlign: 'center',
    marginTop: 10,
  },
  drawerTitle: {fontSize: 22, fontWeight: 'bold', color: '#1565C0'},
  edgeSwipeArea: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 30, // Area sentuh di pinggir kiri
    zIndex: 900,
  },

  // --- STYLES EXISTING ---
  headerCard: {
    paddingTop: 60,
    padding: 20,
    paddingBottom: 50,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  menuButton: {
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 8,
  },
  greetingText: {color: '#fff', fontSize: 20, fontWeight: '700'},
  subGreeting: {color: '#BBDEFB', fontSize: 13, marginTop: 2},
  headerIconBg: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    padding: 8,
    borderRadius: 12,
  },
  omsetContainer: {marginBottom: 20},
  omsetLabel: {
    color: '#E3F2FD',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  omsetValue: {color: '#fff', fontSize: 32, fontWeight: '700'},
  headerStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.15)',
    padding: 10,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  headerStatItem: {flexDirection: 'row', alignItems: 'center', gap: 6},
  headerStatValue: {color: '#fff', fontWeight: '600', fontSize: 12},
  verticalDivider: {
    width: 1,
    height: 16,
    backgroundColor: 'rgba(255,255,255,0.3)',
    marginHorizontal: 12,
  },
  sectionContainer: {marginTop: 16, paddingHorizontal: 4},
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
    marginLeft: 4,
  },
  card: {backgroundColor: '#fff', borderRadius: 16, padding: 20, elevation: 4},
  cardHeader: {flexDirection: 'row', alignItems: 'center', marginBottom: 10},
  iconBox: {padding: 8, borderRadius: 8, marginRight: 12},
  cardTitle: {fontSize: 14, color: '#666', fontWeight: '600'},
  bigValue: {fontSize: 24, fontWeight: 'bold', marginBottom: 4},
  cardSubtitle: {fontSize: 12, color: '#999'},
  piutangItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
  },
  piutangCabangName: {fontSize: 14, fontWeight: '600', color: '#333'},
  piutangCabangCode: {fontSize: 11, color: '#999'},
  piutangAmount: {fontSize: 14, fontWeight: 'bold', color: '#E65100'},
  detailLink: {fontSize: 11, color: '#1976D2', fontWeight: '600'},
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '70%',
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
  invoiceItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  // STYLE BARU: Nama Customer
  customerName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
    textTransform: 'capitalize',
  },

  invoiceNo: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1976D2', // Biru agar terlihat seperti kode
  },

  dotSeparator: {
    marginHorizontal: 5,
    color: '#CCC',
    fontSize: 10,
  },

  invoiceDate: {
    fontSize: 12,
    color: '#888',
  },

  invoiceLabel: {
    fontSize: 10,
    color: '#999',
    marginBottom: 2,
  },

  invoiceAmount: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#E65100', // Warna Oranye/Merah Bata untuk Piutang
  },
  rankingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  rankingLeft: {flexDirection: 'row', alignItems: 'center', flex: 1},
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  rankText: {fontSize: 12, fontWeight: 'bold', color: '#fff'},
  branchName: {fontSize: 14, fontWeight: '600', color: '#333'},
  branchAch: {fontSize: 11, color: '#666'},
  rankingRight: {
    alignItems: 'flex-end',
    width: 140, // Lebarkan sedikit untuk menampung nominal & target
  },
  rankingValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  rankingLabelMini: {
    fontSize: 9,
    color: '#999',
    fontWeight: '600',
  },
  branchNominal: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#333',
  },
  branchTargetMini: {
    fontSize: 11,
    color: '#666',
    fontWeight: '500',
  },
  progressBarBg: {
    width: '100%',
    height: 4,
    backgroundColor: '#eee',
    borderRadius: 2,
  },
  progressBarFill: {height: '100%', borderRadius: 2},
  label: {fontSize: 14, color: '#555', marginBottom: 6},
  input: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: '#333',
    backgroundColor: '#FAFAFA',
  },
  btnPrimary: {
    backgroundColor: '#1976D2',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  resultBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F2F5',
    padding: 15,
    borderRadius: 8,
    marginTop: 5,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  resultText: {fontSize: 20, fontWeight: 'bold', color: '#333'},
  // --- STYLES TOP PRODUCTS ---
  topProductItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
  },
  rankBadgeMini: {
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rankTextMini: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#333',
  },
  productName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  productSize: {
    fontSize: 11,
    color: '#888',
    marginBottom: 6,
  },
  barTrack: {
    height: 6,
    backgroundColor: '#F0F0F0',
    borderRadius: 3,
    width: '100%',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: '#FF7043', // Warna oranye cerah
    borderRadius: 3,
  },
  totalQty: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  checkStockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1976D2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  checkStockText: {
    fontSize: 9,
    color: '#fff',
    marginLeft: 3,
    fontWeight: 'bold',
  },

  // --- STYLES MODAL STOK ---
  stockRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  stockBranchName: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  stockValueBadge: {
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 6,
  },
  stockValueText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1565C0',
  },

  trendCardTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },

  // --- STYLES STOK KOSONG ---
  emptyItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#FFEBEE', // Merah muda tipis
  },
  stokHabisBadge: {
    backgroundColor: '#FFEBEE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    marginBottom: 2,
  },
  stokHabisText: {
    color: '#D32F2F',
    fontWeight: 'bold',
    fontSize: 10,
  },

  // --- STYLES BARU UNTUK OTORISASI ---
  authItemCard: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10, // Jarak antar item di dalam accordion
    borderWidth: 1,
    borderColor: '#EEEEEE',
    elevation: 1, // Shadow lebih tipis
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
    // fontStyle: 'italic', // Hapus italic biar lebih jelas
    lineHeight: 18, // Biar enter (\n) terbaca enak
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
  btnAuthText: {
    fontSize: 13,
    fontWeight: 'bold',
    // Remove the color function
  },
  btnRejectText: {
    color: '#D32F2F',
    // You can inherit font styles or repeat them if needed
    fontSize: 13,
    fontWeight: 'bold',
  },
  btnApproveText: {
    color: '#fff',
    // You can inherit font styles or repeat them if needed
    fontSize: 13,
    fontWeight: 'bold',
  },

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

  // Styles untuk Accordion Cabang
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
    backgroundColor: '#E3F2FD', // Warna biru muda saat aktif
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
  infoBox: {
    backgroundColor: '#F5F5F5',
    padding: 8,
    borderRadius: 6,
    marginVertical: 4,
    borderLeftWidth: 3,
    borderLeftColor: '#1976D2',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)', // Transparan putih
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  filterChipActive: {
    backgroundColor: '#fff', // Putih solid saat aktif
    borderColor: '#fff',
  },
  filterChipText: {
    color: '#E3F2FD',
    fontSize: 12,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#1565C0', // Biru saat aktif
    fontWeight: 'bold',
  },
  branchDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 16, // Lebih lebar dikit
    paddingVertical: 10,
    borderRadius: 25, // Lebih bulat
    // Shadow agar menonjol dari background
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  branchDropdownText: {
    color: '#1565C0',
    fontSize: 13,
    fontWeight: 'bold',
  },

  // STYLE BARU: BOTTOM SHEET MODAL
  bottomSheetContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '60%',
    paddingBottom: 20,
  },
  bottomSheetHeader: {
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: '#F0F0F0',
  },
  bottomSheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: '#E0E0E0',
    borderRadius: 2,
    marginBottom: 10,
  },
  bottomSheetTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  branchOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 8,
  },
  branchOptionActive: {
    backgroundColor: '#1565C0',
  },
  branchIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  branchOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  branchOptionTextActive: {
    color: '#fff',
  },
  branchOptionSub: {
    fontSize: 11,
    color: '#888',
  },
  sectionTitleWithoutMargin: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#D32F2F', // Merah Warning
  },
  negativeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
  },
  negativeBadge: {
    backgroundColor: '#FFEBEE', // Merah muda background
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    minWidth: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  negativeText: {
    color: '#D32F2F', // Teks Merah
    fontWeight: 'bold',
    fontSize: 14,
  },
  cardFooter: {
    padding: 12,
    backgroundColor: '#FAFAFA',
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    alignItems: 'center',
  },
  flex1: {
    flex: 1,
  },

  flexRow: {
    flexDirection: 'row',
  },

  flexRowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  flexRowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  center: {
    justifyContent: 'center',
    alignItems: 'center',
  },

  alignCenter: {
    alignItems: 'center',
  },

  alignEnd: {
    alignItems: 'flex-end',
  },

  textCenter: {
    textAlign: 'center',
  },

  marginTop4: {
    marginTop: 4,
  },

  marginTop5: {
    marginTop: 5,
  },

  marginTop10: {
    marginTop: 10,
  },

  marginTop20: {
    marginTop: 20,
  },

  marginBottom4: {
    marginBottom: 4,
  },

  marginBottom8: {
    marginBottom: 8,
  },

  marginBottom10: {
    marginBottom: 10,
  },

  marginRight4: {
    marginRight: 4,
  },

  marginRight6: {
    marginRight: 6,
  },

  marginRight8: {
    marginRight: 8,
  },

  marginRight10: {
    marginRight: 10,
  },

  marginRight15: {
    marginRight: 15,
  },

  marginLeft4: {
    marginLeft: 4,
  },

  marginLeft8: {
    marginLeft: 8,
  },

  marginLeft10: {
    marginLeft: 10,
  },

  marginLeft12: {
    marginLeft: 12,
  },

  padding0: {
    padding: 0,
  },

  padding10: {
    padding: 10,
  },

  padding15: {
    padding: 15,
  },

  padding20: {
    padding: 20,
  },

  paddingVertical10: {
    paddingVertical: 10,
  },

  width100: {
    width: '100%',
  },

  iconOrangeBg: {
    backgroundColor: '#FFF3E0',
  },

  iconBlueBg: {
    backgroundColor: '#E3F2FD',
  },

  iconGreenBg: {
    backgroundColor: '#E0F2F1',
  },

  textDanger: {
    color: '#D32F2F',
  },

  textWarning: {
    color: '#E65100',
  },

  textPrimary: {
    color: '#1976D2',
  },

  textSecondary: {
    color: '#666',
  },

  textWhite: {
    color: '#fff',
  },

  bold: {
    fontWeight: 'bold',
  },

  drawerOverlay: {
    backgroundColor: '#E0E0E0',
    overflow: 'hidden',
  },

  height100: {
    height: '100%',
  },

  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  rowCenterMb4: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },

  rowBetweenEnd: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
  },

  row: {
    flexDirection: 'row',
  },

  contentPadding: {
    padding: 20,
  },

  bgWhite: {
    backgroundColor: '#fff',
  },

  bgBlueLight: {
    backgroundColor: '#E3F2FD',
  },

  bgGrey: {
    backgroundColor: '#F5F5F5',
  },

  bgOrangeLight: {
    backgroundColor: '#FFF3E0',
  },

  bgGold: {
    backgroundColor: '#FFD700',
  },

  bgSilver: {
    backgroundColor: '#C0C0C0',
  },

  bgBronze: {
    backgroundColor: '#CD7F32',
  },

  text12Grey: {
    fontSize: 12,
    color: '#555',
  },

  text12Secondary: {
    fontSize: 12,
    color: '#666',
  },

  text18Bold: {
    fontSize: 18,
    fontWeight: 'bold',
  },

  text14SemiBold: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },

  textBlueBold: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1565C0',
  },

  textGreen: {
    color: '#2E7D32',
  },

  textOrange: {
    color: '#E65100',
  },

  textOrangeMt5: {
    color: '#E65100',
    marginTop: 5,
  },

  textGrey: {
    color: '#666',
  },

  textWhite80: {
    color: 'rgba(255,255,255,0.8)',
  },

  textCenterGrey: {
    textAlign: 'center',
    color: '#999',
  },

  textCenterGreyP10: {
    textAlign: 'center',
    color: '#999',
    padding: 10,
  },

  textRightBold: {
    textAlign: 'right',
    fontSize: 12,
    marginTop: 4,
    fontWeight: 'bold',
  },

  ml10: {
    marginLeft: 10,
  },

  ml15: {
    marginLeft: 15,
  },

  mt4Width100: {
    marginTop: 4,
    width: '100%',
  },

  mt16: {
    marginTop: 16,
  },

  mt80: {
    marginTop: 80,
  },

  mv8Radius16: {
    marginVertical: 8,
    borderRadius: 16,
  },

  alignStart: {
    alignSelf: 'flex-start',
  },

  centerMin100: {
    minHeight: 100,
    justifyContent: 'center',
  },

  scrollContent: {
    padding: 0,
    paddingVertical: 10,
    minHeight: 220,
  },

  progressBarContainer: {
    backgroundColor: '#E0E0E0',
    overflow: 'hidden',
  },

  fullHeight: {
    height: '100%',
  },

  textGray12: {
    fontSize: 12,
    color: '#555',
  },

  textSuccess: {
    color: '#2E7D32',
  },

  bgBlue50: {
    backgroundColor: '#E3F2FD',
  },

  bgGray100: {
    backgroundColor: '#F5F5F5',
  },

  branchCodeText: {
    fontWeight: 'bold',
    color: '#1565C0',
    fontSize: 12,
  },

  marginLeft15: {
    marginLeft: 15,
  },

  alignSelfStart: {
    alignSelf: 'flex-start',
  },

  bgOrange50: {
    backgroundColor: '#FFF3E0',
  },

  bigValueOrange: {
    color: '#E65100',
    marginTop: 5,
  },

  chartCard: {
    padding: 0,
    paddingVertical: 10,
    minHeight: 220,
  },

  loadingChart: {
    marginTop: 80,
  },

  chartStyle: {
    marginVertical: 8,
    borderRadius: 16,
  },

  marginTop16: {
    marginTop: 16,
  },

  targetIconBg: {
    backgroundColor: '#E3F2FD',
  },

  targetSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
  },

  labelSmall: {
    fontSize: 12,
    color: '#666',
  },

  targetValue: {
    fontSize: 18,
    fontWeight: 'bold',
  },

  targetText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },

  progressText: {
    textAlign: 'right',
    fontSize: 12,
    marginTop: 4,
    fontWeight: 'bold',
  },

  rankingCard: {
    minHeight: 100,
    justifyContent: 'center',
  },

  emptyCenterText: {
    textAlign: 'center',
    color: '#999',
  },

  textGray: {
    color: '#666',
  },

  fullWidthMarginTop4: {
    marginTop: 4,
    width: '100%',
  },

  emptyTextPadding: {
    textAlign: 'center',
    color: '#999',
    padding: 10,
  },

  textGray888: {
    color: '#888',
  },

  flex1Horizontal12: {
    flex: 1,
    marginHorizontal: 12,
  },

  bgSuccess: {
    backgroundColor: '#2E7D32',
  },

  textGray999Small: {
    fontSize: 12,
    color: '#999',
  },

  marginBottom12: {
    marginBottom: 12,
  },

  rowSpaceBetweenMb4: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },

  rowCenterFlex1: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },

  trendRankCircle: {
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 6,
  },

  trendRankNumber: {
    fontSize: 9,
    fontWeight: 'bold',
  },

  trendLabel: {
    fontSize: 12,
  },

  trendValue: {
    fontSize: 12,
  },

  fontNormal10: {
    fontSize: 10,
    fontWeight: 'normal',
  },

  fullWidth: {
    width: '100%',
  },

  trendCardsRow: {flexDirection: 'row', gap: 10},
  trendCard: {flex: 1, padding: 15},
  trendIconKain: {
    backgroundColor: '#E0F2F1',
    width: 32,
    height: 32,
    marginBottom: 10,
  },
  trendIconLengan: {
    backgroundColor: '#FFF3E0',
    width: 32,
    height: 32,
    marginBottom: 10,
  },
  negativeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    marginLeft: 4,
  },
  cardNoPadding: {padding: 0},
  margin20: {margin: 20},
  emptyState: {padding: 20, alignItems: 'center'},
  emptyStateText: {textAlign: 'center', color: '#666', marginTop: 8},
  flex1Mr10: {flex: 1, marginRight: 10},
  rowCenterMt4: {flexDirection: 'row', alignItems: 'center', marginTop: 4},
  branchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
    backgroundColor: '#EEEEEE',
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  branchBadgeText: {fontSize: 10, color: '#616161', fontWeight: 'bold'},
  footerNote: {fontSize: 10, color: '#999'},
  screenContainer: {flex: 1, backgroundColor: '#F5F7FA'},
  dashboardTop: {marginTop: -30, paddingHorizontal: 16, zIndex: 10},
  filterWrapper: {alignItems: 'flex-end', marginBottom: 10},
  spacer20: {height: 20},
  dangerText: {color: '#D32F2F'},

  height80: {
    height: '80%',
  },

  textGrayMt10: {
    marginTop: 10,
    color: '#666',
  },

  padding16: {
    padding: 16,
  },

  modalHeight: {
    height: 'auto',
    maxHeight: '60%',
  },

  subText: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },

  margin30: {
    margin: 30,
  },

  centerPadding20: {
    alignItems: 'center',
    padding: 20,
  },

  stockFooter: {
    padding: 15,
    borderTopWidth: 1,
    borderColor: '#eee',
    alignItems: 'center',
  },

  marginTop50: {
    marginTop: 50,
  },

  centerGrayText: {
    color: '#666',
    marginTop: 10,
    textAlign: 'center',
  },
  stockBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 6,
    minWidth: 60,
    alignItems: 'center',
  },
  stockBadgeText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  dangerTextSmall: {
    color: '#D32F2F',
    fontSize: 12,
  },

  contentWrapperTablet: {
    maxWidth: 900,
    alignSelf: 'center',
    width: '100%',
  },
  modalContentTablet: {
    maxWidth: 600,
    alignSelf: 'center',
    width: '100%',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  bottomSheetTablet: {
    maxWidth: 500,
    alignSelf: 'center',
    width: '100%',
  },
});

export default ManagementDashboardScreen;
