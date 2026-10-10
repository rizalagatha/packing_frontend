import 'text-encoding';
import React, {useState, useContext, useEffect, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  RefreshControl,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import {AuthContext} from '../context/AuthContext';
import {
  getWhatsappQrApi,
  deleteWhatsappSessionApi,
  getWhatsappStatusApi,
  getWhatsappActivityApi,
} from '../api/ApiService';
import {useResponsive} from '../hooks/useResponsive';
import Toast from 'react-native-toast-message';
import Icon from 'react-native-vector-icons/Feather';

const SLOTS = [
  {key: 'BAZAR', label: 'Nomor 1'},
  {key: 'BAZAR2', label: 'Nomor 2'},
];

const LinkWhatsappScreen = () => {
  const {userToken} = useContext(AuthContext);

  const [qrCode, setQrCode] = useState('');
  const [sessionStatus, setSessionStatus] = useState('DISCONNECTED'); // Default Disconnected biar tombol muncul
  const [sessionInfo, setSessionInfo] = useState(null);

  const {isTablet} = useResponsive();
  const [isShared, setIsShared] = useState(false);
  const [activity, setActivity] = useState(null);

  // State Loading terpisah
  const [isChecking, setIsChecking] = useState(true); // Loading awal saat masuk layar
  const [isActionLoading, setIsActionLoading] = useState(false); // Loading saat klik tombol

  const [slot, setSlot] = useState('BAZAR');

  // --- 1. Cek Status Sesi ---
  const loadActivity = useCallback(async () => {
    try {
      const response = await getWhatsappActivityApi(userToken, slot);
      setActivity(response.data.data);
    } catch (error) {
      console.log('Load Activity Error:', error);
    }
  }, [userToken, slot]);

  const checkSession = useCallback(async () => {
    setIsChecking(true);
    try {
      const response = await getWhatsappStatusApi(userToken, slot);
      const {status, info, shared} = response.data.data;

      setSessionStatus(status);
      setSessionInfo(info);
      setIsShared(!!shared);

      if (status === 'CONNECTED') {
        setQrCode('');
      }
    } catch (error) {
      console.log('Check Session Error:', error);
      setSessionStatus('DISCONNECTED');
    } finally {
      setIsChecking(false);
    }
    loadActivity();
  }, [userToken, slot, loadActivity]);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (!qrCode) {
      return undefined;
    }
    const timer = setInterval(async () => {
      try {
        const response = await getWhatsappStatusApi(userToken, slot);
        const {status, info, shared} = response.data.data;
        if (status === 'CONNECTED') {
          setSessionStatus(status);
          setSessionInfo(info);
          setIsShared(!!shared);
          setQrCode('');
          loadActivity();
          Toast.show({
            type: 'success',
            text1: 'Tersambung',
            text2: 'WhatsApp berhasil ditautkan.',
          });
        }
      } catch (error) {
        console.log('Polling status error:', error);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [qrCode, userToken, slot, loadActivity]);

  // --- 2. Generate QR Code ---
  const handleGetQr = async () => {
    setIsActionLoading(true);
    setQrCode('');
    try {
      const response = await getWhatsappQrApi(userToken, slot);
      if (response.data?.data?.qr) {
        setQrCode(response.data.data.qr);
        setSessionStatus('DISCONNECTED');
      } else {
        await checkSession();
      }
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Error',
        text2: error.response?.data?.message || 'Gagal mendapatkan QR Code.',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  // --- 3. Hapus Sesi ---
  const handleDeleteSession = async () => {
    Alert.alert(
      'Putuskan Tautan?',
      isShared
        ? 'Nomor ini dipakai semua kasir bazar. Setelah diputus, tidak ada device yang bisa mengirim struk WhatsApp sampai QR dipindai ulang.'
        : 'WhatsApp bot tidak akan bisa mengirim pesan lagi.',
      [
        {text: 'Batal', style: 'cancel'},
        {
          text: 'Ya, Putuskan',
          onPress: async () => {
            setIsActionLoading(true);
            try {
              await deleteWhatsappSessionApi(userToken, slot);
              setQrCode('');
              setSessionStatus('DISCONNECTED');
              setSessionInfo(null);
              Toast.show({
                type: 'success',
                text1: 'Sukses',
                text2: 'Sesi dihapus.',
              });
            } catch (error) {
              Toast.show({
                type: 'error',
                text1: 'Error',
                text2: 'Gagal menghapus sesi.',
              });
            } finally {
              setIsActionLoading(false);
            }
          },
          style: 'destructive',
        },
      ],
    );
  };

  const formatDateTime = value => {
    if (!value) {
      return '-';
    }
    return new Date(value).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleSelectSlot = key => {
    if (key === slot) {
      return;
    }
    setQrCode('');
    setSessionInfo(null);
    setActivity(null);
    setSessionStatus('DISCONNECTED');
    setSlot(key);
  };

  const renderSlotTabs = () => {
    if (!isShared) {
      return null;
    }
    return (
      <View style={styles.slotTabs}>
        {SLOTS.map(item => (
          <TouchableOpacity
            key={item.key}
            style={[styles.slotTab, slot === item.key && styles.slotTabActive]}
            onPress={() => handleSelectSlot(item.key)}>
            <Text
              style={[
                styles.slotTabText,
                slot === item.key && styles.slotTabTextActive,
              ]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  const renderActivity = () => {
    if (isChecking && !activity) {
      return null;
    }
    const isOn = sessionStatus === 'CONNECTED';
    const senders = activity?.senders || [];

    return (
      <View
        style={[styles.activityCard, isTablet && styles.activityCardTablet]}>
        <View style={styles.activityHeader}>
          <Text style={styles.activityTitle}>Sesi Aktif</Text>
          <View
            style={[
              styles.statusPill,
              isOn ? styles.statusPillOn : styles.statusPillOff,
            ]}>
            <Text
              style={[
                styles.statusPillText,
                isOn ? styles.statusPillTextOn : styles.statusPillTextOff,
              ]}>
              {isOn ? 'AKTIF' : 'TIDAK AKTIF'}
            </Text>
          </View>
        </View>

        {isShared && (
          <Text style={styles.sharedNote}>
            Nomor bersama: dipakai semua kasir dan device bazar.
          </Text>
        )}

        {isOn && sessionInfo && (
          <View style={styles.infoRow}>
            <Text style={styles.label}>Aktif sejak</Text>
            <Text style={styles.value}>
              {formatDateTime(sessionInfo.connectedAt)}
            </Text>
          </View>
        )}

        <View style={styles.statRow}>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{activity?.ok ?? 0}</Text>
            <Text style={styles.statLabel}>Terkirim (24 jam)</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={[styles.statValue, styles.statValueFail]}>
              {activity?.gagal ?? 0}
            </Text>
            <Text style={styles.statLabel}>Gagal (24 jam)</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{sessionInfo?.queue ?? 0}</Text>
            <Text style={styles.statLabel}>Antrean</Text>
          </View>
        </View>

        <Text style={styles.activityLabel}>PENGIRIM (24 JAM TERAKHIR)</Text>
        {senders.length === 0 ? (
          <Text style={styles.emptyActivity}>Belum ada pengiriman.</Text>
        ) : (
          senders.map(item => (
            <View
              key={`${item.user_kode}-${item.cabang}`}
              style={styles.senderRow}>
              <View>
                <Text style={styles.senderName}>
                  {item.user_kode || '(tidak tercatat)'}
                </Text>
                <Text style={styles.senderMeta}>
                  {item.cabang || '-'} | terakhir {formatDateTime(item.last_at)}
                </Text>
              </View>
              <Text style={styles.senderCount}>
                {item.ok}/{item.total}
              </Text>
            </View>
          ))
        )}
      </View>
    );
  };

  const renderContent = () => {
    // 1. Tampilan Loading Awal (Spinner Besar di Tengah)
    if (isChecking) {
      return (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#D32F2F" />
          <Text style={styles.loadingText}>Memeriksa status WhatsApp...</Text>
        </View>
      );
    }

    // 2. Tampilan JIKA TERHUBUNG (Connected)
    if (sessionStatus === 'CONNECTED') {
      return (
        <View style={styles.connectedCard}>
          <View style={styles.iconCircle}>
            <Icon name="check" size={40} color="#4CAF50" />
          </View>
          <Text style={styles.connectedTitle}>WhatsApp Terhubung!</Text>

          {sessionInfo && (
            <View style={styles.infoContainer}>
              <View style={styles.infoRow}>
                <Text style={styles.label}>Nama:</Text>
                <Text style={styles.value}>{sessionInfo.pushname || '-'}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.label}>Nomor:</Text>
                <Text style={styles.value}>
                  +{sessionInfo.wid?.user || '-'}
                </Text>
              </View>
            </View>
          )}

          <TouchableOpacity
            style={[styles.deleteButton, styles.deleteButtonFull]}
            onPress={handleDeleteSession}
            disabled={isActionLoading}>
            {isActionLoading ? (
              <ActivityIndicator color="#D32F2F" />
            ) : (
              <>
                <Icon
                  name="log-out"
                  size={20}
                  color="#D32F2F"
                  style={styles.iconRight8}
                />
                <Text style={styles.deleteButtonText}>Putuskan Tautan</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      );
    }

    // 3. Tampilan JIKA BELUM TERHUBUNG (Disconnected / QR)
    return (
      <View style={styles.qrSection}>
        <Icon name="smartphone" size={60} color="#4A5568" />
        <Text style={styles.title}>Tautkan WhatsApp</Text>

        {!qrCode ? (
          <>
            <Text style={styles.instructions}>
              Klik tombol di bawah untuk mendapatkan QR Code.
            </Text>

            {/* TOMBOL DAPATKAN QR (Hanya muncul jika QR belum ada) */}
            <TouchableOpacity
              style={styles.button}
              onPress={handleGetQr}
              disabled={isActionLoading}>
              {isActionLoading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <>
                  <Icon
                    name="aperture"
                    size={20}
                    color="#FFFFFF"
                    style={styles.iconRight10}
                  />
                  <Text style={styles.buttonText}>Dapatkan QR Code</Text>
                </>
              )}
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.qrContainer}>
            <Text style={styles.instructions}>
              Scan QR code ini menggunakan WhatsApp di HP Anda (Menu Titik 3 -
              Perangkat Tertaut).
            </Text>

            <View style={styles.qrWrapper}>
              <QRCode
                value={qrCode}
                size={220}
                backgroundColor="#FFFFFF"
                color="#000000"
                quietZone={10}
              />
            </View>
            <Text style={styles.qrText}>Menunggu scan...</Text>

            {/* Tombol Batalkan / Generate Ulang */}
            <View style={styles.qrButtonContainer}>
              <TouchableOpacity
                onPress={() => setQrCode('')}
                style={styles.actionButton}>
                <Text style={styles.cancelText}>Batalkan</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleGetQr}
                style={styles.actionButton}>
                <Text style={styles.refreshText}>Refresh QR</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    );
  };

  const refreshControl = (
    <RefreshControl refreshing={isChecking} onRefresh={checkSession} />
  );

  return (
    <SafeAreaView style={styles.container}>
      {isTablet ? (
        <View style={styles.tabletRow}>
          <ScrollView
            style={styles.tabletLeftPane}
            contentContainerStyle={styles.tabletLeftScroll}
            refreshControl={refreshControl}>
            {renderSlotTabs()}
            {renderContent()}
          </ScrollView>
          <ScrollView
            style={styles.tabletRightPane}
            contentContainerStyle={styles.tabletRightScroll}>
            {renderActivity()}
          </ScrollView>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={refreshControl}>
          {renderSlotTabs()}
          {renderContent()}
          {renderActivity()}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F4F6F8'},
  content: {flexGrow: 1, padding: 24, alignItems: 'center'},
  centerContainer: {flex: 1, justifyContent: 'center', alignItems: 'center'},

  // Connected Styles
  connectedCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    alignItems: 'center',
    elevation: 2,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#E8F5E9',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  connectedTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2E7D32',
    marginBottom: 20,
  },
  infoContainer: {width: '100%'},
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    paddingBottom: 8,
  },
  label: {fontSize: 14, color: '#757575'},
  value: {fontSize: 14, fontWeight: '600', color: '#212121'},

  // QR Styles
  qrSection: {alignItems: 'center', width: '100%', paddingTop: 20},
  title: {fontSize: 22, fontWeight: 'bold', color: '#212121', marginTop: 16},
  instructions: {
    fontSize: 14,
    color: '#757575',
    textAlign: 'center',
    marginVertical: 20,
    lineHeight: 20,
  },
  button: {
    flexDirection: 'row',
    backgroundColor: '#D32F2F',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    width: '100%',
  },
  buttonText: {color: '#FFFFFF', fontWeight: 'bold', fontSize: 16},

  qrContainer: {alignItems: 'center', width: '100%'},
  qrWrapper: {
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    elevation: 2,
  },
  qrText: {marginTop: 15, fontSize: 16, color: '#333', fontWeight: 'bold'},

  deleteButton: {
    flexDirection: 'row',
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFCDD2',
    borderRadius: 8,
    backgroundColor: '#FFEBEE',
  },
  deleteButtonText: {color: '#D32F2F', fontSize: 14, fontWeight: '600'},
  loadingText: {
    marginTop: 10,
    color: '#666',
  },

  deleteButtonFull: {
    marginTop: 30,
    width: '100%',
  },

  iconRight8: {
    marginRight: 8,
  },

  iconRight10: {
    marginRight: 10,
  },

  qrButtonContainer: {
    flexDirection: 'row',
    gap: 20,
    marginTop: 20,
  },

  actionButton: {
    padding: 10,
  },

  cancelText: {
    color: '#D32F2F',
    fontWeight: 'bold',
  },

  refreshText: {
    color: '#1976D2',
    fontWeight: 'bold',
  },
  slotTabs: {flexDirection: 'row', gap: 8, marginBottom: 16, width: '100%'},
  slotTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#ECEFF1',
    alignItems: 'center',
  },
  slotTabActive: {backgroundColor: '#D32F2F'},
  slotTabText: {fontWeight: '600', color: '#546E7A'},
  slotTabTextActive: {color: '#FFFFFF'},
  tabletRow: {flex: 1, flexDirection: 'row'},
  tabletLeftPane: {
    flex: 4,
    borderRightWidth: 1,
    borderRightColor: '#E0E0E0',
  },
  tabletLeftScroll: {flexGrow: 1, padding: 24, alignItems: 'center'},
  tabletRightPane: {flex: 6, backgroundColor: '#FAFAFA'},
  tabletRightScroll: {padding: 24},

  activityCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    marginTop: 20,
    elevation: 2,
  },
  activityCardTablet: {marginTop: 0},
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  activityTitle: {fontSize: 16, fontWeight: 'bold', color: '#212121'},
  statusPill: {paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12},
  statusPillOn: {backgroundColor: '#E8F5E9'},
  statusPillOff: {backgroundColor: '#FFEBEE'},
  statusPillText: {fontSize: 11, fontWeight: 'bold'},
  statusPillTextOn: {color: '#2E7D32'},
  statusPillTextOff: {color: '#D32F2F'},
  sharedNote: {
    fontSize: 12,
    color: '#1565C0',
    backgroundColor: '#E3F2FD',
    padding: 8,
    borderRadius: 8,
    marginBottom: 14,
  },
  statRow: {flexDirection: 'row', gap: 10, marginVertical: 14},
  statBox: {
    flex: 1,
    backgroundColor: '#F5F7FA',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
  },
  statValue: {fontSize: 20, fontWeight: 'bold', color: '#212121'},
  statValueFail: {color: '#D32F2F'},
  statLabel: {
    fontSize: 11,
    color: '#757575',
    marginTop: 2,
    textAlign: 'center',
  },
  activityLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#999',
    marginBottom: 6,
  },
  senderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  senderName: {fontSize: 13, fontWeight: '600', color: '#212121'},
  senderMeta: {fontSize: 11, color: '#999', marginTop: 2},
  senderCount: {fontSize: 12, fontWeight: 'bold', color: '#333'},
  emptyActivity: {
    fontSize: 12,
    color: '#999',
    textAlign: 'center',
    marginTop: 8,
  },
});

export default LinkWhatsappScreen;
