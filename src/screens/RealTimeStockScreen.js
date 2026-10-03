import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useContext,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  Modal,
  ScrollView,
  Image,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import {
  getRealTimeStockApi,
  getGudangOptionsApi,
  getBazarFilterOptionsApi,
} from '../api/ApiService';
import Toast from 'react-native-toast-message';
import SearchModal from '../components/SearchModal';
import {useResponsive} from '../hooks/useResponsive';
import ProductImageGallery, {
  buildImageUrl,
} from '../components/ProductImageGallery';
import {useNavigation} from '@react-navigation/native';

const STATIC_KEYS = [
  'kode',
  'nama',
  'total_stok',
  'Buffer',
  'totalQty',
  'pesananBooked',
  'pesananReady',
  'pesananBookedDetail',
  'pesananReadyDetail',
  'gambar_url',
];
const SIZE_ORDER = [
  'XXXS',
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  '3XL',
  '4XL',
  '5XL',
  '6XL',
  '7XL',
  'ALLSIZE',
  'JUMBO',
  'A3',
  'A4',
];
const THEMES = {
  reguler: {
    primary: '#C62828',
    soft: '#FFEBEE',
    onPrimaryMuted: '#FFCDD2',
    header: {backgroundColor: '#C62828'},
  },
  bazar: {
    primary: '#E91E63',
    soft: '#FCE4EC',
    onPrimaryMuted: '#F8BBD0',
    header: {backgroundColor: '#E91E63'},
  },
};

const themeStyleCache = {};
const getThemeStyles = key => {
  if (!themeStyleCache[key]) {
    const c = THEMES[key];
    themeStyleCache[key] = StyleSheet.create({
      accentText: {color: c.primary},
      branchBtn: {backgroundColor: c.soft},
      totalBadge: {backgroundColor: c.primary},
      totalLabel: {color: c.onPrimaryMuted},
      chipActive: {backgroundColor: c.primary},
    });
  }
  return themeStyleCache[key];
};

const getSortedSizes = item =>
  Object.keys(item)
    .filter(key => !STATIC_KEYS.includes(key) && item[key] !== 0)
    .sort((a, b) => {
      const idxA = SIZE_ORDER.indexOf(a.toUpperCase());
      const idxB = SIZE_ORDER.indexOf(b.toUpperCase());

      if (idxA !== -1 && idxB !== -1) {
        return idxA - idxB;
      }
      if (idxA !== -1) {
        return -1;
      }
      if (idxB !== -1) {
        return 1;
      }
      return a.localeCompare(b);
    });

const getQtyColor = qty => {
  if (qty <= 0) {
    return '#999';
  }
  if (qty <= 3) {
    return '#D32F2F';
  }
  if (qty <= 10) {
    return '#F57C00';
  }
  return '#1565C0';
};

const getColumnCount = (isBazar, isTablet) => {
  if (isBazar) {
    return isTablet ? 3 : 2;
  }
  return isTablet ? 2 : 1;
};

// Isi baris terakhir supaya kartu tidak melebar sendirian
const withFillers = (list, columns) => {
  const remainder = list.length % columns;
  if (remainder === 0) {
    return list;
  }
  const fillers = [];
  for (let i = 0; i < columns - remainder; i++) {
    fillers.push({kode: `__filler_${i}`, isFiller: true});
  }
  return [...list, ...fillers];
};

const PesananBadges = ({item}) => {
  const booked = Object.entries(item.pesananBookedDetail || {});
  const ready = Object.entries(item.pesananReadyDetail || {});
  if (booked.length === 0 && ready.length === 0) {
    return null;
  }
  return (
    <View style={styles.pesananSection}>
      {booked.map(([sz, qty]) => (
        <View
          key={`booked-${sz}`}
          style={[styles.pesananBadge, styles.pesananBookedBadge]}>
          <Icon name="clock" size={11} color="#F57C00" />
          <Text style={styles.pesananBookedText}>
            Booked {sz}: {qty}
          </Text>
        </View>
      ))}
      {ready.map(([sz, qty]) => (
        <View
          key={`ready-${sz}`}
          style={[styles.pesananBadge, styles.pesananReadyBadge]}>
          <Icon name="check-circle" size={11} color="#2E7D32" />
          <Text style={styles.pesananReadyText}>
            Ready {sz}: {qty}
          </Text>
        </View>
      ))}
    </View>
  );
};

const StockCard = React.memo(({item, gudangAktif, isTablet, theme}) => {
  const tStyles = getThemeStyles(theme);
  // 2. Sekarang useMemo cuma butuh [item] saja
  const sortedSizes = useMemo(() => getSortedSizes(item), [item]);

  const isLowStock = item.Buffer > 0 && item.total_stok < item.Buffer;

  return (
    <View
      style={[
        styles.card,
        isTablet && styles.cardTablet,
        isLowStock && styles.cardWarning,
      ]}>
      <View style={styles.cardHeader}>
        <View style={{flex: 1}}>
          <Text style={styles.productName}>{item.nama}</Text>
          <Text style={[styles.productKode, tStyles.accentText]}>
            {item.kode}
          </Text>
        </View>
        {isLowStock && (
          <View style={styles.lowBadge}>
            <Icon name="alert-triangle" size={12} color="#fff" />
            <Text style={styles.lowText}>LOW</Text>
          </View>
        )}
      </View>

      <View style={styles.sizeGrid}>
        {sortedSizes.map(sz => (
          <View key={sz} style={styles.sizeItem}>
            <Text style={styles.sizeLabel}>{sz}</Text>
            <View
              style={[
                styles.sizeValueBox,
                {borderColor: getQtyColor(item[sz])},
              ]}>
              <Text style={[styles.sizeValue, {color: getQtyColor(item[sz])}]}>
                {item[sz]}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <PesananBadges item={item} />

      <View style={styles.cardFooter}>
        <Text style={styles.labelMuted}>
          Gudang:{' '}
          <Text style={[styles.gudangText, tStyles.accentText]}>
            {gudangAktif}
          </Text>
        </Text>
        <View style={[styles.totalBadge, tStyles.totalBadge]}>
          <Text style={[styles.totalLabel, tStyles.totalLabel]}>TOTAL</Text>
          <Text style={styles.totalText}>{item.total_stok}</Text>
        </View>
      </View>
    </View>
  );
});

const BazarStockCard = React.memo(({item, onPress, compact}) => {
  if (item.isFiller) {
    return (
      <View
        style={[
          styles.catalogCard,
          compact && styles.catalogCardCompact,
          styles.catalogCardFiller,
        ]}
      />
    );
  }

  const imageUrl = buildImageUrl(item.gambar_url);
  const sizeCount = getSortedSizes(item).length;
  const isLowStock = item.Buffer > 0 && item.total_stok < item.Buffer;
  const isEmpty = item.total_stok <= 0;
  const hasPesanan = item.pesananBooked > 0 || item.pesananReady > 0;

  return (
    <TouchableOpacity
      style={[styles.catalogCard, compact && styles.catalogCardCompact]}
      onPress={() => onPress(item)}
      activeOpacity={0.7}>
      <View
        style={[
          styles.catalogImageBox,
          compact
            ? styles.catalogImageBoxCompact
            : styles.catalogImageBoxSquare,
        ]}>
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
        {isLowStock && (
          <View style={[styles.lowBadge, styles.catalogLowBadge]}>
            <Icon name="alert-triangle" size={12} color="#fff" />
            <Text style={styles.lowText}>LOW</Text>
          </View>
        )}
      </View>
      <View style={styles.catalogInfo}>
        <Text
          style={[styles.catalogName, compact && styles.catalogNameCompact]}
          numberOfLines={2}>
          {item.nama}
        </Text>
        <View
          style={[
            styles.catalogBadgeRow,
            compact && styles.catalogBadgeRowCompact,
          ]}>
          <View style={styles.catalogSizeBadge}>
            <Text style={styles.catalogSizeText}>{sizeCount} ukuran</Text>
          </View>
          <View
            style={[
              styles.catalogStokBadge,
              isEmpty && styles.catalogStokBadgeEmpty,
            ]}>
            <Text
              style={[
                styles.catalogStokText,
                isEmpty && styles.catalogStokTextEmpty,
              ]}>
              Stok {item.total_stok}
            </Text>
          </View>
        </View>
        {hasPesanan && (
          <Text style={styles.catalogPesananText} numberOfLines={1}>
            Booked {item.pesananBooked} · Ready {item.pesananReady}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

const BazarStockDetailModal = ({item, gudang, onClose, theme = 'reguler'}) => {
  const tStyles = getThemeStyles(theme);
  const accent = THEMES[theme].primary;
  const {height} = useResponsive();
  const imageHeight = Math.round(height * 0.38);
  const sizes = item ? getSortedSizes(item) : [];

  return (
    <Modal
      visible={!!item}
      animationType="fade"
      transparent={true}
      onRequestClose={onClose}>
      <View style={styles.detailOverlay}>
        {item && (
          <View style={styles.detailContent}>
            <View style={styles.detailHeader}>
              <View style={styles.flex1}>
                <Text style={styles.detailTitle} numberOfLines={2}>
                  {item.nama}
                </Text>
                <Text style={[styles.productKode, tStyles.accentText]}>
                  {item.kode}
                </Text>
              </View>
              <TouchableOpacity onPress={onClose}>
                <Icon name="x" size={22} color="#333" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <ProductImageGallery
                kode={item.kode}
                firstImage={item.gambar_url}
                height={imageHeight}
                accentColor={accent}
              />

              <View style={styles.detailSummaryRow}>
                <Text style={styles.labelMuted}>
                  Gudang:{' '}
                  <Text style={[styles.gudangText, tStyles.accentText]}>
                    {gudang}
                  </Text>
                </Text>
                <View style={[styles.totalBadge, tStyles.totalBadge]}>
                  <Text style={[styles.totalLabel, tStyles.totalLabel]}>
                    TOTAL
                  </Text>
                  <Text style={styles.totalText}>{item.total_stok}</Text>
                </View>
              </View>
              {item.Buffer > 0 && (
                <Text style={styles.detailBufferText}>
                  Buffer: {item.Buffer}
                </Text>
              )}

              <Text style={styles.detailLabel}>STOK PER UKURAN</Text>
              <View style={styles.detailSizeGrid}>
                {sizes.map(sz => (
                  <View key={sz} style={styles.detailSizeItem}>
                    <Text style={styles.sizeLabel}>{sz}</Text>
                    <View
                      style={[
                        styles.sizeValueBox,
                        {borderColor: getQtyColor(item[sz])},
                      ]}>
                      <Text
                        style={[
                          styles.sizeValue,
                          {color: getQtyColor(item[sz])},
                        ]}>
                        {item[sz]}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              <PesananBadges item={item} />
            </ScrollView>
          </View>
        )}
      </View>
    </Modal>
  );
};

const RealTimeStockScreen = () => {
  const {userToken, userInfo} = useContext(AuthContext);
  const {isTablet} = useResponsive();
  const [stokList, setStokList] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isCabangModalVisible, setIsCabangModalVisible] = useState(false);
  const [jenisKainList, setJenisKainList] = useState(['SEMUA']);
  const [activeJenisKain, setActiveJenisKain] = useState('SEMUA');
  const searchInputRef = useRef(null); // Ref untuk auto-focus scanner

  const [filters, setFilters] = useState({
    gudang: userInfo.cabang || '',
    jenisStok: 'semua',
    tampilkanKosong: false, // Default false agar tetap ringan
    tanggal: new Date().toISOString().split('T')[0],
  });
  const [searchQuery, setSearchQuery] = useState('');

  const {gudang, jenisStok, tampilkanKosong, tanggal} = filters;

  const isBazar = !!userInfo?.cabang?.startsWith('B');

  const theme = isBazar ? 'bazar' : 'reguler';
  const colors = THEMES[theme];
  const tStyles = getThemeStyles(theme);
  const navigation = useNavigation();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerStyle: colors.header,
      headerTintColor: '#fff',
    });
  }, [navigation, colors]);

  useEffect(() => {
    if (!isBazar) {
      return;
    }
    const loadJenisKain = async () => {
      try {
        const res = await getBazarFilterOptionsApi(userToken);
        setJenisKainList(['SEMUA', ...(res.data.data.jenisKain || [])]);
      } catch (error) {
        console.log('Gagal load jenis kain:', error);
      }
    };
    loadJenisKain();
  }, [isBazar, userToken]);

  const [activeItem, setActiveItem] = useState(null);
  const numColumns = getColumnCount(isBazar, isTablet);
  const columnStyle = isBazar
    ? styles.catalogColumnWrapper
    : styles.columnWrapper;

  const listData = useMemo(
    () => (isBazar ? withFillers(stokList, numColumns) : stokList),
    [isBazar, stokList, numColumns],
  );

  const renderBazarItem = useCallback(
    ({item}) => (
      <BazarStockCard item={item} onPress={setActiveItem} compact={isTablet} />
    ),
    [isTablet],
  );

  // Fungsi ambil data stok
  const fetchStok = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getRealTimeStockApi(userToken, {
        gudang,
        jenisStok,
        tampilkanKosong,
        tanggal,
        search: searchQuery,
        jenisKain: activeJenisKain,
      });
      setStokList(res.data.data || []);
    } catch (e) {
      Toast.show({type: 'error', text1: 'Gagal memuat stok'});
    } finally {
      setIsLoading(false);
    }
  }, [
    userToken,
    gudang,
    jenisStok,
    tampilkanKosong,
    tanggal,
    searchQuery,
    activeJenisKain,
  ]);

  useEffect(() => {
    fetchStok();
  }, [fetchStok]); // Ambil ulang jika filter gudang/jenis berubah

  const handleSelectCabang = cab => {
    setFilters({...filters, gudang: cab.kode});
    setIsCabangModalVisible(false);
  };

  // Handler untuk Scanner Fisik (Enter/Submit)
  const handleScannerSubmit = () => {
    fetchStok(); // Langsung cari saat scanner menekan Enter
  };

  const renderItem = useCallback(
    ({item}) => (
      <View style={isTablet && styles.cardWrapperTablet}>
        <StockCard
          item={item}
          gudangAktif={filters.gudang}
          isTablet={isTablet}
          theme={theme}
        />
      </View>
    ),
    [filters.gudang, isTablet, theme],
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerSection}>
        {/* Search Bar (Support Scanner Fisik) */}
        <View style={styles.searchBar}>
          <Icon name="search" size={18} color="#999" />
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            placeholder="Ketik Nama atau Scan Barcode..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleScannerSubmit} // <--- TRICK UNTUK SCANNER FISIK
            autoFocus={true}
            returnKeyType="search"
          />
          {searchQuery !== '' && (
            <TouchableOpacity
              onPress={() => {
                setSearchQuery('');
                fetchStok();
              }}>
              <Icon name="x-circle" size={18} color="#ccc" />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterRow}>
          {/* Tombol Pilih Cabang (Store hanya bisa lihat sendiri & KDC) */}
          <TouchableOpacity
            style={[styles.branchBtn, tStyles.branchBtn]}
            onPress={() => setIsCabangModalVisible(true)}>
            <Icon name="map-pin" size={14} color={colors.primary} />
            <Text style={[styles.branchBtnText, tStyles.accentText]}>
              {filters.gudang}
            </Text>
            <Icon name="chevron-down" size={14} color={colors.primary} />
          </TouchableOpacity>

          <View style={styles.typeToggle}>
            {['showroom', 'pesanan', 'semua'].map(t => (
              <TouchableOpacity
                key={t}
                onPress={() => setFilters({...filters, jenisStok: t})}
                style={[
                  styles.toggleItem,
                  filters.jenisStok === t && styles.toggleActive,
                ]}>
                <Text
                  style={[
                    styles.toggleText,
                    filters.jenisStok === t && tStyles.accentText,
                  ]}>
                  {t === 'showroom'
                    ? 'Toko'
                    : t.charAt(0).toUpperCase() + t.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        <View style={styles.checkboxRow}>
          <TouchableOpacity
            onPress={() =>
              setFilters({
                ...filters,
                tampilkanKosong: !filters.tampilkanKosong,
              })
            }
            style={styles.filterBtn}>
            <Icon
              name={filters.tampilkanKosong ? 'check-square' : 'square'}
              size={18}
              color={colors.primary}
            />
            <Text style={[styles.filterBtnText, tStyles.accentText]}>
              Tampilkan Barang Stok 0 (Kosong)
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {isBazar && (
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
                  activeJenisKain === kain && tStyles.chipActive,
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
      )}

      {isLoading ? (
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={{marginTop: 50}}
        />
      ) : (
        <FlatList
          key={`${isBazar ? 'catalog' : 'stock'}-${numColumns}`}
          data={listData}
          renderItem={isBazar ? renderBazarItem : renderItem}
          keyExtractor={item => item.kode}
          numColumns={numColumns}
          columnWrapperStyle={numColumns > 1 ? columnStyle : undefined}
          contentContainerStyle={
            isBazar
              ? {padding: 6, paddingBottom: 100}
              : {padding: 12, paddingBottom: 100}
          }
          removeClippedSubviews={true}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={10}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text>Barang tidak ditemukan.</Text>
            </View>
          }
        />
      )}

      {/* Modal Pilih Cabang */}
      <SearchModal
        visible={isCabangModalVisible}
        onClose={() => setIsCabangModalVisible(false)}
        onSelect={handleSelectCabang}
        title="Pilih Cabang"
        apiSearchFunction={async () => {
          // Menembak rute yang sudah kita perbaiki di backend tadi
          const res = await getGudangOptionsApi(userToken);
          return {data: {data: {items: res.data.data}}};
        }}
        keyField="kode"
        renderListItem={item => (
          <View
            style={{padding: 15, borderBottomWidth: 1, borderColor: '#eee'}}>
            <Text style={{fontWeight: 'bold', color: '#333'}}>{item.kode}</Text>
            <Text style={{fontSize: 12, color: '#666'}}>{item.nama}</Text>
          </View>
        )}
      />

      {isBazar && (
        <BazarStockDetailModal
          item={activeItem}
          gudang={filters.gudang}
          onClose={() => setActiveItem(null)}
          theme={theme}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F0F2F5'},
  headerSection: {
    padding: 15,
    backgroundColor: '#fff',
    elevation: 3,
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F2F5',
    paddingHorizontal: 12,
    borderRadius: 10,
    height: 45,
  },
  searchInput: {flex: 1, marginLeft: 10, fontSize: 14, color: '#333'},
  filterRow: {
    flexDirection: 'row',
    marginTop: 12,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  branchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  branchBtnText: {color: '#1565C0', fontWeight: 'bold', fontSize: 13},
  typeToggle: {
    flexDirection: 'row',
    backgroundColor: '#F0F2F5',
    borderRadius: 8,
    padding: 2,
  },
  toggleItem: {paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6},
  toggleActive: {backgroundColor: '#fff', elevation: 1},
  toggleText: {fontSize: 11, color: '#666', fontWeight: 'bold'},
  toggleTextActive: {color: '#1565C0'},
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 12,
    elevation: 2,
  },
  cardWarning: {borderLeftWidth: 4, borderLeftColor: '#D32F2F'},
  cardHeader: {marginBottom: 10},
  productName: {fontSize: 14, fontWeight: 'bold', color: '#333'},
  productKode: {fontSize: 11, color: '#1976D2', marginTop: 2},
  sizeGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  sizeItem: {alignItems: 'center', width: 45},
  sizeLabel: {fontSize: 9, color: '#999', marginBottom: 2, fontWeight: 'bold'},
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
  },
  labelMuted: {fontSize: 11, color: '#999'},
  totalBadge: {
    backgroundColor: '#1565C0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 8,
    color: '#BBDEFB',
    fontWeight: 'bold',
    marginRight: 5,
  },
  totalText: {fontSize: 13, color: '#fff', fontWeight: 'bold'},
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 50,
  },
  checkboxRow: {
    marginTop: 15,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F2F5', // Garis pembatas tipis agar rapi
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterBtnText: {
    fontSize: 12,
    color: '#1565C0',
    fontWeight: '600',
  },
  lowBadge: {
    backgroundColor: '#D32F2F',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 4,
  },
  lowText: {color: '#fff', fontSize: 10, fontWeight: 'bold'},
  sizeValueBox: {
    backgroundColor: '#fff', // Latar putih agar warna angka kontras
    paddingVertical: 4,
    borderRadius: 6,
    width: '100%',
    alignItems: 'center',
    borderWidth: 1.5, // Garis kotak mengikuti warna jumlah stok
  },
  sizeValue: {
    fontSize: 13,
    fontWeight: '900', // Buat angka lebih tebal agar mudah dibaca
  },

  // --- Tablet: 2 kolom, tanpa maxWidth/alignSelf pembatas kanan-kiri ---
  columnWrapper: {
    justifyContent: 'space-between',
  },
  cardWrapperTablet: {
    width: '49%',
  },
  cardTablet: {
    // card tetap mengikuti tinggi/isi seperti biasa, cuma lebarnya dibatasi
    // oleh cardWrapperTablet di atas (bukan oleh style ini)
    marginBottom: 12,
  },

  // --- Badge Pesanan Booked / Ready ---
  pesananSection: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  pesananBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  pesananBookedBadge: {
    backgroundColor: '#FFF3E0',
    borderColor: '#FFB74D',
  },
  pesananReadyBadge: {
    backgroundColor: '#E8F5E9',
    borderColor: '#81C784',
  },
  pesananBookedText: {
    fontSize: 10,
    color: '#E65100',
    fontWeight: 'bold',
  },
  pesananReadyText: {
    fontSize: 10,
    color: '#2E7D32',
    fontWeight: 'bold',
  },

  flex1: {flex: 1},
  gudangText: {color: '#1565C0', fontWeight: 'bold'},

  // --- Katalog (bazar) ---
  catalogColumnWrapper: {gap: 0},
  catalogCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 10,
    margin: 5,
    elevation: 2,
    minHeight: 270,
  },
  catalogImageBox: {
    width: '100%',
    aspectRatio: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FAFAFA',
    borderRadius: 10,
    marginBottom: 10,
    overflow: 'hidden',
  },
  catalogName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#333',
    lineHeight: 18,
    marginBottom: 6,
    minHeight: 36,
  },
  catalogCardFiller: {backgroundColor: 'transparent', elevation: 0},

  catalogImage: {
    width: '100%',
    height: '150%',
    position: 'absolute',
    top: 0,
  },
  catalogLowBadge: {position: 'absolute', top: 6, left: 6},
  catalogInfo: {flex: 1, justifyContent: 'space-between'},
  catalogBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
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
  catalogPesananText: {fontSize: 10, fontWeight: '600', color: '#E65100'},

  // --- Modal detail (bazar) ---
  detailOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  detailContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    width: '100%',
    maxWidth: 560,
    maxHeight: '94%',
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  detailTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#333',
    marginRight: 10,
  },
  detailSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  detailBufferText: {fontSize: 11, color: '#777', marginTop: 6},
  detailLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#999',
    marginTop: 14,
    marginBottom: 8,
  },
  detailSizeGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 10},
  detailSizeItem: {alignItems: 'center', width: 56},
  jenisKainWrapper: {
    height: 44,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    backgroundColor: '#fff',
  },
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
  jenisKainChipSpacing: {marginRight: 6},
  jenisKainChipActive: {backgroundColor: '#00796B'},
  jenisKainChipText: {fontSize: 11, color: '#666', fontWeight: 'bold'},
  jenisKainChipTextActive: {color: '#fff'},
});

export default RealTimeStockScreen;
