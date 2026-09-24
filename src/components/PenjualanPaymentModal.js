import React, {useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {useResponsive} from '../hooks/useResponsive';

const formatRupiah = num => new Intl.NumberFormat('id-ID').format(num || 0);

const PenjualanPaymentModal = ({
  visible,
  grandTotal,
  promoApplied,
  tunai,
  setTunai,
  transfer,
  setTransfer,
  bankAccount,
  onOpenTransferSearch,
  qris,
  setQris,
  qrisAccount,
  onOpenQrisSearch,
  kembalian,
  isSaving,
  onCancel,
  onConfirm,
}) => {
  const {isTablet} = useResponsive();
  const [activeField, setActiveField] = useState('tunai');

  if (!visible) {
    return null;
  }

  const fieldSetters = {
    tunai: setTunai,
    transfer: setTransfer,
    qris: setQris,
  };
  const fieldValues = {tunai, transfer, qris};

  const handleKeyPress = val => {
    const setter = fieldSetters[activeField];
    const current = fieldValues[activeField] || '0';

    if (val === 'C') {
      setter('0');
    } else if (val === 'PAS') {
      setter(String(grandTotal));
    } else if (val === 'DEL') {
      const next = current.slice(0, -1);
      setter(next === '' ? '0' : next);
    } else {
      const base = current === '0' ? '' : current;
      setter(base + val);
    }
  };

  const totalBayar =
    (parseInt(tunai) || 0) + (parseInt(transfer) || 0) + (parseInt(qris) || 0);

  return (
    <View style={styles.overlay}>
      <View style={[styles.content, isTablet && styles.contentTablet]}>
        {/* HEADER — fixed */}
        <View style={styles.headerFixed}>
          <Text style={styles.title}>Pembayaran</Text>
          <Text style={styles.total}>Rp {formatRupiah(grandTotal)}</Text>
          {promoApplied ? (
            <Text style={styles.promoBadge}>{promoApplied}</Text>
          ) : null}
        </View>

        {/* FIELD BOX — satu-satunya bagian yang bisa scroll */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <TouchableOpacity
            style={[
              styles.fieldBox,
              activeField === 'tunai' && styles.fieldBoxActive,
            ]}
            onPress={() => setActiveField('tunai')}>
            <View style={styles.fieldLabelRow}>
              <Icon
                name="dollar-sign"
                size={13}
                color={activeField === 'tunai' ? '#1976D2' : '#777'}
              />
              <Text
                style={[
                  styles.fieldLabel,
                  activeField === 'tunai' && styles.fieldLabelActive,
                ]}>
                Tunai (Cash)
              </Text>
            </View>
            <Text style={styles.fieldValue}>Rp {formatRupiah(tunai)}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.fieldBox,
              activeField === 'transfer' && styles.fieldBoxActive,
            ]}
            onPress={() => setActiveField('transfer')}>
            <View style={styles.fieldLabelRow}>
              <Icon
                name="credit-card"
                size={13}
                color={activeField === 'transfer' ? '#1976D2' : '#777'}
              />
              <Text
                style={[
                  styles.fieldLabel,
                  activeField === 'transfer' && styles.fieldLabelActive,
                ]}>
                Transfer (Opsional)
              </Text>
            </View>
            <View style={styles.fieldValueRow}>
              <Text style={styles.fieldValue}>Rp {formatRupiah(transfer)}</Text>
              <TouchableOpacity
                style={styles.bankChip}
                onPress={onOpenTransferSearch}>
                <Text style={styles.bankChipText} numberOfLines={1}>
                  {bankAccount ? bankAccount.nama : 'Pilih Bank'}
                </Text>
                <Icon name="chevron-right" size={12} color="#1976D2" />
              </TouchableOpacity>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.fieldBox,
              activeField === 'qris' && styles.fieldBoxActive,
            ]}
            onPress={() => setActiveField('qris')}>
            <View style={styles.fieldLabelRow}>
              <Icon
                name="smartphone"
                size={13}
                color={activeField === 'qris' ? '#1976D2' : '#777'}
              />
              <Text
                style={[
                  styles.fieldLabel,
                  activeField === 'qris' && styles.fieldLabelActive,
                ]}>
                QRIS / E-Wallet (Opsional)
              </Text>
            </View>
            <View style={styles.fieldValueRow}>
              <Text style={styles.fieldValue}>Rp {formatRupiah(qris)}</Text>
              <TouchableOpacity
                style={styles.bankChip}
                onPress={onOpenQrisSearch}>
                <Text style={styles.bankChipText} numberOfLines={1}>
                  {qrisAccount ? qrisAccount.nama : 'Pilih Akun'}
                </Text>
                <Icon name="chevron-right" size={12} color="#1976D2" />
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </ScrollView>

        {/* KEYPAD — fixed */}
        <View style={styles.keypad}>
          {[
            ['7', '8', '9'],
            ['4', '5', '6'],
            ['1', '2', '3'],
            ['C', '0', 'DEL'],
          ].map((row, i) => (
            <View key={i} style={styles.keyRow}>
              {row.map(key => (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.key,
                    key === 'C' && styles.keyClear,
                    key === 'DEL' && styles.keyDel,
                  ]}
                  onPress={() => handleKeyPress(key)}>
                  {key === 'DEL' ? (
                    <Icon name="delete" size={16} color="#fff" />
                  ) : (
                    <Text
                      style={[
                        styles.keyText,
                        key === 'C' && styles.keyTextWhite,
                      ]}>
                      {key}
                    </Text>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </View>
        <TouchableOpacity
          style={styles.keyPasFull}
          onPress={() => handleKeyPress('PAS')}>
          <Text style={styles.keyPasFullText}>UANG PAS (isi ke Tunai)</Text>
        </TouchableOpacity>

        {/* SUMMARY — fixed, selalu terlihat */}
        <View style={styles.summaryBox}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Total Bayar</Text>
            <Text style={styles.summaryValue}>
              Rp {formatRupiah(totalBayar)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.kembalianLabel}>Kembali</Text>
            <Text
              style={[
                styles.kembalianValue,
                kembalian < 0 && styles.kembalianNegative,
              ]}>
              Rp {formatRupiah(kembalian)}
            </Text>
          </View>
        </View>

        {/* TOMBOL AKSI — fixed */}
        <View style={styles.footerActions}>
          <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
            <Text style={styles.cancelText}>Batal</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.confirmBtn, isSaving && styles.confirmBtnSaving]}
            onPress={onConfirm}
            disabled={isSaving}>
            {isSaving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.confirmText}>SELESAI</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    backgroundColor: '#fff',
    width: '90%',
    borderRadius: 12,
    elevation: 5,
    maxHeight: '95%',
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  contentTablet: {
    width: 400,
  },

  headerFixed: {paddingTop: 14, alignItems: 'center'},
  title: {fontSize: 15, fontWeight: 'bold', color: '#333', marginBottom: 2},
  total: {fontSize: 20, fontWeight: 'bold', color: '#2E7D32', marginBottom: 2},
  promoBadge: {
    backgroundColor: '#FFEBEE',
    color: '#D32F2F',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    fontSize: 10,
    fontWeight: 'bold',
    marginBottom: 6,
  },

  scrollArea: {
    maxHeight: 190,
    marginTop: 4,
  },
  scrollContent: {paddingBottom: 4},

  fieldBox: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    padding: 8,
    marginBottom: 6,
    backgroundColor: '#FAFAFA',
  },
  fieldBoxActive: {borderColor: '#1976D2', backgroundColor: '#E3F2FD'},
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 3,
  },
  fieldLabel: {fontSize: 10, color: '#777', fontWeight: 'bold'},
  fieldLabelActive: {color: '#1976D2'},
  fieldValue: {fontSize: 16, fontWeight: 'bold', color: '#333'},
  fieldValueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#BBDEFB',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    maxWidth: 130,
    gap: 2,
  },
  bankChipText: {fontSize: 10, color: '#1976D2', fontWeight: '600'},

  keypad: {marginTop: 8},
  keyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  key: {
    flex: 1,
    height: 36,
    backgroundColor: '#F0F2F5',
    marginHorizontal: 3,
    borderRadius: 7,
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyClear: {backgroundColor: '#D32F2F'},
  keyDel: {backgroundColor: '#455A64'},
  keyText: {fontSize: 14, fontWeight: 'bold', color: '#333'},
  keyTextWhite: {color: '#fff'},
  keyPasFull: {
    backgroundColor: '#1976D2',
    height: 32,
    borderRadius: 7,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  keyPasFullText: {color: '#fff', fontWeight: 'bold', fontSize: 11},

  summaryBox: {
    borderTopWidth: 1,
    borderColor: '#eee',
    paddingTop: 8,
    marginTop: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  summaryLabel: {fontSize: 12, color: '#777'},
  summaryValue: {fontSize: 12, fontWeight: 'bold', color: '#333'},
  kembalianLabel: {fontSize: 14, fontWeight: 'bold', color: '#555'},
  kembalianValue: {fontSize: 15, fontWeight: 'bold', color: '#333'},
  kembalianNegative: {color: 'red'},

  footerActions: {flexDirection: 'row', gap: 10, marginTop: 10},
  cancelBtn: {
    flex: 1,
    padding: 11,
    alignItems: 'center',
    backgroundColor: '#eee',
    borderRadius: 8,
  },
  confirmBtn: {
    flex: 1,
    padding: 11,
    alignItems: 'center',
    backgroundColor: '#1976D2',
    borderRadius: 8,
  },
  confirmBtnSaving: {opacity: 0.7},
  cancelText: {color: '#333', fontWeight: 'bold'},
  confirmText: {color: '#fff', fontWeight: 'bold'},
});

export default PenjualanPaymentModal;
