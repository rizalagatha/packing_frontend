import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {useResponsive} from '../hooks/useResponsive';

const SearchModal = ({
  visible,
  onClose,
  onSelect,
  title,
  apiSearchFunction,
  renderListItem,
  keyField,
}) => {
  const {isTablet} = useResponsive();
  const [searchText, setSearchText] = useState('');
  const [data, setData] = useState([]);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const isFetching = useRef(false);
  const hasMoreRef = useRef(true);
  const seenKeys = useRef(new Set());

  // fetch data dari API
  const fetchData = useCallback(
    async (term, pageNum, isNewSearch) => {
      if (isFetching.current || (pageNum > 1 && !hasMoreRef.current)) {
        return;
      }

      isFetching.current = true;
      setIsLoading(true);
      try {
        const response = await apiSearchFunction({
          term,
          page: pageNum,
          itemsPerPage: 20,
        });

        const newItems = response?.data?.data?.items ?? [];
        const keyOf = item => String(item?.[keyField]);

        let fresh = newItems;
        if (keyField) {
          if (isNewSearch) {
            seenKeys.current = new Set(newItems.map(keyOf));
          } else {
            fresh = newItems.filter(item => !seenKeys.current.has(keyOf(item)));
            fresh.forEach(item => seenKeys.current.add(keyOf(item)));
          }
        }

        setData(prevData => (isNewSearch ? newItems : [...prevData, ...fresh]));

        // Berhenti jika halaman kurang dari 20, atau halaman berikutnya
        // hanya berisi baris yang sudah ada (backend mengabaikan paging)
        const reachedEnd =
          newItems.length < 20 || (!isNewSearch && fresh.length === 0);
        setHasMore(!reachedEnd);
        hasMoreRef.current = !reachedEnd;
      } catch (error) {
        console.error(`Gagal mencari ${title}:`, error);
        setData([]);
      } finally {
        setIsLoading(false);
        isFetching.current = false;
      }
    },
    [apiSearchFunction, title, keyField],
  );

  // Reset state saat modal dibuka
  useEffect(() => {
    if (visible) {
      setData([]);
      setPage(1);
      setHasMore(true);
      hasMoreRef.current = true; // ✅ reset ref
      fetchData('', 1, true);
    }
  }, [visible, fetchData]);

  // Cari ulang saat searchText berubah
  useEffect(() => {
    if (!visible) {
      return;
    }

    const handler = setTimeout(() => {
      setPage(1);
      setHasMore(true);
      fetchData(searchText, 1, true);
    }, 300);

    return () => clearTimeout(handler);
  }, [searchText, visible, fetchData]);

  const handleLoadMore = () => {
    if (!hasMore || isLoading) {
      return;
    }
    const newPage = page + 1;
    setPage(newPage);
    fetchData(searchText, newPage, false);
  };

  const handleSelect = item => {
    onSelect(item);
    onClose();
  };

  const renderFooter = () => {
    if (!isLoading || page === 1) {
      return null;
    }
    return <ActivityIndicator style={styles.loading} />;
  };

  return (
    <Modal
      animationType="fade"
      transparent={true}
      visible={visible}
      onRequestClose={onClose}>
      <View style={[styles.overlay, isTablet && styles.overlayTablet]}>
        <SafeAreaView
          style={[styles.container, isTablet && styles.containerTablet]}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose}>
              <Icon name="x" size={24} color="#616161" />
            </TouchableOpacity>
          </View>
          <View style={styles.searchContainer}>
            <Icon
              name="search"
              size={20}
              color="#757575"
              style={styles.searchIcon}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Cari berdasarkan kode atau nama..."
              value={searchText}
              onChangeText={setSearchText}
              placeholderTextColor="#BDBDBD"
            />
          </View>
          <FlatList
            data={data}
            keyExtractor={(item, index) => {
              const key = item[keyField];
              return key ? String(key) : String(index);
            }}
            keyboardShouldPersistTaps="handled"
            renderItem={({item}) => (
              <TouchableOpacity
                style={styles.item}
                onPress={() => handleSelect(item)}>
                {renderListItem(item)}
              </TouchableOpacity>
            )}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={renderFooter}
            ListEmptyComponent={
              !isLoading ? (
                <Text style={styles.emptyText}>Data tidak ditemukan.</Text>
              ) : null
            }
          />
        </SafeAreaView>
      </View>
    </Modal>
  );
};

// Stylesheet
const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F4F6F8'},
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
    backgroundColor: '#FFFFFF',
  },
  headerTitle: {fontSize: 18, fontWeight: 'bold', color: '#212121'},
  searchContainer: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchIcon: {marginRight: 10},
  searchInput: {
    flex: 1,
    height: 44,
    backgroundColor: '#F4F6F8',
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    color: '#212121',
  },
  item: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
    backgroundColor: '#FFFFFF',
  },
  itemKode: {fontWeight: 'bold', color: '#212121'},
  itemNama: {color: '#757575'},
  emptyText: {
    textAlign: 'center',
    marginTop: 40,
    color: '#757575',
    fontSize: 16,
  },
  loading: {
    marginVertical: 20,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  overlayTablet: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  containerTablet: {
    flex: 0,
    width: 480,
    height: '80%',
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
});

export default SearchModal;
