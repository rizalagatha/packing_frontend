import React, {useState, useEffect, useCallback, useContext} from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
} from 'react-native';
import {AuthContext} from '../context/AuthContext';
import {searchBazarCustomersApi} from '../api/ApiService';
import Icon from 'react-native-vector-icons/Feather';
import {useResponsive} from '../hooks/useResponsive';

const BazarCustomerListScreen = ({navigation}) => {
  const {isTablet} = useResponsive();
  const {userToken} = useContext(AuthContext);
  const [searchQuery, setSearchQuery] = useState('');
  const [customers, setCustomers] = useState([]);

  // 2. Gunakan useEffect dengan dependency yang lengkap
  useEffect(() => {
    let isActive = true;

    const timer = setTimeout(async () => {
      try {
        const res = await searchBazarCustomersApi(searchQuery, userToken);
        if (isActive) {
          setCustomers(res.data.data || []);
        }
      } catch (error) {
        console.log('Gagal cari customer:', error);
      }
    }, 300);

    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, [searchQuery, userToken]);

  const handleSelect = useCallback(
    item => {
      navigation.navigate('BazarCashier', {
        selectedCustomer: {
          kode: item.cus_kode,
          nama: item.cus_nama,
        },
      });
    },
    [navigation],
  );

  const renderItem = ({item}) => (
    <TouchableOpacity
      style={[styles.card, isTablet && styles.cardGrid]}
      onPress={() => handleSelect(item)}>
      <View style={styles.cardHeader}>
        <View style={styles.codeBadge}>
          <Text style={styles.codeText}>{item.cus_kode}</Text>
        </View>
        <Icon name="chevron-right" size={18} color="#CCC" />
      </View>

      <Text style={styles.nameText}>{item.cus_nama}</Text>

      <View style={styles.addressRow}>
        <Icon name="map-pin" size={12} color="#888" />
        <Text style={styles.addressText} numberOfLines={2}>
          {item.cus_alamat || 'Alamat tidak tersedia'}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.searchHeader}>
        <View style={[styles.searchBar, isTablet && styles.searchBarTablet]}>
          <Icon name="search" size={18} color="#999" />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari nama pelanggan..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus={true}
          />
          {searchQuery !== '' && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Icon name="x-circle" size={18} color="#999" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <FlatList
        data={customers}
        keyExtractor={(item, index) => `${item.cus_kode}-${index}`}
        key={isTablet ? 'grid3' : 'list'}
        numColumns={isTablet ? 3 : 1}
        columnWrapperStyle={isTablet ? styles.columnWrapper : undefined}
        renderItem={renderItem}
        contentContainerStyle={[
          styles.listContent,
          isTablet && styles.listContentTablet,
        ]}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Icon name="users" size={50} color="#DDD" />
            <Text style={styles.emptyLabel}>Pelanggan tidak ditemukan</Text>
          </View>
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F5F7FA'},
  searchHeader: {
    backgroundColor: '#fff',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F2F5',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 45,
  },
  searchInput: {flex: 1, marginLeft: 10, fontSize: 14},
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 10,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  codeBadge: {
    backgroundColor: '#FCE4EC',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 5,
  },
  codeText: {fontSize: 10, color: '#E91E63', fontWeight: 'bold'},
  nameText: {fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 5},
  addressRow: {flexDirection: 'row', alignItems: 'center'},
  addressText: {fontSize: 12, color: '#666', marginLeft: 5, flex: 1},
  emptyState: {alignItems: 'center', marginTop: 100},
  emptyLabel: {marginTop: 10, color: '#999'},
  listContent: {
    padding: 15,
  },
  cardGrid: {
    flex: 1,
    marginHorizontal: 5,
    maxWidth: '32%', // biar tidak melebar tak terkendali di grid 3 kolom
  },
  columnWrapper: {
    paddingHorizontal: 9,
  },
  listContentTablet: {
    maxWidth: 900,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 6,
  },
  searchBarTablet: {
    maxWidth: 900,
    alignSelf: 'center',
    width: '100%',
  },
});

export default BazarCustomerListScreen;
