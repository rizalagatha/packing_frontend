import React, {useState, useEffect, useContext, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import {getBazarRekeningApi} from '../api/ApiService';
import {useResponsive} from '../hooks/useResponsive';

const METHODS = ['CASH', 'CARD', 'VOUCHER'];
const METHOD_LABEL = {CASH: 'TUNAI', CARD: 'QRIS/KARTU', VOUCHER: 'VOUCHER'};
const EMPTY_AMOUNTS = {CASH: '0', CARD: '0', VOUCHER: '0'};

const formatNumber = num => new Intl.NumberFormat('id-ID').format(num);

const PaymentModal = ({
  visible,
  total,
  onClose,
  onFinish,
  isSubmitting = false,
}) => {
  const {isTablet} = useResponsive();
  const {userToken} = useContext(AuthContext);
  const [amounts, setAmounts] = useState(EMPTY_AMOUNTS);
  const [method, setMethod] = useState('CASH');
  const [rekeningList, setRekeningList] = useState([]);
  const [selectedRek, setSelectedRek] = useState(null);

  const num = m => parseFloat(amounts[m]) || 0;
  const paidCash = num('CASH');
  const paidCard = num('CARD');
  const paidVoucher = num('VOUCHER');
  const totalPaid = paidCash + paidCard + paidVoucher;
  const change = totalPaid - total; // negatif = masih kurang

  const loadRekening = useCallback(async () => {
    try {
      const res = await getBazarRekeningApi(userToken);
      setRekeningList(res.data.data || []);
    } catch (e) {
      console.log('Gagal load rekening', e);
      setRekeningList([]);
    }
  }, [userToken]);

  useEffect(() => {
    if (visible) {
      loadRekening();
      setAmounts(EMPTY_AMOUNTS);
      setMethod('CASH');
      setSelectedRek(null);
    }
  }, [visible, loadRekening]);

  // Sisa tagihan yang belum tertutup oleh metode lain (selain metode aktif)
  const remainingFor = m => Math.max(0, total - (totalPaid - num(m)));

  const handleSelectMethod = m => {
    setMethod(m);
    if (m === 'CARD' && num('CARD') === 0) {
      const sisa = remainingFor('CARD');
      if (sisa > 0) {
        setAmounts(prev => ({...prev, CARD: String(sisa)}));
      }
    }
  };

  const handleKeyPress = val => {
    if (val === 'C') {
      setAmounts(prev => ({...prev, [method]: '0'}));
    } else if (val === 'PAS') {
      setAmounts(prev => ({...prev, [method]: String(remainingFor(method))}));
    } else {
      setAmounts(prev => {
        const current = prev[method] === '0' ? '' : prev[method];
        if (current.length >= 10) {
          return prev;
        }
        return {...prev, [method]: current + val};
      });
    }
  };

  const submitPayment = () => {
    if (totalPaid < total) {
      return Alert.alert(
        'Perhatian',
        `Pembayaran masih kurang Rp ${formatNumber(total - totalPaid)}.`,
      );
    }
    if (paidCard + paidVoucher > total) {
      return Alert.alert(
        'Perhatian',
        'Nominal QRIS/kartu dan voucher melebihi tagihan. Hanya tunai yang boleh lebih (untuk kembalian).',
      );
    }
    if (paidCard > 0 && !selectedRek) {
      return Alert.alert(
        'Perhatian',
        'Pilih Rekening/Mesin EDC untuk pembayaran QRIS/kartu!',
      );
    }

    const used = METHODS.filter(m => num(m) > 0);
    onFinish({
      total,
      bayar: totalPaid,
      kembali: Math.max(0, change),
      metode: used.length > 1 ? 'SPLIT' : used[0] || 'CASH',
      cash: paidCash,
      card: paidCard,
      voucher: paidVoucher,
      bank_card: paidCard > 0 && selectedRek ? selectedRek.rek_nomor : '',
      bank_name: paidCard > 0 && selectedRek ? selectedRek.rek_nama : '',
    });
  };

  return (
    <Modal visible={visible} animationType="fade" transparent={true}>
      <View style={[styles.overlay, isTablet && styles.overlayTablet]}>
        <SafeAreaView style={[styles.sheet, isTablet && styles.sheetTablet]}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Pembayaran</Text>
            <TouchableOpacity onPress={onClose}>
              <Icon name="x" size={24} color="#333" />
            </TouchableOpacity>
          </View>

          <ScrollView bounces={false}>
            <View style={styles.summaryBox}>
              <Text style={styles.label}>Total Tagihan</Text>
              <Text style={styles.totalValue}>Rp {formatNumber(total)}</Text>
            </View>

            <View style={styles.tabContainer}>
              {METHODS.map(m => (
                <TouchableOpacity
                  key={m}
                  onPress={() => handleSelectMethod(m)}
                  style={[styles.tab, method === m && styles.tabActive]}>
                  <Text
                    style={[
                      styles.tabText,
                      method === m && styles.tabTextActive,
                    ]}>
                    {METHOD_LABEL[m]}
                  </Text>
                  {num(m) > 0 && (
                    <Text
                      style={[
                        styles.tabAmount,
                        method === m && styles.tabTextActive,
                      ]}>
                      {formatNumber(num(m))}
                    </Text>
                  )}
                </TouchableOpacity>
              ))}
            </View>

            {(paidCard > 0 || method === 'CARD') && (
              <View style={styles.bankSection}>
                <Text style={styles.sectionLabel}>
                  Pilih Mesin EDC / Rekening QRIS:
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.bankList}>
                  {rekeningList.map(rek => (
                    <TouchableOpacity
                      key={rek.rek_nomor}
                      onPress={() => setSelectedRek(rek)}
                      style={[
                        styles.bankCard,
                        selectedRek?.rek_nomor === rek.rek_nomor &&
                          styles.bankCardActive,
                      ]}>
                      <Icon
                        name="credit-card"
                        size={16}
                        color={
                          selectedRek?.rek_nomor === rek.rek_nomor
                            ? '#fff'
                            : '#E91E63'
                        }
                      />
                      <Text
                        style={[
                          styles.bankName,
                          selectedRek?.rek_nomor === rek.rek_nomor &&
                            styles.bankNameActive,
                        ]}>
                        {rek.rek_nama}
                      </Text>
                      <Text
                        style={[
                          styles.bankNumber,
                          selectedRek?.rek_nomor === rek.rek_nomor &&
                            styles.bankNumberActive,
                        ]}>
                        {rek.rek_nomor}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {rekeningList.length === 0 && (
                  <TouchableOpacity onPress={loadRekening}>
                    <Text style={styles.retryText}>
                      Rekening belum termuat. Ketuk untuk muat ulang.
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <View style={styles.inputDisplay}>
              <Text style={styles.inputLabel}>
                Diterima ({METHOD_LABEL[method]})
              </Text>
              <Text style={styles.inputValue}>
                Rp {formatNumber(amounts[method])}
              </Text>
            </View>

            <View style={styles.keypad}>
              {[
                ['7', '8', '9'],
                ['4', '5', '6'],
                ['1', '2', '3'],
                ['C', '0', 'PAS'],
              ].map((row, i) => (
                <View key={i} style={styles.keyRow}>
                  {row.map(key => (
                    <TouchableOpacity
                      key={key}
                      style={[
                        styles.key,
                        isTablet && styles.keyTablet,
                        key === 'PAS' && styles.keyPas,
                      ]}
                      onPress={() => handleKeyPress(key)}>
                      <Text
                        style={[
                          styles.keyText,
                          key === 'PAS' && styles.keyTextWhite,
                        ]}>
                        {key}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ))}
            </View>

            <View style={styles.changeBox}>
              <Text style={styles.changeLabel}>
                {change < 0 ? 'Kurang' : 'Kembalian'}
              </Text>
              <Text
                style={[
                  styles.changeValue,
                  change < 0 ? styles.changeNegative : styles.changePositive,
                ]}>
                Rp {formatNumber(Math.abs(change))}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.btnDone, isSubmitting && styles.btnDoneDisabled]}
              onPress={submitPayment}
              disabled={isSubmitting}>
              {isSubmitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnDoneText}>KONFIRMASI PEMBAYARAN</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  overlayTablet: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    maxHeight: '90%',
  },
  sheetTablet: {
    width: 420,
    maxHeight: '85%',
    borderRadius: 20,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 20,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  headerTitle: {fontSize: 18, fontWeight: 'bold', color: '#333'},
  summaryBox: {padding: 15, backgroundColor: '#F8F9FA', alignItems: 'center'},
  label: {fontSize: 11, color: '#666', marginBottom: 5},
  totalValue: {fontSize: 28, fontWeight: 'bold', color: '#E91E63'},
  tabContainer: {flexDirection: 'row', padding: 15, gap: 8},
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: '#F0F2F5',
  },
  tabActive: {backgroundColor: '#E91E63'},
  tabText: {fontWeight: 'bold', color: '#666', fontSize: 12},
  tabTextActive: {color: '#fff'},
  tabAmount: {fontSize: 10, color: '#2E7D32', fontWeight: 'bold', marginTop: 2},

  bankSection: {paddingHorizontal: 20, marginBottom: 15},
  sectionLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  bankList: {flexDirection: 'row'},
  bankCard: {
    width: 130,
    padding: 12,
    backgroundColor: '#FFF0F5',
    borderRadius: 12,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#FFC1E3',
  },
  bankCardActive: {backgroundColor: '#E91E63', borderColor: '#C2185B'},
  bankName: {fontSize: 13, fontWeight: 'bold', marginTop: 5, color: '#333'},
  bankNumber: {fontSize: 10, color: '#666'},

  inputDisplay: {paddingHorizontal: 20, marginBottom: 10},
  inputLabel: {fontSize: 10, color: '#999', fontWeight: 'bold'},
  inputValue: {fontSize: 24, fontWeight: 'bold', color: '#333'},
  keypad: {paddingHorizontal: 10},
  keyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  key: {
    flex: 1,
    height: 50,
    backgroundColor: '#F8F9FA',
    marginHorizontal: 5,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 1,
  },
  keyTablet: {
    height: 44,
  },
  keyPas: {backgroundColor: '#455A64'},
  keyText: {fontSize: 18, fontWeight: 'bold', color: '#333'},
  changeBox: {padding: 15, alignItems: 'center'},
  changeLabel: {fontSize: 11, color: '#999', fontWeight: 'bold'},
  changeValue: {fontSize: 20, fontWeight: 'bold'},
  btnDone: {
    backgroundColor: '#4CAF50',
    marginHorizontal: 20,
    height: 55,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  btnDoneText: {color: '#fff', fontWeight: 'bold', fontSize: 16},
  bankNameActive: {color: '#fff'},
  bankNumberActive: {color: '#eee'},
  keyTextWhite: {color: '#fff'},
  changeNegative: {color: '#F44336'},
  changePositive: {color: '#2E7D32'},
  btnDoneDisabled: {backgroundColor: '#A5D6A7'},
  retryText: {fontSize: 11, color: '#E91E63', marginTop: 8},
});

export default PaymentModal;
